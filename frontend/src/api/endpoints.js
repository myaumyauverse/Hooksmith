// Why: named functions for each backend route, so components never build URLs themselves.
import { request } from './client.js';
import { apiUrl } from './baseUrl.js';

const enc = encodeURIComponent;

export const createBin = (input = {}) => request('/api/bins', { method: 'POST', body: input });

export const getBin = (slug, opts) => request(`/api/bins/${enc(slug)}`, opts);

export const listRequests = (slug, { limit, cursor } = {}, opts) => {
  const params = new URLSearchParams();
  if (limit) params.set('limit', String(limit));
  if (cursor) params.set('cursor', String(cursor));
  const qs = params.toString();
  return request(`/api/bins/${enc(slug)}/requests${qs ? `?${qs}` : ''}`, opts);
};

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
