import request from 'supertest';
import { describe, it, expect, jest } from '@jest/globals';
import { app } from '../../src/app.js';
import { Bin } from '../../src/models/Bin.js';
import { CapturedRequest } from '../../src/models/CapturedRequest.js';
import { startCleanup, sweepOrphans } from '../../src/services/cleanupService.js';
import { useTestDB } from '../helpers/testApp.js';
import { captureMany, createTestBin } from '../helpers/factories.js';

useTestDB();

const HOUR = 3600 * 1000;
const patch = (slug, token, body) =>
  request(app).patch(`/api/bins/${slug}`).set('X-Manage-Token', token).send(body);
const near = (date, expectedMs) =>
  expect(Math.abs(new Date(date).getTime() - expectedMs)).toBeLessThan(5000);

describe('retention settings', () => {
  it('saves maxRequests and expiry, and restarts the bin expiry from now', async () => {
    const { slug, manageToken } = await createTestBin();
    const res = await patch(slug, manageToken, { retention: { maxRequests: 200, expiry: '1h' } });
    expect(res.status).toBe(200);
    expect(res.body.bin.retention).toEqual({ maxRequests: 200, expiry: '1h' });
    near(res.body.bin.expiresAt, Date.now() + HOUR);
  });

  it("'never' removes every expiry date, except it keeps pinned requests as they are", async () => {
    const { slug, manageToken } = await createTestBin();
    await captureMany(slug, 3);
    const res = await patch(slug, manageToken, { retention: { expiry: 'never' } });
    expect(res.body.bin.expiresAt).toBeNull();
    const docs = await CapturedRequest.find({ binSlug: slug }).lean();
    expect(docs.every((d) => d.expiresAt === null)).toBe(true);
    // The bin is still served (no expiry means active).
    expect((await request(app).get(`/api/bins/${slug}`)).status).toBe(200);
  });

  it('recomputes the expiry of unpinned requests from when they were received', async () => {
    const { slug, manageToken } = await createTestBin();
    await captureMany(slug, 2);
    const received = new Date(Date.now() - 10 * HOUR);
    await CapturedRequest.updateOne({ binSlug: slug, seq: 1 }, { receivedAt: received });
    await CapturedRequest.updateOne({ binSlug: slug, seq: 2 }, { pinned: true, expiresAt: null });
    await patch(slug, manageToken, { retention: { expiry: '1d' } });
    const [one, two] = await CapturedRequest.find({ binSlug: slug }).sort({ seq: 1 }).lean();
    expect(one.expiresAt.getTime()).toBe(received.getTime() + 24 * HOUR);
    expect(two.expiresAt).toBeNull();
  });

  it('a lower cap prunes the oldest unpinned requests at once, keeping pinned ones', async () => {
    const { slug, manageToken } = await createTestBin();
    await captureMany(slug, 15);
    await CapturedRequest.updateOne({ binSlug: slug, seq: 1 }, { pinned: true, expiresAt: null });
    await patch(slug, manageToken, { retention: { maxRequests: 10 } });
    const seqs = (await CapturedRequest.find({ binSlug: slug }).sort({ seq: 1 }).lean()).map(
      (d) => d.seq,
    );
    expect(seqs).toEqual([1, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  });

  it('captures get the bin expiry and slide the bin expiry forward', async () => {
    const { slug, manageToken } = await createTestBin();
    await patch(slug, manageToken, { retention: { expiry: '1h' } });
    await Bin.updateOne({ slug }, { expiresAt: new Date(Date.now() + 60 * 1000) });
    await request(app).post(`/hook/${slug}`).send({ a: 1 });
    const bin = await Bin.findOne({ slug }).lean();
    near(bin.expiresAt, Date.now() + HOUR);
    const doc = await CapturedRequest.findOne({ binSlug: slug }).lean();
    near(doc.expiresAt, Date.now() + HOUR);
  });

  it('a never-expiring bin stores never-expiring requests', async () => {
    const { slug, manageToken } = await createTestBin();
    await patch(slug, manageToken, { retention: { expiry: 'never' } });
    await request(app).post(`/hook/${slug}`).send({ a: 1 });
    expect((await CapturedRequest.findOne({ binSlug: slug }).lean()).expiresAt).toBeNull();
    expect((await Bin.findOne({ slug }).lean()).expiresAt).toBeNull();
  });

  it('validates retention input', async () => {
    const { slug, manageToken } = await createTestBin();
    for (const retention of [
      { maxRequests: 9 },
      { maxRequests: 5001 },
      { maxRequests: 10.5 },
      { expiry: '2d' },
      { keep: true },
    ]) {
      const res = await patch(slug, manageToken, { retention });
      expect([retention, res.status]).toEqual([retention, 400]);
    }
    expect((await patch(slug, manageToken, { retention: {} })).status).toBe(400);
  });
});

describe('cleanup sweep', () => {
  it('deletes requests whose bin is gone and keeps the rest', async () => {
    const keep = await createTestBin();
    const gone = await createTestBin();
    await captureMany(keep.slug, 2);
    await captureMany(gone.slug, 3);
    await CapturedRequest.updateMany({ binSlug: gone.slug }, { expiresAt: null });
    await Bin.deleteOne({ slug: gone.slug });
    expect(await sweepOrphans()).toEqual({ orphanBins: 1, deleted: 3 });
    expect(await CapturedRequest.countDocuments({ binSlug: keep.slug })).toBe(2);
    expect(await sweepOrphans()).toEqual({ orphanBins: 0, deleted: 0 });
  });

  it('runs on a timer, never overlaps a slow sweep, survives a failure and stops', async () => {
    jest.useFakeTimers();
    let calls = 0;
    let release;
    const sweep = jest.fn(async () => {
      calls += 1;
      if (calls === 1) await new Promise((r) => (release = r));
      if (calls === 2) throw new Error('db down');
      return { deleted: 0 };
    });
    const stop = startCleanup({ intervalMs: 1000, sweep });
    await jest.advanceTimersByTimeAsync(3000); // first sweep still running: no overlap
    expect(sweep).toHaveBeenCalledTimes(1);
    release({ deleted: 0 });
    await jest.advanceTimersByTimeAsync(1000); // second sweep fails, logged
    await jest.advanceTimersByTimeAsync(1000); // third runs anyway
    expect(sweep).toHaveBeenCalledTimes(3);
    stop();
    stop();
    await jest.advanceTimersByTimeAsync(5000);
    expect(sweep).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });
});
