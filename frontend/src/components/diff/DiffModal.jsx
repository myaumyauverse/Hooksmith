// Why: "Compare" view: the body and header differences from request A (older) to request B.
import { useMemo, useState } from 'react';
import { useDiff } from '../../hooks/useDiff.js';
import { buildDiffTree } from '../../lib/diffTree.js';
import Button from '../common/Button.jsx';
import Modal from '../common/Modal.jsx';
import SectionLabel from '../common/SectionLabel.jsx';
import Spinner from '../common/Spinner.jsx';
import DiffTree from './DiffTree.jsx';

function Counts({ counts }) {
  return (
    <p className="flex gap-3 font-mono text-xs">
      <span className="text-warn">{counts.changed} changed</span>
      <span className="text-ok">{counts.added} added</span>
      <span className="text-err">{counts.removed} removed</span>
    </p>
  );
}

function Section({ title, tree, showUnchanged, emptyText }) {
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <SectionLabel as="h3">{title}</SectionLabel>
        <Counts counts={tree.counts} />
      </div>
      <div className="rounded-[var(--radius-panel)] border border-border bg-surface-2/40 p-3">
        <DiffTree tree={tree} showUnchanged={showUnchanged} emptyText={emptyText} />
      </div>
      {tree.shown < tree.total && (
        <p className="text-xs text-muted">
          Showing {tree.shown} of {tree.total} entries (changes first).
        </p>
      )}
    </section>
  );
}

export default function DiffModal({ slug, a, b, onClose }) {
  const { diff, error, loading } = useDiff(slug, a.id, b.id);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const bodyTree = useMemo(() => diff && buildDiffTree(diff), [diff]);
  const headerTree = useMemo(() => diff && buildDiffTree(diff.headerDiff), [diff]);

  return (
    <Modal
      layout="sheet"
      title={`Compare #${a.seq} → #${b.seq}`}
      description={`What changed from request #${a.seq} to request #${b.seq}.`}
      onClose={onClose}
      footer={
        <>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-fg">
            <input
              type="checkbox"
              className="accent-accent"
              checked={showUnchanged}
              onChange={(e) => setShowUnchanged(e.target.checked)}
            />
            Show unchanged
          </label>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {loading && <Spinner label="Comparing" />}
        {error && (
          <p
            role="alert"
            className="rounded-[var(--radius-control)] border border-err-border bg-err-bg px-3 py-2 text-sm text-err"
          >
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
      </div>
    </Modal>
  );
}
