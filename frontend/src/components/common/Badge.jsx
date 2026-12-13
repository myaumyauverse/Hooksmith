// Why: consistent mono pills (4px radius) for HTTP verbs, status codes, chaos, and live state.
import { methodColor } from '../../lib/methodColors.js';

const PILL_TONES = {
  ok: 'border-ok-border bg-ok-bg text-ok',
  warn: 'border-warn-border bg-warn-bg text-warn',
  err: 'border-err-border bg-err-bg text-err',
  info: 'border-info-border bg-info-bg text-info',
  neutral: 'border-border bg-surface-2 text-muted',
};

const DOT_TONES = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  err: 'bg-err',
  info: 'bg-info',
  neutral: 'bg-muted',
};

export default function Badge({ className = '', children, ...props }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-transparent px-1.5 py-0.5 font-mono text-[11px] leading-none font-semibold ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}

export function StatusPill({ tone = 'neutral', dot = false, className = '', children, ...props }) {
  return (
    <Badge className={`${PILL_TONES[tone] ?? PILL_TONES.neutral} ${className}`} {...props}>
      {dot && (
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-[var(--radius-control)] ${DOT_TONES[tone] ?? DOT_TONES.neutral}`}
        />
      )}
      {children}
    </Badge>
  );
}

export function MethodBadge({ method, className = '', ...props }) {
  const label = String(method || 'GET').toUpperCase();
  return (
    <Badge className={`uppercase ${methodColor(label)} ${className}`} {...props}>
      {label}
    </Badge>
  );
}
