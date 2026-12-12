import { describe, it, expect } from '@jest/globals';
import {
  HOP_BY_HOP,
  isReservedResponseHeader,
  isSafeHeaderName,
  isSafeHeaderValue,
} from '../../src/lib/headers.js';

describe('headers', () => {
  it('lists the hop-by-hop headers from the spec', () => {
    for (const h of ['connection', 'keep-alive', 'te', 'trailer', 'transfer-encoding', 'upgrade']) {
      expect(HOP_BY_HOP.has(h)).toBe(true);
    }
    expect(HOP_BY_HOP.has('host')).toBe(true);
    expect(HOP_BY_HOP.has('content-length')).toBe(true);
  });

  it.each([
    ['X-Trace', true],
    ['x_custom.1', true],
    ['Bad Name', false],
    ['X:Y', false],
    ['', false],
    ['é', false],
    ['x'.repeat(101), false],
    [42, false],
  ])('header name %p safe=%p', (name, safe) => {
    expect(isSafeHeaderName(name)).toBe(safe);
  });

  it.each([
    ['plain value', true],
    ['', true],
    ['a\r\nb', false],
    ['a\nb', false],
    ['a\0b', false],
    ['x'.repeat(1001), false],
    [null, false],
  ])('header value %p safe=%p', (value, safe) => {
    expect(isSafeHeaderValue(value)).toBe(safe);
  });

  it('reserves framing headers and content-type, case-insensitively', () => {
    expect(isReservedResponseHeader('Content-Type')).toBe(true);
    expect(isReservedResponseHeader('TRANSFER-ENCODING')).toBe(true);
    expect(isReservedResponseHeader('X-Trace')).toBe(false);
    expect(isReservedResponseHeader('Access-Control-Allow-Origin')).toBe(false);
  });
});
