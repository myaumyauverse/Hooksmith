import { describe, it, expect } from '@jest/globals';
import { diff, diffRequests } from '../../src/services/diffService.js';

const none = { added: [], removed: [], changed: [], unchanged: [] };

// Builds { a: { a: ... { a: leaf } } } with `depth` levels, without recursion.
const nest = (depth, leaf) => {
  let value = leaf;
  for (let i = 0; i < depth; i += 1) value = { a: value };
  return value;
};

describe('diffService.diff', () => {
  it('reports every leaf as unchanged for identical inputs', () => {
    const body = { id: 'evt_1', data: { amount: 999, tags: ['x'] } };
    expect(diff(body, structuredClone(body))).toEqual({
      ...none,
      unchanged: [
        { path: 'data.amount', value: 999 },
        { path: 'data.tags.0', value: 'x' },
        { path: 'id', value: 'evt_1' },
      ],
    });
  });

  it('reports a nested change with a dot path', () => {
    const a = { data: { object: { amount: 999 } } };
    const b = { data: { object: { amount: 1099 } } };
    expect(diff(a, b).changed).toEqual([{ path: 'data.object.amount', from: 999, to: 1099 }]);
  });

  it('ignores key order', () => {
    expect(diff({ a: 1, b: 2 }, { b: 2, a: 1 })).toEqual({
      ...none,
      unchanged: [
        { path: 'a', value: 1 },
        { path: 'b', value: 2 },
      ],
    });
  });

  it('reports added and removed keys once, with the whole subtree', () => {
    const result = diff({ keep: 1, gone: { deep: true } }, { keep: 1, fresh: [1, 2] });
    expect(result.added).toEqual([{ path: 'fresh', value: [1, 2] }]);
    expect(result.removed).toEqual([{ path: 'gone', value: { deep: true } }]);
  });

  it('treats null vs {} as a type change', () => {
    expect(diff({ x: null }, { x: {} })).toEqual({
      ...none,
      changed: [{ path: 'x', from: null, to: {} }],
    });
  });

  it('treats {} vs [] as a type change', () => {
    expect(diff({ x: {} }, { x: [] }).changed).toEqual([{ path: 'x', from: {}, to: [] }]);
  });

  it('treats "1" vs 1 as a change', () => {
    expect(diff({ n: '1' }, { n: 1 }).changed).toEqual([{ path: 'n', from: '1', to: 1 }]);
  });

  it('treats null vs null as unchanged', () => {
    expect(diff({ x: null }, { x: null })).toEqual({
      ...none,
      unchanged: [{ path: 'x', value: null }],
    });
  });

  it('reports items added when an array grows', () => {
    const result = diff([1, 2], [1, 2, 3]);
    expect(result.added).toEqual([{ path: '2', value: 3 }]);
    expect(result.unchanged).toHaveLength(2);
    expect(result.removed).toEqual([]);
  });

  it('reports items removed when an array shrinks', () => {
    const result = diff({ list: [1, 2, 3] }, { list: [1] });
    expect(result.removed).toEqual([
      { path: 'list.1', value: 2 },
      { path: 'list.2', value: 3 },
    ]);
    expect(result.added).toEqual([]);
  });

  it('recurses into nested arrays of objects by index', () => {
    const a = {
      items: [
        { sku: 'A', qty: 1 },
        { sku: 'B', qty: 2 },
      ],
    };
    const b = {
      items: [
        { sku: 'A', qty: 1 },
        { sku: 'C', qty: 2 },
      ],
    };
    expect(diff(a, b).changed).toEqual([{ path: 'items.1.sku', from: 'B', to: 'C' }]);
  });

  it('does not recurse below a type change from object to primitive', () => {
    expect(diff({ x: { y: { z: 1 } } }, { x: 'flat' })).toEqual({
      ...none,
      changed: [{ path: 'x', from: { y: { z: 1 } }, to: 'flat' }],
    });
  });

  it('keeps empty containers as one unchanged entry', () => {
    expect(diff({ o: {}, l: [] }, { o: {}, l: [] }).unchanged).toEqual([
      { path: 'l', value: [] },
      { path: 'o', value: {} },
    ]);
    expect(diff({}, {}).unchanged).toEqual([{ path: '', value: {} }]);
  });

  it('treats a key with an undefined value as absent', () => {
    expect(diff({ a: 1, b: undefined }, { a: 1 })).toEqual({
      ...none,
      unchanged: [{ path: 'a', value: 1 }],
    });
    expect(diff({ a: undefined }, { a: 2 }).added).toEqual([{ path: 'a', value: 2 }]);
  });

  it('treats NaN as equal to NaN', () => {
    expect(diff({ n: NaN }, { n: NaN }).unchanged).toEqual([{ path: 'n', value: NaN }]);
  });

  it('reports a root-level primitive change at the empty path', () => {
    expect(diff('raw a', 'raw b')).toEqual({
      ...none,
      changed: [{ path: '', from: 'raw a', to: 'raw b' }],
    });
  });

  it('stops recursing at depth 64 on a 10,000-level body and does not throw', () => {
    const a = nest(10_000, 1);
    const b = nest(10_000, 2);
    let result;
    expect(() => {
      result = diff(a, b);
    }).not.toThrow();
    const guardPath = Array(64).fill('a').join('.');
    expect(result.changed.map((c) => c.path)).toEqual([guardPath]);
    expect(result.added).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(result.unchanged).toEqual([]);
  });

  it('reports one change when the whole-subtree comparison throws past depth 64', () => {
    // JSON.stringify throws TypeError on a BigInt, which forces the guard's catch branch.
    const a = nest(70, 1n);
    const b = nest(70, 2n);
    let result;
    expect(() => {
      result = diff(a, b);
    }).not.toThrow();
    expect(result.changed.map((c) => c.path)).toEqual([Array(64).fill('a').join('.')]);
    expect(result.unchanged).toEqual([]);
  });

  it('treats an own "__proto__" key from JSON.parse as an ordinary key', () => {
    const parsed = JSON.parse('{"__proto__":{"x":1}}');
    expect(diff(parsed, {})).toEqual({
      ...none,
      removed: [{ path: '__proto__', value: { x: 1 } }],
    });
    expect(diff({}, parsed)).toEqual({
      ...none,
      added: [{ path: '__proto__', value: { x: 1 } }],
    });
  });
});

describe('diffService.diffRequests', () => {
  const req = (overrides) => ({ headers: {}, rawBody: '', parsedBody: null, ...overrides });

  it('diffs the parsed bodies and adds a headerDiff', () => {
    const result = diffRequests(
      req({ parsedBody: { amount: 999 }, headers: { 'x-id': '1' } }),
      req({ parsedBody: { amount: 1099 }, headers: { 'x-id': '1' } }),
    );
    expect(result.changed).toEqual([{ path: 'amount', from: 999, to: 1099 }]);
    expect(result.headerDiff).toEqual({ ...none, unchanged: [{ path: 'x-id', value: '1' }] });
  });

  it('falls back to rawBody when the body could not be parsed', () => {
    const result = diffRequests(req({ rawBody: '{bad' }), req({ rawBody: '{worse' }));
    expect(result.changed).toEqual([{ path: '', from: '{bad', to: '{worse' }]);
  });

  it('treats a parsed body vs an unparsed one as a root type change', () => {
    const result = diffRequests(
      req({ parsedBody: { a: 1 }, rawBody: '{"a":1}' }),
      req({ rawBody: '{a' }),
    );
    expect(result.changed).toEqual([{ path: '', from: { a: 1 }, to: '{a' }]);
  });

  it('compares header names case-insensitively and reports added/removed headers', () => {
    const result = diffRequests(
      req({ headers: { 'Content-Type': 'text/plain', 'x-old': '1' } }),
      req({ headers: { 'content-type': 'application/json', 'x-new': '2' } }),
    );
    expect(result.headerDiff).toEqual({
      added: [{ path: 'x-new', value: '2' }],
      removed: [{ path: 'x-old', value: '1' }],
      changed: [{ path: 'content-type', from: 'text/plain', to: 'application/json' }],
      unchanged: [],
    });
  });

  it('reports a "__proto__" header as a header', () => {
    const result = diffRequests(req({ headers: JSON.parse('{"__proto__":"x"}') }), req());
    expect(result.headerDiff.removed).toEqual([{ path: '__proto__', value: 'x' }]);
  });
});
