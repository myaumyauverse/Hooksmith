import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

const capture = async (slug) => {
  await request(app)
    .post(`/hook/${slug}/orders?x=1`)
    .set('content-type', 'application/json')
    .set('x-note', "it's $HOME")
    .send('{"id":1}');
  const list = await request(app).get(`/api/bins/${slug}/requests`);
  return list.body.items[0];
};

describe('GET /api/requests/:id/curl', () => {
  it('returns a curl command for the request, pointed at the public hook URL', async () => {
    const { slug } = await createTestBin();
    const item = await capture(slug);

    const res = await request(app).get(`/api/requests/${item.id}/curl?bin=${slug}`);

    expect(res.status).toBe(200);
    expect(res.body.curl).toContain(`'${env.PUBLIC_BASE_URL}/hook/${slug}/orders?x=1'`);
    expect(res.body.curl).toContain(`-H 'x-note: it'\\''s $HOME'`);
    expect(res.body.curl).toContain(`--data-binary '{"id":1}'`);
    expect(res.body.curl).not.toMatch(/-H '(content-length|host):/);
  });

  it('needs no manage token', async () => {
    const { slug } = await createTestBin();
    const item = await capture(slug);
    const res = await request(app).get(`/api/requests/${item.id}/curl?bin=${slug}`);
    expect(res.status).toBe(200);
  });

  it('refuses a request id from another bin with 404 (ids alone can be guessed)', async () => {
    const mine = await createTestBin();
    const theirs = await createTestBin();
    const theirItem = await capture(theirs.slug);

    const res = await request(app).get(`/api/requests/${theirItem.id}/curl?bin=${mine.slug}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('REQUEST_NOT_FOUND');
  });

  it('requires the bin query parameter', async () => {
    const { slug } = await createTestBin();
    const item = await capture(slug);
    const res = await request(app).get(`/api/requests/${item.id}/curl`);
    expect(res.status).toBe(400);
  });

  it('returns 400 for a malformed id and 404 for an unknown bin', async () => {
    const { slug } = await createTestBin();
    expect((await request(app).get(`/api/requests/nope/curl?bin=${slug}`)).status).toBe(400);
    const unknown = await request(app).get(`/api/requests/${'a'.repeat(24)}/curl?bin=no-such-bin`);
    expect(unknown.status).toBe(404);
  });
});
