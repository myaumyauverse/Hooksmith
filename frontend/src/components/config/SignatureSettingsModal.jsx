// Why: turns signature checks on for a bin and sets the shared secret and scheme. Every request that
// arrives afterwards gets a ✔/✘ badge. Logic lives in useSignatureForm; this file is layout.
import { useEffect, useId } from 'react';
import { useSignatureForm } from '../../hooks/useSignatureForm.js';
import Button from '../common/Button.jsx';

const SCHEMES = [
  { value: 'auto', label: 'Auto-detect (Stripe, GitHub, Razorpay)' },
  { value: 'github', label: 'GitHub: X-Hub-Signature-256' },
  { value: 'stripe', label: 'Stripe: Stripe-Signature (5 min tolerance)' },
  { value: 'generic', label: 'Generic HMAC (choose header and format)' },
];

const inputClass = (error) =>
  `w-full rounded-md border px-2 py-1.5 text-sm ${error ? 'border-red-400' : 'border-slate-300'}`;

function Labeled({ id, label, error, children, hint }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && (
        <p id={`${id}-err`} className="mt-1 text-xs text-red-600">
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

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          form.save();
        }}
        className="flex max-h-full w-full max-w-lg flex-col gap-4 overflow-auto rounded-lg bg-white p-5 shadow-xl"
      >
        <div>
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            Signatures
          </h2>
          <p className="text-sm text-slate-500">
            Check each incoming webhook's HMAC signature with the secret you share with the sender.
          </p>
        </div>

        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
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
          <label className="-mt-2 flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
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
          <fieldset className="grid gap-3 rounded-md border border-slate-200 p-3 sm:grid-cols-2">
            <legend className="px-1 text-xs text-slate-500">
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
