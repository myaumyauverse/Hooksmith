// Why: forwards captured webhook requests from SSE to a local target server with hop-by-hop
// header sanitization and non-fatal error reporting when the target is down.
import { performance } from 'node:perf_hooks';

export const DEFAULT_FORWARD_TIMEOUT_MS = 10_000;

// Duplicated from backend/src/lib/headers.js (HOP_BY_HOP) so @hooksmith/cli stays zero-dependency
// and never imports server packages across workspaces; plus 'expect' which Node's fetch rejects.
export const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
]);

const DROP_HEADERS = new Set([...HOP_BY_HOP, 'expect']);
const TOKEN_RE = /^[!#$%&'*+\-.^_`|~0-9a-z]+$/;
const UNSAFE_VAL_RE = /[\r\n\0]/;

/**
 * Removes hop-by-hop, `expect`, and malformed headers before re-sending via `fetch`.
 */
export function sanitizeHeaders(rawHeaders) {
  const out = {};
  for (const [rawName, rawVal] of Object.entries(rawHeaders ?? {})) {
    const name = String(rawName).trim().toLowerCase();
    if (!name || DROP_HEADERS.has(name) || !TOKEN_RE.test(name)) continue;
    if (rawVal === undefined || rawVal === null) continue;
    const value = Array.isArray(rawVal) ? rawVal.join(', ') : String(rawVal);
    if (UNSAFE_VAL_RE.test(value)) continue;
    out[name] = value;
  }
  return out;
}

function buildQueryString(captured) {
  if (typeof captured?.fullUrl === 'string') {
    const qIdx = captured.fullUrl.indexOf('?');
    if (qIdx !== -1) {
      return captured.fullUrl.slice(qIdx + 1);
    }
  }
  const q = captured?.query;
  if (!q || typeof q !== 'object') return '';
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(q)) {
    if (val === undefined || val === null) continue;
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item !== undefined && item !== null) params.append(key, String(item));
      }
    } else {
      params.append(key, String(val));
    }
  }
  return params.toString();
}

/**
 * Combines `--forward` base URL, optional `--path-prefix`, and captured path + query.
 */
export function buildTargetUrl(forwardBase, pathPrefix, captured) {
  const url = new URL(forwardBase);
  const basePath = url.pathname.replace(/\/+$/, '');
  const rawPath = typeof captured?.path === 'string' && captured.path ? captured.path : '/';
  const reqPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const prefix = pathPrefix || '';
  url.pathname = `${basePath}${prefix}${reqPath}`;

  const query = buildQueryString(captured);
  if (query) {
    url.search = url.search ? `${url.search}&${query}` : `?${query}`;
  }
  return url.toString();
}

/**
 * Reconstructs the request body for forwarding, decoding base64 for binary payloads
 * and omitting any body on GET/HEAD.
 */
export function buildForwardBody(captured) {
  const method = String(captured?.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return undefined;
  if (!captured?.rawBody) return undefined;
  return captured.isBinary ? Buffer.from(captured.rawBody, 'base64') : captured.rawBody;
}

function formatFetchError(err) {
  const causeCode = err?.cause?.code || err?.code;
  if (err?.name === 'AbortError') return 'request timed out';
  if (causeCode) return `${causeCode}: ${err.cause?.message || err.message}`;
  return err?.message || 'request failed';
}

function withTimeoutSignal(parentSignal, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;
  const onParentAbort = () => controller.abort(parentSignal?.reason);
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort(parentSignal.reason);
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  return {
    signal: controller.signal,
    wasTimedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
}

/**
 * Forwards a single captured request to the configured localhost target.
 * Never throws; network errors and timeouts return `{ ok: false, error, latencyMs }`.
 */
export async function forwardRequest(captured, options) {
  const {
    forward,
    pathPrefix = '',
    timeoutMs = DEFAULT_FORWARD_TIMEOUT_MS,
    fetchImpl = fetch,
    signal,
  } = options;

  const method = String(captured?.method || 'GET').toUpperCase();
  const targetUrl = buildTargetUrl(forward, pathPrefix, captured);
  const parsedTarget = new URL(targetUrl);
  const displayPath = `${parsedTarget.pathname}${parsedTarget.search}`;
  const headers = sanitizeHeaders(captured?.headers);
  const body = buildForwardBody(captured);

  const startedAt = performance.now();
  const guard = withTimeoutSignal(signal, timeoutMs);

  try {
    const res = await fetchImpl(targetUrl, {
      method,
      headers,
      body,
      redirect: 'manual',
      signal: guard.signal,
    });
    await res.body?.cancel?.().catch(() => {});
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
    return {
      ok: true,
      method,
      displayPath,
      targetUrl,
      status: res.status,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
    const error = guard.wasTimedOut() ? `timeout after ${timeoutMs}ms` : formatFetchError(err);
    return {
      ok: false,
      method,
      displayPath,
      targetUrl,
      status: null,
      latencyMs,
      error,
    };
  } finally {
    guard.cleanup();
  }
}

export function formatForwardLine(result) {
  if (result.ok) {
    return `${result.method} ${result.displayPath}  ${result.status}  ${result.latencyMs}ms`;
  }
  return `${result.method} ${result.displayPath}  ERR  ${result.latencyMs}ms  (${result.error})`;
}
