// Why: the only place the UI calls fetch. Every failure (API error body, non-JSON error, network down)
// becomes one ApiError with a status and code, so components handle a single error shape.
import { apiUrl } from './baseUrl.js';

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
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
    throw new ApiError(
      res.status,
      err?.code ?? 'HTTP_ERROR',
      err?.message ?? `Request failed with status ${res.status}`,
      err?.details,
    );
  }
  return data;
}
