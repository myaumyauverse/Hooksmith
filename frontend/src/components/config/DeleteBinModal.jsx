// Why: deleting a bin cannot be undone (its requests and jobs go with it), so the owner types the
// bin's id to confirm, like most "danger zone" actions. The page decides what happens afterwards.
import { useId, useState } from 'react';
import { deleteBin } from '../../api/endpoints.js';
import Modal from '../common/Modal.jsx';
import Button from '../common/Button.jsx';

export default function DeleteBinModal({ slug, manageToken, onClose, onDeleted }) {
  const id = useId();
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
    <Modal title="Delete this bin" onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
        <p className="text-sm text-slate-600">
          This deletes <span className="font-mono font-medium">{slug}</span>, every request it
          captured and every queued job, for everyone with a link to it. Its hook URL stops working
          at once. This cannot be undone.
        </p>
        <label htmlFor={`${id}-confirm`} className="text-sm font-medium text-slate-700">
          Type <span className="font-mono">{slug}</span> to confirm
        </label>
        <input
          id={`${id}-confirm`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="rounded-md border border-slate-300 px-2 py-1.5 font-mono text-sm"
        />
        {error && (
          <p id={`${id}-error`} role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={!confirmed || busy}>
            {busy ? 'Deleting…' : 'Delete bin'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
