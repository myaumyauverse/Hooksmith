import mongoose from 'mongoose';
import { Job } from '../../src/models/Job.js';
import {
  STALE_LOCK_MS,
  claimNextJob,
  completeJob,
  createWorker,
  enqueueRuleActions,
  failJob,
  recoverStaleLocks,
  releaseDeferredJob,
} from '../../src/services/queueService.js';
import { useTestDB } from '../helpers/testApp.js';

useTestDB();

const oid = () => new mongoose.Types.ObjectId();

describe('queueService', () => {
  it('enqueues only async actions idempotently per capture', async () => {
    await Job.init(); // the unique index must exist before testing duplicate rejection
    const requestId = oid();
    const rule = {
      id: 'rule-1',
      name: 'Mixed actions',
      actions: [
        { type: 'respond', status: 202, body: '{}' },
        { type: 'forward', targetUrl: 'https://example.com/hook' },
        {
          type: 'notify',
          provider: 'slack',
          webhookUrl: 'https://hooks.slack.com/x',
          message: 'hi',
        },
      ],
      queue: { concurrency: 2, ratePerMin: 30, maxRetries: 4 },
    };

    const first = await enqueueRuleActions({ binSlug: 'b1', requestId, rule });
    expect(first.enqueued).toBe(2);

    // Duplicate enqueue for same request + rule is ignored by the unique index.
    const second = await enqueueRuleActions({ binSlug: 'b1', requestId, rule });
    expect(second.enqueued).toBe(0);

    // Manual rerun with a rerunKey enqueues again without colliding.
    const rerun = await enqueueRuleActions({ binSlug: 'b1', requestId, rule, rerunKey: 'rr-1' });
    expect(rerun.enqueued).toBe(2);

    expect(await Job.countDocuments({ binSlug: 'b1' })).toBe(4);
  });

  it('never double-claims a job across concurrent workers', async () => {
    const requestId = oid();
    await Job.create({
      binSlug: 'b1',
      requestId,
      ruleId: 'r1',
      actionIndex: 0,
      action: { type: 'forward', targetUrl: 'https://example.com' },
      status: 'pending',
      nextRunAt: new Date(Date.now() - 1000),
    });

    const [a, b, c] = await Promise.all([claimNextJob(), claimNextJob(), claimNextJob()]);
    const claimed = [a, b, c].filter(Boolean);
    expect(claimed).toHaveLength(1);
    expect(claimed[0].status).toBe('running');
    expect(claimed[0].attempts).toBe(1);
  });

  it('recovers stale locks past STALE_LOCK_MS', async () => {
    const now = new Date();
    const stale = await Job.create({
      binSlug: 'b1',
      requestId: oid(),
      ruleId: 'r1',
      actionIndex: 0,
      action: { type: 'forward', targetUrl: 'https://example.com' },
      status: 'running',
      lockedAt: new Date(now.getTime() - STALE_LOCK_MS - 1000),
    });
    const fresh = await Job.create({
      binSlug: 'b1',
      requestId: oid(),
      ruleId: 'r1',
      actionIndex: 1,
      action: { type: 'forward', targetUrl: 'https://example.com' },
      status: 'running',
      lockedAt: new Date(now.getTime() - 5000),
    });

    const recovered = await recoverStaleLocks({ now });
    expect(recovered).toBe(1);
    expect((await Job.findById(stale._id)).status).toBe('pending');
    expect((await Job.findById(fresh._id)).status).toBe('running');
  });

  it('retries with backoff up to maxRetries and then marks dead', async () => {
    let clock = 1_700_000_000_000;
    await Job.create({
      binSlug: 'b1',
      requestId: oid(),
      ruleId: 'r1',
      actionIndex: 0,
      action: { type: 'forward', targetUrl: 'https://example.com' },
      maxRetries: 2,
      nextRunAt: new Date(clock),
    });

    // Attempt 1 fails -> pending at +1000ms
    const c1 = await claimNextJob({ now: new Date(clock) });
    const f1 = await failJob(c1, 'ECONNREFUSED', {
      now: () => clock,
      rng: () => 0.5,
      baseMs: 1000,
    });
    expect(f1.status).toBe('pending');
    expect(f1.nextRunAt.getTime()).toBe(clock + 1000);

    // Not due yet before +1000ms
    expect(await claimNextJob({ now: new Date(clock + 500) })).toBeNull();

    // Attempt 2 fails -> pending at +2000ms
    clock += 1000;
    const c2 = await claimNextJob({ now: new Date(clock) });
    const f2 = await failJob(c2, 'TIMEOUT', {
      now: () => clock,
      rng: () => 0.5,
      baseMs: 1000,
    });
    expect(f2.status).toBe('pending');
    expect(f2.nextRunAt.getTime()).toBe(clock + 2000);

    // Attempt 3 fails (attempts = 3 > maxRetries = 2) -> dead
    clock += 2000;
    const c3 = await claimNextJob({ now: new Date(clock) });
    const f3 = await failJob(c3, 'STILL_DOWN', {
      now: () => clock,
      rng: () => 0.5,
      baseMs: 1000,
    });
    expect(f3.status).toBe('dead');
    expect(f3.lastError).toBe('STILL_DOWN');

    // Sanity check completeJob on a separate job
    const okJob = await Job.create({
      binSlug: 'b1',
      requestId: oid(),
      ruleId: 'r1',
      actionIndex: 1,
      action: { type: 'forward', targetUrl: 'https://example.com' },
    });
    const done = await completeJob((await claimNextJob())._id, { status: 200 });
    expect(done._id.toString()).toBe(okJob._id.toString());
    expect(done.status).toBe('done');
  });

  it('worker executes due jobs and drains in-flight work on stop', async () => {
    await Job.create({
      binSlug: 'b1',
      requestId: oid(),
      ruleId: 'r1',
      actionIndex: 0,
      action: { type: 'forward', targetUrl: 'https://example.com' },
      nextRunAt: new Date(Date.now() - 100),
    });

    let finish;
    const started = new Promise((r) => {
      finish = r;
    });
    let releaseExec;
    const execGate = new Promise((r) => {
      releaseExec = r;
    });

    const worker = createWorker({
      intervalMs: 60_000,
      execute: async () => {
        finish();
        await execGate;
        return { ok: true, status: 204 };
      },
    });

    await worker.tick();
    await started;
    expect(worker.inFlightCount()).toBe(1);

    const stopping = worker.stop();
    releaseExec();
    await stopping;

    expect(worker.inFlightCount()).toBe(0);
    const saved = await Job.findOne({ binSlug: 'b1' }).lean();
    expect(saved.status).toBe('done');
    expect(saved.result).toEqual({ ok: true, status: 204 });
  });

  it('releaseDeferredJob ignores jobs whose lock was taken by another worker', async () => {
    await Job.create({
      binSlug: 'b1',
      requestId: oid(),
      ruleId: 'r1',
      actionIndex: 0,
      action: { type: 'forward', targetUrl: 'https://example.com' },
      nextRunAt: new Date(Date.now() - 200_000),
    });

    const first = await claimNextJob({ now: new Date(Date.now() - 120_000) });
    expect(first).not.toBeNull();
    await recoverStaleLocks({ now: new Date() });
    const second = await claimNextJob({ now: new Date() });
    expect(second.attempts).toBe(2);

    await releaseDeferredJob(first, new Date(Date.now() + 5000));

    const current = await Job.findById(first._id).lean();
    expect(current.status).toBe('running');
    expect(current.attempts).toBe(2);
    expect(current.lockedAt.getTime()).toBe(second.lockedAt.getTime());
  });
});
