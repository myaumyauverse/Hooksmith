// Why: named functions for each backend route, so components never build URLs themselves.
import { request } from './client.js';
import { apiUrl } from './baseUrl.js';
import { toQueryParams } from '../lib/requestFilters.js';

const enc = encodeURIComponent;

export const createBin = (input = {}) => request('/api/bins', { method: 'POST', body: input });

export const getBin = (slug, opts) => request(`/api/bins/${enc(slug)}`, opts);

/** query: { limit?, cursor?, filters?, sort? } (filters: see lib/requestFilters.js) */
export const listRequests = (slug, query = {}, opts) => {
  const qs = toQueryParams(query);
  return request(`/api/bins/${enc(slug)}/requests${qs ? `?${qs}` : ''}`, opts);
};

/** Download link for the free export; public like the list, same filters. */
export const exportUrl = (slug, format, { filters, sort } = {}) =>
  apiUrl(`/api/bins/${enc(slug)}/export?${toQueryParams({ format, filters, sort })}`);

/** patch: { tags?, pinned?, note? } → { request } */
export const updateRequest = (id, patch, manageToken) =>
  request(`/api/requests/${enc(id)}`, { method: 'PATCH', body: patch, manageToken });

export const deleteRequest = (id, manageToken) =>
  request(`/api/requests/${enc(id)}`, { method: 'DELETE', manageToken });

/** URL for EventSource (it cannot go through request()). lastEventId = newest seq already shown. */
export const streamUrl = (slug, lastEventId) =>
  apiUrl(
    `/api/bins/${enc(slug)}/stream${lastEventId == null ? '' : `?lastEventId=${lastEventId}`}`,
  );

export const clearRequests = (slug, manageToken) =>
  request(`/api/bins/${enc(slug)}/requests`, { method: 'DELETE', manageToken });

export const sendTestWebhook = (slug, preset) =>
  request(`/api/bins/${enc(slug)}/test-webhook`, { method: 'POST', body: { preset } });

export const updateBin = (slug, patch, manageToken) =>
  request(`/api/bins/${enc(slug)}`, { method: 'PATCH', body: patch, manageToken });

/** payload: { targetUrl, overrideHeaders?, overrideBody? } → { status, latencyMs, headers, bodySnippet, error } */
export const replayRequest = (id, payload, manageToken, opts) =>
  request(`/api/requests/${enc(id)}/replay`, {
    method: 'POST',
    body: payload,
    manageToken,
    ...opts,
  });

/** → { curl }. slug is required: the server only returns a request that belongs to that bin. */
export const getCurl = (id, slug, opts) =>
  request(`/api/requests/${enc(id)}/curl?bin=${enc(slug)}`, opts);

/** → { added, removed, changed, unchanged, headerDiff }, from request a to request b. */
export const diffRequests = (slug, a, b, opts) =>
  request(`/api/requests/diff?bin=${enc(slug)}&a=${enc(a)}&b=${enc(b)}`, opts);

/** overrides: { secret?, scheme?, header?, algo?, encoding?, prefix? }; nothing is saved. */
export const verifySignature = (id, overrides, manageToken) =>
  request(`/api/requests/${enc(id)}/verify-signature`, {
    method: 'POST',
    body: overrides,
    manageToken,
  });

/** Resolves (204) when the token manages this bin; rejects with ApiError 401/403/404 otherwise. */
export const checkManageToken = (slug, manageToken, opts) =>
  request(`/api/bins/${enc(slug)}/manage`, { manageToken, ...opts });

/**
 * The form builder's "test submit": posts the preview's fields to the bin's own hook URL as
 * application/x-www-form-urlencoded, just like the pasted form would. Returns the HTTP status.
 */
export async function submitForm(hookUrl, fields) {
  const res = await fetch(hookUrl, { method: 'POST', body: new URLSearchParams(fields) });
  return res.status;
}

/**
 * "Forward from this browser": sends a captured request on to the user's own target with fetch.
 * Never throws: returns { status, latencyMs } or { error, latencyMs }.
 */
export async function forwardFromBrowser(url, init, { timeoutMs, signal, describeError }) {
  const started = performance.now();
  const timeout = AbortSignal.timeout(timeoutMs);
  // AbortSignal.any is recent (Safari 17.4); without it, the timeout alone still bounds the fetch.
  const combined = signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const res = await fetch(url, { ...init, signal: combined, redirect: 'follow', mode: 'cors' });
    return { status: res.status, latencyMs: Math.round(performance.now() - started) };
  } catch (err) {
    const why = timeout.aborted
      ? Object.assign(new Error('timeout'), { name: 'TimeoutError' })
      : err;
    return { error: describeError(why), latencyMs: Math.round(performance.now() - started) };
  }
}
