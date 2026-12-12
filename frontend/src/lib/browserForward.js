// Why: "forward from this browser". The browser re-sends captured requests to a URL the user
// chooses, often http://localhost, which the server could never reach (and must not: server-side
// outbound HTTP goes through safeFetch with its SSRF guard). Pure helpers live here; the hook does
// the timing and the network.

export const FORWARD_KEY = 'hooksmith.forward';
export const FORWARD_TIMEOUT_MS = 15_000;
export const MAX_IN_FLIGHT = 4;
// A burst bigger than this in one minute switches auto-forwarding off, so a loop or a flood cannot
// keep the tab hammering a target.
export const MAX_PER_MINUTE = 60;

// Headers the browser forbids or sets itself, hop-by-hop headers, and proxy headers added on the
// way in. Everything else is passed on as captured.
const DROP = new Set([
  'accept-charset',
  'accept-encoding',
  'connection',
  'content-length',
  'cookie',
  'cookie2',
  'date',
  'dnt',
  'expect',
  'forwarded',
  'host',
  'keep-alive',
  'origin',
  'referer',
  'set-cookie',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'user-agent',
  'via',
]);
const DROP_PREFIXES = [
  'proxy-',
  'sec-',
  'access-control-request-',
  'x-forwarded-',
  'cf-',
  'x-real-ip',
];

export function forwardableHeaders(headers = {}) {
  const out = {};
  for (const [rawName, value] of Object.entries(headers)) {
    const name = rawName.toLowerCase();
    if (DROP.has(name) || DROP_PREFIXES.some((p) => name.startsWith(p))) continue;
    if (value === undefined || value === null) continue;
    out[name] = Array.isArray(value) ? value.join(', ') : String(value);
  }
  return out;
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** @returns {{ method: string, headers: Record<string,string>, body?: string|Uint8Array }} */
export function buildForwardInit(request) {
  const method = String(request.method || 'GET').toUpperCase();
  const init = { method, headers: forwardableHeaders(request.headers) };
  if (method !== 'GET' && method !== 'HEAD' && request.rawBody) {
    try {
      init.body = request.isBinary ? base64ToBytes(request.rawBody) : request.rawBody;
    } catch {
      init.body = request.rawBody; // not valid base64 after all: send the text as stored
    }
  }
  return init;
}

/**
 * @param {string} value  the target URL as typed
 * @param {string} hookUrl  this bin's hook URL; any Hooksmith hook URL is refused (forward loops)
 * @returns {string|null} an error message, or null when the URL is usable
 */
export function validateTarget(value, hookUrl) {
  let url;
  try {
    url = new URL(String(value).trim());
  } catch {
    return 'Enter a full URL, like http://localhost:3000/webhook';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'Only http and https URLs';
  if (url.username || url.password) return 'Put credentials in a header, not in the URL';
  try {
    const hook = new URL(hookUrl);
    if (url.origin === hook.origin && url.pathname.startsWith('/hook/')) {
      return 'That is a Hooksmith bin: forwarding there would loop';
    }
  } catch {
    /* no hook URL yet: nothing to compare */
  }
  return null;
}

export function loadForward(slug) {
  try {
    const all = JSON.parse(localStorage.getItem(FORWARD_KEY) ?? '{}');
    const s = Object.hasOwn(all, slug) ? all[slug] : null;
    return {
      enabled: s?.enabled === true,
      url: typeof s?.url === 'string' ? s.url : '',
    };
  } catch {
    return { enabled: false, url: '' };
  }
}

export function saveForward(slug, settings) {
  try {
    const all = JSON.parse(localStorage.getItem(FORWARD_KEY) ?? '{}');
    const next = { ...(all && typeof all === 'object' ? all : {}) };
    next[slug] = { enabled: Boolean(settings.enabled), url: String(settings.url ?? '') };
    localStorage.setItem(FORWARD_KEY, JSON.stringify(next));
  } catch {
    /* storage full or blocked: settings just won't survive a reload */
  }
}

/** A fetch failure in plain words: the browser hides why on purpose (CORS, refused, DNS look alike). */
export function describeForwardError(err) {
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return `No answer within ${FORWARD_TIMEOUT_MS / 1000}s`;
  }
  return 'Blocked or unreachable: the target is down, or does not allow CORS from this page';
}
