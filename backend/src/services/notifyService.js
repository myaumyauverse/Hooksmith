// Why: sends Slack, Discord, or generic JSON webhook notifications for M11 `notify` rule actions.
// Uses safeFetch for all outbound HTTP so SSRF protection, timeouts, and redirect checks apply.
import { safeFetch } from '../lib/safeFetch.js';

export function buildNotifyPayload(provider, message) {
  switch (provider) {
    case 'discord':
      return { content: message };
    case 'slack':
      return { text: message };
    default:
      return { message, source: 'hooksmith' };
  }
}

export async function sendNotification(
  { webhookUrl, provider = 'slack', message, headers = {} },
  safeFetchOpts = {},
) {
  const payload = buildNotifyPayload(provider, message);
  const res = await safeFetch(webhookUrl, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    ...safeFetchOpts,
  });

  if (res.error) {
    return {
      ok: false,
      status: res.status,
      latencyMs: res.latencyMs,
      error: `${res.error.code}: ${res.error.message}`,
    };
  }
  if (res.status >= 400) {
    return {
      ok: false,
      status: res.status,
      latencyMs: res.latencyMs,
      error: `HTTP ${res.status}`,
    };
  }
  return {
    ok: true,
    status: res.status,
    latencyMs: res.latencyMs,
    error: null,
  };
}
