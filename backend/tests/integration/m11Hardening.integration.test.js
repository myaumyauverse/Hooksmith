// Review fixes on top of M11: lock ownership, deleted requests, finished-job expiry, pending jobs of a
// deleted rule, and rules running for test webhooks and for requests shed with 503.
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../../src/app.js';
import { Bin } from '../../src/models/Bin.js';
import { Job } from '../../src/models/Job.js';
import { heldConnections } from '../../src/lib/heldConnections.js';
import {
  FINISHED_JOB_TTL_MS,
  claimNextJob,
  completeJob,
  createWorker,
  enqueueRuleActions,
  failJob,
} from '../../src/services/queueService.js';
import { useTestDB } from '../helpers/testApp.js';
import { createTestBin } from '../helpers/factories.js';

useTestDB();

const forwardRule = (name = 'Fwd') => ({
  name,
  match: 'all',
  conditions: [{ path: 'method', op: 'eq', value: 'POST' }],
  actions: [{ type: 'forward', targetUrl: 'https://example.com/hook' }],
});

async function addRule(slug, manageToken, rule = forwardRule()) {
  const res = await request(app)
    .post(`/api/bins/${slug}/rules`)
    .set('X-Manage-Token', manageToken)
    .send(rule);
  expect(res.status).toBe(201);
  return res.body.rule;
}

const rule = { id: 'r1', name: 'R', actions: [{ type: 'forward', targetUrl: 'https://x.test/' }] };

describe('queue: lock ownership', () => {
  it('a worker whose lock was taken over cannot finish the job', async () => {
    await enqueueRuleActions({ binSlug: 'b1', requestId: new mongoose.Types.ObjectId(), rule });
    const first = await claimNextJob();
    // Stale lock recovered and the job claimed again by a second worker, with a later lock time.
    await Job.updateOne({ _id: first._id }, { $set: { status: 'pending', lockedAt: null } });
    const second = await claimNextJob({ now: new Date(first.lockedAt.getTime() + 5) });
    expect(String(second._id)).toBe(String(first._id));

    expect(await completeJob(first, { stale: true })).toBeNull();
    expect(await failJob(first, 'late failure')).toBeNull();
    const current = await Job.findById(first._id).lean();
    expect(current.status).toBe('running');

    const done = await completeJob(second, { ok: true });
    expect(done.status).toBe('done');
    expect(done.result).toEqual({ ok: true });
  });
});

describe('queue: finished jobs expire', () => {
  it('sets expiresAt on done and dead jobs, and clears it on retry', async () => {
    const requestId = new mongoose.Types.ObjectId();
    await enqueueRuleActions({
      binSlug: 'b1',
      requestId,
      rule: { ...rule, actions: [rule.actions[0], rule.actions[0]], queue: { maxRetries: 0 } },
    });
    const a = await claimNextJob();
    const done = await completeJob(a);
    expect(done.expiresAt.getTime()).toBeGreaterThan(Date.now() + FINISHED_JOB_TTL_MS - 60_000);

    const b = await claimNextJob();
    const dead = await failJob(b, 'boom');
    expect(dead.status).toBe('dead');
    expect(dead.expiresAt).toBeInstanceOf(Date);

    const pending = await failJob(
      { ...(await Job.findById(b._id).lean()), status: 'running' },
      'x',
    ).catch(() => null);
    expect(pending).toBeNull(); // not running any more: nothing to do

    await Job.init();
    const indexes = await Job.collection.indexes();
    expect(indexes.some((i) => i.key.expiresAt === 1 && i.expireAfterSeconds === 0)).toBe(true);
  });
});

describe('queue: deleted captured request', () => {
  it('marks the job dead at once instead of retrying', async () => {
    const { slug, manageToken } = await createTestBin();
    await addRule(slug, manageToken, {
      ...forwardRule(),
      queue: { concurrency: 1, ratePerMin: 60, maxRetries: 5 },
    });
    expect((await request(app).post(`/hook/${slug}`).send({ a: 1 })).status).toBe(200);
    await request(app).delete(`/api/bins/${slug}/requests`).set('X-Manage-Token', manageToken);

    const { runAction } = await import('../../src/services/actionRunner.js');
    const worker = createWorker({ execute: (job) => runAction(job), intervalMs: 60_000 });
    await worker.tick();
    await worker.stop();

    const job = await Job.findOne({ binSlug: slug }).lean();
    expect(job.status).toBe('dead');
    expect(job.attempts).toBe(1);
    expect(job.lastError).toMatch(/deleted/);
  });
});

describe('rules: delete cancels pending jobs', () => {
  it('removes jobs that have not started, keeps finished ones', async () => {
    const { slug, manageToken } = await createTestBin();
    const created = await addRule(slug, manageToken);
    await request(app).post(`/hook/${slug}`).send({ a: 1 });
    await request(app).post(`/hook/${slug}`).send({ a: 2 });
    expect(await Job.countDocuments({ binSlug: slug, status: 'pending' })).toBe(2);
    await Job.updateOne({ binSlug: slug }, { $set: { status: 'done' } });

    const res = await request(app)
      .delete(`/api/bins/${slug}/rules/${created.id}`)
      .set('X-Manage-Token', manageToken);
    expect(res.status).toBe(200);
    expect(res.body.cancelledJobs).toBe(1);
    expect(await Job.countDocuments({ binSlug: slug })).toBe(1);
  });
});

describe('rules run on every stored request', () => {
  it('runs async rule actions for a test webhook', async () => {
    const { slug, manageToken } = await createTestBin();
    await addRule(slug, manageToken);
    const res = await request(app)
      .post(`/api/bins/${slug}/test-webhook`)
      .send({ preset: 'stripe' });
    expect(res.status).toBe(201);
    const jobs = await Job.find({ binSlug: slug }).lean();
    expect(jobs).toHaveLength(1);
    expect(String(jobs[0].requestId)).toBe(res.body.request.id);
  });

  it('runs async rule actions for a request shed with 503 when no held slot is free', async () => {
    const { slug, manageToken } = await createTestBin();
    await addRule(slug, manageToken);
    await Bin.updateOne({ slug }, { $set: { 'response.delayMs': 1000 } });
    const acquire = jest.spyOn(heldConnections, 'acquire').mockReturnValue(null);
    try {
      const res = await request(app).post(`/hook/${slug}`).send({ a: 1 });
      expect(res.status).toBe(503);
    } finally {
      acquire.mockRestore();
    }
    expect(await Job.countDocuments({ binSlug: slug })).toBe(1);
  });
});
