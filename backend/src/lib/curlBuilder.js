// Why: "Copy as cURL" for a captured request. The output is pasted into a shell, and every part of
// it (URL, header values, body) came from whoever sent the webhook, so each one is single-quoted.
// Inside single quotes a POSIX shell expands nothing ($, `, \, ! and newlines are literal); the only
// character that needs care is the single quote itself, written as '\'' (close, escaped quote, reopen).
import { HOP_BY_HOP } from './headers.js';

/** Wraps any string so a POSIX shell passes it through byte for byte. */
export const shellQuote = (value) => `'${String(value).replaceAll("'", `'\\''`)}'`;

// Headers curl computes itself (HOP_BY_HOP has host and content-length) or that describe the hop
// from the proxy in front of Hooksmith, not the original sender. Re-sending them would be wrong.
const SKIPPED_PREFIXES = ['x-forwarded-', 'cf-'];
const SKIPPED = new Set([
  ...HOP_BY_HOP,
  'expect',
  'forwarded',
  'x-real-ip',
  'true-client-ip',
  'x-request-start',
  'rndr-id',
  'render-proxy-ttl',
]);

const isSkipped = (name) =>
  SKIPPED.has(name) || SKIPPED_PREFIXES.some((prefix) => name.startsWith(prefix));

const headerLines = (headers) => {
  const lines = [];
  for (const [rawName, rawValue] of Object.entries(headers ?? {})) {
    const name = rawName.toLowerCase();
    if (isSkipped(name)) continue;
    for (const value of Array.isArray(rawValue) ? rawValue : [rawValue]) {
      if (value === undefined || value === null) continue;
      lines.push(`-H ${shellQuote(`${name}: ${value}`)}`);
    }
  }
  return lines;
};

// GET is curl's default and POST is implied by a body; HEAD needs --head, because `-X HEAD` makes
// curl wait for a body that never comes.
const methodFlag = (method, hasBody) => {
  if (method === 'HEAD') return '--head';
  if (method === 'GET' && !hasBody) return null;
  if (method === 'POST' && hasBody) return null;
  return `-X ${shellQuote(method)}`;
};

/**
 * @param {{ method?: string, fullUrl?: string, path?: string, headers?: object, rawBody?: string,
 *           isBinary?: boolean }} request  a captured request (rawBody is base64 when isBinary)
 * @param {string} baseUrl  origin the request was sent to, e.g. https://api.example.com
 * @returns {string} a multi-line command; binary bodies are piped in through `base64 -d`
 */
export function buildCurl(request, baseUrl) {
  const method = String(request.method || 'GET').toUpperCase();
  const body = request.rawBody ?? '';
  const hasBody = body.length > 0;
  const url = `${String(baseUrl).replace(/\/+$/, '')}${request.fullUrl || request.path || '/'}`;

  // First line: curl, the method and the URL; then one header or body flag per line.
  const flag = methodFlag(method, hasBody);
  const parts = [['curl', flag, shellQuote(url)].filter(Boolean).join(' ')];
  parts.push(...headerLines(request.headers));

  if (!hasBody) return parts.join(' \\\n  ');
  // --data-binary keeps the body exactly as received (-d would strip newlines from files and
  // treat a leading @ as a file name).
  if (!request.isBinary) {
    parts.push(`--data-binary ${shellQuote(body)}`);
    return parts.join(' \\\n  ');
  }
  parts.push('--data-binary @-');
  return `printf '%s' ${shellQuote(body)} | base64 -d | ${parts.join(' \\\n  ')}`;
}
