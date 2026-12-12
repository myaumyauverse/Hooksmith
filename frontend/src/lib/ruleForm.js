// Why: converts between an automation rule (API shape) and the editor's form state, so the editor
// can both create and edit rules without losing fields (headers used to be dropped on save).
// Pure functions; the server validates again with zod.

export const OPS = ['eq', 'neq', 'contains', 'startsWith', 'exists', 'gt', 'lt', 'in'];
export const ACTION_TYPES = [
  ['respond', 'Respond (sync override)'],
  ['forward', 'Forward (passthrough)'],
  ['http_request', 'HTTP request (templated)'],
  ['notify', 'Notify (Slack / Discord / Generic)'],
];
export const HTTP_METHODS = ['POST', 'PUT', 'PATCH', 'GET', 'DELETE'];

export const emptyCondition = () => ({ path: 'body.type', op: 'eq', value: '' });

export function defaultAction(type) {
  switch (type) {
    case 'respond':
      return {
        type: 'respond',
        status: '200',
        contentType: 'application/json',
        body: '{"ok":true}',
        headersText: '',
      };
    case 'http_request':
      return {
        type: 'http_request',
        method: 'POST',
        url: 'https://example.com/hook',
        body: '{"event":"{{request.body.type}}"}',
        headersText: '',
      };
    case 'notify':
      return {
        type: 'notify',
        provider: 'discord',
        webhookUrl: '{{vars.discord_webhook}}',
        message: 'Webhook received on {{request.path}}',
      };
    default:
      return { type: 'forward', targetUrl: 'http://localhost:3000/webhook' };
  }
}

/** [{key, value}] → "Key: value" lines. */
export const headersToText = (headers = []) =>
  (Array.isArray(headers) ? headers : []).map((h) => `${h.key}: ${h.value ?? ''}`).join('\n');

/** "Key: value" lines → [{key, value}]; blank lines ignored, a line without ":" is an error. */
export function parseHeaderLines(text = '') {
  const headers = [];
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon <= 0) throw new Error(`Header line ${i + 1} must look like "Name: value"`);
    headers.push({ key: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() });
  }
  return headers;
}

/** API rule (or template rule) → editor state. Missing fields get the editor's defaults. */
export function ruleToForm(rule = {}) {
  const actions = (rule.actions?.length ? rule.actions : [{ type: 'forward' }]).map((a) => {
    const base = defaultAction(a.type);
    const merged = { ...base, ...a };
    if (a.type === 'respond' || a.type === 'http_request') {
      merged.headersText = headersToText(a.headers);
      delete merged.headers;
    }
    if (a.type === 'respond') merged.status = String(a.status ?? base.status);
    return merged;
  });
  return {
    name: rule.name ?? '',
    match: rule.match === 'any' ? 'any' : 'all',
    conditions: (rule.conditions?.length ? rule.conditions : [emptyCondition()]).map((c) => ({
      path: c.path ?? '',
      op: OPS.includes(c.op) ? c.op : 'eq',
      value: c.value === undefined || c.value === null ? '' : String(c.value),
    })),
    actions,
    concurrency: String(rule.queue?.concurrency ?? 1),
    ratePerMin: String(rule.queue?.ratePerMin ?? 60),
    maxRetries: String(rule.queue?.maxRetries ?? 3),
  };
}

const intOr = (value, fallback) => {
  const n = Number(value);
  return Number.isInteger(n) ? n : fallback;
};

function actionToRule(a) {
  switch (a.type) {
    case 'respond':
      return {
        type: 'respond',
        status: intOr(a.status, 200),
        contentType: (a.contentType || 'application/json').trim(),
        body: a.body ?? '',
        headers: parseHeaderLines(a.headersText),
      };
    case 'http_request':
      return {
        type: 'http_request',
        method: a.method || 'POST',
        url: (a.url ?? '').trim(),
        headers: parseHeaderLines(a.headersText),
        body: a.body ?? '',
      };
    case 'notify':
      return {
        type: 'notify',
        provider: a.provider || 'slack',
        webhookUrl: (a.webhookUrl ?? '').trim(),
        message: (a.message ?? '').trim(),
      };
    default:
      return { type: 'forward', targetUrl: (a.targetUrl ?? '').trim() };
  }
}

/** Editor state → API body. Throws an Error with a readable message on malformed header lines. */
export function formToRule(form) {
  return {
    name: form.name.trim(),
    match: form.match,
    conditions: form.conditions.map((c) => ({
      path: c.path.trim(),
      op: c.op,
      ...(c.op === 'exists' ? {} : { value: c.value }),
    })),
    actions: form.actions.map(actionToRule),
    queue: {
      concurrency: intOr(form.concurrency, 1),
      ratePerMin: intOr(form.ratePerMin, 60),
      maxRetries: intOr(form.maxRetries, 3),
    },
  };
}
