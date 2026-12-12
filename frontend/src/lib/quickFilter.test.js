import { describe, expect, it } from 'vitest';
import { matchesQuickFilter } from './quickFilter.js';

const r = { method: 'POST', path: '/orders/42', responseStatus: 500, seq: 7 };

describe('matchesQuickFilter', () => {
  it('matches everything for an empty query', () => {
    expect(matchesQuickFilter(r, '')).toBe(true);
    expect(matchesQuickFilter(r, '   ')).toBe(true);
    expect(matchesQuickFilter(r, undefined)).toBe(true);
  });

  it('matches method, path, status and #seq, case-insensitively', () => {
    expect(matchesQuickFilter(r, 'post')).toBe(true);
    expect(matchesQuickFilter(r, 'orders')).toBe(true);
    expect(matchesQuickFilter(r, '500')).toBe(true);
    expect(matchesQuickFilter(r, '#7')).toBe(true);
  });

  it('requires every word to match', () => {
    expect(matchesQuickFilter(r, 'post 500')).toBe(true);
    expect(matchesQuickFilter(r, 'get 500')).toBe(false);
  });

  it('treats regex characters literally', () => {
    expect(matchesQuickFilter(r, '.*')).toBe(false);
    expect(matchesQuickFilter({ ...r, path: '/a.*b' }, '.*')).toBe(true);
  });

  it('handles requests without a response status', () => {
    expect(matchesQuickFilter({ ...r, responseStatus: undefined }, 'undefined')).toBe(false);
  });
});
