// Why: the catcher must store whatever a sender throws at it, exactly as received, and never fail.
// So the raw bytes are always kept (as UTF-8 text, or base64 when they are not valid text), and the
// parsed view is a best-effort extra: null whenever parsing is not possible or not meaningful.
import { isUtf8 } from 'node:buffer';

const EMPTY = Object.freeze({ rawBody: '', isBinary: false, parsedBody: null, sizeBytes: 0 });

/** "Application/JSON; charset=utf-8" -> "application/json" */
export function mimeOf(contentType) {
  return String(contentType ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

const isJsonMime = (mime) => mime === 'application/json' || mime.endsWith('+json');

// NUL bytes are valid UTF-8 but mean binary data in practice (images, protobuf, gzip...).
const looksBinary = (buf) => !isUtf8(buf) || buf.includes(0);

function parseJson(text) {
  try {
    // JSON.parse defines "__proto__" as an own property, so it cannot pollute Object.prototype.
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function parseForm(text) {
  const out = new Map();
  for (const [key, value] of new URLSearchParams(text)) {
    if (!out.has(key)) out.set(key, value);
    else out.set(key, [].concat(out.get(key), value)); // repeated keys become arrays
  }
  // fromEntries creates own properties, so a "__proto__" key is stored as data, not a prototype.
  return Object.fromEntries(out);
}

/**
 * @param {Buffer|unknown} body  raw body from express.raw(); anything that is not a Buffer counts as empty
 * @param {string} [contentType]
 * @returns {{ rawBody: string, isBinary: boolean, parsedBody: unknown, sizeBytes: number }}
 */
export function parseBody(body, contentType) {
  if (!Buffer.isBuffer(body) || body.length === 0) return { ...EMPTY };
  const sizeBytes = body.length;

  if (looksBinary(body)) {
    return { rawBody: body.toString('base64'), isBinary: true, parsedBody: null, sizeBytes };
  }

  const rawBody = body.toString('utf8');
  const mime = mimeOf(contentType);
  let parsedBody = null;
  if (isJsonMime(mime)) parsedBody = parseJson(rawBody);
  else if (mime === 'application/x-www-form-urlencoded') parsedBody = parseForm(rawBody);
  // multipart, text, xml and unknown types: the raw text is the useful view, nothing to parse.

  return { rawBody, isBinary: false, parsedBody, sizeBytes };
}
