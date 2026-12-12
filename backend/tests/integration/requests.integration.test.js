import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { useTestDB } from '../helpers/testApp.js';
import { Bin } from '../../src/models/Bin.js';
import { captureRequest } from '../../src/services/captureService.js';
import { createTestBin, captureMany } from '../helpers/factories.js';

useTestDB();

describe('GET /api/bins/:slug/requests', () => {
  it('lists requests newest first with an id instead of _id', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 3);
    const res = await request(app).get(`/api/bins/${slug}/requests`);
    expect(res.status).toBe(200);
    expect(res.body.items.map((r) => r.seq)).toEqual([3, 2, 1]);
    expect(res.body.items[0].parsedBody).toEqual({ n: 3 });
    expect(res.body.items[0]).toHaveProperty('id');
    expect(res.body.items[0]).not.toHaveProperty('_id');
    expect(res.body.nextCursor).toBeNull();
  });

  it('pages with the cursor without gaps or duplicates', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 5);
    const first = await request(app).get(`/api/bins/${slug}/requests?limit=2`);
    expect(first.body.items.map((r) => r.seq)).toEqual([5, 4]);
    expect(first.body.nextCursor).toBe(4);

    // A new webhook arriving mid-paging must not shift the next page.
    await captureMany(slug, 1);
    const second = await request(app).get(`/api/bins/${slug}/requests?limit=2&cursor=4`);
    expect(second.body.items.map((r) => r.seq)).toEqual([3, 2]);
    const third = await request(app).get(
      `/api/bins/${slug}/requests?limit=2&cursor=${second.body.nextCursor}`,
    );
    expect(third.body.items.map((r) => r.seq)).toEqual([1]);
    expect(third.body.nextCursor).toBeNull();
  });

  it('returns an empty list for a bin with no requests', async () => {
    const { slug } = await createTestBin();
    const res = await request(app).get(`/api/bins/${slug}/requests`);
    expect(res.body).toEqual({ items: [], nextCursor: null, total: 0 });
  });

  it.each(['limit=0', 'limit=101', 'limit=abc', 'cursor=-1'])('rejects %s with 400', async (q) => {
    const { slug } = await createTestBin();
    expect((await request(app).get(`/api/bins/${slug}/requests?${q}`)).status).toBe(400);
  });

  it('returns 404 for an unknown bin', async () => {
    expect((await request(app).get('/api/bins/nope0000/requests')).status).toBe(404);
  });
});

describe('DELETE /api/bins/:slug/requests', () => {
  it('requires the manage token', async () => {
    const { slug } = await createTestBin();
    const res = await request(app).delete(`/api/bins/${slug}/requests`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('MANAGE_TOKEN_REQUIRED');
  });

  it('rejects a wrong token, including another bin’s token', async () => {
    const { slug } = await createTestBin();
    const other = await createTestBin();
    await captureMany(slug, 1);
    for (const token of ['wrong', other.manageToken]) {
      const res = await request(app)
        .delete(`/api/bins/${slug}/requests`)
        .set('X-Manage-Token', token);
      expect(res.status).toBe(403);
    }
    expect(await CapturedRequest.countDocuments({ binSlug: slug })).toBe(1);
  });

  it('clears only this bin’s requests and keeps seq increasing', async () => {
    const { slug, manageToken } = await createTestBin();
    const other = await createTestBin();
    await captureMany(slug, 3);
    await captureMany(other.slug, 2);

    const res = await request(app)
      .delete(`/api/bins/${slug}/requests`)
      .set('X-Manage-Token', manageToken);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 3 });
    expect(await CapturedRequest.countDocuments({ binSlug: other.slug })).toBe(2);

    await captureMany(slug, 1);
    const list = await request(app).get(`/api/bins/${slug}/requests`);
    expect(list.body.items.map((r) => r.seq)).toEqual([4]);
  });

  it('returns 404 for an unknown bin', async () => {
    const res = await request(app).delete('/api/bins/nope0000/requests').set('X-Manage-Token', 'x');
    expect(res.status).toBe(404);
  });
});

async function captureVaried(slug) {
  const bin = await Bin.findOne({ slug });
  const hit = (method, path, body, status) =>
    captureRequest(bin, {
      method,
      path,
      fullUrl: `/hook/${slug}${path}`,
      query: {},
      headers: { 'content-type': 'application/json' },
      body: Buffer.from(body),
    }).then((doc) => CapturedRequest.updateOne({ _id: doc._id }, { responseStatus: status }));
  await hit('POST', '/orders', '{"event":"payment.failed","id":"ch_1"}', 500); // seq 1
  await hit('GET', '/health', '', 200); // seq 2
  await hit('POST', '/orders', '{"event":"payment.ok","id":"ch_2"}', 201); // seq 3
  await hit('DELETE', '/orders/9', '', 404); // seq 4
}

describe('GET /api/bins/:slug/requests with filters', () => {
  const seqs = (res) => res.body.items.map((r) => r.seq);

  it('filters by method (one or several) and status (exact or class)', async () => {
    const { slug } = await createTestBin();
    await captureVaried(slug);
    const base = `/api/bins/${slug}/requests`;
    expect(seqs(await request(app).get(`${base}?method=post`))).toEqual([3, 1]);
    expect(seqs(await request(app).get(`${base}?method=GET,DELETE`))).toEqual([4, 2]);
    expect(seqs(await request(app).get(`${base}?status=500`))).toEqual([1]);
    expect(seqs(await request(app).get(`${base}?status=4xx`))).toEqual([4]);
    expect(seqs(await request(app).get(`${base}?method=POST&status=2xx`))).toEqual([3]);
  });

  it('searches path and body as a literal, case-insensitively', async () => {
    const { slug } = await createTestBin();
    await captureVaried(slug);
    const base = `/api/bins/${slug}/requests`;
    expect(seqs(await request(app).get(`${base}?q=PAYMENT.FAILED`))).toEqual([1]);
    expect(seqs(await request(app).get(`${base}?q=orders/9`))).toEqual([4]);
    // Regex syntax is not interpreted: ".*" matches only the literal text ".*".
    expect(seqs(await request(app).get(`${base}?q=.*`))).toEqual([]);
    expect(seqs(await request(app).get(`${base}?q=(a%2B)%2B$`))).toEqual([]);
  });

  it('sorts oldest first and pages forward with the cursor', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 5);
    const base = `/api/bins/${slug}/requests?sort=asc&limit=2`;
    const first = await request(app).get(base);
    expect(seqs(first)).toEqual([1, 2]);
    const second = await request(app).get(`${base}&cursor=${first.body.nextCursor}`);
    expect(seqs(second)).toEqual([3, 4]);
  });

  it('filters by time range', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 3);
    await CapturedRequest.updateOne(
      { binSlug: slug, seq: 1 },
      { receivedAt: new Date('2026-01-01') },
    );
    const res = await request(app).get(`/api/bins/${slug}/requests?since=2026-06-01T00:00:00Z`);
    expect(seqs(res)).toEqual([3, 2]);
    const old = await request(app).get(`/api/bins/${slug}/requests?until=2026-01-02`);
    expect(seqs(old)).toEqual([1]);
  });

  it('rejects bad filter values with field errors', async () => {
    const { slug } = await createTestBin();
    const base = `/api/bins/${slug}/requests`;
    for (const qs of [
      'status=99',
      'status=6xx',
      'method=G$T',
      'since=yesterday',
      'sort=up',
      `q=${'x'.repeat(101)}`,
    ]) {
      const res = await request(app).get(`${base}?${qs}`);
      expect([qs, res.status]).toEqual([qs, 400]);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });
});

describe('GET /api/bins/:slug/requests total', () => {
  it('returns the total on the first page only, for the list and for a search', async () => {
    const { slug } = await createTestBin();
    await captureMany(slug, 5);
    const first = await request(app).get(`/api/bins/${slug}/requests?limit=2`);
    expect(first.body.total).toBe(5);
    const next = await request(app).get(`/api/bins/${slug}/requests?limit=2&cursor=4`);
    expect(next.body).not.toHaveProperty('total');
    const search = await request(app).get(`/api/bins/${slug}/requests?q=%22n%22:3`);
    expect(search.body.total).toBe(1);
  });
});
