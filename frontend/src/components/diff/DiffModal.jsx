// Why: "Compare" view: the body and header differences from request A (older) to request B.
import { useEffect, useId, useMemo, useState } from 'react';
import { useDiff } from '../../hooks/useDiff.js';
import { buildDiffTree } from '../../lib/diffTree.js';
import Button from '../common/Button.jsx';
import Spinner from '../common/Spinner.jsx';
import DiffTree from './DiffTree.jsx';

function Counts({ counts }) {
  return (
    <p className="flex gap-3 text-xs">
      <span className="text-amber-800">{counts.changed} changed</span>
      <span className="text-green-700">{counts.added} added</span>
      <span className="text-red-700">{counts.removed} removed</span>
    </p>
  );
}

function Section({ title, tree, showUnchanged, emptyText }) {
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        <Counts counts={tree.counts} />
      </div>
      <DiffTree tree={tree} showUnchanged={showUnchanged} emptyText={emptyText} />
      {tree.shown < tree.total && (
        <p className="text-xs text-slate-400">
          Showing {tree.shown} of {tree.total} entries (changes first).
        </p>
      )}
    </section>
  );
}

export default function DiffModal({ slug, a, b, onClose }) {
  const id = useId();
  const { diff, error, loading } = useDiff(slug, a.id, b.id);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const bodyTree = useMemo(() => diff && buildDiffTree(diff), [diff]);
  const headerTree = useMemo(() => diff && buildDiffTree(diff.headerDiff), [diff]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="flex max-h-full w-full max-w-3xl flex-col gap-4 overflow-auto rounded-lg bg-white p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              Compare #{a.seq} → #{b.seq}
            </h2>
            <p className="text-sm text-slate-500">
              What changed from request #{a.seq} to request #{b.seq}.
            </p>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showUnchanged}
              onChange={(e) => setShowUnchanged(e.target.checked)}
            />
            Show unchanged
          </label>
        </div>

        {loading && <Spinner label="Comparing" />}
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            Could not compare: {error.message}
          </p>
        )}
        {diff && (
          <>
            <Section
              title="Body"
              tree={bodyTree}
              showUnchanged={showUnchanged}
              emptyText="The bodies are the same."
            />
            <Section
              title="Headers"
              tree={headerTree}
              showUnchanged={showUnchanged}
              emptyText="The headers are the same."
            />
          </>
        )}

        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
