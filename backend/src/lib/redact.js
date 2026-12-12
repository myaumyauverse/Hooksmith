// Why: privacy at ingest. Configured headers and JSON body paths are replaced with "[REDACTED]"
// before the request is saved or streamed, so the secret never reaches MongoDB, the live stream,
// exports, "Copy as cURL" or the diff (they all read the stored document).
//
// Paths are dot-separated keys (`card.number`, `items.0.token`), with `*` matching every key or index
// at one level (`items.*.token`). No regex, no eval. Only own properties are followed, and the
// segments `__proto__`, `constructor` and `prototype` are refused when the path is saved.

export const REDACTED = '[REDACTED]';
export const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
export const PATH_RE = /^(?:[A-Za-z0-9_-]+|\*)(?:\.(?:[A-Za-z0-9_-]+|\*))*$/;
export const MAX_PATH_LENGTH = 200;

/** Headers that carry credentials; the UI's "Redact auth headers" preset adds these. */
export const AUTH_HEADERS = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'x-api-key',
  'x-auth-token',
  'api-key',
];

export const isValidPath = (path) =>
  typeof path === 'string' &&
  path.length <= MAX_PATH_LENGTH &&
  PATH_RE.test(path) &&
  !path.split('.').some((seg) => FORBIDDEN_SEGMENTS.has(seg));

/** @returns {{ headers: object, changed: boolean }} a copy; header names are already lowercase */
export function redactHeaders(headers, names) {
  const wanted = new Set((names ?? []).map((n) => n.toLowerCase()));
  let changed = false;
  const out = {};
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (wanted.has(name.toLowerCase())) {
      out[name] = Array.isArray(value) ? value.map(() => REDACTED) : REDACTED;
      changed = true;
    } else out[name] = value;
  }
  return { headers: out, changed };
}

const isContainer = (v) => v !== null && typeof v === 'object';

/** Copies only the containers on the way to a match; everything else is shared. */
function redactAt(node, segments, i) {
  if (!isContainer(node)) return { node, changed: false };
  const seg = segments[i];
  const last = i === segments.length - 1;
  // Arrays only take numeric indexes: `length` is an own property of every array, not data.
  const isKey = (k) =>
    Array.isArray(node) ? /^\d+$/.test(k) && Number(k) < node.length : Object.hasOwn(node, k);
  const keys =
    seg === '*' ? Object.keys(node) : isKey(seg) && !FORBIDDEN_SEGMENTS.has(seg) ? [seg] : [];
  let copy = null;
  for (const key of keys) {
    const { node: next, changed } = last
      ? { node: REDACTED, changed: true }
      : redactAt(node[key], segments, i + 1);
    if (changed) {
      copy ??= Array.isArray(node) ? [...node] : { ...node };
      // defineProperty: a key named "__proto__" (own data from JSON.parse) stays data, never a prototype.
      Object.defineProperty(copy, key, {
        value: next,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return copy ? { node: copy, changed: true } : { node, changed: false };
}

/** @returns {{ value: unknown, changed: boolean }} value is a redacted copy (input untouched) */
export function redactPaths(value, paths) {
  let current = value;
  let changed = false;
  for (const path of paths ?? []) {
    if (!isValidPath(path)) continue;
    const result = redactAt(current, path.split('.'), 0);
    current = result.node;
    changed ||= result.changed;
  }
  return { value: current, changed };
}

function formText(obj) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(obj)) {
    for (const v of Array.isArray(value) ? value : [value]) params.append(key, String(v));
  }
  return params.toString();
}

/**
 * Applies a bin's redaction config to a record about to be saved.
 * @param {{ headers: object, rawBody: string, parsedBody: unknown, isBinary: boolean,
 *           contentType?: string }} record
 * @param {{ headers?: string[], bodyPaths?: string[] }} config
 * @returns {object} the record (a copy when anything changed), with `redacted: true` if so
 */
export function redactRecord(record, config) {
  if (!config || (!config.headers?.length && !config.bodyPaths?.length)) return record;
  const out = { ...record };
  const h = redactHeaders(record.headers, config.headers);
  out.headers = h.headers;
  let changed = h.changed;

  if (config.bodyPaths?.length && isContainer(record.parsedBody) && !record.isBinary) {
    const b = redactPaths(record.parsedBody, config.bodyPaths);
    if (b.changed) {
      out.parsedBody = b.value;
      // The raw text is what most views show, so it must not keep the secret either. JSON is written
      // back compactly; a form body is rebuilt from the parsed fields.
      const isForm = String(record.contentType ?? '').includes('x-www-form-urlencoded');
      out.rawBody = isForm ? formText(b.value) : JSON.stringify(b.value);
      changed = true;
    }
  }
  if (changed) out.redacted = true;
  return changed ? out : record;
}
