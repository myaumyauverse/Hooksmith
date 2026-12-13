// Why: owner annotations on one request: pin (kept past cap/expiry), tags, note, and single-delete.
import { useState } from 'react';
import { deleteRequest, updateRequest } from '../../api/endpoints.js';
import { useToast } from '../../hooks/useToast.js';
import Button from '../common/Button.jsx';
import { Input, Textarea } from '../common/Field.jsx';
import { TrashIcon } from '../common/icons.jsx';

const TAG_RE = /^[a-z0-9][a-z0-9._-]{0,31}$/;
export const parseTags = (text) => [
  ...new Set(
    String(text)
      .split(/[,\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  ),
];

export default function Annotations({ request, manageToken, onChanged, onDeleted }) {
  const { showToast } = useToast();
  const [tags, setTags] = useState((request.tags ?? []).join(', '));
  const [note, setNote] = useState(request.note ?? '');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const canEdit = Boolean(manageToken);

  async function save(patch, what) {
    setBusy(what);
    setError(null);
    try {
      const { request: updated } = await updateRequest(request.id, patch, manageToken);
      onChanged?.(updated);
      return true;
    } catch (err) {
      setError(err.details?.[0]?.message ?? err.message);
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function saveTagsAndNote(e) {
    e.preventDefault();
    const list = parseTags(tags);
    const bad = list.find((t) => !TAG_RE.test(t));
    if (bad) return setError(`"${bad}" is not a valid tag (letters, digits, . _ -, up to 32)`);
    if (list.length > 10) return setError('At most 10 tags');
    if (await save({ tags: list, note }, 'save')) showToast('Saved', 'success');
    return undefined;
  }

  async function handleDelete() {
    if (!window.confirm(`Delete request #${request.seq}? This cannot be undone.`)) return;
    setBusy('delete');
    try {
      await deleteRequest(request.id, manageToken);
      onDeleted?.(request.id);
      showToast(`Deleted #${request.seq}`, 'success');
    } catch (err) {
      setError(err.message);
      setBusy(null);
    }
  }

  if (!canEdit) {
    if (!request.pinned && !request.tags?.length && !request.note) return null;
    return (
      <section
        aria-label="Notes"
        className="space-y-1 rounded-[var(--radius-panel)] border border-border bg-surface p-3 text-sm"
      >
        {request.pinned && <p className="font-mono text-xs text-warn">Pinned</p>}
        {request.tags?.length > 0 && (
          <p className="font-mono text-xs text-muted">Tags: {request.tags.join(', ')}</p>
        )}
        {request.note && <p className="whitespace-pre-wrap text-fg">{request.note}</p>}
      </section>
    );
  }

  return (
    <form
      aria-label="Notes"
      onSubmit={saveTagsAndNote}
      className="space-y-2.5 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          aria-pressed={Boolean(request.pinned)}
          disabled={busy !== null}
          onClick={() => save({ pinned: !request.pinned }, 'pin')}
          title="Pinned requests are kept past the bin's cap and expiry"
        >
          {request.pinned ? 'Unpin' : 'Pin'}
        </Button>
        <Input
          label="Tags"
          srOnlyLabel
          mono
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="tags, comma separated"
          wrapperClassName="min-w-0 flex-1"
          className="py-1 text-xs"
        />
        <Button variant="danger" size="sm" disabled={busy !== null} onClick={handleDelete}>
          <TrashIcon size={13} />
          <span>Delete</span>
        </Button>
      </div>
      <Textarea
        label="Note"
        srOnlyLabel
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={1000}
        rows={2}
        placeholder="Note (searchable)"
        className="py-1.5 text-xs"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="secondary" size="sm" disabled={busy !== null}>
          {busy === 'save' ? 'Saving…' : 'Save tags and note'}
        </Button>
        {error && (
          <p role="alert" className="text-xs text-err">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
