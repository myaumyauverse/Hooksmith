// Why: the only place the UI calls fetch. Every failure (API error body, non-JSON error, network down)
// becomes one ApiError with a status and code, so components handle a single error shape.
import { apiUrl } from './baseUrl.js';

export class ApiError extends Error {
  constructor(status, code, message, details, retryAfterSec = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    // Always a list of { path, message } (or undefined): forms loop over it to place field errors.
    this.details = Array.isArray(details) ? details : undefined;
    /** Seconds to wait before trying again (from Retry-After on a 429), else null. */
    this.retryAfterSec = retryAfterSec;
  }
}

/** "a minute", "3 minutes", "5 hours": Retry-After can be a full day for the bin-creation limit. */
export function formatWait(sec) {
  if (sec < 60) return `${sec} second${sec === 1 ? '' : 's'}`;
  const min = Math.ceil(sec / 60);
  if (min < 60) return min === 1 ? 'a minute' : `${min} minutes`;
  const hours = Math.ceil(min / 60);
  return hours === 1 ? 'an hour' : `${hours} hours`;
}

function readRetryAfter(res) {
  const n = Number(res.headers?.get?.('Retry-After'));
  return Number.isFinite(n) && n > 0 ? Math.ceil(n) : null;
}

/**
 * @param {string} path  e.g. "/api/bins"
 * @param {{ method?: string, body?: unknown, manageToken?: string, signal?: AbortSignal }} [options]
 * @returns {Promise<any>} parsed JSON body (null for empty responses)
 */
export async function request(path, { method = 'GET', body, manageToken, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (manageToken) headers['X-Manage-Token'] = manageToken;

  let res;
  try {
    res = await fetch(apiUrl(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the Hooksmith server');
  }

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const err = data?.error;
    let message = err?.message ?? `Request failed with status ${res.status}`;
    const retryAfterSec = res.status === 429 ? readRetryAfter(res) : null;
    // Every place that shows err.message (toasts, form errors) then says how long to wait.
    if (retryAfterSec) message = `${message}. Try again in ${formatWait(retryAfterSec)}.`;
    throw new ApiError(res.status, err?.code ?? 'HTTP_ERROR', message, err?.details, retryAfterSec);
  }
  return data;
}
