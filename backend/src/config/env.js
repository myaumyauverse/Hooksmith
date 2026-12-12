// Why: the only place that reads process.env. Every setting is validated once at boot with zod,
// so a typo in .env stops the server with a clear message instead of failing later at runtime.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { normalizeIp } from '../lib/rateLimiter.js';

// z.coerce.boolean() treats any non-empty string as true ("false" -> true), so parse the words explicitly.
const booleanString = z
  .enum(['true', 'false'], { error: 'must be "true" or "false"' })
  .transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z
    .string({ error: 'is required' })
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.url().default('http://localhost:5173'),
  // Default filled in after parsing (Render's own URL when hosted there, else localhost).
  PUBLIC_BASE_URL: z.url().optional(),
  // Set by Render on every web service; only used as the PUBLIC_BASE_URL fallback.
  RENDER_EXTERNAL_URL: z.url().optional(),
  BODY_LIMIT_BYTES: z.coerce.number().int().positive().default(1048576),
  MAX_HELD_CONNECTIONS: z.coerce.number().int().positive().default(200),
  MAX_HELD_CONNECTIONS_PER_BIN: z.coerce.number().int().positive().default(20),
  // Default depends on NODE_ENV, so it is filled in after parsing.
  ALLOW_PRIVATE_TARGETS: booleanString.optional(),
  MAX_REQUESTS_CEILING: z.coerce.number().int().min(10).default(5000),
  // Comment line sent on idle live streams so proxies and load balancers do not close them.
  // How often the cleanup sweep removes requests whose bin has expired or been deleted.
  CLEANUP_INTERVAL_MS: z.coerce.number().int().min(1000).default(600_000),
  SSE_HEARTBEAT_MS: z.coerce.number().int().min(10).default(25000),
  // How many reverse proxies sit in front of the app; Express then reads req.ip that many entries
  // from the right of X-Forwarded-For. Render is 3 (Cloudflare, its load balancer, an internal hop).
  // 0 by default: without a proxy, trusting that header lets any caller fake its IP.
  // "true"/"false" are kept as 1/0 for single-proxy setups.
  TRUST_PROXY: z
    .string()
    .transform((v) => (v === 'true' ? '1' : v === 'false' ? '0' : v))
    .pipe(
      z
        .string()
        .regex(/^\d+$/, 'must be a hop count (0-10), "true" or "false"')
        .transform(Number)
        .pipe(z.number().max(10, 'must be a hop count (0-10), "true" or "false"')),
    )
    .default(0),
  // Abuse limits, counted per client IP in memory (0 turns one off). Defaults are filled in after
  // parsing: off under NODE_ENV=test so the suite is not throttled, on everywhere else.
  // Hits to one bin per minute from one IP; a refused hit is not stored.
  RATE_LIMIT_HOOK_PER_MIN: z.coerce.number().int().min(0).optional(),
  // Management API calls per minute (health check and live streams excluded).
  RATE_LIMIT_API_PER_MIN: z.coerce.number().int().min(0).optional(),
  // New bins per day; stricter, because bins are the expensive thing to create in bulk.
  BIN_CREATE_PER_DAY: z.coerce.number().int().min(0).optional(),
  // Live streams one IP may hold open at once (each is one socket and one timer).
  MAX_STREAMS_PER_IP: z.coerce.number().int().min(0).optional(),
  // Comma-separated exact IPs refused everywhere with 403 (IPv4-mapped IPv6 is unwrapped).
  BLOCKED_IPS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((s) => normalizeIp(s))
        .filter(Boolean),
    )
    .pipe(z.array(z.union([z.ipv4(), z.ipv6()], { error: 'must be IP addresses' }))),
});

const RATE_LIMIT_DEFAULTS = {
  RATE_LIMIT_HOOK_PER_MIN: 120,
  RATE_LIMIT_API_PER_MIN: 300,
  BIN_CREATE_PER_DAY: 20,
  MAX_STREAMS_PER_IP: 10,
};

/**
 * Validate a plain object of env vars. Pure: throws instead of exiting, so it is unit-testable.
 * Empty strings count as "not set" so `PORT=` in .env falls back to the default.
 */
export function parseEnv(source) {
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    const lines = result.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  const env = result.data;
  // Replaying to localhost is the core dev use case; in production it is an SSRF hole.
  env.ALLOW_PRIVATE_TARGETS ??= env.NODE_ENV !== 'production';
  // Hook URLs must point at the backend. On Render that URL is known, so one less var to set by hand.
  env.PUBLIC_BASE_URL ??= env.RENDER_EXTERNAL_URL ?? 'http://localhost:5000';
  for (const [key, value] of Object.entries(RATE_LIMIT_DEFAULTS)) {
    env[key] ??= env.NODE_ENV === 'test' ? 0 : value;
  }
  return Object.freeze(env);
}

function loadEnv() {
  // Load the repo-root .env if present (Node built-in, no dotenv). Real env vars win over the file.
  // Tests skip it so a developer's .env can never point the suite at a real database.
  if (process.env.NODE_ENV !== 'test') {
    const rootEnv = fileURLToPath(new URL('../../../.env', import.meta.url));
    if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
  }
  try {
    return parseEnv(process.env);
  } catch (err) {
    // Logger is not available yet (it depends on env), so write directly and fail fast.
    console.error(err.message);
    process.exit(1);
  }
}

export const env = loadEnv();
