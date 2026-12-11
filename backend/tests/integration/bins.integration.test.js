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

describe('POST /api/bins with a custom alias', () => {
  it('uses the alias as the slug, lowercased', async () => {
    const res = await request(app).post('/api/bins').send({ alias: 'My-Stripe-Test' });
    expect(res.status).toBe(201);
    expect(res.body.bin.slug).toBe('my-stripe-test');
    expect(res.body.bin.hookUrl).toMatch(/\/hook\/my-stripe-test$/);
  });

  it('returns 409 ALIAS_TAKEN when the alias exists', async () => {
    await request(app).post('/api/bins').send({ alias: 'taken-one' });
    const res = await request(app).post('/api/bins').send({ alias: 'TAKEN-one' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALIAS_TAKEN');
  });

  it('returns 409 for one of two simultaneous requests for the same alias', async () => {
    await Bin.init(); // the unique index must exist before the race, or both inserts succeed
    const [a, b] = await Promise.all([
      request(app).post('/api/bins').send({ alias: 'race-me' }),
      request(app).post('/api/bins').send({ alias: 'race-me' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it.each(['api', 'hook', 'ab', 'bad_alias', '-abc'])('rejects %p with 400', async (alias) => {
    const res = await request(app).post('/api/bins').send({ alias });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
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
