// Why: pure exponential backoff with jitter for retrying failed automation jobs without thundering
// herds. Clock and RNG are injectable so retry schedules can be tested deterministically.

export const DEFAULT_BASE_MS = 2_000;
export const DEFAULT_MAX_MS = 60_000;
export const DEFAULT_JITTER_PCT = 0.25;
const MIN_DELAY_MS = 100;

/**
 * Computes delay in milliseconds for failure `attempt` (1-indexed: first failure = 1).
 */
export function computeBackoffMs(
  attempt,
  {
    baseMs = DEFAULT_BASE_MS,
    maxMs = DEFAULT_MAX_MS,
    jitterPct = DEFAULT_JITTER_PCT,
    rng = Math.random,
  } = {},
) {
  const exp = Math.max(0, (attempt || 1) - 1);
  const raw = Math.min(maxMs, baseMs * 2 ** exp);
  const offset = raw * jitterPct * (rng() * 2 - 1);
  return Math.max(MIN_DELAY_MS, Math.round(raw + offset));
}

/** Returns the Date when the job should next become eligible to run. */
export function nextRetryAt(attempt, { now = Date.now, ...opts } = {}) {
  return new Date(now() + computeBackoffMs(attempt, opts));
}
