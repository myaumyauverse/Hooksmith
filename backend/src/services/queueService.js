// Why: Mongo-backed durable job queue for M11 async rule actions. Uses atomic findOneAndUpdate
// claims, stale-lock recovery, exponential retry backoff, and clean shutdown draining.
import { Job } from '../models/Job.js';
import { logger } from '../config/logger.js';
import { nextRetryAt } from '../lib/backoff.js';

export const STALE_LOCK_MS = 60_000;
export const WORKER_TICK_MS = 1_000;

/**
 * Enqueues one durable job per async action (non-`respond`) in `rule.actions`.
 * Duplicate-key errors (11000) are ignored so enqueueing is idempotent per capture/rerun.
 */
export async function enqueueRuleActions({ binSlug, requestId, rule, rerunKey = '' }) {
  const actions = Array.isArray(rule?.actions) ? rule.actions : [];
  const maxRetries = rule?.queue?.maxRetries ?? 3;
  const concurrency = rule?.queue?.concurrency ?? 1;
  const ratePerMin = rule?.queue?.ratePerMin ?? 60;

  const docs = [];
  actions.forEach((action, actionIndex) => {
    if (!action || action.type === 'respond') return;
    docs.push({
      binSlug: String(binSlug).toLowerCase(),
      requestId,
      ruleId: rule.id,
      ruleName: rule.name ?? '',
      actionIndex,
      rerunKey,
      action: typeof action.toObject === 'function' ? action.toObject() : action,
      queue: { concurrency, ratePerMin },
      status: 'pending',
      maxRetries,
      nextRunAt: new Date(),
    });
  });

  if (docs.length === 0) return { enqueued: 0 };
  try {
    const inserted = await Job.insertMany(docs, { ordered: false });
    return { enqueued: inserted.length };
  } catch (err) {
    // 11000 duplicate key means some or all of these jobs were already enqueued idempotently.
    if (err?.code === 11000 || err?.writeErrors?.every((e) => e.code === 11000)) {
      return { enqueued: err.insertedDocs?.length ?? 0 };
    }
    throw err;
  }
}

/** Re-queues jobs stuck in `running` past `staleMs` (e.g. worker crashed mid-flight). */
export async function recoverStaleLocks({ now = new Date(), staleMs = STALE_LOCK_MS } = {}) {
  const cutoff = new Date(now.getTime() - staleMs);
  const { modifiedCount } = await Job.updateMany(
    { status: 'running', lockedAt: { $lte: cutoff } },
    { $set: { status: 'pending', lockedAt: null } },
  );
  return modifiedCount;
}

/**
 * Atomically claims the oldest due pending job and increments `attempts`.
 * Returns null when none is eligible.
 */
export async function claimNextJob({ now = new Date(), filter = {} } = {}) {
  return Job.findOneAndUpdate(
    { status: 'pending', nextRunAt: { $lte: now }, ...filter },
    { $set: { status: 'running', lockedAt: now }, $inc: { attempts: 1 } },
    {
      sort: { nextRunAt: 1, createdAt: 1 },
      returnDocument: 'after',
      lean: true,
    },
  );
}

/** Marks a claimed job completed with its structured result. */
export async function completeJob(jobId, result = null) {
  return Job.findByIdAndUpdate(
    jobId,
    { $set: { status: 'done', lockedAt: null, lastError: null, result } },
    { returnDocument: 'after', lean: true },
  );
}

/**
 * Records a job execution failure: schedules the next retry with exponential backoff, or marks the
 * job `dead` once `attempts > maxRetries` (1 initial run + maxRetries retries).
 */
export async function failJob(job, errMessage, { now = Date.now, rng = Math.random, baseMs } = {}) {
  const attempts = job.attempts ?? 1;
  const maxRetries = job.maxRetries ?? 3;
  const message = String(errMessage || 'Action failed').slice(0, 1000);

  if (attempts > maxRetries) {
    return Job.findByIdAndUpdate(
      job._id,
      { $set: { status: 'dead', lockedAt: null, lastError: message } },
      { returnDocument: 'after', lean: true },
    );
  }

  const nextRunAt = nextRetryAt(attempts, { now, rng, ...(baseMs ? { baseMs } : {}) });
  return Job.findByIdAndUpdate(
    job._id,
    { $set: { status: 'pending', lockedAt: null, nextRunAt, lastError: message } },
    { returnDocument: 'after', lean: true },
  );
}

/**
 * Starts a polling worker loop that recovers stale locks, claims due jobs up to `maxConcurrent`,
 * executes them via `execute(job)`, and drains in-flight work on `stop()`.
 */
export function createWorker({
  execute,
  intervalMs = WORKER_TICK_MS,
  maxConcurrent = 5,
  now = () => new Date(),
  rng = Math.random,
  backoffBaseMs,
  claim = claimNextJob,
} = {}) {
  const inFlight = new Set();
  let stopped = false;
  let ticking = false;

  async function runOne(job) {
    try {
      const outcome = await execute(job);
      if (outcome && outcome.ok === false) {
        return await failJob(job, outcome.error ?? 'Action failed', {
          now: () => now().getTime(),
          rng,
          baseMs: backoffBaseMs,
        });
      }
      return await completeJob(job._id, outcome ?? null);
    } catch (err) {
      return await failJob(job, err?.message ?? 'Action threw', {
        now: () => now().getTime(),
        rng,
        baseMs: backoffBaseMs,
      });
    }
  }

  async function tick() {
    if (stopped || ticking) return;
    ticking = true;
    try {
      const ts = now();
      await recoverStaleLocks({ now: ts });
      while (!stopped && inFlight.size < maxConcurrent) {
        const job = await claim({ now: ts });
        if (!job) break;
        const p = runOne(job)
          .catch((err) => logger.error({ err, jobId: job._id }, 'Job status update failed'))
          .finally(() => inFlight.delete(p));
        inFlight.add(p);
      }
    } catch (err) {
      logger.error({ err }, 'Queue worker tick failed');
    } finally {
      ticking = false;
    }
  }

  const timer = setInterval(() => {
    void tick();
  }, intervalMs);
  timer.unref();

  return {
    tick,
    inFlightCount: () => inFlight.size,
    async stop() {
      stopped = true;
      clearInterval(timer);
      await Promise.allSettled([...inFlight]);
    },
  };
}
