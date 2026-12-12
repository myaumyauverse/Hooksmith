import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import http from 'node:http';
import { makePinnedLookup, safeFetch, sanitizeHeaders } from '../../src/lib/safeFetch.js';

// A local target server. Each path is a scenario; every request is recorded for assertions.
let server;
let base;
const seen = [];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      seen.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: Buffer.concat(chunks).toString(),
      });
      const path = req.url.split('?')[0];
      if (path === '/echo') {
        res.setHeader('x-target', 'yes');
        res.end('hello');
      } else if (path === '/slow') {
        const t = setTimeout(() => res.end('late'), 2000);
        res.on('close', () => clearTimeout(t));
      } else if (path === '/big') {
        res.end('a'.repeat(50_000));
      } else if (path === '/endless') {
        // Keeps writing until the client goes away.
        const t = setInterval(() => res.write('x'.repeat(1024)), 1);
        res.on('close', () => clearInterval(t));
      } else if (path === '/see-other') {
        res.writeHead(303, { location: '/echo' }).end();
      } else if (path === '/temp') {
        res.writeHead(307, { location: '/echo' }).end();
      } else if (path === '/loop') {
        res.writeHead(302, { location: '/loop' }).end();
      } else if (path === '/to-other-origin') {
        res.writeHead(307, { location: `http://localhost:${server.address().port}/echo` }).end();
      } else if (path === '/no-content') {
        res.writeHead(204, { 'x-empty': '1' }).end();
      } else {
        res.writeHead(404).end('nope');
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

const last = () => seen[seen.length - 1];
const local = { allowPrivate: true };

describe('sanitizeHeaders', () => {
  it('drops hop-by-hop and invalid headers and lower-cases names', () => {
    expect(
      sanitizeHeaders({
        Host: 'evil.example',
        'Content-Length': '999',
        Connection: 'keep-alive',
        'Transfer-Encoding': 'chunked',
        'X-Bad\nName': 'v',
        'X-Split': 'a\r\nInjected: 1',
        'X-Ok': 'fine',
        'X-List': ['a', 'b'],
      }),
    ).toEqual({ 'x-ok': 'fine', 'x-list': 'a, b' });
  });

  it('accepts null or nothing', () => {
    expect(sanitizeHeaders(null)).toEqual({});
    expect(sanitizeHeaders()).toEqual({});
  });
});

describe('safeFetch', () => {
  it('sends method, headers and body and returns the answer', async () => {
    const res = await safeFetch(`${base}/echo?a=1`, {
      ...local,
      method: 'post',
      headers: { 'content-type': 'application/json', host: 'evil.example', 'x-id': '7' },
      body: '{"ok":true}',
    });
    expect(res).toMatchObject({
      status: 200,
      bodySnippet: 'hello',
      truncated: false,
      finalUrl: `${base}/echo?a=1`,
      error: null,
    });
    expect(res.headers['x-target']).toBe('yes');
    expect(res.latencyMs).toBeGreaterThanOrEqual(0);
    expect(last()).toMatchObject({ method: 'POST', url: '/echo?a=1', body: '{"ok":true}' });
    expect(last().headers['x-id']).toBe('7');
    // The captured Host is never re-sent: fetch uses the target's own host.
    expect(last().headers.host).toBe(`127.0.0.1:${server.address().port}`);
  });

  it('does not send a body with GET', async () => {
    const res = await safeFetch(`${base}/echo`, { ...local, method: 'GET', body: 'ignored' });
    expect(res.error).toBeNull();
    expect(last().body).toBe('');
  });

  it('returns non-2xx answers as results, not errors', async () => {
    const res = await safeFetch(`${base}/missing`, local);
    expect(res).toMatchObject({ status: 404, bodySnippet: 'nope', error: null });
  });

  it('times out a slow target', async () => {
    const res = await safeFetch(`${base}/slow`, { ...local, timeoutMs: 150 });
    expect(res.error.code).toBe('TIMEOUT');
    expect(res.status).toBeNull();
    expect(res.latencyMs).toBeGreaterThanOrEqual(140);
    expect(res.latencyMs).toBeLessThan(1500);
  });

  it('returns ECONNREFUSED for a dead port', async () => {
    // Take a free port from the OS, then close it so nothing listens there.
    const tmp = http.createServer();
    await new Promise((resolve) => tmp.listen(0, '127.0.0.1', resolve));
    const { port } = tmp.address();
    await new Promise((resolve) => tmp.close(resolve));
    const res = await safeFetch(`http://127.0.0.1:${port}/`, local);
    expect(res.error.code).toBe('ECONNREFUSED');
    expect(res.status).toBeNull();
  });

  it('returns BLOCKED_PORT for a port fetch refuses', async () => {
    const res = await safeFetch('http://127.0.0.1:1/', local);
    expect(res.error.code).toBe('BLOCKED_PORT');
  });

  it('blocks a private target when private targets are not allowed', async () => {
    const fetchImpl = jest.fn();
    const res = await safeFetch(`${base}/echo`, { allowPrivate: false, fetchImpl });
    expect(res.error.code).toBe('BLOCKED_TARGET');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('blocks non-http schemes even in dev', async () => {
    const res = await safeFetch('file:///etc/passwd', local);
    expect(res.error.code).toBe('BLOCKED_TARGET');
  });

  it('returns INVALID_URL for garbage', async () => {
    const res = await safeFetch('not a url', local);
    expect(res.error.code).toBe('INVALID_URL');
  });

  it('caps the body read and marks it truncated', async () => {
    const res = await safeFetch(`${base}/big`, local);
    expect(res.status).toBe(200);
    expect(res.bodySnippet).toHaveLength(2048);
    expect(res.truncated).toBe(true);
  });

  it('stops reading an endless body', async () => {
    const res = await safeFetch(`${base}/endless`, { ...local, maxBytes: 100 });
    expect(res.bodySnippet).toHaveLength(100);
    expect(res.truncated).toBe(true);
    expect(res.error).toBeNull();
  });

  it('turns POST into GET without a body on 303', async () => {
    const res = await safeFetch(`${base}/see-other`, {
      ...local,
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'payload',
    });
    expect(res).toMatchObject({ status: 200, bodySnippet: 'hello', finalUrl: `${base}/echo` });
    expect(last()).toMatchObject({ method: 'GET', url: '/echo', body: '' });
    expect(last().headers['content-type']).toBeUndefined();
  });

  it('keeps method and body on 307', async () => {
    await safeFetch(`${base}/temp`, { ...local, method: 'PUT', body: 'keep me' });
    expect(last()).toMatchObject({ method: 'PUT', url: '/echo', body: 'keep me' });
  });

  it('drops credentials on a cross-origin redirect', async () => {
    await safeFetch(`${base}/to-other-origin`, {
      ...local,
      headers: { authorization: 'Bearer secret', cookie: 'a=1', 'x-keep': '1' },
    });
    expect(last().headers.authorization).toBeUndefined();
    expect(last().headers.cookie).toBeUndefined();
    expect(last().headers['x-keep']).toBe('1');
  });

  it('stops after too many redirects', async () => {
    const res = await safeFetch(`${base}/loop`, { ...local, maxRedirects: 2 });
    expect(res.error.code).toBe('TOO_MANY_REDIRECTS');
    expect(res.status).toBe(302);
  });

  it('checks every redirect hop against the guard', async () => {
    // A public host that redirects to the metadata address. DNS and the network are faked.
    const lookup = async () => [{ address: '93.184.216.34', family: 4 }];
    const fetchImpl = jest.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        }),
    );
    const res = await safeFetch('http://public.example/hook', {
      allowPrivate: false,
      lookup,
      fetchImpl,
    });
    expect(res.error.code).toBe('BLOCKED_TARGET');
    expect(res.status).toBe(302);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('maps an unknown failure to FETCH_FAILED and never throws', async () => {
    const fetchImpl = async () => {
      throw new TypeError('boom');
    };
    const res = await safeFetch(`${base}/echo`, { ...local, fetchImpl });
    expect(res.error).toEqual({ code: 'FETCH_FAILED', message: 'boom' });
  });

  it('pins the validated DNS addresses so a second lookup cannot rebind to localhost', async () => {
    const { port } = server.address();
    const seenBefore = seen.length;
    // Simulates DNS rebinding: the guard's lookup answers with a public IP, while the OS/second
    // lookup for "localhost" resolves to 127.0.0.1 (our local test server).
    const lookup = jest.fn(async () => [{ address: '93.184.216.34', family: 4 }]);

    const res = await safeFetch(`http://localhost:${port}/echo`, {
      allowPrivate: false,
      lookup,
      timeoutMs: 150,
    });

    expect(lookup).toHaveBeenCalledTimes(1);
    expect(seen).toHaveLength(seenBefore);
    expect(res.status).toBeNull();
    expect(res.error).not.toBeNull();
  });

  it('handles 204 No Content and HEAD responses cleanly through pinnedRequest', async () => {
    const res204 = await safeFetch(`${base}/no-content`, local);
    expect(res204).toMatchObject({ status: 204, bodySnippet: '', error: null });
    expect(res204.headers['x-empty']).toBe('1');

    const resHead = await safeFetch(`${base}/echo`, { ...local, method: 'HEAD' });
    expect(resHead).toMatchObject({ status: 200, bodySnippet: '', error: null });
  });
});

describe('makePinnedLookup', () => {
  it('returns only the pinned addresses for single, family, and all lookups', async () => {
    const lookup = makePinnedLookup([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 },
    ]);

    const all = await new Promise((resolve, reject) =>
      lookup('example.com', { all: true }, (err, res) => (err ? reject(err) : resolve(res))),
    );
    expect(all).toEqual([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700:4700::1111', family: 6 },
    ]);

    const v6 = await new Promise((resolve, reject) =>
      lookup('example.com', { family: 6 }, (err, addr, fam) =>
        err ? reject(err) : resolve([addr, fam]),
      ),
    );
    expect(v6).toEqual(['2606:4700:4700::1111', 6]);

    const bare = await new Promise((resolve, reject) =>
      lookup('example.com', (err, addr, fam) => (err ? reject(err) : resolve([addr, fam]))),
    );
    expect(bare).toEqual(['93.184.216.34', 4]);
  });
});
