// Why: a colored tree of one diff (body or headers). Every key and value is rendered as React text,
// never as markup, because both come from webhook senders.
import { previewValue } from '../../lib/diffTree.js';

const STYLES = {
  changed: 'bg-amber-50 text-amber-900',
  added: 'bg-green-50 text-green-800',
  removed: 'bg-red-50 text-red-800',
  unchanged: 'text-slate-500',
};
const MARKS = { changed: '~', added: '+', removed: '−', unchanged: ' ' };

function EntryValue({ entry }) {
  if (entry.status === 'changed') {
    return (
      <>
        <span className="line-through opacity-70">{previewValue(entry.from)}</span>
        <span aria-hidden="true"> → </span>
        <span className="sr-only"> changed to </span>
        <span>{previewValue(entry.to)}</span>
      </>
    );
  }
  return <span>{previewValue(entry.value)}</span>;
}

function Leaf({ label, entry }) {
  return (
    <div
      data-status={entry.status}
      className={`flex gap-2 rounded px-1 font-mono text-xs ${STYLES[entry.status]}`}
    >
      <span aria-hidden="true" className="w-3 shrink-0">
        {MARKS[entry.status]}
      </span>
      <span className="shrink-0 font-semibold">{label}</span>
      <span className="sr-only">{entry.status}</span>
      <span className="break-all">
        <EntryValue entry={entry} />
      </span>
    </div>
  );
}

function Branch({ node, showUnchanged }) {
  const children = node.children.filter((c) => showUnchanged || c.hasChanges);
  return (
    <ul className="ml-3 border-l border-slate-200 pl-2">
      {children.map((child) => (
        <li key={child.path}>
          <TreeNode node={child} showUnchanged={showUnchanged} />
        </li>
      ))}
    </ul>
  );
}

function TreeNode({ node, showUnchanged }) {
  if (node.entry) return <Leaf label={node.key} entry={node.entry} />;
  return (
    <details open>
      <summary className="cursor-pointer font-mono text-xs text-slate-700">{node.key}</summary>
      <Branch node={node} showUnchanged={showUnchanged} />
    </details>
  );
}

/** tree: the result of buildDiffTree. */
export default function DiffTree({ tree, showUnchanged, emptyText = 'No differences' }) {
  const { root } = tree;
  if (root.entry && (showUnchanged || root.entry.status !== 'unchanged')) {
    return <Leaf label="(whole body)" entry={root.entry} />;
  }
  const visible = root.children.filter((c) => showUnchanged || c.hasChanges);
  if (visible.length === 0) return <p className="text-sm text-slate-500">{emptyText}</p>;
  return (
    <ul aria-label="Differences" className="space-y-0.5">
      {visible.map((child) => (
        <li key={child.path}>
          <TreeNode node={child} showUnchanged={showUnchanged} />
        </li>
      ))}
    </ul>
  );
}
