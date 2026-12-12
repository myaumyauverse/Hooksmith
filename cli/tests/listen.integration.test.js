// Why: end-to-end integration tests for `hooksmith listen` against real local HTTP & SSE servers.
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseCliArgs, runListen } from '../bin.js';

const CLI_BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin.js');

const openServers = [];

function listenHttp(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    openServers.push(server);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function makeCaptureStream() {
  let out = '';
  return {
    stream: new Writable({
      write(chunk, _enc, cb) {
        out += chunk.toString();
        cb();
      },
    }),
    text: () => out,
  };
}

afterEach(async () => {
  while (openServers.length > 0) {
    const s = openServers.pop();
    s.closeAllConnections?.();
    await new Promise((r) => s.close(r));
  }
});

describe('parseCliArgs', () => {
  it('parses flags, port shorthands, inline values, and HOOKSMITH_SERVER env default', () => {
    const opts = parseCliArgs(['listen', 'my_bin-1', '-f', ':3000', '-p', 'api/'], {
      HOOKSMITH_SERVER: 'https://hooksmith.example.com/',
    });
    assert.deepEqual(opts, {
      help: false,
      command: 'listen',
      slug: 'my_bin-1',
      forward: 'http://localhost:3000',
      server: 'https://hooksmith.example.com',
      pathPrefix: '/api',
    });

    const helpOpts = parseCliArgs(['--help']);
    assert.deepEqual(helpOpts, { help: true });
  });

  it('rejects invalid commands, slugs, schemes, or missing flags', () => {
    assert.throws(() => parseCliArgs(['bad', 'slug', '--forward', ':3000']), /Unknown command/);
    assert.throws(
      () => parseCliArgs(['listen', '../bad', '--forward', ':3000']),
      /Invalid bin slug/,
    );
    assert.throws(() => parseCliArgs(['listen', 'demo']), /Missing required --forward/);
    assert.throws(
      () => parseCliArgs(['listen', 'demo', '--forward', 'ftp://localhost:21']),
      /http or https/,
    );
    assert.throws(
      () => parseCliArgs(['listen', 'demo', '--forward', ':3000', '--nope']),
      /Unknown/,
    );
  });
});

describe('runListen integration', () => {
  it('streams SSE events, resumes with Last-Event-ID on drop, skips duplicates, and forwards locally', async () => {
    const seenLastEventIds = [];
    let sseConnection = 0;

    const sseServer = await listenHttp((req, res) => {
      assert.equal(req.url, '/api/bins/demo-bin/stream');
      sseConnection += 1;
      seenLastEventIds.push(req.headers['last-event-id'] ?? null);

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
      });

      if (sseConnection === 1) {
        const req1 = {
          id: 'req1',
          seq: 1,
          method: 'POST',
          path: '/stripe',
          fullUrl: '/hook/demo-bin/stripe?src=hook',
          headers: { host: 'api.example.com', 'x-sig': 's1', 'content-type': 'application/json' },
          rawBody: '{"event":"charge.succeeded"}',
          isBinary: false,
        };
        res.write(': ping\n\n');
        res.write(`id: 1\nevent: request\ndata: ${JSON.stringify(req1)}\n\n`);
        // Simulate server/proxy disconnect shortly after first event.
        setTimeout(() => res.end(), 15);
        return;
      }

      // Second connection replays id: 1 (overlap) plus new id: 2 and ignores non-request cleared event.
      const req1Overlap = {
        id: 'req1',
        seq: 1,
        method: 'POST',
        path: '/stripe',
        headers: {},
        rawBody: '{"event":"charge.succeeded"}',
      };
      const req2 = {
        id: 'req2',
        seq: 2,
        method: 'GET',
        path: '/health',
        fullUrl: '/hook/demo-bin/health?v=2',
        headers: { 'x-check': 'true' },
        rawBody: '',
      };
      res.write('event: cleared\ndata: {}\n\n');
      res.write(`id: 1\nevent: request\ndata: ${JSON.stringify(req1Overlap)}\n\n`);
      res.write(`id: 2\nevent: request\ndata: ${JSON.stringify(req2)}\n\n`);
    });

    const forwarded = [];
    const targetServer = await listenHttp((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        forwarded.push({
          method: req.method,
          url: req.url,
          headers: req.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
      });
    });

    const stdout = makeCaptureStream();
    const stderr = makeCaptureStream();
    const controller = new AbortController();
    const opts = parseCliArgs([
      'listen',
      'demo-bin',
      '--server',
      sseServer.baseUrl,
      '--forward',
      targetServer.baseUrl,
      '--path-prefix',
      '/hooks',
    ]);

    await runListen(opts, {
      signal: controller.signal,
      stdout: stdout.stream,
      stderr: stderr.stream,
      sleepImpl: async () => {},
      onResult: (result) => {
        stdout.stream.write(`${result.method} ${result.displayPath}  ${result.status}\n`);
        if (forwarded.length >= 2) {
          controller.abort();
        }
      },
    });

    assert.deepEqual(seenLastEventIds, [null, '1']);
    assert.equal(forwarded.length, 2);
    assert.equal(forwarded[0].method, 'POST');
    assert.equal(forwarded[0].url, '/hooks/stripe?src=hook');
    assert.equal(forwarded[0].headers['x-sig'], 's1');
    assert.equal(forwarded[0].body, '{"event":"charge.succeeded"}');
    assert.equal(forwarded[1].method, 'GET');
    assert.equal(forwarded[1].url, '/hooks/health?v=2');
    assert.equal(forwarded[1].body, '');
    assert.match(stdout.text(), /Listening to .*\/hook\/demo-bin -> .*\/hooks/);
    assert.match(stdout.text(), /POST \/hooks\/stripe\?src=hook {2}200/);
  });

  it('keeps running if local target is down on an event and delivers subsequent events once up', async () => {
    // Pick an unused ephemeral port by binding then closing before SSE streams event 1.
    const tmp = await listenHttp((_req, res) => res.end());
    const targetPort = tmp.port;
    const targetBaseUrl = tmp.baseUrl;
    await new Promise((r) => tmp.server.close(r));
    openServers.pop();

    let sendSecond;
    const sseServer = await listenHttp((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      const req1 = { id: 'r1', seq: 1, method: 'POST', path: '/first', headers: {}, rawBody: '1' };
      res.write(`id: 1\nevent: request\ndata: ${JSON.stringify(req1)}\n\n`);
      sendSecond = () => {
        const req2 = {
          id: 'r2',
          seq: 2,
          method: 'POST',
          path: '/second',
          headers: {},
          rawBody: '2',
        };
        res.write(`id: 2\nevent: request\ndata: ${JSON.stringify(req2)}\n\n`);
      };
    });

    const controller = new AbortController();
    const stdout = makeCaptureStream();
    const stderr = makeCaptureStream();
    const results = [];
    const opts = parseCliArgs([
      'listen',
      'resilient-bin',
      '--server',
      sseServer.baseUrl,
      '--forward',
      targetBaseUrl,
    ]);

    let startedRecoveryServer = false;
    await runListen(opts, {
      signal: controller.signal,
      stdout: stdout.stream,
      stderr: stderr.stream,
      onResult: async (result) => {
        results.push(result);
        if (results.length === 1 && !startedRecoveryServer) {
          startedRecoveryServer = true;
          const recovery = http.createServer((_req, res) => {
            res.writeHead(202).end('ok');
          });
          openServers.push(recovery);
          await new Promise((r) => recovery.listen(targetPort, '127.0.0.1', r));
          sendSecond();
        } else if (results.length === 2) {
          controller.abort();
        }
      },
    });

    assert.equal(results.length, 2);
    assert.equal(results[0].ok, false);
    assert.equal(results[1].ok, true);
    assert.equal(results[1].status, 202);
  });

  it('exits non-zero cleanly when spawning the CLI binary against a missing 404 bin', async () => {
    const notFoundServer = await listenHttp((_req, res) => {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'BIN_NOT_FOUND' } }));
    });

    const outcome = await new Promise((resolve) => {
      execFile(
        process.execPath,
        [
          CLI_BIN,
          'listen',
          'no-such-bin',
          '--forward',
          ':3000',
          '--server',
          notFoundServer.baseUrl,
        ],
        (err, stdout, stderr) => {
          resolve({ code: err?.code ?? 0, stdout, stderr });
        },
      );
    });

    assert.equal(outcome.code, 1);
    assert.match(outcome.stderr, /not found or expired/);
  });
});
