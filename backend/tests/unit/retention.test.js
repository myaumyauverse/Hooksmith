import { describe, it, expect } from '@jest/globals';
import { expiresAtFor } from '../../src/lib/retention.js';

describe('expiresAtFor', () => {
  const from = new Date('2026-01-01T00:00:00Z');

  it('adds the mode length to the start time', () => {
    expect(expiresAtFor('1h', from).toISOString()).toBe('2026-01-01T01:00:00.000Z');
    expect(expiresAtFor('30d', from).toISOString()).toBe('2026-01-31T00:00:00.000Z');
  });

  it("returns null for 'never' (regression: null must not fall back to the default)", () => {
    expect(expiresAtFor('never', from)).toBeNull();
  });

  it('falls back to 7 days for a missing or unknown mode, including prototype keys', () => {
    for (const mode of [undefined, 'bogus', 'constructor', '__proto__']) {
      expect(expiresAtFor(mode, from).toISOString()).toBe('2026-01-08T00:00:00.000Z');
    }
  });
});
