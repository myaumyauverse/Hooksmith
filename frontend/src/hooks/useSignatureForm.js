// Why: form state, browser-side checks and saving for the bin's signature settings. The secret is
// write-only: the server never sends it back (only hasSecret), so the input starts empty and an empty
// input means "keep the saved secret". Clearing it is an explicit checkbox.
import { useState } from 'react';
import { updateBin } from '../api/endpoints.js';

export const SECRET_MAX = 256;
const HEADER_NAME_RE = /^[!#$%&'*+.^_`|~0-9a-z-]+$/i;

export function toSignatureValues(bin = {}) {
  const s = bin.signature ?? {};
  return {
    enabled: s.enabled ?? false,
    scheme: s.scheme ?? 'auto',
    header: s.header ?? '',
    algo: s.algo ?? 'sha256',
    encoding: s.encoding ?? 'hex',
    prefix: s.prefix ?? '',
    secret: '',
    clearSecret: false,
  };
}

/** @returns {Record<string, string>} field -> message (empty when valid) */
export function validateSignatureForm(values) {
  const errors = {};
  const header = values.header.trim();
  if (header && (header.length > 100 || !HEADER_NAME_RE.test(header))) {
    errors.header = 'Use a valid header name (letters, digits, -)';
  }
  if (values.scheme === 'generic' && !header) {
    errors.header = 'Generic HMAC needs the name of the header that carries the signature';
  }
  if (values.prefix.length > 50) errors.prefix = 'At most 50 characters';
  else if (/[\r\n\0]/.test(values.prefix)) errors.prefix = 'Must not contain line breaks';
  if (values.secret.length > SECRET_MAX) errors.secret = `At most ${SECRET_MAX} characters`;
  return errors;
}

/** The PATCH body: settings always, the secret only when typed or explicitly cleared. */
export function toSignaturePatch(values) {
  const { enabled, scheme, algo, encoding, prefix } = values;
  const patch = { enabled, scheme, header: values.header.trim(), algo, encoding, prefix };
  if (values.clearSecret) patch.secret = '';
  else if (values.secret) patch.secret = values.secret;
  return patch;
}

export function useSignatureForm({ slug, manageToken, bin, onSaved }) {
  const [values, setValues] = useState(() => toSignatureValues(bin));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const setField = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  /** @returns {Promise<boolean>} true when saved */
  async function save() {
    const found = validateSignatureForm(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return false;

    setSaving(true);
    try {
      const { bin: updated } = await updateBin(
        slug,
        { signature: toSignaturePatch(values) },
        manageToken,
      );
      onSaved?.(updated);
      return true;
    } catch (err) {
      const fieldErrors = {};
      for (const { path, message } of err?.details ?? []) {
        const field = String(path).replace(/^signature\./, '');
        if (field !== String(path)) fieldErrors[field] = message;
      }
      setErrors(fieldErrors);
      setFormError(
        err?.status === 401 || err?.status === 403
          ? "You don't have the manage token for this bin"
          : Object.keys(fieldErrors).length
            ? null
            : (err?.message ?? 'Could not save the signature settings'),
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { values, errors, formError, saving, setField, save };
}
