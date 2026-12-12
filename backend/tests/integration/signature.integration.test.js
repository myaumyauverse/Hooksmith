import crypto from 'node:crypto';
import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { DEMO_SIGNING_SECRET } from '../../src/lib/samplePayloads.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

const patchSignature = (slug, token, signature) =>
  request(app).patch(`/api/bins/${slug}`).set('X-Manage-Token', token).send({ signature });

const newest = async (slug) =>
  (await request(app).get(`/api/bins/${slug}/requests?limit=1`)).body.items[0];

const githubSig = (body, secret) =>
  `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;

describe('signature settings (PATCH /api/bins/:slug)', () => {
  it('saves the settings and never returns the secret', async () => {
    const { slug, manageToken } = await createTestBin();
    const res = await patchSignature(slug, manageToken, {
      enabled: true,
      secret: 'shh',
      scheme: 'generic',
      header: 'X-Signature',
    });

    expect(res.status).toBe(200);
    expect(res.body.bin.signature).toMatchObject({
      enabled: true,
      scheme: 'generic',
      header: 'x-signature',
      hasSecret: true,
    });
    expect(JSON.stringify(res.body)).not.toContain('shh');
    const got = await request(app).get(`/api/bins/${slug}`);
    expect(JSON.stringify(got.body)).not.toContain('shh');
  });

  it('keeps the secret when other fields change, and clears it with an empty string', async () => {
    const { slug, manageToken } = await createTestBin();
    await patchSignature(slug, manageToken, { secret: 'shh' });
    const kept = await patchSignature(slug, manageToken, { enabled: true });
    expect(kept.body.bin.signature.hasSecret).toBe(true);
    const cleared = await patchSignature(slug, manageToken, { secret: '' });
    expect(cleared.body.bin.signature.hasSecret).toBe(false);
  });

  it.each([
    [{ scheme: 'md5' }],
    [{ algo: 'md5' }],
    [{ header: 'bad header\r\n' }],
    [{ prefix: 'a\nb' }],
    [{ secret: 'x'.repeat(257) }],
    [{ unknown: true }],
  ])('rejects invalid settings %j with 400', async (signature) => {
    const { slug, manageToken } = await createTestBin();
    expect((await patchSignature(slug, manageToken, signature)).status).toBe(400);
  });

  it('requires the manage token', async () => {
    const { slug } = await createTestBin();
    const res = await request(app)
      .patch(`/api/bins/${slug}`)
      .send({ signature: { enabled: true } });
    expect(res.status).toBe(401);
  });
});

describe('signature check at capture', () => {
  it.each(['stripe', 'github', 'razorpay'])(
    'marks a %s test webhook valid with the demo secret (scheme auto)',
    async (preset) => {
      const { slug, manageToken } = await createTestBin();
      await patchSignature(slug, manageToken, { enabled: true, secret: DEMO_SIGNING_SECRET });
      await request(app).post(`/api/bins/${slug}/test-webhook`).send({ preset });

      expect((await newest(slug)).signature).toMatchObject({ checked: true, valid: true });
    },
  );

  it('marks a forged webhook invalid, and the catcher still answers normally', async () => {
    const { slug, manageToken } = await createTestBin();
    await patchSignature(slug, manageToken, { enabled: true, secret: 'real', scheme: 'github' });
    const body = '{"a":1}';

    const res = await request(app)
      .post(`/hook/${slug}`)
      .set('content-type', 'application/json')
      .set('x-hub-signature-256', githubSig(body, 'guess'))
      .send(body);

    expect(res.status).toBe(200);
    expect((await newest(slug)).signature).toEqual({
      checked: true,
      valid: false,
      reason: 'mismatch',
      scheme: 'github',
    });
  });

  it('verifies a body that is not valid UTF-8 using the bytes received', async () => {
    const { slug, manageToken } = await createTestBin();
    await patchSignature(slug, manageToken, { enabled: true, secret: 'real', scheme: 'github' });
    const bytes = Buffer.from([0x7b, 0x22, 0xc3, 0x28, 0x22, 0x7d]);

    await request(app)
      .post(`/hook/${slug}`)
      .set('content-type', 'text/plain')
      .set('x-hub-signature-256', githubSig(bytes, 'real'))
      .send(bytes);

    expect((await newest(slug)).signature.valid).toBe(true);
  });

  it('does not check when signatures are off', async () => {
    const { slug } = await createTestBin();
    await request(app).post(`/api/bins/${slug}/test-webhook`).send({ preset: 'github' });
    expect((await newest(slug)).signature).toMatchObject({ checked: false, valid: null });
  });
});

describe('POST /api/requests/:id/verify-signature', () => {
  const setup = async () => {
    const { slug, manageToken } = await createTestBin();
    await request(app).post(`/api/bins/${slug}/test-webhook`).send({ preset: 'github' });
    return { slug, manageToken, item: await newest(slug) };
  };
  const verifyReq = (id, token, body = {}) => {
    const r = request(app).post(`/api/requests/${id}/verify-signature`);
    return (token ? r.set('X-Manage-Token', token) : r).send(body);
  };

  it('checks with a secret sent in the body and stores nothing', async () => {
    const { manageToken, item } = await setup();

    const res = await verifyReq(item.id, manageToken, { secret: DEMO_SIGNING_SECRET });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ checked: true, valid: true, reason: null, scheme: 'github' });
    const stored = await CapturedRequest.findById(item.id).lean();
    expect(stored.signature.checked).toBe(false);
  });

  it('reports a wrong secret as mismatch', async () => {
    const { manageToken, item } = await setup();
    const res = await verifyReq(item.id, manageToken, { secret: 'wrong' });
    expect(res.body).toMatchObject({ valid: false, reason: 'mismatch' });
  });

  it('falls back to the saved secret, and says no_secret when there is none', async () => {
    const { slug, manageToken, item } = await setup();
    expect((await verifyReq(item.id, manageToken)).body.reason).toBe('no_secret');
    await patchSignature(slug, manageToken, { secret: DEMO_SIGNING_SECRET });
    expect((await verifyReq(item.id, manageToken)).body.valid).toBe(true);
  });

  it('requires the manage token of the bin the request belongs to', async () => {
    const { item } = await setup();
    const other = await createTestBin();
    expect((await verifyReq(item.id, null, { secret: 'x' })).status).toBe(401);
    expect((await verifyReq(item.id, other.manageToken, { secret: 'x' })).status).toBe(403);
  });

  it('rejects unknown fields and an empty secret', async () => {
    const { manageToken, item } = await setup();
    expect((await verifyReq(item.id, manageToken, { secret: '' })).status).toBe(400);
    expect((await verifyReq(item.id, manageToken, { enabled: true })).status).toBe(400);
  });
});

describe('GET /api/requests/diff', () => {
  const send = (slug, body) =>
    request(app).post(`/hook/${slug}`).set('content-type', 'application/json').send(body);

  it('diffs two requests of the same bin', async () => {
    const { slug } = await createTestBin();
    await send(slug, { data: { object: { amount: 999 } }, keep: 1 });
    await request(app)
      .post(`/hook/${slug}`)
      .set('content-type', 'application/json')
      .set('x-extra', 'yes')
      .send({ data: { object: { amount: 1099 } }, keep: 1 });
    const { items } = (await request(app).get(`/api/bins/${slug}/requests`)).body;
    const [b, a] = items;

    const res = await request(app).get(`/api/requests/diff?bin=${slug}&a=${a.id}&b=${b.id}`);

    expect(res.status).toBe(200);
    expect(res.body.changed).toEqual([{ path: 'data.object.amount', from: 999, to: 1099 }]);
    expect(res.body.unchanged).toContainEqual({ path: 'keep', value: 1 });
    expect(res.body.headerDiff.added).toContainEqual({ path: 'x-extra', value: 'yes' });
  });

  it('refuses a request from another bin with 404', async () => {
    const mine = await createTestBin();
    const theirs = await createTestBin();
    await send(mine.slug, { a: 1 });
    await send(theirs.slug, { a: 2 });
    const a = await newest(mine.slug);
    const b = await newest(theirs.slug);

    const res = await request(app).get(`/api/requests/diff?bin=${mine.slug}&a=${a.id}&b=${b.id}`);

    expect(res.status).toBe(404);
  });

  it('requires bin, a and b', async () => {
    const { slug } = await createTestBin();
    expect((await request(app).get(`/api/requests/diff?bin=${slug}`)).status).toBe(400);
    expect((await request(app).get(`/api/requests/diff?a=x&b=y`)).status).toBe(400);
  });
});
