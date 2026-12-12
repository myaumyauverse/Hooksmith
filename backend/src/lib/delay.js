// Why: the response delay feature in two small pieces. computeDelay is pure (the random source is
// passed in, so tests are exact); sleep can be cancelled, so a caller that hangs up mid-delay never
// leaves a timer behind.

export const MAX_DELAY_MS = 30_000;

/**
 * delayMs ± jitterPct percent, uniformly, clamped to 0..MAX_DELAY_MS and rounded to whole ms.
 * @param {{ delayMs?: number, jitterPct?: number, rng?: () => number }} options  rng returns [0, 1)
 */
export function computeDelay({ delayMs = 0, jitterPct = 0, rng = Math.random } = {}) {
  const base = Number.isFinite(delayMs) ? delayMs : 0;
  const pct = Number.isFinite(jitterPct) ? Math.min(Math.max(jitterPct, 0), 50) : 0;
  if (base <= 0) return 0;
  const factor = 1 + ((rng() * 2 - 1) * pct) / 100; // rng 0 -> -pct, 0.5 -> 0, ~1 -> +pct
  return Math.min(Math.max(Math.round(base * factor), 0), MAX_DELAY_MS);
}

/**
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<boolean>} true when the time passed, false when aborted (the timer is cleared)
 */
export function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
