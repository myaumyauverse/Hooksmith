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
