import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { Bin } from '../../src/models/Bin.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

describe('Hook methods and edge cases', () => {
  // 1. GET, POST, PUT, PATCH, DELETE, OPTIONS to /hook/:slug are all captured
  //    (200, stored, correct method)
  const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

  it.each(methods)('captures %s to /hook/:slug (200, stored, correct method)', async (method) => {
    const { slug } = await createTestBin();
    const hookPath = `/hook/${slug}`;
    const res = await request(app)[method.toLowerCase()](hookPath);
    expect(res.status).toBe(200);
    const stored = await CapturedRequest.findOne({ binSlug: slug }).sort({ seq: -1 });
    expect(stored.method).toBe(method);
  });

  // 2. malformed JSON body '{bad json' -> 200, rawBody stored, parsedBody null
  it('stores malformed JSON body with rawBody and parsedBody null', async () => {
    const { slug } = await createTestBin();
    const res = await request(app)
      .post(`/hook/${slug}`)
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(res.status).toBe(200);
    const stored = await CapturedRequest.findOne({ binSlug: slug });
    expect(stored.rawBody).toBe('{bad json');
    expect(stored.parsedBody).toBeNull();
  });

  // 3. empty body
  it('stores empty body', async () => {
    const { slug } = await createTestBin();
    const res = await request(app).post(`/hook/${slug}`).send();
    expect(res.status).toBe(200);
    const stored = await CapturedRequest.findOne({ binSlug: slug });
    expect(stored.rawBody).toBe('');
    expect(stored.sizeBytes).toBe(0);
  });

  // 4. body over 1MB -> 413 with a JSON error body
  it('returns 413 for body over 1MB', async () => {
    const { slug } = await createTestBin();
    const bigBody = '{"x": ' + 'a'.repeat(1024 * 1024 + 1) + '}';
    const res = await request(app)
      .post(`/hook/${slug}`)
      .set('Content-Type', 'application/json')
      .send(bigBody);
    expect(res.status).toBe(413);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    // Nothing should be stored
    const count = await CapturedRequest.countDocuments({ binSlug: slug });
    expect(count).toBe(0);
  });

  // 5. unknown slug -> 404
  it('returns 404 for unknown slug', async () => {
    const res = await request(app).get('/hook/nonexistent123');
    expect(res.status).toBe(404);
  });

  // 6. sub-path /hook/:slug/a/b is captured with the path
  it('captures sub-path /hook/:slug/a/b with the path', async () => {
    const { slug } = await createTestBin();
    const res = await request(app).get(`/hook/${slug}/a/b`);
    expect(res.status).toBe(200);
    const stored = await CapturedRequest.findOne({ binSlug: slug });
    expect(stored.path).toBe('/a/b');
  });

  // 7. seq increases in order
  it('seq increases in order across requests', async () => {
    const { slug } = await createTestBin();
    await request(app).post(`/hook/${slug}`).send({ n: 1 });
    await request(app).post(`/hook/${slug}`).send({ n: 2 });
    await request(app).post(`/hook/${slug}`).send({ n: 3 });
    const list = await request(app).get(`/api/bins/${slug}/requests?limit=3`);
    expect(list.body.items.map((r) => r.seq)).toEqual([3, 2, 1]);
  });

  // 8. pruning: create a bin, set retention.maxRequests=10, send 12, expect 10 stored and the oldest gone
  it('prunes oldest requests when over maxRequests', async () => {
    const { slug } = await createTestBin();
    // Set retention maxRequests to 10 directly in the database
    await Bin.updateOne({ slug }, { $set: { 'retention.maxRequests': 10 } });
    // Send 12 requests with maxRequests=10
    for (let i = 1; i <= 12; i += 1) {
      await request(app).post(`/hook/${slug}`).send({ n: i });
    }
    // Check only 10 are stored (oldest 2 pruned)
    const list = await request(app).get(`/api/bins/${slug}/requests`);
    expect(list.body.items.length).toBe(10);
    // The stored seqs should be 3..12 (oldest 1,2 gone), newest first
    const seqs = list.body.items.map((r) => r.seq);
    expect(seqs).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  });

  // M4 acceptance: change the response to 500 -> the next request gets exactly that.
  it('sends the configured response and records the status sent', async () => {
    const { slug, manageToken } = await createTestBin();
    await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ response: { status: 500, contentType: 'text/plain', body: 'down for testing' } })
      .expect(200);

    const res = await request(app).post(`/hook/${slug}`).send({ hello: 'world' });
    expect(res.status).toBe(500);
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
    expect(res.text).toBe('down for testing');

    const stored = await CapturedRequest.findOne({ binSlug: slug });
    expect(stored.responseStatus).toBe(500);
  });
});
