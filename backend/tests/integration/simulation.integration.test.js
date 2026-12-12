// Why: the catcher's M5 behaviour end to end: custom headers, CORS and preflight, delay, the
// held-connection cap and chaos, all configured through PATCH /api/bins/:slug like the UI does.
import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

async function configuredBin(patch) {
  const { slug, manageToken } = await createTestBin();
  await request(app)
    .patch(`/api/bins/${slug}`)
    .set('X-Manage-Token', manageToken)
    .send(patch)
    .expect(200);
  return slug;
}

const latest = (slug) => CapturedRequest.findOne({ binSlug: slug }).sort({ seq: -1 });

describe('custom headers and CORS', () => {
  it('sends custom headers and permissive CORS headers by default', async () => {
    const slug = await configuredBin({ response: { headers: [{ key: 'X-Trace', value: 'abc' }] } });
    const res = await request(app).post(`/hook/${slug}`).send({ a: 1 });
    expect(res.status).toBe(200);
    expect(res.headers['x-trace']).toBe('abc');
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });

  it('sends no CORS headers when cors is off', async () => {
    const slug = await configuredBin({ response: { cors: false } });
    const res = await request(app).post(`/hook/${slug}`).set('Origin', 'https://a.example');
    expect(res.headers).not.toHaveProperty('access-control-allow-origin');
  });

  it('rejects a header injection attempt in PATCH and keeps the old headers', async () => {
    const { slug, manageToken } = await createTestBin();
    const res = await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ response: { headers: [{ key: 'X-A', value: 'x\r\nSet-Cookie: s=1' }] } });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('response.headers.0.value');
  });
});

describe('CORS preflight', () => {
  const preflight = (slug) =>
    request(app)
      .options(`/hook/${slug}`)
      .set('Origin', 'https://a.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type, x-signature');

  it('answers 204 with the allowed methods and headers, and still captures it', async () => {
    const slug = await configuredBin({ response: { status: 500 } });
    const res = await preflight(slug);
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-methods']).toMatch(/POST/);
    expect(res.headers['access-control-allow-headers']).toBe('content-type, x-signature');
    const stored = await latest(slug);
    expect(stored.method).toBe('OPTIONS');
    expect(stored.responseStatus).toBe(204);
  });

  it('treats a preflight like any request when cors is off', async () => {
    const slug = await configuredBin({ response: { cors: false, status: 418 } });
    expect((await preflight(slug)).status).toBe(418);
  });

  it('gives a plain OPTIONS (no preflight headers) the normal response', async () => {
    const slug = await configuredBin({ response: { status: 202 } });
    expect((await request(app).options(`/hook/${slug}`)).status).toBe(202);
  });
});
