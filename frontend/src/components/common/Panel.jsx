// Why: flat 1px-bordered surface container with 8px radius, header/body/footer slots, zero heavy drop shadows.
export default function Panel({ as: Tag = 'div', className = '', children, ...props }) {
  return (
    <Tag
      className={`rounded-[var(--radius-panel)] border border-border bg-surface text-fg ${className}`}
      {...props}
    >
      {children}
    </Tag>
  );
}

export function PanelHeader({ className = '', children, ...props }) {
  return (
    <div
      className={`flex items-center justify-between gap-3 border-b border-border px-4 py-3 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function PanelBody({ className = '', children, ...props }) {
  return (
    <div className={`p-4 ${className}`} {...props}>
      {children}
    </div>
  );
}

export function PanelFooter({ className = '', children, ...props }) {
  return (
    <div
      className={`flex items-center justify-between gap-3 border-t border-border bg-surface-2/60 px-4 py-3 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
