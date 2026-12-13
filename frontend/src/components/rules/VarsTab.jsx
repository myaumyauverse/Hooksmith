// Why: per-bin global variables ({{vars.name}}). Existing values are never echoed back by the API
// so secrets stay hidden; owners can overwrite or remove keys here.
import { useState } from 'react';
import Button from '../common/Button.jsx';

export default function VarsTab({ vars, onSave, onRemove }) {
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [err, setErr] = useState(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      await onSave(key.trim(), value);
      setKey('');
      setValue('');
    } catch (error) {
      setErr(error.message || 'Could not save variable');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">
        Reference variables as <code className="font-mono text-fg">{'{{vars.name}}'}</code> in rule
        URLs, messages, and response templates. Stored values are write-only and never returned to
        the browser.
      </p>

      <form onSubmit={handleSubmit} className="grid grid-cols-12 gap-2">
        <input
          aria-label="Variable name"
          required
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="discord_webhook"
          className="col-span-4 rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1.5 font-mono text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <input
          aria-label="Variable value"
          required
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Secret value or URL"
          className="col-span-6 rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1.5 font-mono text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <Button type="submit" size="sm" disabled={saving} className="col-span-2">
          Save
        </Button>
      </form>

      {err && (
        <p role="alert" className="text-xs text-err">
          {err}
        </p>
      )}

      {vars.length === 0 ? (
        <p className="py-2 text-sm text-muted">No variables saved yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-[var(--radius-panel)] border border-border bg-surface">
          {vars.map((v) => (
            <li key={v.key} className="flex items-center justify-between px-3 py-2.5 text-sm">
              <div>
                <span className="font-mono font-medium text-fg">{v.key}</span>
                <span className="ml-2 font-mono text-xs text-muted">{v.masked}</span>
              </div>
              <button
                type="button"
                onClick={() => onRemove(v.key)}
                className="text-xs font-medium text-err hover:underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
