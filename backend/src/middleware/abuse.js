// Why: abuse controls in front of every route: a deny-list of IPs and per-IP rate limits. They run
// before any body is read or any database call is made, so a flood costs as little as possible.
// Refusals go through the central errorHandler like every other error; only Retry-After is set here.
import { AppError } from '../lib/AppError.js';
import { createRateLimiter, normalizeIp } from '../lib/rateLimiter.js';

/** 403 for any client whose IP is on the list. An empty list adds a single Set lookup. */
export function blockIps(ips = []) {
  const blocked = new Set(ips.map(normalizeIp));
  return function blockIpsMiddleware(req, res, next) {
    if (blocked.size && blocked.has(normalizeIp(req.ip))) {
      return next(new AppError(403, 'BLOCKED_IP', 'Requests from this address are blocked'));
    }
    return next();
  };
}

/**
 * Caps how many requests one key (the IP) may hold open at once, e.g. live streams. The slot is
 * released exactly once, when the response closes (finished or caller hung up).
 * @param {{ limit: number, key?: (req) => string, retryAfterSec?: number }} options  limit 0 = off
 */
export function capConcurrent({ limit, key = (req) => normalizeIp(req.ip), retryAfterSec = 30 }) {
  /** @type {Map<string, number>} only keys with at least one open response */
  const open = new Map();
  function capConcurrentMiddleware(req, res, next) {
    if (!limit) return next();
    const k = key(req);
    const count = open.get(k) ?? 0;
    if (count >= limit) {
      res.set('Retry-After', String(retryAfterSec));
      return next(new AppError(429, 'TOO_MANY_STREAMS', 'Too many open live streams, close some'));
    }
    open.set(k, count + 1);
    let released = false;
    res.on('close', () => {
      if (released) return;
      released = true;
      const left = (open.get(k) ?? 1) - 1;
      if (left > 0) open.set(k, left);
      else open.delete(k);
    });
    return next();
  }
  capConcurrentMiddleware.size = () => open.size;
  return capConcurrentMiddleware;
}

/**
 * @param {{ limit: number, windowMs: number, key?: (req) => string, code?: string,
 *           message?: string, now?: () => number }} options  limit 0 = off (passes everything)
 */
export function rateLimit({
  limit,
  windowMs,
  key = (req) => normalizeIp(req.ip),
  code = 'RATE_LIMITED',
  message = 'Too many requests, slow down',
  now,
}) {
  const limiter = createRateLimiter({ limit, windowMs, now });
  function rateLimitMiddleware(req, res, next) {
    if (!limit) return next();
    const result = limiter.hit(key(req));
    if (result.allowed) return next();
    res.set('Retry-After', String(result.retryAfterSec));
    // No `details`: in this API it is always a list of field errors. Retry-After carries the wait.
    return next(new AppError(429, code, message));
  }
  rateLimitMiddleware.limiter = limiter;
  return rateLimitMiddleware;
}
