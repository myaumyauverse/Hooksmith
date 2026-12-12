import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FIELDS,
  buildFormHtml,
  escapeHtml,
  nameFromLabel,
  newField,
  validateForm,
} from './formBuilder.js';

describe('escapeHtml', () => {
  it('escapes the five characters that matter', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
    expect(escapeHtml(null)).toBe('');
  });
});

describe('form model', () => {
  it('derives safe names from labels', () => {
    expect(nameFromLabel('Your email!')).toBe('your_email');
    expect(nameFromLabel('2nd line')).toBe('_2nd_line');
    expect(nameFromLabel('***')).toBe('field');
  });

  it('validates names, duplicates and select options', () => {
    const a = { ...newField('text', 'A'), name: 'same' };
    const b = { ...newField('text', 'B'), name: 'same' };
    const bad = { ...newField('text', 'C'), name: '1bad name' };
    const sel = { ...newField('select', 'S'), options: ['  '] };
    const errors = validateForm([a, b, bad, sel]);
    expect(errors[b.id]).toMatch(/used twice/);
    expect(errors[bad.id]).toMatch(/Name/);
    expect(errors[sel.id]).toMatch(/option/);
    expect(validateForm([]).form).toBeTruthy();
    expect(validateForm(DEFAULT_FIELDS())).toEqual({});
  });
});

describe('buildFormHtml', () => {
  it('posts urlencoded to the hook URL with every field', () => {
    const html = buildFormHtml({
      action: 'https://api.test/hook/abc',
      fields: [
        { ...newField('text', 'Name'), required: true, placeholder: 'Ada' },
        { ...newField('select', 'Plan'), options: ['Free', 'Pro'] },
        { ...newField('checkbox', 'Subscribe') },
        { ...newField('hidden', 'Source'), value: 'landing' },
      ],
      theme: 'plain',
      submitLabel: 'Go',
    });
    expect(html).toBe(
      [
        '<form class="hooksmith-form" action="https://api.test/hook/abc" method="POST" enctype="application/x-www-form-urlencoded">',
        '  <label>Name',
        '    <input type="text" name="name" placeholder="Ada" required>',
        '  </label>',
        '  <label>Plan',
        '    <select name="plan"><option value="Free">Free</option><option value="Pro">Pro</option></select>',
        '  </label>',
        '  <label><input type="checkbox" name="subscribe" value="yes"> Subscribe</label>',
        '  <input type="hidden" name="source" value="landing">',
        '  <button type="submit">Go</button>',
        '</form>',
        '',
      ].join('\n'),
    );
  });

  it('escapes every user value, so nothing can break out into markup', () => {
    const evil = `"><script>alert(1)</script><x a='`;
    const html = buildFormHtml({
      action: `https://x/"><script>`,
      fields: [
        { ...newField('text'), label: evil, placeholder: evil },
        { ...newField('select'), label: evil, options: [evil] },
        { ...newField('hidden'), value: evil },
      ],
      submitLabel: evil,
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toMatch(/="[^"]*"[^ >\n]/); // no attribute value ends early
    // Parse it like a browser would: no script elements, the evil text survives as text/values.
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelectorAll('script')).toHaveLength(0);
    expect(doc.querySelector('form').getAttribute('action')).toBe(`https://x/"><script>`);
    expect(doc.querySelector('input[type=hidden]').getAttribute('value')).toBe(evil);
    expect(doc.querySelector('option').textContent).toBe(evil);
    expect(doc.querySelector('button').textContent).toBe(evil);
  });

  it('adds the theme CSS scoped to the form class', () => {
    expect(buildFormHtml({ action: 'x', fields: [], theme: 'dark' })).toMatch(
      /^<style>\n\.hooksmith-form\{/,
    );
    expect(buildFormHtml({ action: 'x', fields: [], theme: 'plain' })).toMatch(/^<form/);
  });
});
