// Why: safe text-only code container with optional header label and one-click copy. Never renders HTML.
import { useClipboard } from '../../hooks/useClipboard.js';
import { useToast } from '../../hooks/useToast.js';
import Button from './Button.jsx';
import { CheckIcon, CopyIcon } from './icons.jsx';

export default function CodeBlock({
  code = '',
  title,
  copyable = true,
  className = '',
  preClassName = '',
}) {
  const { copied, copy } = useClipboard();
  const { showToast } = useToast();

  async function handleCopy() {
    if (!(await copy(code))) {
      showToast('Copy failed, select the code and copy it manually', 'error');
    }
  }

  return (
    <div
      className={`overflow-hidden rounded-[var(--radius-panel)] border border-border bg-code text-code-fg ${className}`}
    >
      {(title || copyable) && (
        <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-surface-2/60 px-3 py-1.5">
          <span className="min-w-0 truncate font-mono text-xs text-muted">{title ?? ''}</span>
          {copyable && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCopy}
              aria-label="Copy code"
              className="shrink-0"
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </Button>
          )}
        </div>
      )}
      <pre
        className={`overflow-x-auto p-3 font-mono text-[13px] leading-relaxed whitespace-pre ${preClassName}`}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
