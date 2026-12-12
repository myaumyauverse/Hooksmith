// Why: one place that turns a bin's retention.expiry into dates, used by bins, captures, pinning and
// the cleanup sweep. 'never' means no date: the TTL index ignores documents whose expiresAt is null.

export const EXPIRY_MS = {
  '1h': 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  never: null,
};
export const EXPIRY_MODES = Object.keys(EXPIRY_MS);
export const DEFAULT_EXPIRY = '7d';

/** @returns {Date|null} when something stamped at `from` expires under this mode */
export function expiresAtFor(expiry, from = new Date()) {
  // Not `??`: 'never' maps to null on purpose, which must not fall back to the default.
  const ms = Object.hasOwn(EXPIRY_MS, expiry) ? EXPIRY_MS[expiry] : EXPIRY_MS[DEFAULT_EXPIRY];
  return ms === null ? null : new Date(from.getTime() + ms);
}
