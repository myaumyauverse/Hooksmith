// Why: a tiny inline "copy" button for one value (JSON tree leaves, header rows). Appears on hover
// or keyboard focus so dense tables stay uncluttered.
import { useClipboard } from '../../hooks/useClipboard.js';

export default function CopyText({ text, label }) {
  const { copied, copy } = useClipboard();
  return (
    <button
      type="button"
      onClick={() => copy(String(text))}
      aria-label={`Copy ${label}`}
      className="ml-2 rounded-[var(--radius-control)] px-1 font-mono text-[10px] text-muted opacity-0 transition-opacity duration-150 group-hover:opacity-100 hover:text-accent focus:opacity-100"
    >
      {copied ? 'copied' : 'copy'}
    </button>
  );
}
