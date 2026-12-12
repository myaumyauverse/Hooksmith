import { describe, it, expect } from '@jest/globals';
import { buildContext, render } from '../../src/lib/templating.js';

const request = {
  method: 'POST',
  path: '/orders',
  headers: { 'content-type': 'application/json', 'x-signature': 'abc' },
  query: { page: '2' },
  parsedBody: { order: { id: 'ord_1', items: [{ sku: 'A' }, { sku: 'B' }] }, paid: false, n: 0 },
  rawBody: '{"ignored":true}',
  seq: 7,
};
const ctx = buildContext(request);
const fixed = { now: () => 0, uuid: () => 'u-1', rng: () => 0.5 };
const r = (tpl, options) => render(tpl, ctx, { ...fixed, ...options });

describe('render paths', () => {
  it.each([
    ['{{request.body.order.id}}', 'ord_1'],
    ['{{ request.body.order.items.1.sku }}', 'B'],
    ['{{request.headers.x-signature}}', 'abc'],
    ['{{request.query.page}}', '2'],
    ['{{request.method}} {{request.path}}', 'POST /orders'],
    ['{{hit}}', '7'],
    ['{{request.body.paid}}/{{request.body.n}}', 'false/0'],
    ['{{request.body.order.items}}', '[{"sku":"A"},{"sku":"B"}]'],
  ])('%s -> %s', (tpl, expected) => {
    expect(r(tpl)).toBe(expected);
  });

  it('renders missing keys and lookups through non-objects as empty', () => {
    expect(r('[{{request.body.nope}}][{{request.body.order.id.length}}][{{nope}}]')).toBe('[][][]');
  });

  it('falls back to the raw body when it was not parsed', () => {
    expect(render('{{request.body}}', buildContext({ rawBody: 'plain text' }))).toBe('plain text');
  });

  it('renders a binary body as empty, not as its base64 copy', () => {
    const binary = buildContext({ rawBody: 'AAEC', isBinary: true });
    expect(render('[{{request.body}}]', binary)).toBe('[]');
  });

  it('leaves text, unclosed tags and stray braces alone', () => {
    expect(r('{"a": 1} {{hit')).toBe('{"a": 1} {{hit');
    expect(r('}} {{hit}} }}')).toBe('}} 7 }}');
  });

  it('returns an empty string for a non-string template', () => {
    expect(render(undefined, ctx)).toBe('');
  });
});

describe('render helpers', () => {
  it('renders uuid, now and timestamp', () => {
    expect(r('{{uuid}} {{now}} {{timestamp}}')).toBe('u-1 1970-01-01T00:00:00.000Z 0');
  });

  it('uses the real clock and crypto by default', () => {
    expect(render('{{uuid}}', ctx)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('random.int stays in bounds and rejects bad arguments', () => {
    expect(r('{{random.int}}')).toBe('500000');
    expect(r('{{random.int 1 6}}', { rng: () => 0 })).toBe('1');
    expect(r('{{random.int 1 6}}', { rng: () => 0.9999 })).toBe('6');
    expect(r('[{{random.int 6 1}}][{{random.int a b}}][{{random.int 1}}]')).toBe('[][][]');
  });
});

describe('render safety', () => {
  it.each([
    '{{constructor.constructor("return process")()}}',
    '{{constructor}}',
    '{{request.__proto__}}',
    '{{request.body.__proto__.polluted}}',
    '{{request.constructor.prototype}}',
    '{{hit.constructor}}',
    '{{request.body.toString}}',
    '{{request.body.hasOwnProperty}}',
    '{{process.env}}',
    '{{request.body.order.id process}}',
  ])('renders %s as empty', (tpl) => {
    expect(r(tpl)).toBe('');
  });

  it('reads a "__proto__" key sent in JSON as nothing, without touching Object.prototype', () => {
    const evil = buildContext({ parsedBody: JSON.parse('{"__proto__":{"polluted":"yes"}}') });
    expect(render('{{request.body.__proto__.polluted}}', evil)).toBe('');
    expect({}.polluted).toBeUndefined();
  });

  it('caps the output', () => {
    expect(r('x'.repeat(50), { maxLength: 10 })).toHaveLength(10);
    const big = buildContext({ parsedBody: { s: 'y'.repeat(1000) } });
    const out = render('{{request.body.s}}'.repeat(10_000), big, { maxLength: 2000 });
    expect(out).toHaveLength(2000);
  });
});
