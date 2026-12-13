// Why: turns signature checks on for a bin and sets the shared secret and scheme. Every request that
// arrives afterwards gets a ✔/✘ badge. Logic lives in useSignatureForm; this file is layout.
import { useId } from 'react';
import { useSignatureForm } from '../../hooks/useSignatureForm.js';
import Button from '../common/Button.jsx';
import Modal from '../common/Modal.jsx';

const SCHEMES = [
  { value: 'auto', label: 'Auto-detect (Stripe, GitHub, Razorpay)' },
  { value: 'github', label: 'GitHub: X-Hub-Signature-256' },
  { value: 'stripe', label: 'Stripe: Stripe-Signature (5 min tolerance)' },
  { value: 'generic', label: 'Generic HMAC (choose header and format)' },
];

const inputClass = (error) =>
  `w-full rounded-[var(--radius-control)] border bg-surface-2 px-2.5 py-1.5 text-sm text-fg placeholder:text-muted focus:outline-none ${
    error ? 'border-err focus:border-err' : 'border-border focus:border-accent'
  }`;

function Labeled({ id, label, error, children, hint }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-fg">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && (
        <p id={`${id}-err`} className="mt-1 text-xs text-err">
          {error}
        </p>
      )}
    </div>
  );
}

function Select({ id, value, onChange, options }) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={inputClass()}
    >
      {options.map((o) => (
        <option key={o.value ?? o} value={o.value ?? o}>
          {o.label ?? o}
        </option>
      ))}
    </select>
  );
}

export default function SignatureSettingsModal({ slug, manageToken, bin, onClose, onSaved }) {
  const id = useId();
  const formId = `${id}-form`;
  const form = useSignatureForm({
    slug,
    manageToken,
    bin,
    onSaved: (updated) => {
      onSaved?.(updated);
      onClose();
    },
  });
  const { values, errors, setField } = form;
  const hasSecret = bin.signature?.hasSecret;
  const generic = values.scheme === 'generic' || values.scheme === 'auto';

  return (
    <Modal
      title="Signatures"
      description="Check each incoming webhook's HMAC signature with the secret you share with the sender."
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
        className="flex flex-col gap-4"
      >
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-fg">
          <input
            type="checkbox"
            className="accent-accent"
            checked={values.enabled}
            onChange={(e) => setField('enabled', e.target.checked)}
          />
          Check signatures on incoming requests
        </label>

        <Labeled
          id={`${id}-secret`}
          label="Secret"
          error={errors.secret}
          hint={
            hasSecret
              ? 'A secret is saved. Leave empty to keep it. It is never shown again.'
              : 'Test webhooks are signed with whsec_hooksmith_demo.'
          }
        >
          <input
            id={`${id}-secret`}
            type="password"
            autoComplete="off"
            value={values.secret}
            disabled={values.clearSecret}
            onChange={(e) => setField('secret', e.target.value)}
            aria-invalid={Boolean(errors.secret)}
            className={`${inputClass(errors.secret)} font-mono`}
          />
        </Labeled>
        {hasSecret && (
          <label className="-mt-2 flex cursor-pointer items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              className="accent-accent"
              checked={values.clearSecret}
              onChange={(e) => setField('clearSecret', e.target.checked)}
            />
            Remove the saved secret
          </label>
        )}

        <Labeled id={`${id}-scheme`} label="Scheme">
          <Select
            id={`${id}-scheme`}
            value={values.scheme}
            onChange={(v) => setField('scheme', v)}
            options={SCHEMES}
          />
        </Labeled>

        {generic && (
          <fieldset className="grid gap-3 rounded-[var(--radius-panel)] border border-border bg-surface-2/40 p-3 sm:grid-cols-2">
            <legend className="px-1 font-mono text-xs text-muted">
              Generic HMAC{values.scheme === 'auto' ? ' (used when no known header is found)' : ''}
            </legend>
            <Labeled id={`${id}-header`} label="Header" error={errors.header}>
              <input
                id={`${id}-header`}
                value={values.header}
                placeholder="x-signature"
                onChange={(e) => setField('header', e.target.value)}
                aria-invalid={Boolean(errors.header)}
                className={`${inputClass(errors.header)} font-mono`}
              />
            </Labeled>
            <Labeled id={`${id}-prefix`} label="Prefix" error={errors.prefix}>
              <input
                id={`${id}-prefix`}
                value={values.prefix}
                placeholder="sha256="
                onChange={(e) => setField('prefix', e.target.value)}
                aria-invalid={Boolean(errors.prefix)}
                className={`${inputClass(errors.prefix)} font-mono`}
              />
            </Labeled>
            <Labeled id={`${id}-algo`} label="Algorithm">
              <Select
                id={`${id}-algo`}
                value={values.algo}
                onChange={(v) => setField('algo', v)}
                options={['sha256', 'sha1', 'sha512']}
              />
            </Labeled>
            <Labeled id={`${id}-encoding`} label="Encoding">
              <Select
                id={`${id}-encoding`}
                value={values.encoding}
                onChange={(v) => setField('encoding', v)}
                options={['hex', 'base64']}
              />
            </Labeled>
          </fieldset>
        )}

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
