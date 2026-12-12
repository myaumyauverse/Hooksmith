// Why: one small fixed-window counter shared by every limit (catcher, API, bin creation), with an
// injected clock so tests can move time without waiting. Kept in memory: counts are per process,
// so several instances would each allow the full limit (see LIMITATIONS.md). A cap on tracked keys
// stops a flood of distinct IPs from growing the map without bound.

/**
 * @param {{ limit: number, windowMs: number, maxKeys?: number, now?: () => number }} options
 *   limit 0 turns the limiter off (every hit is allowed).
 */
export function createRateLimiter({ limit, windowMs, maxKeys = 50_000, now = Date.now }) {
  /** @type {Map<string, { count: number, resetAt: number }>} insertion order = oldest window first */
  const windows = new Map();

  /** Drops windows that have ended; Map order lets it stop at the first one still running. */
  function sweep(at) {
    for (const [key, win] of windows) {
      if (win.resetAt > at) break;
      windows.delete(key);
    }
  }

  /**
   * Counts one hit for `key`.
   * @returns {{ allowed: boolean, remaining: number, retryAfterSec: number }}
   *   retryAfterSec is whole seconds until the window resets (at least 1) when the hit is refused.
   */
  function hit(key) {
    if (!limit) return { allowed: true, remaining: Infinity, retryAfterSec: 0 };
    const at = now();
    let win = windows.get(key);
    if (win && win.resetAt <= at) {
      windows.delete(key);
      win = undefined;
    }
    if (!win) {
      sweep(at);
      // Still full after the sweep: forget the oldest window rather than refuse a new caller.
      if (windows.size >= maxKeys) windows.delete(windows.keys().next().value);
      win = { count: 0, resetAt: at + windowMs };
      windows.set(key, win);
    }
    win.count += 1;
    if (win.count > limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((win.resetAt - at) / 1000)),
      };
    }
    return { allowed: true, remaining: limit - win.count, retryAfterSec: 0 };
  }

  return { hit, size: () => windows.size, reset: () => windows.clear() };
}

/**
 * Normalises an IP for comparison: IPv4-mapped IPv6 ("::ffff:1.2.3.4") becomes "1.2.3.4" and IPv6
 * is lowercased, so one entry in BLOCKED_IPS matches however Node reports the address.
 */
export function normalizeIp(ip) {
  const value = String(ip ?? '')
    .trim()
    .toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  return mapped ? mapped[1] : value;
}
