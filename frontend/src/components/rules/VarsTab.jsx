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
      <p className="text-xs text-slate-500">
        Reference variables as <code>{'{{vars.name}}'}</code> in rule URLs, messages, and response
        templates. Stored values are write-only and never returned to the browser.
      </p>

      <form onSubmit={handleSubmit} className="grid grid-cols-12 gap-2">
        <input
          aria-label="Variable name"
          required
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="discord_webhook"
          className="col-span-4 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
        />
        <input
          aria-label="Variable value"
          required
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Secret value or URL"
          className="col-span-6 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-sm"
        />
        <Button type="submit" disabled={saving} className="col-span-2">
          Save
        </Button>
      </form>

      {err && (
        <p role="alert" className="text-xs text-red-600">
          {err}
        </p>
      )}

      {vars.length === 0 ? (
        <p className="py-2 text-sm text-slate-500">No variables saved yet.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-md border border-slate-200">
          {vars.map((v) => (
            <li key={v.key} className="flex items-center justify-between px-3 py-2 text-sm">
              <div>
                <span className="font-mono font-medium">{v.key}</span>
                <span className="ml-2 font-mono text-xs text-slate-400">{v.masked}</span>
              </div>
              <button
                type="button"
                onClick={() => onRemove(v.key)}
                className="text-xs text-red-600 hover:underline"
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
