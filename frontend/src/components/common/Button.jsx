// Why: single button primitive enforcing Hooksmith's 4px radius, semantic colour tokens, and motion.
const VARIANTS = {
  primary:
    'border border-transparent bg-accent text-on-accent hover:bg-accent-hover disabled:opacity-45',
  secondary:
    'border border-border-strong bg-surface text-fg hover:bg-surface-2 disabled:text-muted disabled:opacity-50',
  ghost:
    'border border-transparent bg-transparent text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-45',
  danger: 'border border-err-border bg-err-bg text-err hover:brightness-110 disabled:opacity-45',
};

const SIZES = {
  sm: 'px-2.5 py-1 text-xs',
  md: 'px-3 py-1.5 text-sm',
  lg: 'px-4 py-2 text-sm',
};

export default function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:translate-y-px disabled:cursor-not-allowed disabled:active:translate-y-0 ${VARIANTS[variant] ?? VARIANTS.primary} ${SIZES[size] ?? SIZES.md} ${className}`}
      {...props}
    />
  );
}
