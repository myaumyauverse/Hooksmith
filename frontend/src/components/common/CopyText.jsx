// Why: a tiny inline "copy" button for one value (JSON tree leaves, header rows). It appears on hover
// or keyboard focus so it does not clutter dense tables.
import { useClipboard } from '../../hooks/useClipboard.js';

export default function CopyText({ text, label }) {
  const { copied, copy } = useClipboard();
  return (
    <button
      type="button"
      onClick={() => copy(String(text))}
      aria-label={`Copy ${label}`}
      className="ml-2 rounded px-1 text-[10px] text-slate-400 opacity-0 group-hover:opacity-100 hover:text-indigo-600 focus:opacity-100"
    >
      {copied ? 'copied' : 'copy'}
    </button>
  );
}
