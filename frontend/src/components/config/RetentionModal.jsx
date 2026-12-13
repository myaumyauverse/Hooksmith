// Why: how long and how much the bin keeps, and what it never stores (redaction at ingest).
import { useId } from 'react';
import { EXPIRY_OPTIONS, useRetentionForm } from '../../hooks/useRetentionForm.js';
import Button from '../common/Button.jsx';
import Modal from '../common/Modal.jsx';

const field =
  'w-full rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1.5 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none';

function Err({ id, text }) {
  return text ? (
    <p id={id} className="mt-1 text-xs text-err">
      {text}
    </p>
  ) : null;
}

export default function RetentionModal({ slug, manageToken, bin, onClose, onSaved }) {
  const id = useId();
  const formId = `${id}-form`;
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
    <Modal
      title="Retention & privacy"
      description="Configure request limits, expiry windows, and ingest-time redaction."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={form.saving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={form.saving}>
            {form.saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          form.save();
        }}
        className="space-y-5"
      >
        <fieldset className="space-y-3">
          <legend className="font-mono text-xs font-semibold tracking-wider text-muted uppercase">
            Retention
          </legend>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              <span className="mb-1 block text-xs font-medium text-muted">Keep the newest</span>
              <input
                inputMode="numeric"
                value={values.maxRequests}
                onChange={(e) => setField('maxRequests', e.target.value)}
                aria-invalid={Boolean(errors.maxRequests)}
                aria-describedby={`${id}-max`}
                className={`${field} font-mono`}
              />
              <Err id={`${id}-max`} text={errors.maxRequests} />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-medium text-muted">
                Expire after inactivity
              </span>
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
          <p className="text-xs text-muted">
            Pinned requests are always kept. A lower limit deletes the oldest unpinned requests when
            you save.
          </p>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="font-mono text-xs font-semibold tracking-wider text-muted uppercase">
            Redaction
          </legend>
          <p className="text-xs text-muted">
            Matching values are replaced with [REDACTED] before a request is stored or shown, for
            requests that arrive after you save. Signatures are still checked on the original bytes.
          </p>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-fg">
            <input
              type="checkbox"
              className="accent-accent"
              checked={values.authPreset}
              onChange={(e) => setField('authPreset', e.target.checked)}
            />
            Redact auth headers (Authorization, Cookie, X-Api-Key …)
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-medium text-muted">
              More headers (one per line)
            </span>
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
            <span className="mb-1 block text-xs font-medium text-muted">
              JSON body paths (one per line)
            </span>
            <textarea
              rows={2}
              value={values.bodyPaths}
              onChange={(e) => setField('bodyPaths', e.target.value)}
              aria-invalid={Boolean(errors.bodyPaths)}
              aria-describedby={`${id}-p`}
              placeholder="data.card.number"
              className={`${field} font-mono`}
            />
            <Err id={`${id}-p`} text={errors.bodyPaths} />
          </label>
        </fieldset>

        {form.formError && (
          <p
            role="alert"
            className="rounded-[var(--radius-control)] border border-err-border bg-err-bg px-3 py-2 text-sm text-err"
          >
            {form.formError}
          </p>
        )}
      </form>
    </Modal>
  );
}
