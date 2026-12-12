import request from 'supertest';
import http from 'node:http';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin, captureMany } from '../helpers/factories.js';

useTestDB();

// The replay target: the developer's "localhost app". Records what it receives.
let target;
let targetUrl;
const received = [];

beforeAll(async () => {
  target = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      received.push({ method: req.method, headers: req.headers, body: Buffer.concat(chunks) });
      res.writeHead(201, { 'x-handled': 'yes' }).end('handled');
    });
  });
  await new Promise((resolve) => target.listen(0, '127.0.0.1', resolve));
  targetUrl = `http://127.0.0.1:${target.address().port}/webhooks`;
});

afterAll(async () => {
  target.closeAllConnections();
  await new Promise((resolve) => target.close(resolve));
});

async function binWithRequest() {
  const { slug, manageToken } = await createTestBin();
  await captureMany(slug, 1);
  const doc = await CapturedRequest.findOne({ binSlug: slug }).lean();
  return { slug, manageToken, id: String(doc._id) };
}

const replay = (id, token, body) => {
  const req = request(app).post(`/api/requests/${id}/replay`);
  if (token) req.set('X-Manage-Token', token);
  return req.send(body);
};

describe('POST /api/requests/:id/replay', () => {
  it('re-sends the captured request and returns the target answer', async () => {
    const { id, manageToken } = await binWithRequest();
    const res = await replay(id, manageToken, { targetUrl });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 201, bodySnippet: 'handled', error: null });
    expect(res.body.headers['x-handled']).toBe('yes');
    expect(typeof res.body.latencyMs).toBe('number');
    const got = received[received.length - 1];
    expect(got.method).toBe('POST');
    expect(got.body.toString()).toBe('{"n":1}');
    expect(got.headers['content-type']).toBe('application/json');
  });

  it('applies header and body overrides', async () => {
    const { id, manageToken } = await binWithRequest();
    await replay(id, manageToken, {
      targetUrl,
      overrideHeaders: { 'X-Replayed': '1', 'Content-Type': 'text/plain' },
      overrideBody: 'changed',
    });
    const got = received[received.length - 1];
    expect(got.headers['x-replayed']).toBe('1');
    expect(got.headers['content-type']).toBe('text/plain');
    expect(got.body.toString()).toBe('changed');
  });

  it('stores each replay in replayHistory, visible in the request list', async () => {
    const { slug, id, manageToken } = await binWithRequest();
    await replay(id, manageToken, { targetUrl });
    const list = await request(app).get(`/api/bins/${slug}/requests`);
    const [entry] = list.body.items[0].replayHistory;
    expect(entry).toMatchObject({
      targetUrl,
      status: 201,
      error: null,
      responseSnippet: 'handled',
    });
  });

  it('returns 200 with the error code when the target is down, and stores it', async () => {
    const { id, manageToken } = await binWithRequest();
    const tmp = http.createServer();
    await new Promise((resolve) => tmp.listen(0, '127.0.0.1', resolve));
    const { port } = tmp.address();
    await new Promise((resolve) => tmp.close(resolve));

    const res = await replay(id, manageToken, { targetUrl: `http://127.0.0.1:${port}/` });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: null, error: { code: 'ECONNREFUSED' } });
    const doc = await CapturedRequest.findById(id).lean();
    expect(doc.replayHistory[0].error).toBe('ECONNREFUSED');
  });

  it('requires the manage token', async () => {
    const { id } = await binWithRequest();
    const res = await replay(id, null, { targetUrl });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('MANAGE_TOKEN_REQUIRED');
  });

  it("rejects another bin's token", async () => {
    const { id } = await binWithRequest();
    const other = await createTestBin();
    const before = received.length;
    const res = await replay(id, other.manageToken, { targetUrl });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('INVALID_MANAGE_TOKEN');
    expect(received.length).toBe(before);
  });

  it('returns 404 for an unknown request', async () => {
    const { manageToken } = await binWithRequest();
    const res = await replay('0123456789abcdef01234567', manageToken, { targetUrl });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('REQUEST_NOT_FOUND');
  });

  it.each([
    ['a malformed id', 'nope', { targetUrl: 'http://127.0.0.1/' }],
    ['a missing targetUrl', null, {}],
    ['a non-http targetUrl', null, { targetUrl: 'file:///etc/passwd' }],
    [
      'a header name with spaces',
      null,
      { targetUrl: 'http://x/', overrideHeaders: { 'a b': 'c' } },
    ],
    [
      'a header value with a newline',
      null,
      { targetUrl: 'http://x/', overrideHeaders: { a: 'b\nc' } },
    ],
    ['a non-string body', null, { targetUrl: 'http://x/', overrideBody: { a: 1 } }],
    ['an unknown field', null, { targetUrl: 'http://x/', method: 'DELETE' }],
  ])('returns 400 for %s', async (_label, badId, body) => {
    const { id, manageToken } = await binWithRequest();
    const res = await replay(badId ?? id, manageToken, body);
    expect(res.status).toBe(400);
  });

  it('drops a __proto__ header name without polluting any prototype', async () => {
    const { id, manageToken } = await binWithRequest();
    const ok = await request(app)
      .post(`/api/requests/${id}/replay`)
      .set('X-Manage-Token', manageToken)
      .set('Content-Type', 'application/json')
      .send(
        `{"targetUrl":"${targetUrl}","overrideHeaders":{"__proto__":{"polluted":"1"},"x-a":"b"}}`,
      );
    expect(ok.status).toBe(200);
    const got = received[received.length - 1];
    expect(got.headers['x-a']).toBe('b');
    expect(Object.keys(got.headers)).not.toContain('__proto__');
    expect({}.polluted).toBeUndefined();
  });
});
