// Why: decides what the catcher sends back for a bin. Pure and framework-free so later milestones
// (templating in M7, Hold & Respond in M15) extend these functions instead of the controller.
// Nothing here throws: a broken stored value falls back to a safe default, because the catcher must not fail.
import { isReservedResponseHeader, isSafeHeaderName, isSafeHeaderValue } from '../lib/headers.js';
import { buildContext, render } from '../lib/templating.js';

export const DEFAULT_RESPONSE = Object.freeze({
  status: 200,
  contentType: 'application/json',
  body: '{"ok":true}',
});

// Permissive on purpose: a bin is a public test endpoint, and browser-based senders must be able to
// read its response. No credentials are involved, so a wildcard origin is safe.
const CORS_HEADERS = Object.freeze({
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': '*',
});
const PREFLIGHT_METHODS = 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS';
const PREFLIGHT_MAX_AGE_S = '86400';
// A comma-separated list of header names, e.g. "content-type, x-signature".
const HEADER_LIST_RE = /^[!#$%&'*+.^_`|~0-9a-z-]+(\s*,\s*[!#$%&'*+.^_`|~0-9a-z-]+)*$/i;

const validStatus = (s) => Number.isInteger(s) && s >= 200 && s <= 599;
// Same guard as the PATCH validator: a header value with CR/LF must never reach res.type().
const validContentType = (t) => typeof t === 'string' && t.length > 0 && !/[\r\n]/.test(t);

const corsEnabled = (bin) => bin?.response?.cors !== false;

/** The configured custom headers that are still safe to send; anything else is skipped. */
function customHeaders(list) {
  const out = {};
  if (!Array.isArray(list)) return out;
  for (const { key, value } of list) {
    if (isSafeHeaderName(key) && !isReservedResponseHeader(key) && isSafeHeaderValue(value)) {
      out[key] = value;
    }
  }
  return out;
}

/**
 * @param {{ response?: object }} bin
 * @returns {{ status: number, contentType: string, body: string, headers: Record<string,string> }}
 *   headers: CORS (when enabled) first, then custom headers, which may override them, then the
 *   fixed sandbox CSP
 */
export function buildResponse(bin) {
  const cfg = bin?.response ?? {};
  return {
    status: validStatus(cfg.status) ? cfg.status : DEFAULT_RESPONSE.status,
    contentType: validContentType(cfg.contentType) ? cfg.contentType : DEFAULT_RESPONSE.contentType,
    body: typeof cfg.body === 'string' ? cfg.body : DEFAULT_RESPONSE.body,
    headers: {
      ...(corsEnabled(bin) ? CORS_HEADERS : {}),
      ...customHeaders(cfg.headers),
      // A bin may answer text/html built from request data, served from the app's own origin. As a
      // sandboxed document it gets an opaque origin, so it cannot read the app's stored manage tokens.
      'Content-Security-Policy': 'sandbox',
    },
  };
}

/**
 * Builds an overridden response from a matching rule's `respond` action. Templating is always
 * enabled for rule responses; headers merge on top of the bin's base headers while keeping CSP
 * sandboxed. Never throws.
 */
export function buildRuleResponse(bin, action, record) {
  const base = buildResponse(bin);
  if (!action || action.type !== 'respond') return base;
  const status = validStatus(action.status) ? action.status : base.status;
  const contentType = validContentType(action.contentType) ? action.contentType : base.contentType;
  const rawBody = typeof action.body === 'string' ? action.body : base.body;
  let body = rawBody;
  try {
    body = render(rawBody, buildContext(record, bin));
  } catch {
    body = rawBody;
  }
  const baseHeaders = { ...base.headers };
  delete baseHeaders['Content-Security-Policy'];
  return {
    status,
    contentType,
    body,
    headers: {
      ...baseHeaders,
      ...customHeaders(action.headers),
      'Content-Security-Policy': 'sandbox',
    },
  };
}

/**
 * Builds a manual reply for Hold & Respond (M15), keeping CORS and CSP sandbox intact.
 */
export function buildManualResponse(bin, reply = {}) {
  const base = buildResponse(bin);
  const status = validStatus(reply.status) ? reply.status : DEFAULT_RESPONSE.status;
  const contentType = validContentType(reply.contentType)
    ? reply.contentType
    : DEFAULT_RESPONSE.contentType;
  const body = typeof reply.body === 'string' ? reply.body : '';
  const baseHeaders = { ...base.headers };
  delete baseHeaders['Content-Security-Policy'];
  return {
    status,
    contentType,
    body,
    headers: {
      ...baseHeaders,
      ...customHeaders(reply.headers),
      'Content-Security-Policy': 'sandbox',
    },
  };
}

/**
 * The body to send for one stored request: rendered when the bin has templating on, else as is.
 * Falls back to the template text if rendering fails, because the catcher must not fail.
 * @param {object} bin
 * @param {string} body  from buildResponse
 * @param {object} record  the stored CapturedRequest
 */
export function renderBody(bin, body, record) {
  if (bin?.response?.templating !== true) return body;
  try {
    return render(body, buildContext(record, bin));
  } catch {
    return body;
  }
}

/**
 * A CORS preflight is an OPTIONS request carrying Origin and Access-Control-Request-Method. A plain
 * OPTIONS (curl -X OPTIONS) is not one, and gets the bin's normal response like any other method.
 * @param {object} bin
 * @param {string} method
 * @param {Record<string,string>} headers  lowercased request headers
 */
export function isPreflight(bin, method, headers = {}) {
  return (
    corsEnabled(bin) &&
    method === 'OPTIONS' &&
    Boolean(headers.origin) &&
    Boolean(headers['access-control-request-method'])
  );
}

/** Headers for a 204 preflight answer. Requested header names are echoed only if well-formed. */
export function buildPreflightHeaders(headers = {}) {
  const out = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': PREFLIGHT_METHODS,
    'Access-Control-Max-Age': PREFLIGHT_MAX_AGE_S,
  };
  const requested = headers['access-control-request-headers'];
  if (typeof requested === 'string' && requested.length <= 1000 && HEADER_LIST_RE.test(requested)) {
    out['Access-Control-Allow-Headers'] = requested;
  }
  return out;
}
