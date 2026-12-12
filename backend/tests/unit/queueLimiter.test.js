import mongoose from 'mongoose';
import { Job } from '../../src/models/Job.js';
import { RuleRateLimiter, createWorker } from '../../src/services/queueService.js';
import { useTestDB } from '../helpers/testApp.js';

useTestDB();

const oid = () => new mongoose.Types.ObjectId();

describe('RuleRateLimiter', () => {
  it('enforces ratePerMin capacity and refills linearly over time', () => {
    const limiter = new RuleRateLimiter();
    let t = 1_000_000;
    expect(limiter.tryConsume('r1', 2, t)).toBe(true);
    expect(limiter.tryConsume('r1', 2, t)).toBe(true);
    expect(limiter.tryConsume('r1', 2, t)).toBe(false);
    expect(limiter.msUntilNextToken('r1', 2, t)).toBe(30_000);

    t += 30_000;
    expect(limiter.tryConsume('r1', 2, t)).toBe(true);
    expect(limiter.tryConsume('r1', 2, t)).toBe(false);
  });
});

describe('queueService per-rule concurrency & rate limiting', () => {
  it('caps concurrent runs per rule while letting another rule proceed', async () => {
    await Job.create([
      {
        binSlug: 'b1',
        requestId: oid(),
        ruleId: 'slow-rule',
        actionIndex: 0,
        action: { type: 'forward', targetUrl: 'https://example.com' },
        queue: { concurrency: 1, ratePerMin: 60 },
        nextRunAt: new Date(Date.now() - 1000),
      },
      {
        binSlug: 'b1',
        requestId: oid(),
        ruleId: 'slow-rule',
        actionIndex: 0,
        action: { type: 'forward', targetUrl: 'https://example.com' },
        queue: { concurrency: 1, ratePerMin: 60 },
        nextRunAt: new Date(Date.now() - 900),
      },
      {
        binSlug: 'b1',
        requestId: oid(),
        ruleId: 'fast-rule',
        actionIndex: 0,
        action: { type: 'forward', targetUrl: 'https://example.com' },
        queue: { concurrency: 2, ratePerMin: 60 },
        nextRunAt: new Date(Date.now() - 800),
      },
    ]);

    const started = [];
    let releaseSlow;
    const slowGate = new Promise((r) => {
      releaseSlow = r;
    });

    const worker = createWorker({
      intervalMs: 60_000,
      maxConcurrent: 5,
      execute: async (job) => {
        started.push(job.ruleId);
        if (job.ruleId === 'slow-rule') await slowGate;
        return { ok: true };
      },
    });

    await worker.tick();
    // Wait a macrotask so both claimed jobs enter execute()
    await new Promise((r) => setTimeout(r, 20));
    expect(started.filter((id) => id === 'slow-rule')).toHaveLength(1);
    expect(started.filter((id) => id === 'fast-rule')).toHaveLength(1);

    releaseSlow();
    await worker.stop();
  });

  it('respects ratePerMin across ticks using injected clock', async () => {
    let clock = 2_000_000;
    await Job.create([
      {
        binSlug: 'b1',
        requestId: oid(),
        ruleId: 'rl-rule',
        actionIndex: 0,
        action: { type: 'forward', targetUrl: 'https://example.com' },
        queue: { concurrency: 5, ratePerMin: 1 },
        nextRunAt: new Date(clock - 100),
      },
      {
        binSlug: 'b1',
        requestId: oid(),
        ruleId: 'rl-rule',
        actionIndex: 0,
        action: { type: 'forward', targetUrl: 'https://example.com' },
        queue: { concurrency: 5, ratePerMin: 1 },
        nextRunAt: new Date(clock - 50),
      },
    ]);

    const executed = [];
    const worker = createWorker({
      intervalMs: 60_000,
      now: () => new Date(clock),
      execute: async (job) => {
        executed.push(String(job._id));
        return { ok: true };
      },
    });

    await worker.tick();
    await new Promise((r) => setTimeout(r, 20));
    expect(executed).toHaveLength(1);

    // 10s later, token is not refilled yet (ratePerMin = 1 requires 60s)
    clock += 10_000;
    await worker.tick();
    await new Promise((r) => setTimeout(r, 20));
    expect(executed).toHaveLength(1);

    // After 60s total, second job runs
    clock += 50_000;
    await worker.tick();
    await new Promise((r) => setTimeout(r, 20));
    expect(executed).toHaveLength(2);

    await worker.stop();
  });
});
