// Why: a collapsible view of a JSON body. Every key and value is rendered as React text, so a value
// holding markup is shown, never parsed as HTML.
import { useMemo, useState } from 'react';
import { buildJsonTree } from '../../lib/jsonTree.js';
import CopyText from '../common/CopyText.jsx';

const VALUE_CLASS = {
  string: 'text-emerald-700 dark:text-emerald-400',
  number: 'text-sky-700 dark:text-sky-400',
  boolean: 'text-violet-700 dark:text-violet-400',
  null: 'text-slate-400',
};
const OPEN_DEPTH = 2;

function Key({ node }) {
  if (node.key === null) return null;
  return (
    <span className="text-slate-600 dark:text-slate-300">
      {typeof node.key === 'number' ? node.key : `"${node.key}"`}
      <span className="text-slate-400">: </span>
    </span>
  );
}

function TreeNode({ node, depth }) {
  const [open, setOpen] = useState(depth < OPEN_DEPTH);
  const label = node.path || 'body';

  if (!node.children) {
    const shown = node.kind === 'string' ? JSON.stringify(node.value) : node.value;
    return (
      <li className="group">
        <Key node={node} />
        <span className={VALUE_CLASS[node.kind]}>{shown}</span>
        <CopyText text={node.value} label={label} />
      </li>
    );
  }

  const [l, r] = node.kind === 'array' ? ['[', ']'] : ['{', '}'];
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="rounded text-left hover:bg-slate-100 dark:hover:bg-slate-800"
      >
        <span aria-hidden="true" className="inline-block w-3 text-slate-400">
          {open ? '▾' : '▸'}
        </span>
        <Key node={node} />
        <span className="text-slate-400">
          {l}
          {!open && ` ${node.size} ${node.kind === 'array' ? 'items' : 'keys'} ${r}`}
        </span>
      </button>
      {open && (
        <>
          <ul className="ml-4 border-l border-slate-200 pl-2 dark:border-slate-700">
            {node.children.map((c) => (
              <TreeNode key={c.path} node={c} depth={depth + 1} />
            ))}
            {node.omitted > 0 && (
              <li className="text-slate-400 italic">
                {node.depthCapped
                  ? `${node.omitted} more nested too deep to show (see Raw)`
                  : `+${node.omitted} more (see Raw)`}
              </li>
            )}
          </ul>
          <span className="ml-3 text-slate-400">{r}</span>
        </>
      )}
    </li>
  );
}

export default function JsonTree({ value, maxDepth, maxNodes }) {
  const tree = useMemo(
    () => buildJsonTree(value, { maxDepth, maxNodes }),
    [value, maxDepth, maxNodes],
  );
  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 bg-white p-3 font-mono text-sm dark:border-slate-700 dark:bg-slate-950">
      <ul aria-label="JSON body">
        <TreeNode node={tree.root} depth={0} />
      </ul>
      {tree.truncated && (
        <p className="mt-2 text-xs text-slate-500">
          Large body: the tree shows the first {tree.count} values. Raw has everything.
        </p>
      )}
    </div>
  );
}
