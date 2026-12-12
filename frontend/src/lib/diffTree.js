// Why: the diff API returns flat, path-based lists (changed: [{path:'data.object.amount', ...}]).
// DiffModal shows them as a tree, so this turns the lists into nested nodes. Pure, so it is tested
// without React. Paths split on '.', the same way the server joins them (a key that itself holds a
// dot shows as two levels; accepted, see docs/BACKLOG.md).

export const MAX_NODES = 2000;
const VALUE_PREVIEW_MAX = 200;

const STATUSES = ['changed', 'added', 'removed', 'unchanged'];

const newNode = (key, path) => ({ key, path, entry: null, children: [], hasChanges: false });

/**
 * @param {{ added?: object[], removed?: object[], changed?: object[], unchanged?: object[] }} diff
 * @returns {{ root: object, total: number, shown: number, counts: Record<string, number> }}
 *   Changes are placed before unchanged entries, so a cap never hides a change.
 */
export function buildDiffTree(diff = {}) {
  const root = newNode('', '');
  const index = new Map([['', root]]);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, diff?.[s]?.length ?? 0]));
  const total = STATUSES.reduce((sum, s) => sum + counts[s], 0);
  let shown = 0;

  for (const status of STATUSES) {
    for (const item of diff?.[status] ?? []) {
      if (shown >= MAX_NODES) break;
      shown += 1;
      const path = String(item.path ?? '');
      const segments = path === '' ? [] : path.split('.');
      let node = root;
      let soFar = '';
      for (const segment of segments) {
        soFar = soFar === '' ? segment : `${soFar}.${segment}`;
        let child = index.get(soFar);
        if (!child) {
          child = newNode(segment, soFar);
          index.set(soFar, child);
          node.children.push(child);
        }
        if (status !== 'unchanged') node.hasChanges = true;
        node = child;
      }
      node.entry = { status, ...item };
      if (status !== 'unchanged') node.hasChanges = true;
    }
  }

  const byKey = (a, b) => a.key.localeCompare(b.key, undefined, { numeric: true });
  for (const node of index.values()) node.children.sort(byKey);
  return { root, total, shown, counts };
}

/** One-line text for a value: JSON, shortened. Always plain text, never markup. */
export function previewValue(value) {
  if (value === undefined) return 'undefined';
  let text;
  try {
    text =
      typeof value === 'string' ? JSON.stringify(value) : (JSON.stringify(value) ?? String(value));
  } catch {
    text = String(value);
  }
  return text.length > VALUE_PREVIEW_MAX ? `${text.slice(0, VALUE_PREVIEW_MAX)}…` : text;
}
