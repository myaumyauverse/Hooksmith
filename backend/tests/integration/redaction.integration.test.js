import { createHmac } from 'node:crypto';
import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { requestEvents } from '../../src/lib/eventHub.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

const SECRET_TOKEN = 'Bearer sk_live_SUPERSECRET';
const CARD = '4242424242424242';

async function redactingBin(extra = {}) {
  const bin = await createTestBin();
  const res = await request(app)
    .patch(`/api/bins/${bin.slug}`)
    .set('X-Manage-Token', bin.manageToken)
    .send({
      redaction: {
        headers: ['Authorization', 'x-api-key'],
        bodyPaths: ['card.number', 'items.*.cvc'],
      },
      ...extra,
    });
  expect(res.status).toBe(200);
  return bin;
}

const leaks = (text) =>
  text.includes('SUPERSECRET') || text.includes(CARD) || text.includes('CVC_7Q3X');

describe('ingest-time redaction', () => {
  it('saves the settings, deduped and lowercased', async () => {
    const { slug } = await redactingBin();
    const res = await request(app).get(`/api/bins/${slug}`);
    expect(res.body.bin.redaction).toEqual({
      headers: ['authorization', 'x-api-key'],
      bodyPaths: ['card.number', 'items.*.cvc'],
    });
  });

  it('never lets a secret reach the database, the live stream, export, curl or diff', async () => {
    const { slug } = await redactingBin();
    const events = [];
    const off = requestEvents.subscribe(slug, { deliver: (m) => events.push(m), close() {} });
    const body = { card: { number: CARD, brand: 'visa' }, items: [{ cvc: 'CVC_7Q3X', sku: 'a' }] };
    await request(app).post(`/hook/${slug}`).set('Authorization', SECRET_TOKEN).send(body);
    await request(app).post(`/hook/${slug}`).set('x-api-key', 'SUPERSECRET2').send({ ok: 1 });
    off();

    const docs = await CapturedRequest.find({ binSlug: slug }).sort({ seq: 1 }).lean();
    expect(leaks(JSON.stringify(docs))).toBe(false);
    expect(docs[0].headers.authorization).toBe('[REDACTED]');
    expect(docs[0].parsedBody).toEqual({
      card: { number: '[REDACTED]', brand: 'visa' },
      items: [{ cvc: '[REDACTED]', sku: 'a' }],
    });
    expect(docs[0].redacted).toBe(true);
    expect(docs[0].sizeBytes).toBe(Buffer.byteLength(JSON.stringify(body)));

    expect(events.filter((e) => e.event === 'request')).toHaveLength(2);
    expect(leaks(JSON.stringify(events))).toBe(false);

    for (const format of ['json', 'csv', 'har']) {
      const res = await request(app).get(`/api/bins/${slug}/export?format=${format}`).buffer(true);
      expect([format, leaks(res.text ?? String(res.body))]).toEqual([format, false]);
    }
    const id = String(docs[0]._id);
    const curl = await request(app).get(`/api/requests/${id}/curl?bin=${slug}`);
    expect(curl.body.curl).toContain('[REDACTED]');
    expect(leaks(curl.body.curl)).toBe(false);
    const diff = await request(app).get(
      `/api/requests/diff?bin=${slug}&a=${id}&b=${String(docs[1]._id)}`,
    );
    expect(leaks(JSON.stringify(diff.body))).toBe(false);
    const list = await request(app).get(`/api/bins/${slug}/requests`);
    expect(leaks(JSON.stringify(list.body))).toBe(false);
  });

  it('checks the signature on the original bytes, before redaction', async () => {
    const secret = 'whsec_test';
    const { slug } = await redactingBin({
      signature: { enabled: true, secret, scheme: 'github' },
    });
    const raw = JSON.stringify({ card: { number: CARD } });
    const sig = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
    await request(app)
      .post(`/hook/${slug}`)
      .set('content-type', 'application/json')
      .set('x-hub-signature-256', sig)
      .send(raw);
    const doc = await CapturedRequest.findOne({ binSlug: slug }).lean();
    expect(doc.signature).toMatchObject({ checked: true, valid: true });
    expect(doc.rawBody).not.toContain(CARD);
  });

  it('applies to new requests only, and clears with empty lists', async () => {
    const { slug, manageToken } = await createTestBin();
    await request(app).post(`/hook/${slug}`).set('Authorization', SECRET_TOKEN).send({});
    await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ redaction: { headers: ['authorization'] } });
    await request(app).post(`/hook/${slug}`).set('Authorization', SECRET_TOKEN).send({});
    await request(app)
      .patch(`/api/bins/${slug}`)
      .set('X-Manage-Token', manageToken)
      .send({ redaction: { headers: [] } });
    await request(app).post(`/hook/${slug}`).set('Authorization', SECRET_TOKEN).send({});
    const docs = await CapturedRequest.find({ binSlug: slug }).sort({ seq: 1 }).lean();
    expect(docs.map((d) => d.headers.authorization)).toEqual([
      SECRET_TOKEN,
      '[REDACTED]',
      SECRET_TOKEN,
    ]);
  });

  it('rejects unsafe paths and header names', async () => {
    const { slug, manageToken } = await createTestBin();
    for (const redaction of [
      { bodyPaths: ['a.__proto__.b'] },
      { bodyPaths: ['constructor'] },
      { bodyPaths: ['a[0]'] },
      { bodyPaths: ['(a+)+'] },
      { headers: ['bad header'] },
      { headers: Array.from({ length: 21 }, (_, i) => `h${i}`) },
    ]) {
      const res = await request(app)
        .patch(`/api/bins/${slug}`)
        .set('X-Manage-Token', manageToken)
        .send({ redaction });
      expect([redaction, res.status]).toEqual([redaction, 400]);
    }
  });
});
