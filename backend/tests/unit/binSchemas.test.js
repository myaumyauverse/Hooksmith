import { describe, it, expect } from '@jest/globals';
import { updateBinSchema, RESPONSE_BODY_MAX } from '../../src/validators/binSchemas.js';

const ok = (v) => updateBinSchema.safeParse(v).success;

describe('updateBinSchema', () => {
  it('accepts a partial response update', () => {
    expect(ok({ response: { status: 500 } })).toBe(true);
    expect(ok({ name: 'renamed' })).toBe(true);
  });

  it.each([
    [199, false],
    [200, true],
    [599, true],
    [600, false],
    [200.5, false],
  ])('status %p valid=%p', (status, valid) => {
    expect(ok({ response: { status } })).toBe(valid);
  });

  it.each([
    ['application/json', true],
    ['text/plain; charset=utf-8', true],
    ['application/xml;charset="utf-8"', true],
    ['json', false],
    ['text/plain\r\nSet-Cookie: x=1', false],
    ['text/plain; charset=utf-8\nX-Evil: 1', false],
    ['a/' + 'b'.repeat(120), false],
  ])('content type %p valid=%p', (contentType, valid) => {
    expect(ok({ response: { contentType } })).toBe(valid);
  });

  it('limits the body to 100KB', () => {
    expect(ok({ response: { body: 'x'.repeat(RESPONSE_BODY_MAX) } })).toBe(true);
    expect(ok({ response: { body: 'x'.repeat(RESPONSE_BODY_MAX + 1) } })).toBe(false);
  });

  it('rejects unknown fields and empty updates', () => {
    expect(ok({ response: { stauts: 500 } })).toBe(false);
    expect(ok({ manageTokenHash: 'x' })).toBe(false);
    expect(ok({})).toBe(false);
    expect(ok({ response: {} })).toBe(false);
  });
});

describe('updateBinSchema response headers and cors', () => {
  const headers = (list) => ({ response: { headers: list } });

  it('accepts safe custom headers and a cors toggle', () => {
    expect(ok(headers([{ key: 'X-Trace', value: 'abc' }]))).toBe(true);
    expect(ok({ response: { cors: false } })).toBe(true);
    expect(ok(headers([]))).toBe(true);
  });

  it.each([
    ['X-Evil', 'a\r\nSet-Cookie: s=1'],
    ['X-Evil', 'a\nb'],
    ['Bad Name', 'x'],
    ['X-Colon:', 'x'],
    ['', 'x'],
    ['Content-Length', '1'],
    ['transfer-encoding', 'chunked'],
    ['Connection', 'close'],
    ['Content-Type', 'text/html'],
  ])('rejects header %p: %p', (key, value) => {
    expect(ok(headers([{ key, value }]))).toBe(false);
  });

  it('allows at most 20 headers', () => {
    const list = (n) => Array.from({ length: n }, (_, i) => ({ key: `X-H${i}`, value: 'v' }));
    expect(ok(headers(list(20)))).toBe(true);
    expect(ok(headers(list(21)))).toBe(false);
  });
});

describe('updateBinSchema chaos', () => {
  it('accepts a partial chaos update', () => {
    expect(ok({ chaos: { failFirstN: 2 } })).toBe(true);
    expect(ok({ chaos: { failRatePct: 100, failStatus: 400, dropConnection: true } })).toBe(true);
  });

  it.each([
    [{ failFirstN: 51 }],
    [{ failFirstN: -1 }],
    [{ failRatePct: 101 }],
    [{ failRatePct: 12.5 }],
    [{ failStatus: 399 }],
    [{ failStatus: 600 }],
    [{ hits: 0 }],
  ])('rejects chaos %p', (chaos) => {
    expect(ok({ chaos })).toBe(false);
  });

  it('rejects an empty chaos object as the only change', () => {
    expect(ok({ chaos: {} })).toBe(false);
  });
});
