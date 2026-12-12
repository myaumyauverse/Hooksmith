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
    <div className="space-y-1">
      <p className="text-sm font-medium">{label}</p>
      <p className="text-xs text-slate-500">{hint}</p>
      <div className="flex items-center gap-2">
        <input
          readOnly
          aria-label={label}
          data-testid={testId}
          value={value}
          onFocus={(e) => e.target.select()}
          className="min-w-0 flex-1 rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs"
        />
        <Button
          variant="secondary"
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
    <Modal title="Share this bin" onClose={onClose}>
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
            className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            The edit link contains this bin&apos;s manage token. Share it only with people you
            trust; anyone who has it can change or clear this bin. It cannot be revoked yet.
          </p>
        </>
      ) : (
        <p className="text-xs text-slate-500">
          This browser does not have the manage token, so there is no edit link to share.
        </p>
      )}
    </Modal>
  );
}
