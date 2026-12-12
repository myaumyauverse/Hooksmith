// Why: one place that shows every top-level route prefix and the abuse controls in front of them.
// The catcher (/hook) is mounted separately from /api because it needs the raw request body, not
// express.json(). Guards are built per app (createRoutes), so tests can build one with tiny limits.
import { Router } from 'express';
import express from 'express';
import cors from 'cors';
import { env } from '../config/env.js';
import { normalizeIp } from '../lib/rateLimiter.js';
import { blockIps, capConcurrent, rateLimit } from '../middleware/abuse.js';
import { apiRoutes } from './apiRoutes.js';
import { hookRoutes } from './hookRoutes.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// Load balancer probes and long-lived live streams are not "calls"; preflights would only double
// every count (and a 429 on a preflight shows up in the browser as an opaque CORS failure).
const isStream = (req) => req.method === 'GET' && req.path.endsWith('/stream');
const isDocs = (req) =>
  req.method === 'GET' && (req.path === '/docs' || req.path.startsWith('/docs/'));
const isUnmetered = (req) =>
  req.method === 'OPTIONS' || req.path === '/health' || isStream(req) || isDocs(req);

// Express matches routes case-insensitively and with an optional trailing slash, so the check
// must too: "/bins/" and "/BINS" reach createBin as well.
const isBinCreate = (req) =>
  req.method === 'POST' && req.path.replace(/\/+$/, '').toLowerCase() === '/bins';

const SLUG_KEY = /^[a-z0-9-]{1,64}$/;
/**
 * The bin slug a /hook path will be looked up as: percent-decoded and lowercased like Express and
 * findActiveBin do, so "/hook/%61bc" and "/hook/ABC" share the window of "/hook/abc". Anything that
 * cannot be a slug shares one bucket, so random long paths cannot create big or many keys.
 */
export function hookSlugKey(path) {
  let segment = path.split('/')[1] ?? '';
  try {
    segment = decodeURIComponent(segment);
  } catch {
    return '?';
  }
  segment = segment.toLowerCase();
  return SLUG_KEY.test(segment) ? segment : '?';
}

/** How many times the per-bin hook limit one IP may send in total across all bins. */
const HOOK_IP_FACTOR = 10;

/**
 * @param {{ limits?: { hookPerMin?: number, apiPerMin?: number, binCreatePerDay?: number,
 *           streamsPerIp?: number }, blockedIps?: string[], now?: () => number }} [options]
 *   limits of 0 are off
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
    key: (req) => `${normalizeIp(req.ip)}|${hookSlugKey(req.path)}`,
    now,
  });
  // And per IP across all bins, so cycling through slugs (each a database lookup) is bounded too.
  const hookIpLimit = rateLimit({
    limit: (limits.hookPerMin ?? 0) * HOOK_IP_FACTOR,
    windowMs: MINUTE,
    now,
  });
  // Open live streams per IP. Streams are not counted by the API limit (one stream is one long
  // call), so this is what stops one client from holding hundreds of them.
  const streamCap = capConcurrent({ limit: limits.streamsPerIp ?? 0 });

  routes.use(blockIps(blockedIps));

  // The management API only serves our own frontend; bins set their own CORS policy for /hook (M5).
  // Retry-After is exposed so the UI can say how long to wait after a 429.
  // 256kb covers the largest JSON we accept (a 100KB response body template plus settings).
  routes.use(
    '/api',
    cors({ origin: env.CORS_ORIGIN, exposedHeaders: ['Retry-After'] }),
    (req, res, next) => (isUnmetered(req) ? next() : apiLimit(req, res, next)),
    (req, res, next) => (isStream(req) ? streamCap(req, res, next) : next()),
    (req, res, next) => (isBinCreate(req) ? binCreateLimit(req, res, next) : next()),
    express.json({ limit: '256kb' }),
    apiRoutes,
  );
  routes.use('/hook', hookIpLimit, hookLimit, hookRoutes);
  // For tests and diagnostics: how many windows each hook limiter holds.
  routes.hookLimiters = [hookLimit.limiter, hookIpLimit.limiter];
  return routes;
}

/** Limits as configured in the environment. */
export const envGuards = () => ({
  limits: {
    hookPerMin: env.RATE_LIMIT_HOOK_PER_MIN,
    apiPerMin: env.RATE_LIMIT_API_PER_MIN,
    binCreatePerDay: env.BIN_CREATE_PER_DAY,
    streamsPerIp: env.MAX_STREAMS_PER_IP,
  },
  blockedIps: env.BLOCKED_IPS,
});
