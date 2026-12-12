// Why: proves the abuse controls end to end on a real app: per-IP rate limits on the catcher and the
// API (429 + Retry-After, nothing stored), the stricter daily bin-creation limit, the BLOCKED_IPS
// deny-list, and bin deletion. Apps are built with tiny limits and an injected clock, so no waiting.
import request from 'supertest';
import mongoose from 'mongoose';
import { describe, it, expect, jest } from '@jest/globals';
import { app as envApp, createApp } from '../../src/app.js';
import { Bin } from '../../src/models/Bin.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { Job } from '../../src/models/Job.js';
import { openStream } from '../../src/services/streamService.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin, captureMany } from '../helpers/factories.js';

useTestDB();

function clock() {
  let t = 1_700_000_000_000;
  return { now: () => t, advance: (ms) => (t += ms) };
}

const build = (limits, extra = {}) => {
  const c = clock();
  return { app: createApp({ limits, now: c.now, ...extra }), clock: c };
};

describe('rate limits', () => {
  it('the env app has every limit off under NODE_ENV=test', async () => {
    for (let i = 0; i < 5; i += 1)
      expect((await request(envApp).post('/api/bins')).status).toBe(201);
  });

  it('catcher: 429 + Retry-After past the limit, and the refused hit is not stored', async () => {
    const { slug } = await createTestBin();
    const { app, clock: c } = build({ hookPerMin: 2 });
    expect((await request(app).post(`/hook/${slug}`).send({ n: 1 })).status).toBe(200);
    expect((await request(app).post(`/hook/${slug}/sub/path`).send({ n: 2 })).status).toBe(200);
    c.advance(15_000);
    const res = await request(app).post(`/hook/${slug}`).send({ n: 3 });
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe('45');
    expect(res.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { retryAfterSec: 45 } });
    expect(await CapturedRequest.countDocuments({ binSlug: slug })).toBe(2);

    c.advance(45_000);
    expect((await request(app).post(`/hook/${slug}`).send({ n: 4 })).status).toBe(200);
  });

  it('catcher: the limit is per bin, and slug case does not open a second window', async () => {
    const one = await createTestBin();
    const two = await createTestBin();
    const { app } = build({ hookPerMin: 1 });
    expect((await request(app).get(`/hook/${one.slug}`)).status).toBe(200);
    expect((await request(app).get(`/hook/${one.slug.toUpperCase()}`)).status).toBe(429);
    expect((await request(app).get(`/hook/${two.slug}`)).status).toBe(200);
  });

  it('API: 429 past the limit, with CORS and Retry-After exposed to the UI', async () => {
    const { slug } = await createTestBin();
    const { app } = build({ apiPerMin: 2 });
    await request(app).get(`/api/bins/${slug}`);
    await request(app).get(`/api/bins/${slug}`);
    const res = await request(app).get(`/api/bins/${slug}`).set('Origin', 'http://localhost:5173');
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-expose-headers']).toMatch(/Retry-After/i);
  });

  it('API: health checks and preflights are not counted', async () => {
    const { app } = build({ apiPerMin: 1 });
    for (let i = 0; i < 3; i += 1) {
      expect((await request(app).get('/api/health')).status).toBe(200);
      expect((await request(app).options('/api/bins')).status).toBe(204);
    }
    expect((await request(app).post('/api/bins')).status).toBe(201);
    expect((await request(app).post('/api/bins')).status).toBe(429);
  });

  it('bin creation: the daily limit refuses the next bin with its own code until the day ends', async () => {
    const { app, clock: c } = build({ binCreatePerDay: 3 });
    for (let i = 0; i < 3; i += 1) expect((await request(app).post('/api/bins')).status).toBe(201);
    const res = await request(app).post('/api/bins');
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('BIN_CREATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBe(24 * 60 * 60);
    expect(await Bin.countDocuments()).toBe(3);
    // Other API calls are not affected by the bin-creation limit.
    const slug = (await Bin.findOne()).slug;
    expect((await request(app).get(`/api/bins/${slug}`)).status).toBe(200);
    c.advance(24 * 60 * 60 * 1000);
    expect((await request(app).post('/api/bins')).status).toBe(201);
  });
});

describe('BLOCKED_IPS', () => {
  // Supertest connects over loopback; Node may report it as IPv4 or IPv4-mapped IPv6.
  const blocked = ['127.0.0.1', '::1'];

  it('refuses the API and the catcher with 403, and stores nothing', async () => {
    const { slug } = await createTestBin();
    const app = createApp({ blockedIps: blocked });
    const api = await request(app).get(`/api/bins/${slug}`);
    expect(api.status).toBe(403);
    expect(api.body.error.code).toBe('BLOCKED_IP');
    expect((await request(app).post(`/hook/${slug}`).send({ a: 1 })).status).toBe(403);
    expect((await request(app).post('/api/bins')).status).toBe(403);
    expect(await CapturedRequest.countDocuments({ binSlug: slug })).toBe(0);
  });

  it('other addresses pass', async () => {
    const app = createApp({ blockedIps: ['203.0.113.9'] });
    expect((await request(app).get('/api/health')).status).toBe(200);
  });
});

describe('DELETE /api/bins/:slug', () => {
  it('removes the bin, its requests and its jobs, then the catcher answers 404', async () => {
    const { slug, manageToken } = await createTestBin();
    const other = await createTestBin();
    await captureMany(slug, 3);
    await captureMany(other.slug, 1);
    const requestId = (await CapturedRequest.findOne({ binSlug: slug }))._id;
    await Job.create({
      binSlug: slug,
      requestId,
      ruleId: 'r1',
      actionIndex: 0,
      action: { type: 'forward', targetUrl: 'https://example.com/' },
    });

    const res = await request(envApp)
      .delete(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: { requests: 3, jobs: 1 } });
    expect(await Bin.exists({ slug })).toBeNull();
    expect(await CapturedRequest.countDocuments({ binSlug: slug })).toBe(0);
    expect(await Job.countDocuments({ binSlug: slug })).toBe(0);
    // The other bin is untouched.
    expect(await CapturedRequest.countDocuments({ binSlug: other.slug })).toBe(1);

    expect((await request(envApp).post(`/hook/${slug}`)).status).toBe(404);
    expect((await request(envApp).get(`/api/bins/${slug}`)).status).toBe(404);
    // Deleting twice: the token check finds no bin.
    const again = await request(envApp)
      .delete(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken);
    expect(again.status).toBe(404);
  });

  it('tells open live streams and closes them', async () => {
    const { slug, manageToken } = await createTestBin();
    const sink = { write: jest.fn(), end: jest.fn() };
    const stream = openStream(slug, sink, { heartbeatMs: 60_000 });
    await stream.ready;

    await request(envApp).delete(`/api/bins/${slug}`).set('X-Manage-Token', manageToken);
    const text = sink.write.mock.calls.map(([t]) => t).join('');
    expect(text).toContain('event: bin-deleted');
    expect(sink.end).toHaveBeenCalledTimes(1);
  });

  it('works on an expired bin so its owner can clean up early', async () => {
    const { slug, manageToken } = await createTestBin();
    await Bin.updateOne({ slug }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await request(envApp)
      .delete(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken);
    expect(res.status).toBe(200);
  });

  it('a running job for a deleted bin finishes without recreating anything', async () => {
    const { slug, manageToken } = await createTestBin();
    const job = await Job.create({
      binSlug: slug,
      requestId: new mongoose.Types.ObjectId(),
      ruleId: 'r1',
      actionIndex: 0,
      action: { type: 'forward', targetUrl: 'https://example.com/' },
      status: 'running',
      lockedAt: new Date(),
    });
    await request(envApp).delete(`/api/bins/${slug}`).set('X-Manage-Token', manageToken);
    expect(await Job.findById(job._id)).toBeNull();
  });
});
