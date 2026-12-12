// Why: one place that shows every top-level route prefix and the abuse controls in front of them.
// The catcher (/hook) is mounted separately from /api because it needs the raw request body, not
// express.json(). Guards are built per app (createRoutes), so tests can build one with tiny limits.
import { Router } from 'express';
import express from 'express';
import cors from 'cors';
import { env } from '../config/env.js';
import { normalizeIp } from '../lib/rateLimiter.js';
import { blockIps, rateLimit } from '../middleware/abuse.js';
import { apiRoutes } from './apiRoutes.js';
import { hookRoutes } from './hookRoutes.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// Load balancer probes and long-lived live streams are not "calls"; preflights would only double
// every count (and a 429 on a preflight shows up in the browser as an opaque CORS failure).
const isUnmetered = (req) =>
  req.method === 'OPTIONS' ||
  (req.method === 'GET' && (req.path === '/health' || req.path.endsWith('/stream')));

/** First path segment under /hook, i.e. the bin slug (lowercased like the lookup). */
const hookSlug = (req) => (req.path.split('/')[1] ?? '').toLowerCase();

/**
 * @param {{ limits?: { hookPerMin?: number, apiPerMin?: number, binCreatePerDay?: number },
 *           blockedIps?: string[], now?: () => number }} [options]  limits of 0 are off
 */
export function createRoutes({ limits = {}, blockedIps = [], now } = {}) {
  const routes = Router();

  const apiLimit = rateLimit({ limit: limits.apiPerMin ?? 0, windowMs: MINUTE, now });
  const binCreateLimit = rateLimit({
    limit: limits.binCreatePerDay ?? 0,
    windowMs: DAY,
    code: 'BIN_CREATE_LIMITED',
    message: 'Too many bins created from this address today, try again later',
    now,
  });
  // Per IP and bin: one noisy sender cannot starve other bins, and a bin shared by many senders
  // (a real webhook provider fans out from many IPs) is not capped as a whole.
  const hookLimit = rateLimit({
    limit: limits.hookPerMin ?? 0,
    windowMs: MINUTE,
    key: (req) => `${normalizeIp(req.ip)}|${hookSlug(req)}`,
    now,
  });

  routes.use(blockIps(blockedIps));

  // The management API only serves our own frontend; bins set their own CORS policy for /hook (M5).
  // Retry-After is exposed so the UI can say how long to wait after a 429.
  // 256kb covers the largest JSON we accept (a 100KB response body template plus settings).
  routes.use(
    '/api',
    cors({ origin: env.CORS_ORIGIN, exposedHeaders: ['Retry-After'] }),
    (req, res, next) => (isUnmetered(req) ? next() : apiLimit(req, res, next)),
    (req, res, next) =>
      req.method === 'POST' && req.path === '/bins' ? binCreateLimit(req, res, next) : next(),
    express.json({ limit: '256kb' }),
    apiRoutes,
  );
  routes.use('/hook', hookLimit, hookRoutes);
  return routes;
}

/** Limits as configured in the environment. */
export const envGuards = () => ({
  limits: {
    hookPerMin: env.RATE_LIMIT_HOOK_PER_MIN,
    apiPerMin: env.RATE_LIMIT_API_PER_MIN,
    binCreatePerDay: env.BIN_CREATE_PER_DAY,
  },
  blockedIps: env.BLOCKED_IPS,
});
