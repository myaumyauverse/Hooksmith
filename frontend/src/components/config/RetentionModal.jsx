// Why: how long and how much the bin keeps, and what it never stores (redaction at ingest).
import { useId } from 'react';
import { EXPIRY_OPTIONS, useRetentionForm } from '../../hooks/useRetentionForm.js';
import Button from '../common/Button.jsx';
import Modal from '../common/Modal.jsx';

const field =
  'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none';

function Err({ id, text }) {
  return text ? (
    <p id={id} className="mt-1 text-xs text-red-600">
      {text}
    </p>
  ) : null;
}

export default function RetentionModal({ slug, manageToken, bin, onClose, onSaved }) {
  const id = useId();
  const form = useRetentionForm({
    slug,
    manageToken,
    bin,
    onSaved: (updated) => {
      onSaved?.(updated);
      onClose();
    },
  });
  const { values, errors, setField } = form;

  return (
    <Modal title="Retention & privacy" onClose={onClose}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          form.save();
        }}
        className="space-y-5"
      >
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Retention</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              <span className="mb-1 block text-slate-600">Keep the newest</span>
              <input
                inputMode="numeric"
                value={values.maxRequests}
                onChange={(e) => setField('maxRequests', e.target.value)}
                aria-invalid={Boolean(errors.maxRequests)}
                aria-describedby={`${id}-max`}
                className={field}
              />
              <Err id={`${id}-max`} text={errors.maxRequests} />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-slate-600">Expire after inactivity</span>
              <select
                value={values.expiry}
                onChange={(e) => setField('expiry', e.target.value)}
                className={field}
              >
                {EXPIRY_OPTIONS.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-xs text-slate-500">
            Pinned requests are always kept. A lower limit deletes the oldest unpinned requests when
            you save.
          </p>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Redaction</legend>
          <p className="text-xs text-slate-500">
            Matching values are replaced with [REDACTED] before a request is stored or shown, for
            requests that arrive after you save. Signatures are still checked on the original bytes.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={values.authPreset}
              onChange={(e) => setField('authPreset', e.target.checked)}
            />
            Redact auth headers (Authorization, Cookie, X-Api-Key …)
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">More headers (one per line)</span>
            <textarea
              rows={2}
              value={values.headers}
              onChange={(e) => setField('headers', e.target.value)}
              aria-invalid={Boolean(errors.headers)}
              aria-describedby={`${id}-h`}
              placeholder="x-shopify-access-token"
              className={`${field} font-mono`}
            />
            <Err id={`${id}-h`} text={errors.headers} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">JSON body paths (one per line)</span>
            <textarea
              rows={3}
              value={values.bodyPaths}
              onChange={(e) => setField('bodyPaths', e.target.value)}
              aria-invalid={Boolean(errors.bodyPaths)}
              aria-describedby={`${id}-p`}
              placeholder={'card.number\nitems.*.cvc'}
              className={`${field} font-mono`}
            />
            <Err id={`${id}-p`} text={errors.bodyPaths} />
          </label>
        </fieldset>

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
    </Modal>
  );
}
