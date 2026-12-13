// Why: a colored tree of one diff (body or headers). Every key and value is rendered as React text,
// never as markup, because both come from webhook senders.
import { previewValue } from '../../lib/diffTree.js';

const STYLES = {
  changed: 'bg-warn-bg text-warn',
  added: 'bg-ok-bg text-ok',
  removed: 'bg-err-bg text-err',
  unchanged: 'text-muted',
};
const MARKS = { changed: '~', added: '+', removed: '−', unchanged: ' ' };

function EntryValue({ entry }) {
  if (entry.status === 'changed') {
    return (
      <>
        <span className="line-through opacity-75">{previewValue(entry.from)}</span>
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
      className={`flex gap-2 rounded-[var(--radius-control)] px-1.5 py-0.5 font-mono text-xs ${STYLES[entry.status]}`}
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
    <ul className="ml-3 border-l border-border pl-2">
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
      <summary className="cursor-pointer font-mono text-xs text-fg">{node.key}</summary>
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
  if (visible.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;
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
