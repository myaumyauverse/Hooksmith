import { describe, it, expect } from '@jest/globals';
import { buildRequestFilter, escapeRegex } from '../../src/lib/requestFilter.js';

describe('escapeRegex', () => {
  it('makes every metacharacter literal', () => {
    const nasty = '(a+)+$ .* [x] {2} | \\ ^ ? / -';
    const re = new RegExp(escapeRegex(nasty));
    expect(re.test(`prefix ${nasty} suffix`)).toBe(true);
    expect(re.test('aaaa')).toBe(false);
  });

  it('turns a catastrophic-backtracking pattern into a fast literal', () => {
    const re = new RegExp(escapeRegex('(a+)+b'));
    const start = Date.now();
    expect(re.test(`${'a'.repeat(50000)}c`)).toBe(false);
    expect(Date.now() - start).toBeLessThan(200);
  });
});

describe('buildRequestFilter', () => {
  it('always scopes to the bin and sorts newest first by default', () => {
    expect(buildRequestFilter('b')).toEqual({ filter: { binSlug: 'b' }, sort: { seq: -1 } });
  });

  it('maps method, exact status and status classes', () => {
    expect(buildRequestFilter('b', { method: ['GET', 'POST'], status: '404' }).filter).toEqual({
      binSlug: 'b',
      method: { $in: ['GET', 'POST'] },
      responseStatus: 404,
    });
    expect(buildRequestFilter('b', { status: '5xx' }).filter.responseStatus).toEqual({
      $gte: 500,
      $lte: 599,
    });
  });

  it('maps the date range, pinned and tag', () => {
    const since = new Date('2026-01-01');
    const until = new Date('2026-02-01');
    expect(buildRequestFilter('b', { since, until, pinned: true, tag: 'x' }).filter).toEqual({
      binSlug: 'b',
      receivedAt: { $gte: since, $lte: until },
      pinned: true,
      tags: 'x',
    });
  });

  it('searches q as an escaped, case-insensitive literal over several fields', () => {
    const { filter } = buildRequestFilter('b', { q: 'a.b*' });
    expect(filter.$or).toHaveLength(5);
    expect(filter.$or[0]).toEqual({ path: { $regex: 'a\\.b\\*', $options: 'i' } });
  });

  it('pages in both directions', () => {
    expect(buildRequestFilter('b', { cursor: 10 }).filter.seq).toEqual({ $lt: 10 });
    const asc = buildRequestFilter('b', { cursor: 10, sort: 'asc' });
    expect(asc.filter.seq).toEqual({ $gt: 10 });
    expect(asc.sort).toEqual({ seq: 1 });
  });
});
