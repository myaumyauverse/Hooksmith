import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import http from 'node:http';
import { useTestDB } from '../helpers/testApp.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import {
  replayRequest,
  REPLAY_HISTORY_MAX,
  REPLAY_TIMEOUT_MS,
} from '../../src/services/replayService.js';

useTestDB();

// A local target server. Each path is a scenario; every request is recorded for assertions.
let server;
let base;
const seen = [];
let slowClosed = false;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      seen.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: Buffer.concat(chunks),
      });
      const path = req.url.split('?')[0];
      if (path === '/echo') {
        res.setHeader('x-target', 'yes');
        res.end('hello');
      } else if (path === '/slow') {
        const t = setTimeout(() => res.end('late'), 2000);
        res.on('close', () => {
          slowClosed = true;
          clearTimeout(t);
        });
      } else if (path === '/big') {
        res.end('a'.repeat(50_000));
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

let nextSeq = 1;
function capture(fields = {}) {
  return CapturedRequest.create({
    binSlug: 'replay-bin',
    seq: nextSeq++,
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-id': '7' },
    rawBody: '{"ok":true}',
    ...fields,
  });
}

async function deadPort() {
  const tmp = http.createServer();
  await new Promise((resolve) => tmp.listen(0, '127.0.0.1', resolve));
  const { port } = tmp.address();
  await new Promise((resolve) => tmp.close(resolve));
  return port;
}

const historyOf = async (doc) => (await CapturedRequest.findById(doc._id).lean()).replayHistory;

describe('replayRequest: what is sent', () => {
  it('sends the captured method, headers and body', async () => {
    const doc = await capture({ method: 'PUT' });
    const res = await replayRequest(doc, { targetUrl: `${base}/echo?a=1` }, local);
    expect(res).toMatchObject({ status: 200, bodySnippet: 'hello', error: null });
    expect(last()).toMatchObject({ method: 'PUT', url: '/echo?a=1' });
    expect(last().body.toString()).toBe('{"ok":true}');
    expect(last().headers['content-type']).toBe('application/json');
    expect(last().headers['x-id']).toBe('7');
  });

  it('strips hop-by-hop headers and expect', async () => {
    const doc = await capture({
      headers: {
        host: 'hooksmith.example',
        'content-length': '999',
        connection: 'close',
        'transfer-encoding': 'chunked',
        'keep-alive': 'timeout=5',
        upgrade: 'websocket',
        expect: '100-continue',
        'x-keep': '1',
      },
    });
    const res = await replayRequest(doc, { targetUrl: `${base}/echo` }, local);
    expect(res.error).toBeNull();
    const got = last().headers;
    expect(got.host).toBe(`127.0.0.1:${server.address().port}`);
    expect(got['content-length']).toBe(String('{"ok":true}'.length));
    expect(got['transfer-encoding']).toBeUndefined();
    expect(got['keep-alive']).toBeUndefined();
    expect(got.upgrade).toBeUndefined();
    expect(got.expect).toBeUndefined();
    expect(got['x-keep']).toBe('1');
  });

  it('overrideHeaders replace captured headers case-insensitively', async () => {
    const doc = await capture();
    await replayRequest(
      doc,
      { targetUrl: `${base}/echo`, overrideHeaders: { 'X-Id': '8', 'X-New': 'yes', Host: 'x' } },
      local,
    );
    expect(last().headers['x-id']).toBe('8');
    expect(last().headers['x-new']).toBe('yes');
    expect(last().headers.host).toBe(`127.0.0.1:${server.address().port}`);
  });

  it('overrideBody replaces the body; a non-string is sent as JSON', async () => {
    const doc = await capture();
    await replayRequest(doc, { targetUrl: `${base}/echo`, overrideBody: 'plain' }, local);
    expect(last().body.toString()).toBe('plain');
    await replayRequest(doc, { targetUrl: `${base}/echo`, overrideBody: { a: 1 } }, local);
    expect(last().body.toString()).toBe('{"a":1}');
  });

  it('sends a binary captured body byte for byte', async () => {
    const bytes = Buffer.from([0, 255, 1, 128, 10, 13]);
    const doc = await capture({
      headers: { 'content-type': 'application/octet-stream' },
      rawBody: bytes.toString('base64'),
      isBinary: true,
    });
    await replayRequest(doc, { targetUrl: `${base}/echo` }, local);
    expect(last().body.equals(bytes)).toBe(true);
  });

  it('replays a GET without its captured body', async () => {
    const doc = await capture({ method: 'GET', rawBody: 'ignored' });
    const res = await replayRequest(doc, { targetUrl: `${base}/echo` }, local);
    expect(res.error).toBeNull();
    expect(last()).toMatchObject({ method: 'GET' });
    expect(last().body.length).toBe(0);
  });
});

describe('replayRequest: what is returned', () => {
  it('returns exactly status, latencyMs, headers, bodySnippet and error', async () => {
    const doc = await capture();
    const res = await replayRequest(doc, { targetUrl: `${base}/echo` }, local);
    const keys = ['bodySnippet', 'error', 'headers', 'latencyMs', 'status'];
    expect(Object.keys(res).sort()).toEqual(keys);
    expect(res.headers['x-target']).toBe('yes');
    expect(res.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('caps the body snippet at 2 KB', async () => {
    const doc = await capture();
    const res = await replayRequest(doc, { targetUrl: `${base}/big` }, local);
    expect(res.bodySnippet).toHaveLength(2048);
  });

  it('uses a 10 s timeout by default', () => {
    expect(REPLAY_TIMEOUT_MS).toBe(10_000);
  });

  it('returns ECONNREFUSED for a dead port', async () => {
    const doc = await capture();
    const port = await deadPort();
    const res = await replayRequest(doc, { targetUrl: `http://127.0.0.1:${port}/` }, local);
    expect(res.status).toBeNull();
    expect(res.error.code).toBe('ECONNREFUSED');
  });

  it('aborts a slow target with TIMEOUT and closes the connection', async () => {
    const doc = await capture();
    slowClosed = false;
    const opts = { ...local, timeoutMs: 150 };
    const res = await replayRequest(doc, { targetUrl: `${base}/slow` }, opts);
    expect(res.error.code).toBe('TIMEOUT');
    expect(res.status).toBeNull();
    expect(res.latencyMs).toBeLessThan(1500);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(slowClosed).toBe(true);
  });

  it.each([
    ['ftp://127.0.0.1/file', 'BLOCKED_TARGET'],
    ['not a url', 'INVALID_URL'],
    [undefined, 'INVALID_URL'],
  ])('returns an error for target %p without throwing', async (targetUrl, code) => {
    const doc = await capture();
    const res = await replayRequest(doc, { targetUrl }, local);
    expect(res.error.code).toBe(code);
  });

  it('blocks a private target when private targets are not allowed', async () => {
    const doc = await capture();
    const fetchImpl = jest.fn();
    const opts = { allowPrivate: false, fetchImpl };
    const res = await replayRequest(doc, { targetUrl: `${base}/echo` }, opts);
    expect(res.error.code).toBe('BLOCKED_TARGET');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([null, undefined, 'nope'])('returns INVALID_REQUEST for %p', async (cr) => {
    const res = await replayRequest(cr, { targetUrl: `${base}/echo` }, local);
    expect(res).toMatchObject({ status: null, error: { code: 'INVALID_REQUEST' } });
  });

  it('works without a second argument', async () => {
    const doc = await capture();
    const res = await replayRequest(doc);
    expect(res.error.code).toBe('INVALID_URL');
  });
});

describe('replayRequest: replayHistory', () => {
  it('appends one entry per replay with the stored fields', async () => {
    const doc = await capture();
    const res = await replayRequest(doc, { targetUrl: `${base}/echo` }, local);
    const history = await historyOf(doc);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      targetUrl: `${base}/echo`,
      status: 200,
      latencyMs: res.latencyMs,
      error: null,
      responseSnippet: 'hello',
    });
    expect(history[0].replayedAt).toBeInstanceOf(Date);
  });

  it('stores a failed replay with the error code', async () => {
    const doc = await capture();
    const port = await deadPort();
    await replayRequest(doc, { targetUrl: `http://127.0.0.1:${port}/` }, local);
    const [entry] = await historyOf(doc);
    expect(entry).toMatchObject({ status: null, error: 'ECONNREFUSED', responseSnippet: '' });
  });

  it(`keeps only the newest ${REPLAY_HISTORY_MAX} entries`, async () => {
    const old = Array.from({ length: REPLAY_HISTORY_MAX }, (_, i) => ({
      targetUrl: `http://old/${i}`,
      status: 200,
    }));
    const doc = await capture({ replayHistory: old });
    await replayRequest(doc, { targetUrl: `${base}/echo` }, local);
    const history = await historyOf(doc);
    expect(history).toHaveLength(REPLAY_HISTORY_MAX);
    expect(history[0].targetUrl).toBe('http://old/1');
    expect(history[history.length - 1].targetUrl).toBe(`${base}/echo`);
  });

  it('works with a lean (plain object) captured request', async () => {
    const doc = await capture();
    const lean = await CapturedRequest.findById(doc._id).lean();
    const res = await replayRequest(lean, { targetUrl: `${base}/echo` }, local);
    expect(res.status).toBe(200);
    expect(await historyOf(doc)).toHaveLength(1);
  });

  it('still returns the result when the history write fails', async () => {
    const doc = await capture();
    const spy = jest.spyOn(CapturedRequest, 'updateOne');
    spy.mockRejectedValueOnce(new Error('db down'));
    try {
      const res = await replayRequest(doc, { targetUrl: `${base}/echo` }, local);
      expect(res).toMatchObject({ status: 200, bodySnippet: 'hello', error: null });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});
