import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { Bin } from '../../src/models/Bin.js';
import { hashManageToken } from '../../src/lib/manageToken.js';
import { useTestDB } from '../helpers/testApp.js';

useTestDB();

describe('POST /api/bins', () => {
  it('creates a bin with a random slug and returns the manage token once', async () => {
    const res = await request(app).post('/api/bins').send({ name: 'Stripe test' });
    expect(res.status).toBe(201);
    expect(res.body.manageToken).toMatch(/^[0-9a-f]{64}$/);
    expect(res.body.bin).toMatchObject({ name: 'Stripe test', requestCount: 0 });
    expect(res.body.bin.slug).toMatch(/^[0-9a-f]{8}$/);
    expect(res.body.bin.hookUrl).toMatch(new RegExp(`/hook/${res.body.bin.slug}$`));
    expect(res.body.bin).not.toHaveProperty('manageTokenHash');

    const stored = await Bin.findOne({ slug: res.body.bin.slug }).select('+manageTokenHash');
    expect(stored.manageTokenHash).toBe(hashManageToken(res.body.manageToken));
  });

  it('accepts an empty body', async () => {
    const res = await request(app).post('/api/bins');
    expect(res.status).toBe(201);
  });

  it('rejects unknown fields and over-long names', async () => {
    expect((await request(app).post('/api/bins').send({ nmae: 'x' })).status).toBe(400);
    const long = await request(app)
      .post('/api/bins')
      .send({ name: 'x'.repeat(101) });
    expect(long.status).toBe(400);
    expect(long.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/bins/:slug', () => {
  it('returns the public config without secrets', async () => {
    const created = await request(app).post('/api/bins').send({});
    const res = await request(app).get(`/api/bins/${created.body.bin.slug}`);
    expect(res.status).toBe(200);
    expect(res.body.bin.slug).toBe(created.body.bin.slug);
    expect(res.body.bin).not.toHaveProperty('manageTokenHash');
    expect(res.body.bin.signature).not.toHaveProperty('secret');
    expect(res.body.bin.signature.hasSecret).toBe(false);
  });

  it('returns 404 for an unknown bin', async () => {
    const res = await request(app).get('/api/bins/deadbeef');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('BIN_NOT_FOUND');
  });

  it('returns 404 for an expired bin the TTL sweep has not removed yet', async () => {
    await Bin.create({
      slug: 'oldbin01',
      manageTokenHash: 'x',
      expiresAt: new Date(Date.now() - 1000),
    });
    expect((await request(app).get('/api/bins/oldbin01')).status).toBe(404);
  });
});
