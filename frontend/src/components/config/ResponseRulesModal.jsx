// Why: lets the bin owner choose what /hook/:slug sends back: status, content type and body (Basic),
// custom headers and CORS (Headers), {{ }} placeholders with a live preview (Template), how long
// to wait first (Delay), and deliberate failures (Chaos), so a sender's retry logic can be tested.
// Form logic lives in useResponseForm; this file is layout. The body is edited as plain text in a
// textarea.
import { useId, useState } from 'react';
import { MAX_HEADERS, useResponseForm } from '../../hooks/useResponseForm.js';
import { RESPONSE_PRESETS } from '../../lib/responsePresets.js';
import Button from '../common/Button.jsx';
// Kept local to frontend/ (parity-tested against backend/src/lib/templating.js) so isolated Vercel builds succeed.
import { buildContext, render } from '../../lib/templating.js';
import { useDialog } from '../../hooks/useDialog.js';

const QUICK_STATUSES = [200, 400, 404, 500, 503];
const COMMON_TYPES = [
  'application/json',
  'text/plain',
  'text/html',
  'application/xml',
  'application/x-www-form-urlencoded',
];

const TABS = [
  { id: 'basic', label: 'Basic' },
  { id: 'headers', label: 'Headers' },
  { id: 'template', label: 'Template' },
  { id: 'delay', label: 'Delay' },
  { id: 'chaos', label: 'Chaos' },
];

/** Which tab shows a field, so a failed save can switch to where the error is. */
export function tabOfField(field) {
  if (field.startsWith('headers') || field === 'cors') return 'headers';
  if (field === 'delayMs' || field === 'jitterPct') return 'delay';
  if (field.startsWith('fail') || field === 'dropConnection') return 'chaos';
  if (field === 'templating') return 'template';
  return 'basic';
}

const inputClass = (hasError) =>
  `w-full rounded-md border px-2 py-1.5 text-sm ${hasError ? 'border-red-400' : 'border-slate-300'}`;

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-xs text-red-600">
      {message}
    </p>
  );
}

/** A labelled input bound to one form field, with its error underneath. */
function Field({ id, label, name, form, hint, ...inputProps }) {
  const error = form.errors[name];
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        value={form.values[name]}
        onChange={(e) => form.setField(name, e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-err` : undefined}
        className={inputClass(error)}
        {...inputProps}
      />
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  );
}

function Toggle({ id, label, checked, onChange, hint }) {
  return (
    <div>
      <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        {label}
      </label>
      {hint && <p className="mt-1 ml-6 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function BasicTab({ id, form }) {
  const { values, errors } = form;
  return (
    <>
      <div>
        <label htmlFor={`${id}-status`} className="mb-1 block text-sm font-medium">
          Status code
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={`${id}-status`}
            inputMode="numeric"
            autoFocus
            value={values.status}
            onChange={(e) => form.setField('status', e.target.value)}
            aria-invalid={Boolean(errors.status)}
            aria-describedby={errors.status ? `${id}-status-err` : undefined}
            className={`${inputClass(errors.status)} max-w-24`}
          />
          {QUICK_STATUSES.map((code) => (
            <Button
              key={code}
              variant="secondary"
              aria-pressed={values.status === String(code)}
              onClick={() => form.setField('status', String(code))}
            >
              {code}
            </Button>
          ))}
        </div>
        <FieldError id={`${id}-status-err`} message={errors.status} />
      </div>

      <div>
        <Field
          id={`${id}-type`}
          label="Content type"
          name="contentType"
          form={form}
          list={`${id}-types`}
        />
        <datalist id={`${id}-types`}>
          {COMMON_TYPES.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>

      <BodyField id={id} form={form} />
    </>
  );
}

/** The body editor; shown on Basic and again on Template, next to the preview. */
function BodyField({ id, form }) {
  const error = form.errors.body;
  return (
    <div>
      <label htmlFor={`${id}-body`} className="mb-1 block text-sm font-medium">
        Body
      </label>
      <textarea
        id={`${id}-body`}
        rows={8}
        spellCheck={false}
        value={form.values.body}
        onChange={(e) => form.setField('body', e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-body-err` : undefined}
        className={`${inputClass(error)} font-mono`}
      />
      <FieldError id={`${id}-body-err`} message={error} />
    </div>
  );
}

function HeadersTab({ id, form }) {
  const { values, errors } = form;
  return (
    <>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Custom response headers</legend>
        {values.headers.length === 0 && (
          <p className="text-sm text-slate-500">No custom headers.</p>
        )}
        <ul className="flex flex-col gap-2">
          {values.headers.map((h, i) => {
            const keyErr = errors[`headers.${i}.key`];
            const valueErr = errors[`headers.${i}.value`];
            return (
              <li key={i} className="flex items-start gap-2">
                <div className="flex-1">
                  <input
                    aria-label={`Header ${i + 1} name`}
                    placeholder="X-Header-Name"
                    value={h.key}
                    onChange={(e) => form.setHeader(i, 'key', e.target.value)}
                    aria-invalid={Boolean(keyErr)}
                    className={`${inputClass(keyErr)} font-mono`}
                  />
                  <FieldError id={`${id}-h${i}-key-err`} message={keyErr} />
                </div>
                <div className="flex-1">
                  <input
                    aria-label={`Header ${i + 1} value`}
                    placeholder="value"
                    value={h.value}
                    onChange={(e) => form.setHeader(i, 'value', e.target.value)}
                    aria-invalid={Boolean(valueErr)}
                    className={`${inputClass(valueErr)} font-mono`}
                  />
                  <FieldError id={`${id}-h${i}-value-err`} message={valueErr} />
                </div>
                <Button
                  variant="secondary"
                  aria-label={`Remove header ${i + 1}`}
                  onClick={() => form.removeHeader(i)}
                >
                  ✕
                </Button>
              </li>
            );
          })}
        </ul>
        <Button
          variant="secondary"
          className="mt-2"
          onClick={form.addHeader}
          disabled={values.headers.length >= MAX_HEADERS}
        >
          Add header
        </Button>
        <FieldError id={`${id}-headers-err`} message={errors.headers} />
      </fieldset>

      <Toggle
        id={`${id}-cors`}
        label="Allow cross-origin requests (CORS)"
        checked={values.cors}
        onChange={(v) => form.setField('cors', v)}
        hint="Adds Access-Control-Allow-Origin: * and answers browser preflight requests automatically."
      />
    </>
  );
}

function DelayTab({ id, form }) {
  return (
    <>
      <Field
        id={`${id}-delay`}
        label="Delay (ms)"
        name="delayMs"
        form={form}
        inputMode="numeric"
        hint="Wait this long before answering, up to 30000 ms. The request appears in the inbox at once."
      />
      <Field
        id={`${id}-jitter`}
        label="Jitter (%)"
        name="jitterPct"
        form={form}
        inputMode="numeric"
        hint="Vary each delay randomly by up to this much, 0 to 50 %."
      />
      <Field
        id={`${id}-listen`}
        label="Hold & Respond (seconds)"
        name="listenSeconds"
        form={form}
        inputMode="numeric"
        hint="Hold matching requests open up to 30 seconds for a manual reply before falling back (0 = off)."
      />
    </>
  );
}

function ChaosTab({ id, form }) {
  return (
    <>
      <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
        Saving any chaos setting restarts the count, so &quot;fail the first N&quot; means the first
        N requests after you save.
      </p>
      <Field
        id={`${id}-first-n`}
        label="Fail the first N requests"
        name="failFirstN"
        form={form}
        inputMode="numeric"
        hint="0 to 50. Good for testing retries: they fail, then succeed."
      />
      <Field
        id={`${id}-rate`}
        label="Failure rate (%)"
        name="failRatePct"
        form={form}
        inputMode="numeric"
        hint="After the first N, each request fails with this chance, 0 to 100."
      />
      <Field
        id={`${id}-fail-status`}
        label="Fail with status"
        name="failStatus"
        form={form}
        inputMode="numeric"
        hint='400 to 599. The body is {"ok":false,"chaos":...}.'
      />
      <Toggle
        id={`${id}-drop`}
        label="Drop the connection instead"
        checked={form.values.dropConnection}
        onChange={(v) => form.setField('dropConnection', v)}
        hint="Failing requests get a reset connection and no response at all, like a crashed server."
      />
    </>
  );
}

function TemplateTab({ id, form, latestRequest }) {
  const { values } = form;
  return (
    <>
      <Toggle
        id={`${id}-templating`}
        label="Fill in {{ }} placeholders"
        checked={values.templating}
        onChange={(v) => form.setField('templating', v)}
        hint="Missing values become empty. Placeholders are only looked up, never run as code."
      />
      <p className="text-xs text-slate-500">
        Use <code>{'{{request.body.id}}'}</code>, <code>{'{{request.headers.x-name}}'}</code>,{' '}
        <code>{'{{request.query.x}}'}</code>, <code>{'{{request.method}}'}</code>,{' '}
        <code>{'{{request.path}}'}</code>, <code>{'{{hit}}'}</code>, <code>{'{{uuid}}'}</code>,{' '}
        <code>{'{{now}}'}</code>, <code>{'{{timestamp}}'}</code>,{' '}
        <code>{'{{random.int 1 100}}'}</code>.
      </p>
      <BodyField id={id} form={form} />
      <div>
        <h3 className="mb-1 text-sm font-medium">Preview</h3>
        {latestRequest ? (
          <>
            <p className="mb-1 text-xs text-slate-500">
              With the latest request (#{latestRequest.seq}).
            </p>
            <pre
              aria-label="Template preview"
              className="max-h-48 overflow-auto rounded-md bg-slate-50 p-2 text-xs whitespace-pre-wrap"
            >
              {values.templating ? render(values.body, buildContext(latestRequest)) : values.body}
            </pre>
          </>
        ) : (
          <p className="text-xs text-slate-500">Send a request to this bin to see a preview.</p>
        )}
      </div>
    </>
  );
}

const PANELS = {
  basic: BasicTab,
  headers: HeadersTab,
  template: TemplateTab,
  delay: DelayTab,
  chaos: ChaosTab,
};

export default function ResponseRulesModal({
  slug,
  manageToken,
  bin,
  latestRequest,
  onClose,
  onSaved,
}) {
  const id = useId();
  const [tab, setTab] = useState('basic');
  const form = useResponseForm({
    slug,
    manageToken,
    bin,
    onSaved: (updated) => {
      if (updated) onSaved?.(updated);
      onClose();
    },
  });

  const dialogRef = useDialog(onClose);

  async function handleSubmit(e) {
    e.preventDefault();
    const result = await form.save();
    // Show the first problem even when it is on another tab.
    if (result !== true) {
      const first = Object.keys(result)[0];
      if (first) setTab(tabOfField(first));
    }
  }

  const Panel = PANELS[tab];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4">
      <form
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        onSubmit={handleSubmit}
        noValidate
        className="flex max-h-full w-full max-w-xl flex-col gap-4 overflow-auto rounded-lg bg-white p-5 shadow-xl"
      >
        <div>
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            Response
          </h2>
          <p className="text-sm text-slate-500">What every request to this bin gets back.</p>
        </div>

        <div role="group" aria-label="Presets" className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">Presets:</span>
          {RESPONSE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              title={p.hint}
              onClick={() => form.applyPreset(p.id)}
              className="rounded-full border border-slate-300 px-2.5 py-0.5 text-xs text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div role="tablist" className="flex gap-1 border-b border-slate-200 text-sm">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`${id}-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`${id}-panel`}
              onClick={() => setTab(t.id)}
              className={`-mb-px border-b-2 px-3 pb-1 ${
                tab === t.id
                  ? 'border-indigo-600 text-slate-900'
                  : 'border-transparent text-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-tab-${tab}`}
          className="flex flex-col gap-4"
        >
          <Panel id={id} form={form} latestRequest={latestRequest} />
        </div>

        {form.formError && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {form.formError}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={form.saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={form.saving}>
            {form.saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </div>
  );
}
