import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

describe('GET /api/bins/:slug/manage', () => {
  it('returns 204 with no body for the right token', async () => {
    const { slug, manageToken } = await createTestBin();
    const res = await request(app)
      .get(`/api/bins/${slug}/manage`)
      .set('X-Manage-Token', manageToken);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('returns 403 INVALID_MANAGE_TOKEN for a wrong token, without echoing it', async () => {
    const { slug } = await createTestBin();
    const wrong = 'f'.repeat(64);
    const res = await request(app).get(`/api/bins/${slug}/manage`).set('X-Manage-Token', wrong);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('INVALID_MANAGE_TOKEN');
    expect(JSON.stringify(res.body)).not.toContain(wrong);
  });

  it('returns 403 for the token of another bin', async () => {
    const a = await createTestBin();
    const b = await createTestBin();
    const res = await request(app)
      .get(`/api/bins/${a.slug}/manage`)
      .set('X-Manage-Token', b.manageToken);
    expect(res.status).toBe(403);
  });

  it('returns 401 MANAGE_TOKEN_REQUIRED without a token', async () => {
    const { slug } = await createTestBin();
    const res = await request(app).get(`/api/bins/${slug}/manage`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('MANAGE_TOKEN_REQUIRED');
  });

  it('returns 404 for an unknown bin', async () => {
    const res = await request(app)
      .get('/api/bins/nope-nope/manage')
      .set('X-Manage-Token', 'a'.repeat(64));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('BIN_NOT_FOUND');
  });
});
