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

/** Irreversible: the bin, its requests and its jobs. */
export const deleteBin = (slug, manageToken) =>
  request(`/api/bins/${enc(slug)}`, { method: 'DELETE', manageToken });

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

/** Answer a held request manually while listenSeconds > 0. */
export const respondToRequest = (id, payload, manageToken) =>
  request(`/api/requests/${enc(id)}/respond`, {
    method: 'POST',
    body: payload,
    manageToken,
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

// Automation rules, queue jobs, variables and templates (M11).
export const listRuleTemplates = (opts) => request('/api/rule-templates', opts);

export const listRules = (slug, manageToken, opts) =>
  request(`/api/bins/${enc(slug)}/rules`, { manageToken, ...opts });

export const createRule = (slug, rule, manageToken) =>
  request(`/api/bins/${enc(slug)}/rules`, { method: 'POST', body: rule, manageToken });

export const updateRule = (slug, ruleId, patch, manageToken) =>
  request(`/api/bins/${enc(slug)}/rules/${enc(ruleId)}`, {
    method: 'PATCH',
    body: patch,
    manageToken,
  });

export const deleteRule = (slug, ruleId, manageToken) =>
  request(`/api/bins/${enc(slug)}/rules/${enc(ruleId)}`, { method: 'DELETE', manageToken });

export const rerunRule = (slug, ruleId, body, manageToken) =>
  request(`/api/bins/${enc(slug)}/rules/${enc(ruleId)}/rerun`, {
    method: 'POST',
    body,
    manageToken,
  });

export const listJobs = (slug, { status, limit } = {}, manageToken, opts) => {
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  if (limit) qs.set('limit', String(limit));
  const suffix = qs.toString() ? `?${qs}` : '';
  return request(`/api/bins/${enc(slug)}/jobs${suffix}`, { manageToken, ...opts });
};

export const retryJob = (jobId, manageToken) =>
  request(`/api/jobs/${enc(jobId)}/retry`, { method: 'POST', manageToken });

export const listVars = (slug, manageToken, opts) =>
  request(`/api/bins/${enc(slug)}/vars`, { manageToken, ...opts });

export const updateVars = (slug, body, manageToken) =>
  request(`/api/bins/${enc(slug)}/vars`, { method: 'PATCH', body, manageToken });

// Scheduled endpoint monitors (M16).
export const listMonitors = (slug, manageToken, opts) =>
  request(`/api/bins/${enc(slug)}/monitors`, { manageToken, ...opts });

export const createMonitor = (slug, monitor, manageToken) =>
  request(`/api/bins/${enc(slug)}/monitors`, { method: 'POST', body: monitor, manageToken });

export const updateMonitor = (slug, monitorId, patch, manageToken) =>
  request(`/api/bins/${enc(slug)}/monitors/${enc(monitorId)}`, {
    method: 'PATCH',
    body: patch,
    manageToken,
  });

export const deleteMonitor = (slug, monitorId, manageToken) =>
  request(`/api/bins/${enc(slug)}/monitors/${enc(monitorId)}`, {
    method: 'DELETE',
    manageToken,
  });

export const checkMonitorNow = (slug, monitorId, manageToken) =>
  request(`/api/bins/${enc(slug)}/monitors/${enc(monitorId)}/check-now`, {
    method: 'POST',
    manageToken,
  });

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
