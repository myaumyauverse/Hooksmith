import { describe, expect, it } from 'vitest';
import { EMPTY_FILTERS, hasFilters, toQueryParams, validateFilters } from './requestFilters.js';

describe('requestFilters', () => {
  it('knows when a filter is set', () => {
    expect(hasFilters(null)).toBe(false);
    expect(hasFilters(EMPTY_FILTERS)).toBe(false);
    expect(hasFilters({ ...EMPTY_FILTERS, q: '  ' })).toBe(false);
    expect(hasFilters({ ...EMPTY_FILTERS, method: 'POST' })).toBe(true);
    expect(hasFilters({ ...EMPTY_FILTERS, pinned: true })).toBe(true);
  });

  it('builds query params, leaving empty values out', () => {
    const now = Date.parse('2026-01-02T00:00:00Z');
    const qs = toQueryParams(
      {
        limit: 50,
        cursor: undefined,
        filters: { q: ' a&b ', method: 'POST', status: '5xx', pinned: true, since: '1d' },
        sort: 'asc',
      },
      now,
    );
    expect(Object.fromEntries(new URLSearchParams(qs))).toEqual({
      limit: '50',
      q: 'a&b',
      method: 'POST',
      status: '5xx',
      pinned: 'true',
      since: '2026-01-01T00:00:00.000Z',
      sort: 'asc',
    });
    expect(toQueryParams({ sort: 'desc' })).toBe('');
  });

  it('validates the status and length like the server', () => {
    expect(validateFilters({ status: '404' })).toEqual({});
    expect(validateFilters({ status: '4xx' })).toEqual({});
    expect(validateFilters({ status: '99' }).status).toBeTruthy();
    expect(validateFilters({ q: 'x'.repeat(101) }).q).toBeTruthy();
  });

  it('treats null filters (no search yet) as no filters', () => {
    expect(toQueryParams({ format: 'csv', filters: null })).toBe('format=csv');
  });
});
