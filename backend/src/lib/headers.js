// Why: one list of headers that belong to a single connection (hop-by-hop) or are computed by the
// server, plus checks for header names/values a user may configure. Custom response headers use it
// now; replay (M8) and the CLI (M12) strip the same set before re-sending a captured request.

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

// RFC 9110 token characters. A name outside this set is rejected by Node and could break framing.
const TOKEN_RE = /^[!#$%&'*+.^_`|~0-9a-z-]+$/i;

export const HEADER_NAME_MAX = 100;
export const HEADER_VALUE_MAX = 1000;

export const isSafeHeaderName = (name) =>
  typeof name === 'string' && name.length <= HEADER_NAME_MAX && TOKEN_RE.test(name);

// CR/LF would start a new header line (response splitting); NUL is rejected by Node.
export const isSafeHeaderValue = (value) =>
  typeof value === 'string' && value.length <= HEADER_VALUE_MAX && !/[\r\n\0]/.test(value);

// Headers a bin owner may not set on the catcher's response: framing is the server's job, the
// content type has its own field, and the CSP is always `sandbox` (see responseService).
const RESERVED_RESPONSE_HEADERS = new Set([
  ...HOP_BY_HOP,
  'content-type',
  'content-security-policy',
]);

export const isReservedResponseHeader = (name) =>
  RESERVED_RESPONSE_HEADERS.has(String(name).toLowerCase());
