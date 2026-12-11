import request from 'supertest';
import { describe, it, expect } from '@jest/globals';
import { app } from '../../src/app.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { useTestDB } from '../helpers/testApp.js';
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
    expect(res.body).toEqual({ items: [], nextCursor: null });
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
