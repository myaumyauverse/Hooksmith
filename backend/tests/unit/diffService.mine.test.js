// Independent checks for Code0 Task 2 (docs/CODE0_PLAYBOOK.md "Verify yourself"), written from the
// playbook's list without reading Code0's own test file. Each case states the full expected result,
// not just one field, so an extra or misplaced entry also fails.
import { describe, it, expect } from '@jest/globals';
import { diff, diffRequests } from '../../src/services/diffService.js';

const none = { added: [], removed: [], changed: [], unchanged: [] };

describe('diffService: independent checks (Code0 Task 2)', () => {
  it('null vs {} is one type change at the root, not "no difference"', () => {
    expect(diff(null, {})).toEqual({ ...none, changed: [{ path: '', from: null, to: {} }] });
    expect(diff({ a: null }, { a: {} })).toEqual({
      ...none,
      changed: [{ path: 'a', from: null, to: {} }],
    });
  });

  it('[1,2] vs [1,2,3] adds index 2 and keeps 0 and 1; the reverse removes it', () => {
    expect(diff([1, 2], [1, 2, 3])).toEqual({
      ...none,
      added: [{ path: '2', value: 3 }],
      unchanged: [
        { path: '0', value: 1 },
        { path: '1', value: 2 },
      ],
    });
    expect(diff([1, 2, 3], [1, 2]).removed).toEqual([{ path: '2', value: 3 }]);
  });

  it('"1" vs 1 is a change (no type coercion)', () => {
    expect(diff({ id: '1' }, { id: 1 })).toEqual({
      ...none,
      changed: [{ path: 'id', from: '1', to: 1 }],
    });
  });

  it('finds one field changed inside nested arrays of objects', () => {
    const a = {
      items: [
        { sku: 'a', qty: 1 },
        { sku: 'b', qty: 2 },
      ],
    };
    const b = {
      items: [
        { sku: 'a', qty: 1 },
        { sku: 'c', qty: 2 },
      ],
    };
    const result = diff(a, b);
    expect(result.changed).toEqual([{ path: 'items.1.sku', from: 'b', to: 'c' }]);
    expect(result.added).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(result.unchanged.map((e) => e.path)).toEqual([
      'items.0.qty',
      'items.0.sku',
      'items.1.qty',
    ]);
  });

  it('identical inputs report nothing added, removed or changed', () => {
    const body = { data: { object: { amount: 999, tags: ['x', { y: [1, null] }] } }, ok: true };
    const result = diff(body, structuredClone(body));
    expect(result.added).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(result.changed).toEqual([]);
    expect(result.unchanged.length).toBeGreaterThan(0);
  });

  it('diffRequests ignores header name case and still reports a real header change', () => {
    const result = diffRequests(
      { parsedBody: { a: 1 }, headers: { 'Content-Type': 'application/json', 'X-A': '1' } },
      { parsedBody: { a: 1 }, headers: { 'content-type': 'application/json', 'x-a': '2' } },
    );
    expect(result.changed).toEqual([]);
    expect(result.headerDiff.changed).toEqual([{ path: 'x-a', from: '1', to: '2' }]);
    expect(result.headerDiff.unchanged).toEqual([
      { path: 'content-type', value: 'application/json' },
    ]);
  });
});
