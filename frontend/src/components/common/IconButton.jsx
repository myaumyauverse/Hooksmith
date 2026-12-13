// Why: square icon-only button primitive with required accessible label and 4px radius.
const VARIANTS = {
  secondary:
    'border border-border bg-surface text-muted hover:border-border-strong hover:bg-surface-2 hover:text-fg',
  ghost: 'border border-transparent bg-transparent text-muted hover:bg-surface-2 hover:text-fg',
  danger: 'border border-err-border bg-err-bg text-err hover:brightness-110',
};

const SIZES = {
  sm: 'h-7 w-7',
  md: 'h-8 w-8',
};

export default function IconButton({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  className = '',
  children,
  ...props
}) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center rounded-[var(--radius-control)] transition-[background-color,border-color,color,transform] duration-150 ease-out active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 ${VARIANTS[variant] ?? VARIANTS.secondary} ${SIZES[size] ?? SIZES.md} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
