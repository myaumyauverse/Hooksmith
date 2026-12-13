// Why: form state, browser-side validation and saving for the bin's response settings (every tab of
// ResponseRulesModal). The rules mirror the backend's updateBinSchema so most mistakes are caught
// before a round trip; the server stays the authority, and its field errors are mapped back onto the
// same fields. Inputs hold strings; numbers are parsed only when validating and saving.
import { useState } from 'react';
import { updateBin } from '../api/endpoints.js';
import { applyPreset as presetValues } from '../lib/responsePresets.js';

export const RESPONSE_BODY_MAX = 100 * 1024;
export const MAX_HEADERS = 20;
const TOKEN = '[a-z0-9!#$&^_.+-]+';
const CONTENT_TYPE_RE = new RegExp(
  `^${TOKEN}/${TOKEN}(\\s*;\\s*${TOKEN}=(?:${TOKEN}|"[^"\\r\\n]*"))*$`,
  'i',
);
const HEADER_NAME_RE = /^[!#$%&'*+.^_`|~0-9a-z-]+$/i;
// Same list as backend/src/lib/headers.js: set by the server, not by the bin owner.
const RESERVED_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
  'content-type',
  'content-security-policy',
]);

/** Whole-number fields: where they live in the API, their range and the message when out of range. */
export const NUMBER_FIELDS = {
  status: {
    group: 'response',
    min: 200,
    max: 599,
    message: 'Status must be a whole number from 200 to 599',
  },
  delayMs: { group: 'response', min: 0, max: 30_000, message: 'Delay must be 0 to 30000 ms' },
  jitterPct: { group: 'response', min: 0, max: 50, message: 'Jitter must be 0 to 50 %' },
  listenSeconds: {
    group: 'response',
    min: 0,
    max: 30,
    message: 'Hold & Respond must be 0 to 30 seconds',
  },
  failFirstN: { group: 'chaos', min: 0, max: 50, message: 'Fail first N must be 0 to 50' },
  failRatePct: { group: 'chaos', min: 0, max: 100, message: 'Failure rate must be 0 to 100 %' },
  failStatus: { group: 'chaos', min: 400, max: 599, message: 'Fail status must be 400 to 599' },
};
const NUMBER_DEFAULTS = {
  status: 200,
  delayMs: 0,
  jitterPct: 0,
  listenSeconds: 0,
  failFirstN: 0,
  failRatePct: 0,
  failStatus: 503,
};

const parseWhole = (text) => (/^\d+$/.test(String(text).trim()) ? Number(text) : NaN);

/** Values for the inputs, from the bin as the API returns it. */
export function toFormValues(bin = {}) {
  const response = bin.response ?? {};
  const values = {
    contentType: response.contentType ?? 'application/json',
    body: response.body ?? '',
    headers: (response.headers ?? []).map(({ key, value }) => ({ key, value })),
    cors: response.cors ?? true,
    templating: response.templating ?? false,
    dropConnection: bin.chaos?.dropConnection ?? false,
  };
  for (const [name, { group }] of Object.entries(NUMBER_FIELDS)) {
    values[name] = String(bin[group]?.[name] ?? NUMBER_DEFAULTS[name]);
  }
  return values;
}

/** Header rows the user left completely empty are ignored, not errors. */
const filledHeaders = (rows) =>
  rows
    .filter((h) => h.key.trim() !== '' || h.value !== '')
    .map((h) => ({ ...h, key: h.key.trim() }));

/** @returns {Record<string, string>} field name (headers.N.key for rows) -> message; empty when valid */
export function validateResponseForm(values) {
  const errors = {};
  for (const [name, { min, max, message }] of Object.entries(NUMBER_FIELDS)) {
    const n = parseWhole(values[name]);
    if (Number.isNaN(n) || n < min || n > max) errors[name] = message;
  }
  const type = values.contentType.trim();
  if (!type) errors.contentType = 'Content type is required';
  else if (type.length > 100 || !CONTENT_TYPE_RE.test(type)) {
    errors.contentType = 'Use the form type/subtype, e.g. application/json';
  }
  if (values.body.length > RESPONSE_BODY_MAX) errors.body = 'Body must be at most 100KB';

  const rows = values.headers;
  if (filledHeaders(rows).length > MAX_HEADERS) errors.headers = `At most ${MAX_HEADERS} headers`;
  rows.forEach(({ key, value }, i) => {
    const name = key.trim();
    if (name === '' && value === '') return;
    if (!name) errors[`headers.${i}.key`] = 'Header name is required';
    else if (name.length > 100 || !HEADER_NAME_RE.test(name)) {
      errors[`headers.${i}.key`] = 'Use letters, digits and - only';
    } else if (RESERVED_HEADERS.has(name.toLowerCase())) {
      errors[`headers.${i}.key`] = 'Set by the server, cannot be changed here';
    }
    if (/[\r\n\0]/.test(value)) errors[`headers.${i}.value`] = 'No line breaks';
    else if (value.length > 1000) errors[`headers.${i}.value`] = 'At most 1000 characters';
  });
  return errors;
}

/** The API patch with only what differs from the saved bin, e.g. { response: { status: 500 } }. */
export function changedFields(values, bin = {}) {
  const saved = toFormValues(bin);
  const patch = {};
  const put = (group, key, value) => {
    patch[group] = { ...patch[group], [key]: value };
  };

  for (const [name, { group }] of Object.entries(NUMBER_FIELDS)) {
    if (Number(values[name]) !== Number(saved[name])) put(group, name, Number(values[name]));
  }
  if (values.contentType.trim() !== saved.contentType) {
    put('response', 'contentType', values.contentType.trim());
  }
  if (values.body !== saved.body) put('response', 'body', values.body);
  if (values.cors !== saved.cors) put('response', 'cors', values.cors);
  if (values.templating !== saved.templating) put('response', 'templating', values.templating);
  if (values.dropConnection !== saved.dropConnection) {
    put('chaos', 'dropConnection', values.dropConnection);
  }
  const headers = filledHeaders(values.headers);
  if (JSON.stringify(headers) !== JSON.stringify(saved.headers))
    put('response', 'headers', headers);
  return patch;
}

/** Server error -> { fieldErrors, formError } using details[].path like "response.headers.0.key". */
export function mapServerError(err) {
  if (err?.status === 401 || err?.status === 403) {
    return { fieldErrors: {}, formError: "You don't have the manage token for this bin" };
  }
  const fieldErrors = {};
  for (const { path, message } of err?.details ?? []) {
    const field = String(path).replace(/^(response|chaos)\./, '');
    if (field !== String(path)) fieldErrors[field] = message;
  }
  const formError = Object.keys(fieldErrors).length
    ? null
    : (err?.message ?? 'Could not save the response settings');
  return { fieldErrors, formError };
}

export function useResponseForm({ slug, manageToken, bin, onSaved }) {
  const [values, setValues] = useState(() => toFormValues(bin));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const setField = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  const setHeader = (index, part, value) => {
    setValues((v) => ({
      ...v,
      headers: v.headers.map((h, i) => (i === index ? { ...h, [part]: value } : h)),
    }));
    setErrors((e) => ({ ...e, [`headers.${index}.${part}`]: undefined, headers: undefined }));
  };
  const addHeader = () =>
    setValues((v) => ({ ...v, headers: [...v.headers, { key: '', value: '' }] }));
  // Row errors are keyed by index, so they are cleared rather than shifted when a row goes away.
  const removeHeader = (index) => {
    setValues((v) => ({ ...v, headers: v.headers.filter((_, i) => i !== index) }));
    setErrors((e) =>
      Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('headers'))),
    );
  };

  const applyPreset = (presetId) => {
    setValues((v) => presetValues(v, presetId));
    setErrors({});
    setFormError(null);
  };

  /** @returns {Promise<Record<string,string>|true>} true when saved (or nothing changed), else errors */
  async function save() {
    const found = validateResponseForm(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return found;

    const patch = changedFields(values, bin);
    if (!Object.keys(patch).length) {
      onSaved?.(null);
      return true;
    }
    setSaving(true);
    try {
      const { bin: updated } = await updateBin(slug, patch, manageToken);
      onSaved?.(updated);
      return true;
    } catch (err) {
      const mapped = mapServerError(err);
      setErrors(mapped.fieldErrors);
      setFormError(mapped.formError);
      return mapped.fieldErrors;
    } finally {
      setSaving(false);
    }
  }

  return {
    values,
    errors,
    formError,
    saving,
    setField,
    setHeader,
    addHeader,
    removeHeader,
    applyPreset,
    save,
  };
}
