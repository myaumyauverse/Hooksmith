// Why: one-click starting points for the Response modal. A preset only fills the existing form fields
// (nothing new on the server). It replaces everything that shapes the reply (status, type, body,
// headers, delay, chaos) so the result is predictable, and keeps CORS as the user set it.

const BASE = {
  status: '200',
  contentType: 'application/json',
  body: '{"ok":true}',
  headers: [],
  templating: false,
  delayMs: '0',
  jitterPct: '0',
  failFirstN: '0',
  failRatePct: '0',
  failStatus: '503',
  dropConnection: false,
};

export const RESPONSE_PRESETS = [
  {
    id: 'stripe-success',
    label: 'Stripe success',
    hint: '200 {"received": true}, the reply Stripe expects',
    values: { body: '{"received":true}' },
  },
  {
    id: 'flaky-500',
    label: '500 flaky',
    hint: 'Half of the requests fail with 500 (chaos)',
    values: { failRatePct: '50', failStatus: '500' },
  },
  {
    id: 'slow-5s',
    label: 'Slow 5s',
    hint: 'Waits 5 seconds before answering 200',
    values: { delayMs: '5000' },
  },
  {
    id: 'rate-limited',
    label: '429 rate limited',
    hint: '429 with Retry-After: 30',
    values: {
      status: '429',
      headers: [{ key: 'Retry-After', value: '30' }],
      body: '{"error":"rate_limited","retry_after":30}',
    },
  },
  {
    id: 'no-content',
    label: '204 empty',
    hint: '204 No Content, empty body',
    values: { status: '204', body: '' },
  },
];

/** Form values after applying a preset to the current ones. Unknown ids leave values unchanged. */
export function applyPreset(values, presetId) {
  const preset = RESPONSE_PRESETS.find((p) => p.id === presetId);
  if (!preset) return values;
  return { ...values, ...BASE, ...preset.values, headers: [...(preset.values.headers ?? [])] };
}
