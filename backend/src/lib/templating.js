// Why: lets a bin's response body echo parts of the request ({{request.body.id}}, {{hit}}, {{uuid}}).
// It never runs code: no eval, no Function, no user regex. A tag is either a fixed helper or a dotted
// path read one own property at a time, so `constructor`, `__proto__` and the prototype chain are
// out of reach. It never throws either: a missing path renders as '' and an unclosed tag stays text.
// No imports on purpose: the frontend imports this same file for the live preview.

export const MAX_OUTPUT = 100 * 1024;
const RANDOM_INT_MAX = 999_999;
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function plainVars(bin) {
  const raw = bin?.vars;
  const out = {};
  if (!raw) return out;
  const entries = raw instanceof Map ? raw.entries() : Object.entries(raw);
  for (const [k, v] of entries) {
    if (!BLOCKED_KEYS.has(k) && typeof v === 'string') {
      Object.defineProperty(out, k, {
        value: v,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  }
  return out;
}

/**
 * The only data a template can see. Takes a stored request (backend document or the API's JSON)
 * and optionally its bin (for `vars`).
 * @param {{ method?: string, path?: string, headers?: object, query?: object, parsedBody?: unknown,
 *           rawBody?: string, isBinary?: boolean, seq?: number }} [request]
 * @param {{ vars?: Map|object }} [bin]
 */
export function buildContext(request = {}, bin = null) {
  return {
    request: {
      method: request.method ?? '',
      path: request.path ?? '',
      headers: request.headers ?? {},
      query: request.query ?? {},
      // A binary body is stored as base64, which is not what a template author means by the body.
      body: request.isBinary ? '' : (request.parsedBody ?? request.rawBody ?? ''),
    },
    hit: request.seq ?? 0,
    vars: plainVars(bin),
  };
}

function lookup(ctx, path) {
  let cur = ctx;
  for (const key of path.split('.')) {
    if (BLOCKED_KEYS.has(key) || cur === null || typeof cur !== 'object') return undefined;
    if (!Object.hasOwn(cur, key)) return undefined;
    cur = cur[key];
  }
  return cur;
}

function toText(value) {
  if (value === undefined || value === null) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function randomInt(args, rng) {
  if (args.length === 0) return Math.floor(rng() * (RANDOM_INT_MAX + 1));
  const [min, max] = args.map(Number);
  if (args.length !== 2 || !Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
    return '';
  }
  return min + Math.floor(rng() * (max - min + 1));
}

function evaluate(expr, ctx, env) {
  const [name, ...args] = expr.trim().split(/\s+/);
  switch (name) {
    case 'uuid':
      return env.uuid();
    case 'now':
      return new Date(env.now()).toISOString();
    case 'timestamp':
      return String(env.now());
    case 'random.int':
      return String(randomInt(args, env.rng));
    default:
      return args.length ? '' : toText(lookup(ctx, name));
  }
}

/** Applies options.encode; a value it cannot encode (a lone surrogate) becomes '', never a throw. */
function encodeValue(env, value, info) {
  if (!env.encode) return value;
  try {
    return String(env.encode(value, info));
  } catch {
    return '';
  }
}

/**
 * @param {string} template
 * @param {object} ctx  from buildContext
 * @param {{ maxLength?: number, now?: () => number, uuid?: () => string, rng?: () => number,
 *           encode?: (value: string, info: { expr: string, atStart: boolean }) => string }} [options]
 *   now, uuid and rng are injectable for tests; encode transforms each inserted value (URL-encoding
 *   for URL templates), never the template's own text
 * @returns {string} at most maxLength characters
 */
export function render(template, ctx, options = {}) {
  if (typeof template !== 'string') return '';
  const env = {
    maxLength: MAX_OUTPUT,
    now: Date.now,
    uuid: () => globalThis.crypto.randomUUID(),
    rng: Math.random,
    ...options,
  };
  let out = '';
  let i = 0;
  // Stops as soon as the cap is reached, so a template repeating a 1MB {{request.body}} costs one copy.
  while (i < template.length && out.length < env.maxLength) {
    const open = template.indexOf('{{', i);
    const close = open === -1 ? -1 : template.indexOf('}}', open + 2);
    if (close === -1) {
      out += template.slice(i);
      break;
    }
    const expr = template.slice(open + 2, close);
    const value = evaluate(expr, ctx, env);
    out += template.slice(i, open) + encodeValue(env, value, { expr, atStart: open === 0 });
    i = close + 2;
  }
  return out.slice(0, env.maxLength);
}
