// Why: deleting a bin cannot be undone (its requests and jobs go with it), so the owner types the
// bin's id to confirm, like most "danger zone" actions. The page decides what happens afterwards.
import { useId, useState } from 'react';
import { deleteBin } from '../../api/endpoints.js';
import Button from '../common/Button.jsx';
import { Input } from '../common/Field.jsx';
import Modal from '../common/Modal.jsx';

export default function DeleteBinModal({ slug, manageToken, onClose, onDeleted }) {
  const id = useId();
  const formId = `${id}-form`;
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const confirmed = typed.trim().toLowerCase() === slug.toLowerCase();

  async function handleSubmit(e) {
    e.preventDefault();
    if (!confirmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { deleted } = await deleteBin(slug, manageToken);
      onDeleted(deleted);
    } catch (err) {
      // 404 means it is already gone, which is what the owner wanted.
      if (err.status === 404) onDeleted({ requests: 0, jobs: 0 });
      else {
        setError(err.message);
        setBusy(false);
      }
    }
  }

  return (
    <Modal
      title="Delete this bin"
      description="Permanently removes this bin, all captured requests, and queued jobs."
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="danger" disabled={!confirmed || busy}>
            {busy ? 'Deleting…' : 'Delete bin'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
        <p className="text-sm text-muted">
          This deletes <span className="font-mono font-medium text-fg">{slug}</span>, every request
          it captured and every queued job, for everyone with a link to it. Its hook URL stops
          working at once. This cannot be undone.
        </p>
        <Input
          id={`${id}-confirm`}
          mono
          label={
            <>
              Type <span className="font-mono">{slug}</span> to confirm
            </>
          }
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          error={error}
        />
      </form>
    </Modal>
  );
}
