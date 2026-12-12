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
