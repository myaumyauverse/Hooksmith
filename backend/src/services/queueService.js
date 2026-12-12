// Why: Mongo-backed durable job queue for M11 async rule actions. Uses atomic findOneAndUpdate
// claims, stale-lock recovery, exponential retry backoff, per-rule concurrency/rate limits, and
// clean shutdown draining.
import { Job } from '../models/Job.js';
import { logger } from '../config/logger.js';
import { nextRetryAt } from '../lib/backoff.js';
import { requestEvents } from '../lib/eventHub.js';
import { AppError } from '../lib/AppError.js';

export const STALE_LOCK_MS = 60_000;
export const WORKER_TICK_MS = 1_000;
// Finished jobs (done/dead) are kept this long for the Jobs tab, then removed by a TTL index.
export const FINISHED_JOB_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const finishedExpiry = (nowMs = Date.now()) => new Date(nowMs + FINISHED_JOB_TTL_MS);

/**
 * Only the worker that holds the claim may finish a job. If a stale lock was recovered and the job
 * claimed again, the first worker's late result must not overwrite the second run.
 */
const ownedBy = (job) => ({
  _id: job._id,
  status: 'running',
  ...(job.lockedAt ? { lockedAt: job.lockedAt } : {}),
});

export function toPublicJob(job) {
  if (!job) return null;
  const obj = typeof job.toObject === 'function' ? job.toObject() : job;
  return {
    id: String(obj._id),
    binSlug: obj.binSlug,
    requestId: String(obj.requestId),
    ruleId: obj.ruleId,
    ruleName: obj.ruleName ?? '',
    actionIndex: obj.actionIndex,
    actionType: obj.action?.type ?? 'unknown',
    status: obj.status,
    attempts: obj.attempts,
    maxRetries: obj.maxRetries,
    nextRunAt: obj.nextRunAt,
    lastError: obj.lastError ?? null,
    result: obj.result ?? null,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

function publishJob(job) {
  if (!job || requestEvents.count(job.binSlug) === 0) return;
  requestEvents.publish(job.binSlug, { event: 'job', data: toPublicJob(job) });
}

/** Per-rule token bucket for `ratePerMin` throttling inside a worker process. */
export class RuleRateLimiter {
  constructor() {
    this.buckets = new Map();
  }

  #refill(ruleId, ratePerMin, nowMs) {
    const cap = Math.max(1, ratePerMin || 60);
    let bucket = this.buckets.get(ruleId);
    if (!bucket || bucket.cap !== cap) {
      bucket = { tokens: cap, cap, lastMs: nowMs };
      this.buckets.set(ruleId, bucket);
      return bucket;
    }
    const elapsed = Math.max(0, nowMs - bucket.lastMs);
    bucket.tokens = Math.min(cap, bucket.tokens + (elapsed * cap) / 60_000);
    bucket.lastMs = nowMs;
    return bucket;
  }

  hasToken(ruleId, ratePerMin, nowMs) {
    return this.#refill(ruleId, ratePerMin, nowMs).tokens >= 1;
  }

  tryConsume(ruleId, ratePerMin, nowMs) {
    const bucket = this.#refill(ruleId, ratePerMin, nowMs);
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }

  msUntilNextToken(ruleId, ratePerMin, nowMs) {
    const bucket = this.#refill(ruleId, ratePerMin, nowMs);
    if (bucket.tokens >= 1) return 0;
    const needed = 1 - bucket.tokens;
    return Math.max(50, Math.ceil((needed * 60_000) / bucket.cap));
  }
}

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
    inserted.forEach(publishJob);
    return { enqueued: inserted.length };
  } catch (err) {
    // 11000 duplicate key means some or all of these jobs were already enqueued idempotently.
    if (err?.code === 11000 || err?.writeErrors?.every((e) => e.code === 11000)) {
      const inserted = err.insertedDocs ?? [];
      inserted.forEach(publishJob);
      return { enqueued: inserted.length };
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

export async function releaseDeferredJob(jobOrId, nextRunAt) {
  const filter = jobOrId?._id ? ownedBy(jobOrId) : { _id: jobOrId };
  return Job.findOneAndUpdate(filter, {
    $set: { status: 'pending', lockedAt: null, nextRunAt },
    $inc: { attempts: -1 },
  });
}

/**
 * Marks a claimed job completed with its structured result. Accepts the claimed job (preferred:
 * checks the lock) or a bare id. Returns null when the job is no longer ours.
 */
export async function completeJob(jobOrId, result = null) {
  const filter = jobOrId?._id ? ownedBy(jobOrId) : { _id: jobOrId };
  const updated = await Job.findOneAndUpdate(
    filter,
    {
      $set: {
        status: 'done',
        lockedAt: null,
        lastError: null,
        result,
        expiresAt: finishedExpiry(),
      },
    },
    { returnDocument: 'after', lean: true },
  );
  if (!updated)
    logger.warn({ jobId: String(jobOrId?._id ?? jobOrId) }, 'Job lock lost before completion');
  publishJob(updated);
  return updated;
}

/**
 * Records a job execution failure: schedules the next retry with exponential backoff, or marks the
 * job `dead` once `attempts > maxRetries` (1 initial run + maxRetries retries).
 */
export async function failJob(
  job,
  errMessage,
  { now = Date.now, rng = Math.random, baseMs, terminal = false } = {},
) {
  const attempts = job.attempts ?? 1;
  const maxRetries = job.maxRetries ?? 3;
  const message = String(errMessage || 'Action failed').slice(0, 1000);

  // terminal: retrying cannot help (e.g. the captured request was deleted), so go straight to dead.
  if (terminal || attempts > maxRetries) {
    const dead = await Job.findOneAndUpdate(
      ownedBy(job),
      {
        $set: {
          status: 'dead',
          lockedAt: null,
          lastError: message,
          expiresAt: finishedExpiry(now()),
        },
      },
      { returnDocument: 'after', lean: true },
    );
    publishJob(dead);
    return dead;
  }

  const nextRunAt = nextRetryAt(attempts, { now, rng, ...(baseMs ? { baseMs } : {}) });
  const retried = await Job.findOneAndUpdate(
    ownedBy(job),
    { $set: { status: 'pending', lockedAt: null, nextRunAt, lastError: message } },
    { returnDocument: 'after', lean: true },
  );
  publishJob(retried);
  return retried;
}

/** Cancels jobs that have not started yet for one rule (used when the rule is deleted). */
export async function cancelPendingJobs(binSlug, ruleId) {
  const { deletedCount } = await Job.deleteMany({
    binSlug: String(binSlug).toLowerCase(),
    ruleId,
    status: 'pending',
  });
  return deletedCount;
}

export async function listJobs(slug, { status, limit = 50 } = {}) {
  const query = { binSlug: String(slug).toLowerCase() };
  if (status) query.status = status;
  const docs = await Job.find(query).sort({ createdAt: -1 }).limit(limit).lean();
  return docs.map(toPublicJob);
}

/** Revives a `dead` or `failed` job back to `pending` with a fresh retry budget. */
export async function retryJob(job) {
  const updated = await Job.findOneAndUpdate(
    { _id: job._id, status: { $in: ['dead', 'failed'] } },
    {
      $set: {
        status: 'pending',
        attempts: 0,
        nextRunAt: new Date(),
        lockedAt: null,
        lastError: null,
        expiresAt: null,
      },
    },
    { returnDocument: 'after', lean: true },
  );
  if (!updated) {
    throw new AppError(409, 'JOB_NOT_RETRYABLE', 'Only dead or failed jobs can be retried');
  }
  publishJob(updated);
  return toPublicJob(updated);
}

/**
 * Starts a polling worker loop that recovers stale locks, respects per-rule concurrency and
 * ratePerMin caps, claims due jobs up to `maxConcurrent`, executes them, and drains on `stop()`.
 */
export function createWorker({
  execute,
  intervalMs = WORKER_TICK_MS,
  maxConcurrent = 5,
  now = () => new Date(),
  rng = Math.random,
  backoffBaseMs,
  claim = claimNextJob,
  limiter = new RuleRateLimiter(),
} = {}) {
  const inFlight = new Set();
  let stopped = false;
  let ticking = false;
  const ruleCaps = new Map();

  async function runOne(job) {
    try {
      const outcome = await execute(job);
      if (outcome && outcome.ok === false) {
        return await failJob(job, outcome.error ?? 'Action failed', {
          now: () => now().getTime(),
          rng,
          baseMs: backoffBaseMs,
          terminal: outcome.terminal === true,
        });
      }
      return await completeJob(job, outcome ?? null);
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
      const nowMs = ts.getTime();
      await recoverStaleLocks({ now: ts });

      const runningAgg = await Job.aggregate([
        { $match: { status: 'running' } },
        { $group: { _id: '$ruleId', count: { $sum: 1 } } },
      ]);
      const runningByRule = new Map(runningAgg.map((r) => [r._id, r.count]));
      const blockedRules = new Set();

      for (const [ruleId, caps] of ruleCaps.entries()) {
        if ((runningByRule.get(ruleId) ?? 0) >= caps.concurrency) blockedRules.add(ruleId);
        else if (!limiter.hasToken(ruleId, caps.ratePerMin, nowMs)) blockedRules.add(ruleId);
      }

      while (!stopped && inFlight.size < maxConcurrent) {
        const filter = blockedRules.size > 0 ? { ruleId: { $nin: [...blockedRules] } } : {};
        const job = await claim({ now: ts, filter });
        if (!job) break;

        const concurrency = Math.max(1, job.queue?.concurrency ?? 1);
        const ratePerMin = Math.max(1, job.queue?.ratePerMin ?? 60);
        ruleCaps.set(job.ruleId, { concurrency, ratePerMin });

        const currentRunning = (runningByRule.get(job.ruleId) ?? 0) + 1;
        if (currentRunning > concurrency) {
          await releaseDeferredJob(job, new Date(nowMs + Math.min(intervalMs, 1000)));
          blockedRules.add(job.ruleId);
          continue;
        }
        if (!limiter.tryConsume(job.ruleId, ratePerMin, nowMs)) {
          const waitMs = limiter.msUntilNextToken(job.ruleId, ratePerMin, nowMs);
          await releaseDeferredJob(job, new Date(nowMs + waitMs));
          blockedRules.add(job.ruleId);
          continue;
        }

        runningByRule.set(job.ruleId, currentRunning);
        if (currentRunning >= concurrency || !limiter.hasToken(job.ruleId, ratePerMin, nowMs)) {
          blockedRules.add(job.ruleId);
        }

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
