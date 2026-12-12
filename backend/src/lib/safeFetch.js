// Why: the one way the server sends HTTP to a user-chosen URL (replay now, rule actions in M11,
// monitors in M16). Every outbound request gets the same protections:
//  - ssrfGuard on the first URL and on every redirect hop (redirects are followed by hand),
//  - one timeout for the whole exchange, headers and body included,
//  - hop-by-hop and invalid headers dropped before sending,
//  - only the first `maxBytes` of the answer read, so a huge or endless body cannot fill memory,
//  - never throws: failures come back as `error: { code, message }`.
// Known gap: fetch resolves the hostname again after the guard checked it, so a DNS server that
// changes its answer between the two lookups (DNS rebinding) can slip past. See LIMITATIONS.md.
import { performance } from 'node:perf_hooks';
import { env } from '../config/env.js';
import { HOP_BY_HOP, isSafeHeaderName, isSafeHeaderValue } from './headers.js';
import { checkTarget } from './ssrfGuard.js';

export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_MAX_BYTES = 2048;
export const DEFAULT_MAX_REDIRECTS = 3;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
// Credentials must not follow a redirect to another origin (the fetch spec does the same).
const CROSS_ORIGIN_DROP = new Set(['authorization', 'cookie', 'proxy-authorization']);

// undici errors carry the socket error code on `cause`.
const NETWORK_CODES = {
  ECONNREFUSED: 'ECONNREFUSED',
  ECONNRESET: 'ECONNRESET',
  ENOTFOUND: 'ENOTFOUND',
  EAI_AGAIN: 'ENOTFOUND',
  EHOSTUNREACH: 'EHOSTUNREACH',
  ENETUNREACH: 'EHOSTUNREACH',
  ETIMEDOUT: 'TIMEOUT',
  UND_ERR_CONNECT_TIMEOUT: 'TIMEOUT',
  UND_ERR_HEADERS_TIMEOUT: 'TIMEOUT',
  UND_ERR_BODY_TIMEOUT: 'TIMEOUT',
  UND_ERR_SOCKET: 'ECONNRESET',
};

/** Keep only headers that are safe to send: valid name/value, not hop-by-hop. Lower-cases names. */
export function sanitizeHeaders(headers = {}) {
  const out = {};
  for (const [rawName, rawValue] of Object.entries(headers ?? {})) {
    const name = String(rawName).toLowerCase();
    const value = Array.isArray(rawValue) ? rawValue.join(', ') : String(rawValue ?? '');
    if (HOP_BY_HOP.has(name) || !isSafeHeaderName(name) || !isSafeHeaderValue(value)) continue;
    out[name] = value;
  }
  return out;
}

// Read at most maxBytes from the body stream, then stop the download.
async function readCapped(response, maxBytes) {
  if (!response.body) return { bodySnippet: '', truncated: false };
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  let truncated = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
      if (total > maxBytes) {
        truncated = true;
        break;
      }
    }
  } finally {
    // Cancelling closes the connection instead of downloading the rest. Errors here are not useful.
    reader.cancel().catch(() => {});
  }
  const bytes = Buffer.concat(chunks).subarray(0, maxBytes);
  return { bodySnippet: bytes.toString('utf8'), truncated };
}

function toError(err, timedOut) {
  if (timedOut) return { code: 'TIMEOUT', message: 'target did not answer in time' };
  // fetch refuses ports on the fetch spec's "bad ports" list (1, 22, 25, 6000...) before connecting.
  if (err?.cause?.message === 'bad port') {
    return { code: 'BLOCKED_PORT', message: 'fetch does not allow this port' };
  }
  const causeCode = err?.cause?.code ?? err?.code;
  const code = NETWORK_CODES[causeCode] ?? 'FETCH_FAILED';
  return { code, message: err?.cause?.message || err?.message || 'request failed' };
}

/**
 * Send one guarded HTTP request. Never throws.
 * @returns {Promise<{status: number|null, headers: object, bodySnippet: string, truncated: boolean,
 *   latencyMs: number, finalUrl: string|null, error: null|{code: string, message: string}}>}
 */
export async function safeFetch(
  url,
  {
    method = 'GET',
    headers = {},
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
    maxRedirects = DEFAULT_MAX_REDIRECTS,
    allowPrivate = env.ALLOW_PRIVATE_TARGETS,
    lookup,
    fetchImpl = globalThis.fetch,
  } = {},
) {
  const started = performance.now();
  const result = (fields) => ({
    status: null,
    headers: {},
    bodySnippet: '',
    truncated: false,
    finalUrl: null,
    error: null,
    ...fields,
    latencyMs: Math.round(performance.now() - started),
  });

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let currentMethod = String(method).toUpperCase();
  let currentHeaders = sanitizeHeaders(headers);
  let currentBody = body;
  let target = url;
  let status = null;

  try {
    for (let hop = 0; ; hop += 1) {
      const check = await checkTarget(target, { allowPrivate, lookup });
      if (!check.ok) return result({ status, error: { code: check.code, message: check.message } });
      const current = check.url;

      // fetch refuses a body on GET/HEAD; a captured GET with a body is replayed without it.
      const sendBody =
        currentMethod === 'GET' || currentMethod === 'HEAD' ? undefined : currentBody;
      const response = await fetchImpl(current.href, {
        method: currentMethod,
        headers: currentHeaders,
        body: sendBody,
        redirect: 'manual',
        signal: controller.signal,
      });
      status = response.status;

      const location = response.headers.get('location');
      if (!REDIRECT_STATUSES.has(response.status) || !location) {
        const { bodySnippet, truncated } = await readCapped(response, maxBytes);
        return result({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          bodySnippet,
          truncated,
          finalUrl: current.href,
        });
      }

      response.body?.cancel().catch(() => {});
      if (hop >= maxRedirects) {
        return result({
          status,
          finalUrl: current.href,
          error: { code: 'TOO_MANY_REDIRECTS', message: `more than ${maxRedirects} redirects` },
        });
      }

      let next;
      try {
        next = new URL(location, current);
      } catch {
        return result({ status, error: { code: 'INVALID_URL', message: 'bad redirect location' } });
      }
      // 303 always becomes GET; 301/302 turn a POST into GET (what browsers and curl -L do).
      const toGet =
        (response.status === 303 && currentMethod !== 'HEAD') ||
        ((response.status === 301 || response.status === 302) && currentMethod === 'POST');
      if (toGet) {
        currentMethod = 'GET';
        currentBody = undefined;
        currentHeaders = Object.fromEntries(
          Object.entries(currentHeaders).filter(([name]) => name !== 'content-type'),
        );
      }
      if (next.origin !== current.origin) {
        currentHeaders = Object.fromEntries(
          Object.entries(currentHeaders).filter(([name]) => !CROSS_ORIGIN_DROP.has(name)),
        );
      }
      target = next;
    }
  } catch (err) {
    return result({ status, error: toError(err, timedOut) });
  } finally {
    clearTimeout(timer);
  }
}
