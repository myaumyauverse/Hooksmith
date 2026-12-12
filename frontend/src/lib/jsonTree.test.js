import { describe, expect, it } from 'vitest';
import { buildJsonTree, jsonBodyOf } from './jsonTree.js';

describe('buildJsonTree', () => {
  it('builds nodes with paths and kinds', () => {
    const { root, count, truncated } = buildJsonTree({
      a: { b: [1, 'x', null, true] },
      'odd key': 2,
    });
    expect(root.kind).toBe('object');
    expect(root.size).toBe(2);
    const b = root.children[0].children[0];
    expect(b.path).toBe('a.b');
    expect(b.children.map((c) => [c.path, c.kind, c.value])).toEqual([
      ['a.b[0]', 'number', '1'],
      ['a.b[1]', 'string', 'x'],
      ['a.b[2]', 'null', 'null'],
      ['a.b[3]', 'boolean', 'true'],
    ]);
    expect(root.children[1].path).toBe('["odd key"]');
    expect(count).toBe(8);
    expect(truncated).toBe(false);
  });

  it('handles primitive roots', () => {
    expect(buildJsonTree('hi').root).toMatchObject({ kind: 'string', value: 'hi' });
    expect(buildJsonTree(5).root).toMatchObject({ kind: 'number', value: '5' });
  });

  it('caps the node count and says how many were left out', () => {
    const big = Array.from({ length: 50 }, (_, i) => i);
    const { root, count, truncated } = buildJsonTree(big, { maxNodes: 10 });
    expect(count).toBe(10);
    expect(root.children).toHaveLength(9);
    expect(root.omitted).toBe(41);
    expect(truncated).toBe(true);
  });

  it('caps depth without recursing further (deeply nested input never overflows)', () => {
    let deep = 'bottom';
    for (let i = 0; i < 5000; i += 1) deep = { n: deep };
    const { root, truncated } = buildJsonTree(deep, { maxDepth: 32 });
    let node = root;
    let depth = 0;
    while (node.children?.length) {
      node = node.children[0];
      depth += 1;
    }
    expect(depth).toBe(32);
    expect(node.depthCapped).toBe(true);
    expect(truncated).toBe(true);
  });

  it('treats __proto__ and constructor keys as plain labels', () => {
    const parsed = JSON.parse('{"__proto__":{"polluted":1},"constructor":"x"}');
    const { root } = buildJsonTree(parsed);
    expect(root.children.map((c) => c.key)).toEqual(['__proto__', 'constructor']);
    expect(root.children[0].children[0]).toMatchObject({ key: 'polluted', value: '1' });
    expect({}.polluted).toBeUndefined();
  });
});

describe('jsonBodyOf', () => {
  it('parses JSON bodies only', () => {
    expect(jsonBodyOf({ rawBody: '{"a":1}' })).toEqual({ a: 1 });
    expect(jsonBodyOf({ rawBody: '{bad' })).toBeUndefined();
    expect(jsonBodyOf({ rawBody: '' })).toBeUndefined();
    expect(jsonBodyOf({ rawBody: 'AAAA', isBinary: true })).toBeUndefined();
  });
});
