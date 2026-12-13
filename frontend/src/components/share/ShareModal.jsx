// Why: hand out the bin as capability links. The view link is safe to paste anywhere; the edit link
// carries the manage token and gives full control, so it is labelled and warned about.
import { useMemo } from 'react';
import { useClipboard } from '../../hooks/useClipboard.js';
import { useToast } from '../../hooks/useToast.js';
import { buildShareLinks } from '../../lib/shareLink.js';
import Button from '../common/Button.jsx';
import Modal from '../common/Modal.jsx';

function LinkRow({ label, hint, value, testId }) {
  const { copied, copy } = useClipboard();
  const { showToast } = useToast();
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium text-fg">{label}</p>
      <p className="text-xs text-muted">{hint}</p>
      <div className="flex items-center gap-2">
        <input
          readOnly
          aria-label={label}
          data-testid={testId}
          value={value}
          onFocus={(e) => e.target.select()}
          className="min-w-0 flex-1 rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1.5 font-mono text-xs text-fg focus:border-accent focus:outline-none"
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            if (!(await copy(value)))
              showToast('Copy failed, select the link and copy it', 'error');
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}

export default function ShareModal({
  slug,
  manageToken,
  onClose,
  origin = window.location.origin,
}) {
  const links = useMemo(
    () => buildShareLinks(origin, slug, manageToken),
    [origin, slug, manageToken],
  );
  return (
    <Modal
      title="Share this bin"
      description="Copy a read-only view link or a full-control edit link."
      onClose={onClose}
      footer={
        <>
          <span className="font-mono text-xs text-muted">Capability URLs</span>
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <LinkRow
          label="View link"
          hint="Anyone with it can watch the inbox, inspect requests and copy them as cURL."
          value={links.view}
          testId="share-view"
        />
        {links.edit ? (
          <>
            <LinkRow
              label="Edit link"
              hint="Opens the bin with full control in another browser: change responses, replay, clear."
              value={links.edit}
              testId="share-edit"
            />
            <p
              role="note"
              className="rounded-[var(--radius-control)] border border-warn-border bg-warn-bg px-3 py-2 text-xs text-warn"
            >
              The edit link contains this bin&apos;s manage token. Share it only with people you
              trust; anyone who has it can change or clear this bin. It cannot be revoked yet.
            </p>
          </>
        ) : (
          <p className="text-xs text-muted">
            This browser does not have the manage token, so there is no edit link to share.
          </p>
        )}
      </div>
    </Modal>
  );
}
