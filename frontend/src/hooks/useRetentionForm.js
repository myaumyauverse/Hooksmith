// Why: form state and checks for the bin's retention and privacy settings (M10). Lists are edited as
// text (one item per line or comma separated) and turned into arrays on save. Rules mirror the server.
import { useState } from 'react';
import { updateBin } from '../api/endpoints.js';

export const EXPIRY_OPTIONS = [
  ['1h', '1 hour'],
  ['1d', '1 day'],
  ['7d', '7 days'],
  ['30d', '30 days'],
  ['never', 'Never'],
];
// Same list as backend/src/lib/redact.js AUTH_HEADERS.
export const AUTH_HEADERS = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'x-api-key',
  'x-auth-token',
  'api-key',
];
const HEADER_RE = /^[!#$%&'*+.^_`|~0-9a-z-]+$/i;
const PATH_RE = /^(?:[A-Za-z0-9_-]+|\*)(?:\.(?:[A-Za-z0-9_-]+|\*))*$/;
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

export const splitList = (text) => [
  ...new Set(
    String(text)
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];

export function toRetentionValues(bin = {}) {
  const headers = bin.redaction?.headers ?? [];
  return {
    maxRequests: String(bin.retention?.maxRequests ?? 1000),
    expiry: bin.retention?.expiry ?? '7d',
    authPreset: AUTH_HEADERS.every((h) => headers.includes(h)),
    // Preset headers are shown by the checkbox, not repeated in the text box.
    headers: headers.filter((h) => !AUTH_HEADERS.includes(h)).join('\n'),
    bodyPaths: (bin.redaction?.bodyPaths ?? []).join('\n'),
  };
}

export function validateRetention(values) {
  const errors = {};
  const n = /^\d+$/.test(values.maxRequests.trim()) ? Number(values.maxRequests) : NaN;
  if (!(n >= 10 && n <= 5000)) errors.maxRequests = 'Keep between 10 and 5000 requests';
  const headers = splitList(values.headers);
  const bad = headers.find((h) => h.length > 100 || !HEADER_RE.test(h));
  if (bad) errors.headers = `"${bad}" is not a valid header name`;
  const all = [
    ...new Set([
      ...(values.authPreset ? AUTH_HEADERS : []),
      ...headers.map((h) => h.toLowerCase()),
    ]),
  ];
  if (all.length > 20) errors.headers = 'At most 20 headers';
  const paths = splitList(values.bodyPaths);
  const badPath = paths.find(
    (p) => p.length > 200 || !PATH_RE.test(p) || p.split('.').some((s) => FORBIDDEN.has(s)),
  );
  if (badPath) errors.bodyPaths = `"${badPath}" is not a valid path (use keys and * with dots)`;
  if (paths.length > 20) errors.bodyPaths = 'At most 20 paths';
  return errors;
}

export function toRetentionPatch(values) {
  const headers = splitList(values.headers).map((h) => h.toLowerCase());
  return {
    retention: { maxRequests: Number(values.maxRequests), expiry: values.expiry },
    redaction: {
      headers: [...new Set([...(values.authPreset ? AUTH_HEADERS : []), ...headers])],
      bodyPaths: splitList(values.bodyPaths),
    },
  };
}

export function useRetentionForm({ slug, manageToken, bin, onSaved }) {
  const [values, setValues] = useState(() => toRetentionValues(bin));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const setField = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  async function save() {
    const found = validateRetention(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return false;
    setSaving(true);
    try {
      const { bin: updated } = await updateBin(slug, toRetentionPatch(values), manageToken);
      onSaved?.(updated);
      return true;
    } catch (err) {
      setFormError(
        err.details?.[0] ? `${err.details[0].path}: ${err.details[0].message}` : err.message,
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  return { values, errors, formError, saving, setField, save };
}
