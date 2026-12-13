// Why: collapsible JSON body tree rendering every key and value as plain text (safe against XSS).
import { useMemo, useState } from 'react';
import { useClipboard } from '../../hooks/useClipboard.js';
import { buildJsonTree } from '../../lib/jsonTree.js';
import CopyText from '../common/CopyText.jsx';

function CopyTemplatePath({ path }) {
  const { copied, copy } = useClipboard();
  if (!path) return null;
  const tpl = `{{request.body.${path}}}`;
  return (
    <button
      type="button"
      onClick={() => copy(tpl)}
      aria-label={`Copy path ${path}`}
      title={`Copy template placeholder ${tpl}`}
      className="ml-1.5 rounded-[var(--radius-control)] px-1 font-mono text-[10px] text-muted opacity-0 transition-opacity duration-150 group-hover:opacity-100 hover:text-fg focus:opacity-100"
    >
      {copied ? 'path copied' : 'path'}
    </button>
  );
}

const VALUE_CLASS = {
  string: 'text-ok',
  number: 'text-info',
  boolean: 'text-teal',
  null: 'text-muted',
};
const OPEN_DEPTH = 2;

function Key({ node }) {
  if (node.key === null) return null;
  return (
    <span className="text-fg">
      {typeof node.key === 'number' ? node.key : `"${node.key}"`}
      <span className="text-muted">: </span>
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
        <CopyTemplatePath path={node.path} />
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
        className="rounded-[var(--radius-control)] text-left transition-colors hover:bg-surface-2"
      >
        <span aria-hidden="true" className="inline-block w-3 text-muted">
          {open ? '▾' : '▸'}
        </span>
        <Key node={node} />
        <span className="text-muted">
          {l}
          {!open && ` ${node.size} ${node.kind === 'array' ? 'items' : 'keys'} ${r}`}
        </span>
      </button>
      {open && (
        <>
          <ul className="ml-4 border-l border-border pl-2">
            {node.children.map((c) => (
              <TreeNode key={c.path} node={c} depth={depth + 1} />
            ))}
            {node.omitted > 0 && (
              <li className="text-muted italic">
                {node.depthCapped
                  ? `${node.omitted} more nested too deep to show (see Raw)`
                  : `+${node.omitted} more (see Raw)`}
              </li>
            )}
          </ul>
          <span className="ml-3 text-muted">{r}</span>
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
    <div className="overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-surface p-3 font-mono text-[13px] leading-relaxed">
      <ul aria-label="JSON body">
        <TreeNode node={tree.root} depth={0} />
      </ul>
      {tree.truncated && (
        <p className="mt-2 text-xs text-muted">
          Large body: the tree shows the first {tree.count} values. Raw has everything.
        </p>
      )}
    </div>
  );
}
