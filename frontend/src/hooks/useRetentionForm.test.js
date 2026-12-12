import { describe, expect, it } from 'vitest';
import {
  AUTH_HEADERS,
  splitList,
  toRetentionPatch,
  toRetentionValues,
  validateRetention,
} from './useRetentionForm.js';

const base = toRetentionValues({});

describe('retention form', () => {
  it('starts from the bin, showing preset headers as the checkbox', () => {
    const v = toRetentionValues({
      retention: { maxRequests: 200, expiry: 'never' },
      redaction: { headers: [...AUTH_HEADERS, 'x-shop-token'], bodyPaths: ['card.number'] },
    });
    expect(v).toEqual({
      maxRequests: '200',
      expiry: 'never',
      authPreset: true,
      headers: 'x-shop-token',
      bodyPaths: 'card.number',
    });
  });

  it('splits lists on lines and commas, trimmed and deduped', () => {
    expect(splitList(' a, b\nb\n\n c ')).toEqual(['a', 'b', 'c']);
  });

  it('builds the patch with the preset merged in', () => {
    const patch = toRetentionPatch({
      ...base,
      maxRequests: '50',
      expiry: '1d',
      authPreset: true,
      headers: 'X-Shop-Token\nauthorization',
      bodyPaths: 'card.number, items.*.cvc',
    });
    expect(patch.retention).toEqual({ maxRequests: 50, expiry: '1d' });
    expect(patch.redaction.headers).toEqual([...AUTH_HEADERS, 'x-shop-token']);
    expect(patch.redaction.bodyPaths).toEqual(['card.number', 'items.*.cvc']);
  });

  it('validates like the server', () => {
    expect(validateRetention(base)).toEqual({});
    expect(validateRetention({ ...base, maxRequests: '9' }).maxRequests).toBeTruthy();
    expect(validateRetention({ ...base, maxRequests: '5001' }).maxRequests).toBeTruthy();
    expect(validateRetention({ ...base, maxRequests: '1e3' }).maxRequests).toBeTruthy();
    expect(validateRetention({ ...base, headers: 'bad header' }).headers).toBeTruthy();
    expect(validateRetention({ ...base, bodyPaths: 'a.__proto__' }).bodyPaths).toBeTruthy();
    expect(validateRetention({ ...base, bodyPaths: 'a[0]' }).bodyPaths).toBeTruthy();
    const many = Array.from({ length: 21 }, (_, i) => `p${i}`).join('\n');
    expect(validateRetention({ ...base, bodyPaths: many }).bodyPaths).toBeTruthy();
  });
});
