// Why: unit and local-server tests for localhost request forwarding and header sanitization.
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  buildForwardBody,
  buildTargetUrl,
  formatForwardLine,
  forwardRequest,
  HOP_BY_HOP,
  sanitizeHeaders,
} from '../src/forwarder.js';

const serversToClose = [];

function startLocalServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    serversToClose.push(server);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

afterEach(async () => {
  while (serversToClose.length > 0) {
    const s = serversToClose.pop();
    await new Promise((r) => s.close(r));
  }
});

describe('sanitizeHeaders', () => {
  it('drops all hop-by-hop headers, expect, and unsafe header values', () => {
    const raw = {
      Host: 'hooksmith.example.com',
      Connection: 'keep-alive',
      'Content-Length': '99',
      'Transfer-Encoding': 'chunked',
      'Proxy-Authorization': 'Basic abc',
      Expect: '100-continue',
      'X-Bad-Header': 'ok\r\nInjected: yes',
      'Bad Header': 'ignored',
      'X-Stripe-Signature': 't=1,v1=abc',
      'Content-Type': 'application/json',
    };

    const clean = sanitizeHeaders(raw);
    for (const h of HOP_BY_HOP) {
      assert.equal(clean[h], undefined, `expected ${h} to be stripped`);
    }
    assert.equal(clean.expect, undefined);
    assert.equal(clean['x-bad-header'], undefined);
    assert.equal(clean['bad header'], undefined);
    assert.deepEqual(clean, {
      'x-stripe-signature': 't=1,v1=abc',
      'content-type': 'application/json',
    });
  });
});

describe('buildTargetUrl', () => {
  it('combines base path, pathPrefix, captured path and query parameters', () => {
    assert.equal(
      buildTargetUrl('http://localhost:3000', '/api', {
        path: '/webhooks/stripe',
        fullUrl: '/hook/demo/webhooks/stripe?attempt=2&mode=test',
      }),
      'http://localhost:3000/api/webhooks/stripe?attempt=2&mode=test',
    );

    assert.equal(
      buildTargetUrl('http://localhost:3000/base?env=dev', '', {
        path: 'ping',
        query: { tag: ['a', 'b'] },
      }),
      'http://localhost:3000/base/ping?env=dev&tag=a&tag=b',
    );
  });
});

describe('buildForwardBody', () => {
  it('omits body on GET/HEAD, keeps UTF-8 text, and decodes base64 binary payloads', () => {
    assert.equal(buildForwardBody({ method: 'GET', rawBody: 'ignored' }), undefined);
    assert.equal(buildForwardBody({ method: 'HEAD', rawBody: 'ignored' }), undefined);
    assert.equal(buildForwardBody({ method: 'POST', rawBody: '{"ok":true}' }), '{"ok":true}');

    const rawBytes = Buffer.from([0x00, 0x01, 0xfe, 0xff]);
    const body = buildForwardBody({
      method: 'POST',
      rawBody: rawBytes.toString('base64'),
      isBinary: true,
    });
    assert.ok(Buffer.isBuffer(body));
    assert.deepEqual(body, rawBytes);
  });
});

describe('forwardRequest', () => {
  it('sends method, path-prefix, query, sanitized headers and text body to local HTTP server', async () => {
    let seen;
    const { baseUrl } = await startLocalServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        seen = {
          method: req.method,
          url: req.url,
          headers: req.headers,
          body: Buffer.concat(chunks),
        };
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end('{"received":true}');
      });
    });

    const result = await forwardRequest(
      {
        method: 'POST',
        path: '/stripe',
        fullUrl: '/hook/demo/stripe?live=1',
        headers: {
          host: 'remote.hooksmith.dev',
          connection: 'close',
          'content-length': '9999',
          expect: '100-continue',
          'content-type': 'application/json',
          'x-webhook-id': 'wh_123',
        },
        rawBody: '{"type":"payment.succeeded"}',
        isBinary: false,
      },
      { forward: baseUrl, pathPrefix: '/api' },
    );

    assert.equal(result.ok, true);
    assert.equal(result.status, 201);
    assert.equal(result.displayPath, '/api/stripe?live=1');
    assert.equal(seen.method, 'POST');
    assert.equal(seen.url, '/api/stripe?live=1');
    assert.equal(seen.headers['x-webhook-id'], 'wh_123');
    assert.equal(seen.headers.expect, undefined);
    assert.ok(!String(seen.headers.host).includes('hooksmith.dev'));
    assert.equal(seen.body.toString('utf8'), '{"type":"payment.succeeded"}');
    assert.match(formatForwardLine(result), /^POST \/api\/stripe\?live=1 {2}201 {2}\d+ms$/);
  });

  it('decodes and forwards raw binary bytes accurately', async () => {
    const payload = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]);
    let seenBody;
    const { baseUrl } = await startLocalServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        seenBody = Buffer.concat(chunks);
        res.writeHead(200).end('ok');
      });
    });

    const result = await forwardRequest(
      {
        method: 'PUT',
        path: '/upload',
        headers: { 'content-type': 'application/octet-stream' },
        rawBody: payload.toString('base64'),
        isBinary: true,
      },
      { forward: baseUrl },
    );

    assert.equal(result.ok, true);
    assert.deepEqual(seenBody, payload);
  });

  it('returns non-fatal error outcome when local target is unreachable', async () => {
    const { server, baseUrl } = await startLocalServer((_req, res) => res.end());
    await new Promise((r) => server.close(r));
    serversToClose.pop();

    const result = await forwardRequest(
      { method: 'POST', path: '/webhook', headers: {}, rawBody: '{}' },
      { forward: baseUrl },
    );

    assert.equal(result.ok, false);
    assert.equal(result.status, null);
    assert.ok(result.error.length > 0);
    assert.match(formatForwardLine(result), /^POST \/webhook {2}ERR {2}\d+ms {2}\(/);
  });

  it('times out cleanly when target hangs', async () => {
    const { baseUrl } = await startLocalServer(() => {
      // Intentionally leave response open until client aborts.
    });

    const result = await forwardRequest(
      { method: 'GET', path: '/slow', headers: {} },
      { forward: baseUrl, timeoutMs: 40 },
    );

    assert.equal(result.ok, false);
    assert.match(result.error, /timeout after 40ms/);
  });
});
