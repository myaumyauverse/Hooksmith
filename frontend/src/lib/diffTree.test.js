import { describe, expect, it } from 'vitest';
import { buildDiffTree, MAX_NODES, previewValue } from './diffTree.js';

const find = (node, path) => {
  if (node.path === path) return node;
  for (const child of node.children) {
    const hit = find(child, path);
    if (hit) return hit;
  }
  return null;
};

describe('buildDiffTree', () => {
  it('nests flat paths into a tree and keeps the entry on the leaf', () => {
    const { root } = buildDiffTree({
      changed: [{ path: 'data.object.amount', from: 999, to: 1099 }],
      unchanged: [{ path: 'data.object.id', value: 'pi_1' }],
    });
    expect(root.children.map((c) => c.key)).toEqual(['data']);
    const leaf = find(root, 'data.object.amount');
    expect(leaf.entry).toMatchObject({ status: 'changed', from: 999, to: 1099 });
    expect(find(root, 'data.object').children.map((c) => c.key)).toEqual(['amount', 'id']);
  });

  it('marks branches that contain a change, and not those with only unchanged leaves', () => {
    const { root } = buildDiffTree({
      added: [{ path: 'a.b', value: 1 }],
      unchanged: [{ path: 'c.d', value: 2 }],
    });
    expect(find(root, 'a').hasChanges).toBe(true);
    expect(find(root, 'c').hasChanges).toBe(false);
  });

  it('sorts array indices numerically', () => {
    const unchanged = [10, 2, 1].map((i) => ({ path: `items.${i}`, value: i }));
    const { root } = buildDiffTree({ unchanged });
    expect(find(root, 'items').children.map((c) => c.key)).toEqual(['1', '2', '10']);
  });

  it('puts a root-level change on the root node', () => {
    const { root } = buildDiffTree({ changed: [{ path: '', from: 'a', to: 'b' }] });
    expect(root.entry).toMatchObject({ status: 'changed', from: 'a', to: 'b' });
    expect(root.children).toEqual([]);
  });

  it('counts each list and handles an empty or missing diff', () => {
    expect(buildDiffTree({ added: [{ path: 'x', value: 1 }] }).counts).toEqual({
      changed: 0,
      added: 1,
      removed: 0,
      unchanged: 0,
    });
    expect(buildDiffTree(undefined).total).toBe(0);
  });

  it('caps the nodes and fills the cap with changes before unchanged entries', () => {
    const unchanged = Array.from({ length: MAX_NODES }, (_, i) => ({ path: `u${i}`, value: i }));
    const { shown, total, root } = buildDiffTree({
      unchanged,
      changed: [{ path: 'z', from: 1, to: 2 }],
    });
    expect(total).toBe(MAX_NODES + 1);
    expect(shown).toBe(MAX_NODES);
    expect(find(root, 'z').entry.status).toBe('changed');
  });

  it('does not treat "__proto__" or "constructor" paths specially', () => {
    const { root } = buildDiffTree({
      removed: [{ path: '__proto__.x', value: 1 }],
      added: [{ path: 'constructor', value: 2 }],
    });
    expect(find(root, '__proto__.x').entry.status).toBe('removed');
    expect(find(root, 'constructor').entry.status).toBe('added');
    expect({}.x).toBeUndefined();
  });
});

describe('previewValue', () => {
  it('shows JSON for values and quotes strings', () => {
    expect(previewValue('1')).toBe('"1"');
    expect(previewValue(1)).toBe('1');
    expect(previewValue(null)).toBe('null');
    expect(previewValue({ a: [1] })).toBe('{"a":[1]}');
    expect(previewValue(undefined)).toBe('undefined');
  });

  it('shortens long values', () => {
    expect(previewValue('x'.repeat(500)).length).toBe(201);
  });
});
