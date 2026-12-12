// Why: the form builder's model and its HTML output. People paste the output into their own sites,
// so every label, name, placeholder, option and value goes through one escapeHtml, and the only
// markup is the fixed template below. The preview is rendered from the same model as React elements,
// never from this string.

export const FIELD_TYPES = [
  ['text', 'Text'],
  ['email', 'Email'],
  ['number', 'Number'],
  ['textarea', 'Text area'],
  ['select', 'Select'],
  ['checkbox', 'Checkbox'],
  ['date', 'Date'],
  ['hidden', 'Hidden'],
];
const TYPES = new Set(FIELD_TYPES.map(([t]) => t));
export const NAME_RE = /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/;
export const MAX_FIELDS = 30;

export const THEMES = [
  ['plain', 'Plain', 'Inherits your site’s styles'],
  ['card', 'Card', 'White card, soft shadow'],
  ['dark', 'Dark', 'For dark pages'],
];

/** & < > " ' become entities: safe in text and in double-quoted attributes. */
export const escapeHtml = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/** "Your email!" → "your_email" */
export const nameFromLabel = (label) =>
  String(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, '_$1')
    .slice(0, 64) || 'field';

let counter = 0;
export function newField(type = 'text', label) {
  const text = label ?? FIELD_TYPES.find(([t]) => t === type)?.[1] ?? 'Field';
  counter += 1;
  return {
    id: `f${Date.now().toString(36)}${counter}`,
    type: TYPES.has(type) ? type : 'text',
    label: text,
    name: nameFromLabel(text),
    required: false,
    placeholder: '',
    options: type === 'select' ? ['Option 1', 'Option 2'] : [],
    value: '',
  };
}

export const DEFAULT_FIELDS = () => [
  { ...newField('text', 'Name'), required: true },
  { ...newField('email', 'Email'), required: true },
  newField('textarea', 'Message'),
];

/** @returns {Record<string, string>} field id (or "form") → message */
export function validateForm(fields) {
  const errors = {};
  if (fields.length === 0) errors.form = 'Add at least one field';
  if (fields.length > MAX_FIELDS) errors.form = `At most ${MAX_FIELDS} fields`;
  const seen = new Map();
  for (const f of fields) {
    if (!NAME_RE.test(f.name)) errors[f.id] = 'Name: letters, digits, _ . - (start with a letter)';
    else if (seen.has(f.name) && f.type !== 'checkbox')
      errors[f.id] = `Name "${f.name}" is used twice`;
    seen.set(f.name, f.id);
    if (f.type === 'select' && f.options.filter((o) => o.trim()).length === 0) {
      errors[f.id] = 'A select needs at least one option';
    }
  }
  return errors;
}

const THEME_CSS = {
  plain: '',
  card: `.hooksmith-form{max-width:28rem;padding:1.5rem;border-radius:.75rem;background:#fff;color:#0f172a;box-shadow:0 10px 30px rgba(15,23,42,.12);font-family:system-ui,sans-serif}
.hooksmith-form label{display:block;margin:0 0 1rem;font-size:.9rem;font-weight:600}
.hooksmith-form input:not([type=checkbox]),.hooksmith-form select,.hooksmith-form textarea{display:block;width:100%;margin-top:.35rem;padding:.55rem .7rem;border:1px solid #cbd5e1;border-radius:.5rem;font:inherit;font-weight:400;box-sizing:border-box}
.hooksmith-form button{padding:.6rem 1.2rem;border:0;border-radius:.5rem;background:#4f46e5;color:#fff;font:inherit;font-weight:600;cursor:pointer}`,
  dark: `.hooksmith-form{max-width:28rem;padding:1.5rem;border-radius:.75rem;background:#0f172a;color:#e2e8f0;font-family:system-ui,sans-serif}
.hooksmith-form label{display:block;margin:0 0 1rem;font-size:.9rem;font-weight:600}
.hooksmith-form input:not([type=checkbox]),.hooksmith-form select,.hooksmith-form textarea{display:block;width:100%;margin-top:.35rem;padding:.55rem .7rem;border:1px solid #334155;border-radius:.5rem;background:#1e293b;color:#e2e8f0;font:inherit;font-weight:400;box-sizing:border-box}
.hooksmith-form button{padding:.6rem 1.2rem;border:0;border-radius:.5rem;background:#818cf8;color:#0f172a;font:inherit;font-weight:600;cursor:pointer}`,
};

const attr = (name, value) => ` ${name}="${escapeHtml(value)}"`;

function fieldHtml(f) {
  const req = f.required ? ' required' : '';
  const ph = f.placeholder ? attr('placeholder', f.placeholder) : '';
  const label = escapeHtml(f.label);
  if (f.type === 'hidden')
    return `  <input type="hidden"${attr('name', f.name)}${attr('value', f.value)}>`;
  if (f.type === 'checkbox') {
    return `  <label><input type="checkbox"${attr('name', f.name)} value="yes"${req}> ${label}</label>`;
  }
  let control;
  if (f.type === 'textarea')
    control = `<textarea${attr('name', f.name)} rows="4"${ph}${req}></textarea>`;
  else if (f.type === 'select') {
    const opts = f.options
      .filter((o) => o.trim())
      .map((o) => `<option${attr('value', o)}>${escapeHtml(o)}</option>`)
      .join('');
    control = `<select${attr('name', f.name)}${req}>${opts}</select>`;
  } else control = `<input type="${f.type}"${attr('name', f.name)}${ph}${req}>`;
  return `  <label>${label}\n    ${control}\n  </label>`;
}

/**
 * @param {{ action: string, fields: object[], theme?: string, submitLabel?: string }} form
 * @returns {string} HTML to paste into a page: posts urlencoded fields to the hook URL
 */
export function buildFormHtml({ action, fields, theme = 'card', submitLabel = 'Send' }) {
  const css = THEME_CSS[theme] ?? '';
  const lines = [];
  if (css) lines.push(`<style>\n${css}\n</style>`);
  lines.push(
    `<form class="hooksmith-form"${attr('action', action)} method="POST" enctype="application/x-www-form-urlencoded">`,
  );
  for (const f of fields) lines.push(fieldHtml(f));
  lines.push(`  <button type="submit">${escapeHtml(submitLabel)}</button>`);
  lines.push('</form>');
  return `${lines.join('\n')}\n`;
}
