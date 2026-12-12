// Why: the one way the server sends HTTP to a user-chosen URL (replay now, rule actions in M11,
// monitors in M16). Every outbound request gets the same protections:
//  - ssrfGuard on the first URL and on every redirect hop (redirects are followed by hand),
//  - DNS pinning: connections use only the addresses validated by ssrfGuard (stops DNS rebinding),
//  - one timeout for the whole exchange, headers and body included,
//  - hop-by-hop and invalid headers dropped before sending,
//  - only the first `maxBytes` of the answer read, so a huge or endless body cannot fill memory,
//  - never throws: failures come back as `error: { code, message }`.
import http from 'node:http';
import https from 'node:https';
import { Readable } from 'node:stream';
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
// WHATWG Fetch spec "bad ports" list so pinned Node requests refuse the same unsafe ports as fetch().
const BAD_PORTS = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102,
  103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465,
  512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993,
  995, 1719, 1720, 1723, 2049, 3659, 4045, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669,
  6697, 10080,
]);

/** Returns a net.connect `lookup` callback pinned to the already-validated IP addresses. */
export function makePinnedLookup(addresses) {
  return (_hostname, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const opts = typeof options === 'function' ? {} : (options ?? {});
    if (opts.all) {
      process.nextTick(() => cb(null, addresses));
      return;
    }
    const wanted =
      opts.family === 4 || opts.family === 6
        ? (addresses.find((a) => a.family === opts.family) ?? addresses[0])
        : addresses[0];
    process.nextTick(() => cb(null, wanted.address, wanted.family));
  };
}

function toWebHeaders(rawHeaders) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(rawHeaders ?? {})) {
    if (Array.isArray(v)) {
      for (const item of v) headers.append(k, item);
    } else if (v !== undefined) {
      headers.set(k, String(v));
    }
  }
  return headers;
}

const BODYLESS_STATUSES = new Set([204, 205, 304]);

/** Sends one HTTP(S) request without following redirects, using a pinned lookup when provided. */
function pinnedRequest(url, { method, headers, body, signal, addresses }) {
  const u = new URL(url);
  const port = Number(u.port) || (u.protocol === 'https:' ? 443 : 80);
  if (BAD_PORTS.has(port)) {
    return Promise.reject(Object.assign(new Error('bad port'), { cause: { message: 'bad port' } }));
  }
  const hostname =
    u.hostname.startsWith('[') && u.hostname.endsWith(']') ? u.hostname.slice(1, -1) : u.hostname;
  const transport = u.protocol === 'https:' ? https : http;
  const lookup = addresses?.length ? makePinnedLookup(addresses) : undefined;

  return new Promise((resolve, reject) => {
    let settled = false;
    const req = transport.request(
      {
        protocol: u.protocol,
        hostname,
        port,
        path: `${u.pathname}${u.search}`,
        method,
        headers,
        signal,
        // Never pool sockets across targets: every request uses the fresh pinned lookup above.
        agent: false,
        ...(lookup ? { lookup } : {}),
      },
      (res) => {
        settled = true;
        const status = res.statusCode ?? 200;
        const webHeaders = toWebHeaders(res.headers);
        if (BODYLESS_STATUSES.has(status) || method === 'HEAD') {
          res.resume();
          resolve(
            new Response(null, {
              status,
              statusText: res.statusMessage ?? '',
              headers: webHeaders,
            }),
          );
          return;
        }
        resolve(
          new Response(Readable.toWeb(res), {
            status,
            statusText: res.statusMessage ?? '',
            headers: webHeaders,
          }),
        );
      },
    );
    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    if (body !== undefined) req.end(body);
    else req.end();
  });
}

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
    fetchImpl,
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
      const response = fetchImpl
        ? await fetchImpl(current.href, {
            method: currentMethod,
            headers: currentHeaders,
            body: sendBody,
            redirect: 'manual',
            signal: controller.signal,
          })
        : await pinnedRequest(current.href, {
            method: currentMethod,
            headers: currentHeaders,
            body: sendBody,
            signal: controller.signal,
            addresses: check.addresses,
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
