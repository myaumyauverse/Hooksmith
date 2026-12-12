// Why: form to author a new M11 automation rule or pre-fill from a built-in template.
import { useState } from 'react';
import Button from '../common/Button.jsx';

const OPS = ['eq', 'neq', 'contains', 'startsWith', 'exists', 'gt', 'lt', 'in'];
const ACTION_TYPES = [
  ['respond', 'Respond (sync override)'],
  ['forward', 'Forward (passthrough)'],
  ['http_request', 'HTTP request (templated)'],
  ['notify', 'Notify (Slack / Discord / Generic)'],
];

const EMPTY_COND = { path: 'body.type', op: 'eq', value: '' };
const defaultAction = (type) => {
  switch (type) {
    case 'respond':
      return { type: 'respond', status: 200, contentType: 'application/json', body: '{"ok":true}' };
    case 'forward':
      return { type: 'forward', targetUrl: 'http://localhost:3000/webhook' };
    case 'http_request':
      return {
        type: 'http_request',
        method: 'POST',
        url: 'https://example.com/hook',
        body: '{"event":"{{request.body.type}}"}',
      };
    case 'notify':
      return {
        type: 'notify',
        provider: 'discord',
        webhookUrl: '{{vars.discord_webhook}}',
        message: 'Webhook received on {{request.path}}',
      };
    default:
      return { type: 'forward', targetUrl: '' };
  }
};

const field =
  'w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-indigo-500 focus:outline-none';

export default function RuleEditor({ templates = [], onCreate, onCancel }) {
  const [name, setName] = useState('');
  const [match, setMatch] = useState('all');
  const [conditions, setConditions] = useState([{ ...EMPTY_COND }]);
  const [actions, setActions] = useState([defaultAction('forward')]);
  const [concurrency, setConcurrency] = useState('1');
  const [ratePerMin, setRatePerMin] = useState('60');
  const [maxRetries, setMaxRetries] = useState('3');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);

  function applyTemplate(tplId) {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    const r = tpl.rule;
    setName(r.name ?? tpl.title);
    setMatch(r.match ?? 'all');
    setConditions((r.conditions ?? [EMPTY_COND]).map((c) => ({ ...c, value: c.value ?? '' })));
    setActions((r.actions ?? []).map((a) => ({ ...a })));
    setConcurrency(String(r.queue?.concurrency ?? 1));
    setRatePerMin(String(r.queue?.ratePerMin ?? 60));
    setMaxRetries(String(r.queue?.maxRetries ?? 3));
    setErr(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      await onCreate({
        name: name.trim(),
        match,
        conditions: conditions.map((c) => ({
          path: c.path.trim(),
          op: c.op,
          ...(c.op === 'exists' ? {} : { value: c.value }),
        })),
        actions: actions.map((a) => {
          if (a.type === 'respond') {
            return {
              type: 'respond',
              status: Number(a.status) || 200,
              contentType: a.contentType || 'application/json',
              body: a.body ?? '',
            };
          }
          if (a.type === 'forward') {
            return { type: 'forward', targetUrl: a.targetUrl.trim() };
          }
          if (a.type === 'http_request') {
            return {
              type: 'http_request',
              method: a.method || 'POST',
              url: a.url.trim(),
              body: a.body ?? '',
            };
          }
          return {
            type: 'notify',
            provider: a.provider || 'slack',
            webhookUrl: a.webhookUrl.trim(),
            message: a.message.trim(),
          };
        }),
        queue: {
          concurrency: Number(concurrency) || 1,
          ratePerMin: Number(ratePerMin) || 60,
          maxRetries: Number(maxRetries) || 0,
        },
      });
    } catch (error) {
      setErr(error.message || 'Could not save rule');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-md border border-slate-200 p-3">
      {templates.length > 0 && (
        <label className="block text-xs font-medium text-slate-600">
          Use template
          <select
            aria-label="Use template"
            defaultValue=""
            onChange={(e) => applyTemplate(e.target.value)}
            className={`${field} mt-1`}
          >
            <option value="">Choose a starter template…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="grid grid-cols-3 gap-2">
        <label className="col-span-2 text-xs font-medium text-slate-600">
          Rule name
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Alert on failed payment"
            className={`${field} mt-1`}
          />
        </label>
        <label className="text-xs font-medium text-slate-600">
          Match
          <select
            value={match}
            onChange={(e) => setMatch(e.target.value)}
            className={`${field} mt-1`}
          >
            <option value="all">All conditions</option>
            <option value="any">Any condition</option>
          </select>
        </label>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600 uppercase">Conditions</span>
          <button
            type="button"
            onClick={() => setConditions((c) => [...c, { ...EMPTY_COND }])}
            className="text-xs text-indigo-600 hover:underline"
          >
            + Condition
          </button>
        </div>
        {conditions.map((c, idx) => (
          <div key={idx} className="grid grid-cols-12 gap-1.5">
            <input
              aria-label={`Condition ${idx + 1} path`}
              value={c.path}
              onChange={(e) =>
                setConditions((prev) =>
                  prev.map((row, i) => (i === idx ? { ...row, path: e.target.value } : row)),
                )
              }
              placeholder="body.type"
              className={`${field} col-span-5 font-mono`}
            />
            <select
              aria-label={`Condition ${idx + 1} operator`}
              value={c.op}
              onChange={(e) =>
                setConditions((prev) =>
                  prev.map((row, i) => (i === idx ? { ...row, op: e.target.value } : row)),
                )
              }
              className={`${field} col-span-3`}
            >
              {OPS.map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
            </select>
            <input
              aria-label={`Condition ${idx + 1} value`}
              value={String(c.value ?? '')}
              disabled={c.op === 'exists'}
              onChange={(e) =>
                setConditions((prev) =>
                  prev.map((row, i) => (i === idx ? { ...row, value: e.target.value } : row)),
                )
              }
              placeholder={c.op === 'exists' ? 'n/a' : 'payment.failed'}
              className={`${field} col-span-3 font-mono`}
            />
            {conditions.length > 1 && (
              <button
                type="button"
                aria-label={`Remove condition ${idx + 1}`}
                onClick={() => setConditions((prev) => prev.filter((_, i) => i !== idx))}
                className="col-span-1 text-xs text-slate-500 hover:text-red-600"
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600 uppercase">Actions</span>
          <button
            type="button"
            onClick={() => setActions((a) => [...a, defaultAction('forward')])}
            className="text-xs text-indigo-600 hover:underline"
          >
            + Action
          </button>
        </div>
        {actions.map((a, idx) => (
          <div key={idx} className="space-y-2 rounded border border-slate-200 bg-slate-50 p-2">
            <div className="flex items-center justify-between gap-2">
              <select
                aria-label={`Action ${idx + 1} type`}
                value={a.type}
                onChange={(e) =>
                  setActions((prev) =>
                    prev.map((row, i) => (i === idx ? defaultAction(e.target.value) : row)),
                  )
                }
                className={field}
              >
                {ACTION_TYPES.map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
              {actions.length > 1 && (
                <button
                  type="button"
                  onClick={() => setActions((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-xs text-red-600 hover:underline"
                >
                  Remove
                </button>
              )}
            </div>

            {a.type === 'respond' && (
              <div className="grid grid-cols-3 gap-2">
                <input
                  aria-label="Response status"
                  type="number"
                  min={200}
                  max={599}
                  value={a.status}
                  onChange={(e) =>
                    setActions((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, status: e.target.value } : row)),
                    )
                  }
                  className={field}
                />
                <input
                  aria-label="Response content type"
                  value={a.contentType}
                  onChange={(e) =>
                    setActions((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, contentType: e.target.value } : row,
                      ),
                    )
                  }
                  className={`${field} col-span-2 font-mono`}
                />
                <textarea
                  aria-label="Response body"
                  rows={2}
                  value={a.body}
                  onChange={(e) =>
                    setActions((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, body: e.target.value } : row)),
                    )
                  }
                  className={`${field} col-span-3 font-mono`}
                />
              </div>
            )}

            {a.type === 'forward' && (
              <input
                aria-label="Forward target URL"
                type="url"
                value={a.targetUrl}
                onChange={(e) =>
                  setActions((prev) =>
                    prev.map((row, i) => (i === idx ? { ...row, targetUrl: e.target.value } : row)),
                  )
                }
                placeholder="http://localhost:3000/webhook"
                className={`${field} font-mono`}
              />
            )}

            {a.type === 'http_request' && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-4 gap-1.5">
                  <select
                    aria-label="HTTP method"
                    value={a.method}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, method: e.target.value } : row,
                        ),
                      )
                    }
                    className={field}
                  >
                    {['POST', 'PUT', 'PATCH', 'GET', 'DELETE'].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="Request URL"
                    value={a.url}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, url: e.target.value } : row)),
                      )
                    }
                    placeholder="https://example.com/hook or {{vars.url}}"
                    className={`${field} col-span-3 font-mono`}
                  />
                </div>
                <textarea
                  aria-label="Request body"
                  rows={2}
                  value={a.body}
                  onChange={(e) =>
                    setActions((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, body: e.target.value } : row)),
                    )
                  }
                  className={`${field} font-mono`}
                />
              </div>
            )}

            {a.type === 'notify' && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-3 gap-1.5">
                  <select
                    aria-label="Notify provider"
                    value={a.provider}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, provider: e.target.value } : row,
                        ),
                      )
                    }
                    className={field}
                  >
                    <option value="discord">Discord</option>
                    <option value="slack">Slack</option>
                    <option value="generic">Generic JSON</option>
                  </select>
                  <input
                    aria-label="Webhook URL"
                    value={a.webhookUrl}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, webhookUrl: e.target.value } : row,
                        ),
                      )
                    }
                    placeholder="{{vars.discord_webhook}}"
                    className={`${field} col-span-2 font-mono`}
                  />
                </div>
                <input
                  aria-label="Notification message"
                  value={a.message}
                  onChange={(e) =>
                    setActions((prev) =>
                      prev.map((row, i) => (i === idx ? { ...row, message: e.target.value } : row)),
                    )
                  }
                  placeholder="Alert: {{request.body.type}}"
                  className={field}
                />
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs text-slate-600">
          Concurrency (1–5)
          <input
            type="number"
            min={1}
            max={5}
            value={concurrency}
            onChange={(e) => setConcurrency(e.target.value)}
            className={`${field} mt-1`}
          />
        </label>
        <label className="text-xs text-slate-600">
          Rate / min (1–600)
          <input
            type="number"
            min={1}
            max={600}
            value={ratePerMin}
            onChange={(e) => setRatePerMin(e.target.value)}
            className={`${field} mt-1`}
          />
        </label>
        <label className="text-xs text-slate-600">
          Max retries (0–8)
          <input
            type="number"
            min={0}
            max={8}
            value={maxRetries}
            onChange={(e) => setMaxRetries(e.target.value)}
            className={`${field} mt-1`}
          />
        </label>
      </div>

      {err && (
        <p role="alert" className="rounded bg-red-50 px-2 py-1 text-xs text-red-700">
          {err}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save rule'}
        </Button>
      </div>
    </form>
  );
}
