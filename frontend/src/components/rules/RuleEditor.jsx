// Why: form to create or edit one M11 automation rule, optionally pre-filled from a built-in
// template. State conversion lives in lib/ruleForm.js so no field (e.g. headers) is lost on save.
import { useState } from 'react';
import {
  ACTION_TYPES,
  HTTP_METHODS,
  OPS,
  defaultAction,
  emptyCondition,
  formToRule,
  ruleToForm,
} from '../../lib/ruleForm.js';
import Button from '../common/Button.jsx';
import SectionLabel from '../common/SectionLabel.jsx';

const field =
  'w-full rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1.5 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none';

function HeadersField({ label, value, onChange }) {
  return (
    <textarea
      aria-label={label}
      rows={2}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Header-Name: value (one per line, templates allowed)"
      className={`${field} font-mono`}
    />
  );
}

function ActionFields({ action: a, onChange }) {
  const set = (key) => (e) => onChange({ [key]: e.target.value });
  switch (a.type) {
    case 'respond':
      return (
        <div className="grid grid-cols-3 gap-2">
          <input
            aria-label="Response status"
            type="number"
            min={200}
            max={599}
            value={a.status}
            onChange={set('status')}
            className={`${field} font-mono`}
          />
          <input
            aria-label="Response content type"
            value={a.contentType}
            onChange={set('contentType')}
            className={`${field} col-span-2 font-mono`}
          />
          <textarea
            aria-label="Response body"
            rows={2}
            value={a.body}
            onChange={set('body')}
            className={`${field} col-span-3 font-mono`}
          />
          <div className="col-span-3">
            <HeadersField
              label="Response headers"
              value={a.headersText}
              onChange={(headersText) => onChange({ headersText })}
            />
          </div>
        </div>
      );
    case 'forward':
      return (
        <input
          aria-label="Forward target URL"
          type="url"
          value={a.targetUrl}
          onChange={set('targetUrl')}
          placeholder="http://localhost:3000/webhook"
          className={`${field} font-mono`}
        />
      );
    case 'http_request':
      return (
        <div className="space-y-1.5">
          <div className="grid grid-cols-4 gap-1.5">
            <select
              aria-label="HTTP method"
              value={a.method}
              onChange={set('method')}
              className={field}
            >
              {HTTP_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <input
              aria-label="Request URL"
              value={a.url}
              onChange={set('url')}
              placeholder="https://example.com/hook or {{vars.url}}"
              className={`${field} col-span-3 font-mono`}
            />
          </div>
          <HeadersField
            label="Request headers"
            value={a.headersText}
            onChange={(headersText) => onChange({ headersText })}
          />
          <textarea
            aria-label="Request body"
            rows={2}
            value={a.body}
            onChange={set('body')}
            className={`${field} font-mono`}
          />
        </div>
      );
    default:
      return (
        <div className="space-y-1.5">
          <div className="grid grid-cols-3 gap-1.5">
            <select
              aria-label="Notify provider"
              value={a.provider}
              onChange={set('provider')}
              className={field}
            >
              <option value="discord">Discord</option>
              <option value="slack">Slack</option>
              <option value="generic">Generic JSON</option>
            </select>
            <input
              aria-label="Webhook URL"
              value={a.webhookUrl}
              onChange={set('webhookUrl')}
              placeholder="{{vars.discord_webhook}}"
              className={`${field} col-span-2 font-mono`}
            />
          </div>
          <input
            aria-label="Notification message"
            value={a.message}
            onChange={set('message')}
            placeholder="Alert: {{request.body.type}}"
            className={field}
          />
        </div>
      );
  }
}

/**
 * @param {{ templates?: object[], initial?: object|null, onSave: (input: object) => Promise<void>,
 *           onCancel: () => void }} props  `initial` is an existing rule when editing.
 */
export default function RuleEditor({ templates = [], initial = null, onSave, onCancel }) {
  const [form, setForm] = useState(() =>
    initial ? ruleToForm(initial) : ruleToForm({ name: '', conditions: [], actions: [] }),
  );
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);

  const patch = (changes) => setForm((f) => ({ ...f, ...changes }));
  const setCondition = (idx, changes) =>
    setForm((f) => ({
      ...f,
      conditions: f.conditions.map((c, i) => (i === idx ? { ...c, ...changes } : c)),
    }));
  const setAction = (idx, changes) =>
    setForm((f) => ({
      ...f,
      actions: f.actions.map((a, i) => (i === idx ? { ...a, ...changes } : a)),
    }));

  function applyTemplate(tplId) {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    const next = ruleToForm(tpl.rule);
    setForm({ ...next, name: next.name || tpl.title });
    setErr(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErr(null);
    let input;
    try {
      input = formToRule(form);
    } catch (error) {
      setErr(error.message);
      return;
    }
    setSaving(true);
    try {
      await onSave(input);
    } catch (error) {
      setErr(error.message || 'Could not save rule');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={initial ? `Edit ${initial.name}` : 'New rule'}
      className="space-y-4 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5"
    >
      {!initial && templates.length > 0 && (
        <label className="block text-xs font-medium text-muted">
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
        <label className="col-span-2 text-xs font-medium text-muted">
          Rule name
          <input
            required
            maxLength={80}
            value={form.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="Alert on failed payment"
            className={`${field} mt-1`}
          />
        </label>
        <label className="text-xs font-medium text-muted">
          Match
          <select
            value={form.match}
            onChange={(e) => patch({ match: e.target.value })}
            className={`${field} mt-1`}
          >
            <option value="all">All conditions</option>
            <option value="any">Any condition</option>
          </select>
        </label>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <SectionLabel>Conditions</SectionLabel>
          <button
            type="button"
            disabled={form.conditions.length >= 20}
            onClick={() => patch({ conditions: [...form.conditions, emptyCondition()] })}
            className="text-xs font-medium text-accent hover:underline disabled:opacity-40"
          >
            + Condition
          </button>
        </div>
        {form.conditions.map((c, idx) => (
          <div key={idx} className="grid grid-cols-12 gap-1.5">
            <input
              aria-label={`Condition ${idx + 1} path`}
              value={c.path}
              onChange={(e) => setCondition(idx, { path: e.target.value })}
              placeholder="body.type"
              className={`${field} col-span-5 font-mono`}
            />
            <select
              aria-label={`Condition ${idx + 1} operator`}
              value={c.op}
              onChange={(e) => setCondition(idx, { op: e.target.value })}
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
              value={c.value}
              disabled={c.op === 'exists'}
              onChange={(e) => setCondition(idx, { value: e.target.value })}
              placeholder={c.op === 'exists' ? 'n/a' : c.op === 'in' ? 'a, b, c' : 'payment.failed'}
              className={`${field} col-span-3 font-mono`}
            />
            {form.conditions.length > 1 && (
              <button
                type="button"
                aria-label={`Remove condition ${idx + 1}`}
                onClick={() => patch({ conditions: form.conditions.filter((_, i) => i !== idx) })}
                className="col-span-1 text-xs text-muted hover:text-err"
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <SectionLabel>Actions</SectionLabel>
          <button
            type="button"
            disabled={form.actions.length >= 10}
            onClick={() => patch({ actions: [...form.actions, defaultAction('forward')] })}
            className="text-xs font-medium text-accent hover:underline disabled:opacity-40"
          >
            + Action
          </button>
        </div>
        {form.actions.map((a, idx) => (
          <div
            key={idx}
            className="space-y-2 rounded-[var(--radius-control)] border border-border bg-surface-2/40 p-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <select
                aria-label={`Action ${idx + 1} type`}
                value={a.type}
                onChange={(e) =>
                  patch({
                    actions: form.actions.map((row, i) =>
                      i === idx ? defaultAction(e.target.value) : row,
                    ),
                  })
                }
                className={field}
              >
                {ACTION_TYPES.map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
              {form.actions.length > 1 && (
                <button
                  type="button"
                  onClick={() => patch({ actions: form.actions.filter((_, i) => i !== idx) })}
                  className="text-xs font-medium text-err hover:underline"
                >
                  Remove
                </button>
              )}
            </div>
            <ActionFields action={a} onChange={(changes) => setAction(idx, changes)} />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          ['concurrency', 'Concurrency (1–5)', 1, 5],
          ['ratePerMin', 'Rate / min (1–600)', 1, 600],
          ['maxRetries', 'Max retries (0–8)', 0, 8],
        ].map(([key, label, min, max]) => (
          <label key={key} className="text-xs text-muted">
            {label}
            <input
              type="number"
              min={min}
              max={max}
              value={form[key]}
              onChange={(e) => patch({ [key]: e.target.value })}
              className={`${field} mt-1 font-mono`}
            />
          </label>
        ))}
      </div>

      {err && (
        <p
          role="alert"
          className="rounded-[var(--radius-control)] border border-err-border bg-err-bg px-2.5 py-1.5 text-xs text-err"
        >
          {err}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? 'Saving…' : 'Save rule'}
        </Button>
      </div>
    </form>
  );
}
