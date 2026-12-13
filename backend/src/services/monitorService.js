// Why: M16 endpoint monitor CRUD, evaluation, atomic scheduler claims, and transition-only alerts.
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../lib/AppError.js';
import { requestEvents } from '../lib/eventHub.js';
import { safeFetch } from '../lib/safeFetch.js';
import { Monitor } from '../models/Monitor.js';
import { sendNotification } from './notifyService.js';

export const MAX_MONITORS_PER_BIN = 10;
export const MONITOR_HISTORY_MAX = 30;
export const MONITOR_LOCK_MS = 60_000;

export function toPublicMonitor({ _id, __v, lockedAt: _locked, ...rest }) {
  return { id: String(_id), ...rest };
}

/**
 * Evaluates a safeFetch outcome against the monitor's expected status and optional body keyword.
 * Timeouts, network errors, and SSRF rejections always produce state `down`.
 */
export function evaluateMonitorCheck(monitor, fetchResult) {
  const latencyMs = Math.max(0, Math.round(fetchResult?.latencyMs ?? 0));
  if (fetchResult?.error) {
    return {
      state: 'down',
      status: fetchResult.status ?? null,
      latencyMs,
      error: `${fetchResult.error.code}: ${fetchResult.error.message}`,
    };
  }

  const status = fetchResult?.status ?? null;
  const statusOk =
    monitor.expectedStatus != null
      ? status === monitor.expectedStatus
      : status !== null && status >= 200 && status < 300;
  if (!statusOk) {
    return {
      state: 'down',
      status,
      latencyMs,
      error: `Expected HTTP ${monitor.expectedStatus ?? '2xx'}, got ${status ?? 'none'}`,
    };
  }

  if (monitor.keyword) {
    const snippet = String(fetchResult?.bodySnippet ?? '');
    if (!snippet.includes(monitor.keyword)) {
      return {
        state: 'down',
        status,
        latencyMs,
        error: `Keyword "${monitor.keyword}" not found in response body`,
      };
    }
  }

  return { state: 'up', status, latencyMs, error: null };
}

/**
 * Fires notifications only when entering `down` (`unknown->down`, `up->down`) or recovering
 * (`down->up`), never on steady `up->up` or `down->down` repeats.
 */
export function shouldNotifyTransition(prevState, nextState) {
  if (!nextState || prevState === nextState) return false;
  return nextState === 'down' || (prevState === 'down' && nextState === 'up');
}

export async function listMonitors(binSlug) {
  const docs = await Monitor.find({ binSlug: String(binSlug).toLowerCase() })
    .sort({ createdAt: -1 })
    .lean();
  return docs.map(toPublicMonitor);
}

export async function createMonitor(binSlug, input) {
  const slug = String(binSlug).toLowerCase();
  const count = await Monitor.countDocuments({ binSlug: slug });
  if (count >= MAX_MONITORS_PER_BIN) {
    throw new AppError(
      400,
      'MONITOR_LIMIT_REACHED',
      `A bin can have at most ${MAX_MONITORS_PER_BIN} monitors`,
    );
  }
  const created = await Monitor.create({
    binSlug: slug,
    name: input.name,
    url: input.url,
    method: input.method ?? 'GET',
    intervalSeconds: input.intervalSeconds ?? 60,
    timeoutMs: input.timeoutMs ?? 5000,
    expectedStatus: input.expectedStatus ?? null,
    keyword: input.keyword ?? '',
    enabled: input.enabled ?? true,
    notify: input.notify ?? { enabled: false, provider: 'discord', webhookUrl: '' },
    nextCheckAt: new Date(),
  });
  return toPublicMonitor(created.toObject({ versionKey: false }));
}

export async function updateMonitor(binSlug, monitorId, patch) {
  const $set = {};
  for (const key of [
    'name',
    'url',
    'method',
    'intervalSeconds',
    'timeoutMs',
    'expectedStatus',
    'keyword',
    'enabled',
  ]) {
    if (patch[key] !== undefined) $set[key] = patch[key];
  }
  if (patch.notify) {
    if (patch.notify.enabled !== undefined) $set['notify.enabled'] = patch.notify.enabled;
    if (patch.notify.provider !== undefined) $set['notify.provider'] = patch.notify.provider;
    if (patch.notify.webhookUrl !== undefined) $set['notify.webhookUrl'] = patch.notify.webhookUrl;
  }
  if (patch.enabled === true) {
    $set.nextCheckAt = new Date();
  }

  const updated = await Monitor.findOneAndUpdate(
    { _id: monitorId, binSlug: String(binSlug).toLowerCase() },
    { $set },
    { returnDocument: 'after', runValidators: true },
  ).lean();

  if (!updated) throw new AppError(404, 'MONITOR_NOT_FOUND', 'Monitor not found in this bin');
  return toPublicMonitor(updated);
}

export async function deleteMonitor(binSlug, monitorId) {
  const { deletedCount } = await Monitor.deleteOne({
    _id: monitorId,
    binSlug: String(binSlug).toLowerCase(),
  });
  if (!deletedCount) throw new AppError(404, 'MONITOR_NOT_FOUND', 'Monitor not found in this bin');
  return { deleted: 1, id: String(monitorId) };
}

export async function runMonitorCheck(
  monitor,
  { fetchImpl = safeFetch, notifyFn = sendNotification, now = new Date() } = {},
) {
  const prevState = monitor.state ?? 'unknown';
  const fetchRes = await fetchImpl(monitor.url, {
    method: monitor.method,
    timeoutMs: monitor.timeoutMs,
    allowPrivate: env.ALLOW_PRIVATE_TARGETS,
  });

  const outcome = evaluateMonitorCheck(monitor, fetchRes);
  const nextCheckAt = new Date(now.getTime() + monitor.intervalSeconds * 1000);

  const updated = await Monitor.findOneAndUpdate(
    { _id: monitor._id },
    {
      $set: {
        state: outcome.state,
        lastCheckedAt: now,
        nextCheckAt,
        lockedAt: null,
      },
      $push: {
        history: {
          $each: [{ checkedAt: now, ...outcome }],
          $slice: -MONITOR_HISTORY_MAX,
        },
      },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) return null;
  const pub = toPublicMonitor(updated);
  requestEvents.publish(monitor.binSlug, { event: 'monitor', data: pub });

  if (
    monitor.notify?.enabled &&
    monitor.notify?.webhookUrl &&
    shouldNotifyTransition(prevState, outcome.state)
  ) {
    const tag = outcome.state === 'up' ? 'RECOVERED' : 'DOWN';
    const detail = outcome.error ? ` — ${outcome.error}` : ` (HTTP ${outcome.status})`;
    const message = `[Hooksmith] Monitor "${monitor.name}" is ${tag}: ${monitor.url}${detail}`;
    try {
      await notifyFn(
        {
          webhookUrl: monitor.notify.webhookUrl,
          provider: monitor.notify.provider,
          message,
        },
        { allowPrivate: env.ALLOW_PRIVATE_TARGETS },
      );
    } catch (err) {
      logger.warn({ err, monitorId: String(monitor._id) }, 'Monitor transition alert failed');
    }
  }

  return pub;
}

export async function checkMonitorNow(binSlug, monitorId, opts = {}) {
  const claimed = await Monitor.findOneAndUpdate(
    { _id: monitorId, binSlug: String(binSlug).toLowerCase() },
    { $set: { lockedAt: opts.now ?? new Date() } },
    { returnDocument: 'after' },
  ).lean();
  if (!claimed) throw new AppError(404, 'MONITOR_NOT_FOUND', 'Monitor not found in this bin');
  return runMonitorCheck(claimed, opts);
}

/**
 * Claims due enabled monitors atomically so concurrent workers or scheduler ticks never
 * double-check the same monitor.
 */
export async function tickDueMonitors({
  now = new Date(),
  fetchImpl = safeFetch,
  notifyFn = sendNotification,
  lockMs = MONITOR_LOCK_MS,
  limit = 10,
} = {}) {
  let processed = 0;
  const staleBefore = new Date(now.getTime() - lockMs);

  for (let i = 0; i < limit; i += 1) {
    const claimed = await Monitor.findOneAndUpdate(
      {
        enabled: true,
        nextCheckAt: { $lte: now },
        $or: [{ lockedAt: null }, { lockedAt: { $lt: staleBefore } }],
      },
      { $set: { lockedAt: now } },
      { sort: { nextCheckAt: 1 }, returnDocument: 'after' },
    ).lean();
    if (!claimed) break;
    await runMonitorCheck(claimed, { fetchImpl, notifyFn, now });
    processed += 1;
  }
  return processed;
}

export function startMonitorScheduler({
  intervalMs = 10_000,
  fetchImpl = safeFetch,
  notifyFn = sendNotification,
} = {}) {
  let stopped = false;
  let running = null;

  const runTick = async () => {
    if (stopped || running) return running;
    running = tickDueMonitors({ now: new Date(), fetchImpl, notifyFn })
      .catch((err) => logger.error({ err }, 'Monitor scheduler tick failed'))
      .finally(() => {
        running = null;
      });
    return running;
  };

  const timer = setInterval(runTick, intervalMs);
  timer.unref?.();

  return {
    tick: runTick,
    async stop() {
      stopped = true;
      clearInterval(timer);
      if (running) await running;
    },
  };
}
