// Why: safe dotted-path lookup over captured request data (body.data.amount, headers.x-event,
// query.id, method, path). Reads only own properties and blocks prototype keys so untrusted
// webhooks or rule paths can never walk the prototype chain. Never throws.

const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Resolves a dotted path like `data.object.amount` or `items.0.sku` against `root`.
 * Returns `undefined` for missing keys, blocked keys, non-object intermediates, or invalid paths.
 */
export function resolvePath(root, path) {
  if (typeof path !== 'string' || !path.trim()) return undefined;
  let cur = root;
  for (const key of path.split('.')) {
    if (!key || BLOCKED_KEYS.has(key) || cur === null || typeof cur !== 'object') return undefined;
    if (Array.isArray(cur)) {
      if (!/^(0|[1-9]\d*)$/.test(key)) return undefined;
      const idx = Number(key);
      if (idx >= cur.length || !Object.hasOwn(cur, key)) return undefined;
      cur = cur[idx];
      continue;
    }
    if (!Object.hasOwn(cur, key)) return undefined;
    cur = cur[key];
  }
  return cur;
}

/**
 * Builds the evaluation context for a captured request. Binary bodies are omitted from `body`
 * because raw base64 bytes are not structured data to match rules against.
 */
export function buildRuleContext(request = {}) {
  return {
    method: request.method ?? '',
    path: request.path ?? '/',
    headers: request.headers && typeof request.headers === 'object' ? request.headers : {},
    query: request.query && typeof request.query === 'object' ? request.query : {},
    body: request.isBinary ? undefined : (request.parsedBody ?? request.rawBody ?? ''),
    seq: request.seq ?? 0,
  };
}

/**
 * Resolves a rule condition path against a request context. Header lookups are case-insensitive
 * (`headers.X-Hub-Event` reads `headers['x-hub-event']`), matching stored lowercased headers.
 */
export function resolveRequestPath(ctx, path) {
  if (typeof path !== 'string' || !path.trim()) return undefined;
  if (path.startsWith('headers.')) {
    const headerName = path.slice('headers.'.length);
    if (!headerName || BLOCKED_KEYS.has(headerName)) return undefined;
    const headers = ctx?.headers;
    if (!headers || typeof headers !== 'object') return undefined;
    if (Object.hasOwn(headers, headerName)) return headers[headerName];
    const lower = headerName.toLowerCase();
    if (BLOCKED_KEYS.has(lower)) return undefined;
    return Object.hasOwn(headers, lower) ? headers[lower] : undefined;
  }
  return resolvePath(ctx, path);
}
