import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { requestEvents } from '../../src/lib/eventHub.js';
import { pruneBin } from '../../src/services/captureService.js';
import { useTestDB } from '../helpers/testApp.js';
import { captureMany, createTestBin } from '../helpers/factories.js';

useTestDB();

async function setup() {
  const bin = await createTestBin();
  await captureMany(bin.slug, 3);
  const doc = await CapturedRequest.findOne({ binSlug: bin.slug, seq: 2 }).lean();
  return { ...bin, id: String(doc._id), doc };
}

function listen(slug) {
  const events = [];
  const off = requestEvents.subscribe(slug, { deliver: (m) => events.push(m), close() {} });
  return { events, off };
}

describe('PATCH /api/requests/:id', () => {
  it('sets tags (normalised, deduped), note and pin, and tells open streams', async () => {
    const { slug, manageToken, id } = await setup();
    const { events, off } = listen(slug);
    const res = await request(app)
      .patch(`/api/requests/${id}`)
      .set('X-Manage-Token', manageToken)
      .send({ tags: ['Stripe', 'stripe', 'retry-1'], note: 'first failure', pinned: true });
    off();
    expect(res.status).toBe(200);
    expect(res.body.request).toMatchObject({
      id,
      tags: ['stripe', 'retry-1'],
      note: 'first failure',
      pinned: true,
      expiresAt: null,
    });
    expect(events).toEqual([expect.objectContaining({ event: 'updated' })]);
    expect(events[0].data.id).toBe(id);
  });

  it('pinned requests survive pruning; unpinning restores an expiry from receivedAt', async () => {
    const { slug, manageToken, id, doc } = await setup();
    await request(app)
      .patch(`/api/requests/${id}`)
      .set('X-Manage-Token', manageToken)
      .send({ pinned: true });
    await pruneBin(slug, 0);
    const left = await CapturedRequest.find({ binSlug: slug }).lean();
    expect(left.map((r) => r.seq)).toEqual([2]);

    const res = await request(app)
      .patch(`/api/requests/${id}`)
      .set('X-Manage-Token', manageToken)
      .send({ pinned: false });
    const expected = new Date(doc.receivedAt).getTime() + 7 * 24 * 3600 * 1000;
    expect(new Date(res.body.request.expiresAt).getTime()).toBe(expected);
  });

  it('can be searched by note and filtered by tag and pinned', async () => {
    const { slug, manageToken, id } = await setup();
    await request(app)
      .patch(`/api/requests/${id}`)
      .set('X-Manage-Token', manageToken)
      .send({ note: 'Customer ACME', tags: ['vip'], pinned: true });
    const base = `/api/bins/${slug}/requests`;
    const seqs = async (qs) =>
      (await request(app).get(`${base}?${qs}`)).body.items.map((r) => r.seq);
    expect(await seqs('q=acme')).toEqual([2]);
    expect(await seqs('tag=vip')).toEqual([2]);
    expect(await seqs('pinned=true')).toEqual([2]);
    expect(await seqs('pinned=false')).toEqual([3, 1]);
  });

  it('validates input', async () => {
    const { manageToken, id } = await setup();
    const send = (body) =>
      request(app).patch(`/api/requests/${id}`).set('X-Manage-Token', manageToken).send(body);
    for (const body of [
      {},
      { tags: ['has space'] },
      { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) },
      { note: 'x'.repeat(1001) },
      { pinned: 'yes' },
      { rawBody: 'tampered' },
    ]) {
      const res = await send(body);
      expect([JSON.stringify(body).slice(0, 40), res.status]).toEqual([
        JSON.stringify(body).slice(0, 40),
        400,
      ]);
    }
  });

  it('requires the manage token of the request’s own bin', async () => {
    const { id } = await setup();
    const other = await createTestBin();
    expect((await request(app).patch(`/api/requests/${id}`).send({ pinned: true })).status).toBe(
      401,
    );
    const res = await request(app)
      .patch(`/api/requests/${id}`)
      .set('X-Manage-Token', other.manageToken)
      .send({ pinned: true });
    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/requests/:id', () => {
  it('deletes one request and tells open streams', async () => {
    const { slug, manageToken, id } = await setup();
    const { events, off } = listen(slug);
    const res = await request(app).delete(`/api/requests/${id}`).set('X-Manage-Token', manageToken);
    off();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 1, id });
    const left = await CapturedRequest.find({ binSlug: slug }).sort({ seq: 1 }).lean();
    expect(left.map((r) => r.seq)).toEqual([1, 3]);
    expect(events).toEqual([expect.objectContaining({ event: 'deleted', data: { id } })]);
  });

  it('requires the manage token and returns 404 for a missing request', async () => {
    const { manageToken, id } = await setup();
    expect((await request(app).delete(`/api/requests/${id}`)).status).toBe(401);
    await request(app).delete(`/api/requests/${id}`).set('X-Manage-Token', manageToken);
    const again = await request(app)
      .delete(`/api/requests/${id}`)
      .set('X-Manage-Token', manageToken);
    expect(again.status).toBe(404);
  });
});
