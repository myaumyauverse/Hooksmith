// Why: tells the user whether a webhook really came from the provider, by recomputing its HMAC with
// the shared secret. Pure and never throws: the catcher calls it on every hit of a bin with checks on,
// and a missing or garbled header is an answer ("malformed_header"), not an error.
//
// Schemes:
//   github   X-Hub-Signature-256: sha256=<hex of HMAC-SHA256(body)>
//   stripe   Stripe-Signature: t=<unix seconds>,v1=<hex of HMAC-SHA256("<t>.<body>")>[,v1=...]
//            (several v1 values appear while a secret is being rolled; any one may match)
//   generic  <config.header>: <config.prefix><hex|base64 of HMAC-<algo>(body)>
//   auto     picks one of the above from the headers present (also knows Razorpay's header)
//
// Signatures are compared as bytes with crypto.timingSafeEqual, after a length check because
// timingSafeEqual throws on different lengths. A plain === would return at the first differing
// character, and the time that takes leaks how much of a forged signature was right.
import crypto from 'node:crypto';

export const SCHEMES = Object.freeze(['auto', 'github', 'stripe', 'generic']);
export const ALGOS = Object.freeze(['sha1', 'sha256', 'sha512']);
export const ENCODINGS = Object.freeze(['hex', 'base64']);
export const STRIPE_TOLERANCE_SEC = 300;

const HEX_RE = /^(?:[0-9a-f]{2})+$/i;
const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const STRIPE_TS_RE = /^\d{1,12}$/;

// Fixed settings for headers that `auto` recognises. Razorpay is plain hex HMAC-SHA256 of the body.
const KNOWN_GENERIC = Object.freeze({
  'x-razorpay-signature': { algo: 'sha256', encoding: 'hex', prefix: '' },
});

const result = (scheme, valid, reason = null) => ({ checked: true, valid, reason, scheme });

/** A header value as one string; an array (repeated header) uses its first value. */
const headerValue = (headers, name) => {
  if (!headers || typeof headers !== 'object' || !name) return undefined;
  const key = String(name).toLowerCase();
  if (!Object.hasOwn(headers, key)) return undefined;
  const value = headers[key];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' ? first.trim() : undefined;
};

const decode = (text, encoding) => {
  if (encoding === 'hex') return HEX_RE.test(text) ? Buffer.from(text, 'hex') : null;
  return text.length > 0 && BASE64_RE.test(text) ? Buffer.from(text, 'base64') : null;
};

const hmac = (algo, secret, ...parts) => {
  const mac = crypto.createHmac(algo, secret);
  for (const part of parts) mac.update(part);
  return mac.digest();
};

/** Constant-time for equal lengths; different lengths are simply unequal (and say nothing more). */
export const safeEqual = (a, b) =>
  Buffer.isBuffer(a) && Buffer.isBuffer(b) && a.length === b.length && crypto.timingSafeEqual(a, b);

function verifyHmacHeader(scheme, value, { secret, body, algo, encoding, prefix }) {
  if (value === undefined) return result(scheme, false, 'missing_header');
  if (prefix && !value.startsWith(prefix)) return result(scheme, false, 'malformed_header');
  const given = decode(value.slice(prefix.length), encoding);
  if (!given) return result(scheme, false, 'malformed_header');
  return safeEqual(given, hmac(algo, secret, body))
    ? result(scheme, true)
    : result(scheme, false, 'mismatch');
}

function verifyStripe(value, { secret, body, nowSec, toleranceSec }) {
  if (value === undefined) return result('stripe', false, 'missing_header');
  let timestamp;
  const signatures = [];
  for (const item of value.split(',')) {
    const eq = item.indexOf('=');
    const key = item.slice(0, eq).trim();
    const val = item.slice(eq + 1).trim();
    if (eq < 1) continue;
    if (key === 't' && timestamp === undefined) timestamp = val;
    else if (key === 'v1') signatures.push(val);
  }
  if (!timestamp || !STRIPE_TS_RE.test(timestamp))
    return result('stripe', false, 'malformed_header');
  const decoded = signatures.map((s) => decode(s, 'hex')).filter(Boolean);
  if (decoded.length === 0) return result('stripe', false, 'malformed_header');

  const expected = hmac('sha256', secret, `${timestamp}.`, body);
  // Every candidate is compared, so the time taken does not reveal which one matched.
  const matched = decoded.reduce((any, sig) => safeEqual(sig, expected) || any, false);
  if (!matched) return result('stripe', false, 'mismatch');
  // Checked after the signature, like Stripe's own libraries: a correct but old signature is a
  // replay risk, and saying "stale" is more useful than "mismatch" for it.
  if (Math.abs(nowSec - Number(timestamp)) > toleranceSec) {
    return result('stripe', false, 'stale_timestamp');
  }
  return result('stripe', true);
}

function pickScheme(headers, config) {
  if (config.scheme && config.scheme !== 'auto') return config.scheme;
  if (headerValue(headers, 'stripe-signature') !== undefined) return 'stripe';
  if (headerValue(headers, 'x-hub-signature-256') !== undefined) return 'github';
  return 'generic';
}

function genericSettings(headers, config) {
  if (config.header) return { header: config.header, ...config };
  // auto with no header configured: a provider header we know, with its fixed settings.
  const known = Object.keys(KNOWN_GENERIC).find((h) => headerValue(headers, h) !== undefined);
  return known ? { ...config, header: known, ...KNOWN_GENERIC[known] } : null;
}

/**
 * @param {{ rawBody: Buffer|string, headers: object, config: { secret?: string, scheme?: string,
 *           header?: string, algo?: string, encoding?: string, prefix?: string },
 *           now?: Date, toleranceSec?: number }} input  rawBody must be the exact bytes received
 * @returns {{ checked: boolean, valid: boolean|null, reason: string|null, scheme: string|null }}
 *   reason: null when valid, else no_secret | missing_header | malformed_header | mismatch |
 *   stale_timestamp | error
 */
export function verify({ rawBody, headers, config = {}, now = new Date(), toleranceSec }) {
  try {
    const scheme = pickScheme(headers, config);
    if (!config.secret) return result(scheme, false, 'no_secret');
    const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
    const base = { secret: config.secret, body };

    if (scheme === 'stripe') {
      return verifyStripe(headerValue(headers, 'stripe-signature'), {
        ...base,
        nowSec: Math.floor(now.getTime() / 1000),
        toleranceSec: toleranceSec ?? STRIPE_TOLERANCE_SEC,
      });
    }
    if (scheme === 'github') {
      return verifyHmacHeader('github', headerValue(headers, 'x-hub-signature-256'), {
        ...base,
        algo: 'sha256',
        encoding: 'hex',
        prefix: 'sha256=',
      });
    }
    const settings = genericSettings(headers, config);
    if (!settings) return result('generic', false, 'missing_header');
    return verifyHmacHeader('generic', headerValue(headers, settings.header), {
      ...base,
      algo: ALGOS.includes(settings.algo) ? settings.algo : 'sha256',
      encoding: ENCODINGS.includes(settings.encoding) ? settings.encoding : 'hex',
      prefix: settings.prefix ?? '',
    });
  } catch {
    // Not expected (inputs are checked above), but a capture must never fail because of a check.
    return { checked: true, valid: false, reason: 'error', scheme: null };
  }
}

/** The exact bytes of a stored request body (rawBody is base64 when isBinary). */
export const storedBodyBytes = (request) =>
  Buffer.from(request.rawBody ?? '', request.isBinary ? 'base64' : 'utf8');
