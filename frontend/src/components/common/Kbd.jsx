// Why: consistent mono keycap badge for keyboard shortcuts like ⌘K or /.
export default function Kbd({ className = '', children }) {
  return (
    <kbd
      className={`inline-flex items-center rounded-[var(--radius-control)] border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-muted ${className}`}
    >
      {children}
    </kbd>
  );
}
