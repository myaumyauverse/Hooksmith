// Why: uniform 12px mono uppercase section heading across sidebar groups, inspector cards, and landing bands.
export default function SectionLabel({ as = 'p', className = '', children, ...props }) {
  const Tag = as;
  return (
    <Tag
      className={`font-mono text-xs font-semibold tracking-wider text-muted uppercase ${className}`}
      {...props}
    >
      {children}
    </Tag>
  );
}
