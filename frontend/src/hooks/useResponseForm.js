// Why: form state, browser-side validation and saving for the bin's response config. The rules mirror
// the backend's updateBinSchema so most mistakes are caught before a round trip; the server stays the
// authority, and its field errors are mapped back onto the same fields.
import { useState } from 'react';
import { updateBin } from '../api/endpoints.js';

export const RESPONSE_BODY_MAX = 100 * 1024;
const TOKEN = '[a-z0-9!#$&^_.+-]+';
const CONTENT_TYPE_RE = new RegExp(
  `^${TOKEN}/${TOKEN}(\\s*;\\s*${TOKEN}=(?:${TOKEN}|"[^"\\r\\n]*"))*$`,
  'i',
);

/** Form values are strings (what inputs hold); status becomes a number only when saving. */
export const toFormValues = (response = {}) => ({
  status: String(response.status ?? 200),
  contentType: response.contentType ?? 'application/json',
  body: response.body ?? '',
});

/** @returns {Record<string, string>} field name -> message; empty when valid */
export function validateResponseForm({ status, contentType, body }) {
  const errors = {};
  const code = Number(status);
  if (!/^\d+$/.test(status.trim()) || code < 200 || code > 599) {
    errors.status = 'Status must be a whole number from 200 to 599';
  }
  const type = contentType.trim();
  if (!type) errors.contentType = 'Content type is required';
  else if (type.length > 100 || !CONTENT_TYPE_RE.test(type)) {
    errors.contentType = 'Use the form type/subtype, e.g. application/json';
  }
  if (body.length > RESPONSE_BODY_MAX) errors.body = 'Body must be at most 100KB';
  return errors;
}

/** Only the fields that differ from the saved config, in the API's shape. */
export function changedFields(values, saved = {}) {
  const next = {
    status: Number(values.status),
    contentType: values.contentType.trim(),
    body: values.body,
  };
  const current = { ...toFormValues(saved), status: saved.status ?? 200 };
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== current[key]));
}

/** Server error -> { fieldErrors, formError } using details[].path like "response.status". */
export function mapServerError(err) {
  if (err?.status === 401 || err?.status === 403) {
    return { fieldErrors: {}, formError: "You don't have the manage token for this bin" };
  }
  const fieldErrors = {};
  for (const { path, message } of err?.details ?? []) {
    const field = String(path).replace(/^response\./, '');
    if (['status', 'contentType', 'body'].includes(field)) fieldErrors[field] = message;
  }
  const formError = Object.keys(fieldErrors).length
    ? null
    : (err?.message ?? 'Could not save the response settings');
  return { fieldErrors, formError };
}

export function useResponseForm({ slug, manageToken, response, onSaved }) {
  const [values, setValues] = useState(() => toFormValues(response));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const setField = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  async function save() {
    const found = validateResponseForm(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return false;

    const patch = changedFields(values, response);
    if (!Object.keys(patch).length) {
      onSaved?.(null);
      return true;
    }
    setSaving(true);
    try {
      const { bin } = await updateBin(slug, { response: patch }, manageToken);
      onSaved?.(bin);
      return true;
    } catch (err) {
      const mapped = mapServerError(err);
      setErrors(mapped.fieldErrors);
      setFormError(mapped.formError);
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { values, errors, formError, saving, setField, save };
}
