// Why: lets the bin owner choose what /hook/:slug sends back. Only the Basic tab exists for now;
// headers, CORS, delay and chaos tabs arrive with M5. The body is edited as plain text in a textarea.
import { useEffect, useId } from 'react';
import { useResponseForm } from '../../hooks/useResponseForm.js';
import Button from '../common/Button.jsx';

const QUICK_STATUSES = [200, 400, 404, 500, 503];
const COMMON_TYPES = [
  'application/json',
  'text/plain',
  'text/html',
  'application/xml',
  'application/x-www-form-urlencoded',
];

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

export default function ResponseRulesModal({ slug, manageToken, response, onClose, onSaved }) {
  const id = useId();
  const form = useResponseForm({
    slug,
    manageToken,
    response,
    onSaved: (bin) => {
      if (bin) onSaved?.(bin);
      onClose();
    },
  });
  const { values, errors } = form;

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function handleSubmit(e) {
    e.preventDefault();
    form.save();
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4">
      <form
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

        <div role="tablist" className="flex gap-2 border-b border-slate-200 text-sm">
          <span role="tab" aria-selected="true" className="border-b-2 border-indigo-600 px-2 pb-1">
            Basic
          </span>
        </div>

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
          <label htmlFor={`${id}-type`} className="mb-1 block text-sm font-medium">
            Content type
          </label>
          <input
            id={`${id}-type`}
            list={`${id}-types`}
            value={values.contentType}
            onChange={(e) => form.setField('contentType', e.target.value)}
            aria-invalid={Boolean(errors.contentType)}
            aria-describedby={errors.contentType ? `${id}-type-err` : undefined}
            className={inputClass(errors.contentType)}
          />
          <datalist id={`${id}-types`}>
            {COMMON_TYPES.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <FieldError id={`${id}-type-err`} message={errors.contentType} />
        </div>

        <div>
          <label htmlFor={`${id}-body`} className="mb-1 block text-sm font-medium">
            Body
          </label>
          <textarea
            id={`${id}-body`}
            rows={8}
            spellCheck={false}
            value={values.body}
            onChange={(e) => form.setField('body', e.target.value)}
            aria-invalid={Boolean(errors.body)}
            aria-describedby={errors.body ? `${id}-body-err` : undefined}
            className={`${inputClass(errors.body)} font-mono`}
          />
          <FieldError id={`${id}-body-err`} message={errors.body} />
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
