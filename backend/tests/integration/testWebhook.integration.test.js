import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

const send = (slug, body) => request(app).post(`/api/bins/${slug}/test-webhook`).send(body);

describe('POST /api/bins/:slug/test-webhook', () => {
  it.each([
    ['stripe', 'stripe-signature', 'payment_intent.succeeded'],
    ['github', 'x-hub-signature-256', undefined],
    ['razorpay', 'x-razorpay-signature', 'payment.captured'],
  ])('captures the %s preset like a real webhook', async (preset, sigHeader, eventType) => {
    const { slug } = await createTestBin();
    const res = await send(slug, { preset });

    expect(res.status).toBe(201);
    const r = res.body.request;
    expect(r).toMatchObject({ binSlug: slug, seq: 1, method: 'POST', isBinary: false });
    expect(r.path).toBe(`/${preset}`);
    expect(r.fullUrl).toBe(`/hook/${slug}/${preset}`);
    expect(r.headers[sigHeader]).toBeTruthy();
    expect(r.contentType).toBe('application/json');
    expect(r.parsedBody).toEqual(JSON.parse(r.rawBody));
    if (eventType) expect(r.parsedBody.type ?? r.parsedBody.event).toBe(eventType);
    expect(await CapturedRequest.countDocuments({ binSlug: slug })).toBe(1);
  });

  it('defaults to stripe and keeps seq increasing', async () => {
    const { slug } = await createTestBin();
    const first = await send(slug);
    const second = await send(slug, {});
    expect(first.status).toBe(201);
    expect(first.body.request.path).toBe('/stripe');
    expect(second.body.request.seq).toBe(2);
  });

  it('shows up in the request list', async () => {
    const { slug } = await createTestBin();
    await send(slug, { preset: 'github' });
    const list = await request(app).get(`/api/bins/${slug}/requests`);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].headers['x-github-event']).toBe('push');
  });

  it('rejects an unknown preset or extra fields with 400', async () => {
    const { slug } = await createTestBin();
    expect((await send(slug, { preset: 'paypal' })).status).toBe(400);
    expect((await send(slug, { preset: 'stripe', url: 'http://x' })).status).toBe(400);
    expect(await CapturedRequest.countDocuments({ binSlug: slug })).toBe(0);
  });

  it('returns 404 for an unknown bin', async () => {
    const res = await send('no-such-bin', { preset: 'stripe' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('BIN_NOT_FOUND');
  });
});
