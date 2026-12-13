// Why: standardized labelled form controls (Input, Textarea, Select, Switch) with 4px radius and inline errors.
import { forwardRef, useId } from 'react';

const CONTROL_BASE =
  'w-full rounded-[var(--radius-control)] border bg-surface-2 px-3 py-1.5 text-sm text-fg placeholder:text-muted transition-colors duration-150 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50';

/** Shared class string for raw inputs/selects outside FieldWrap so controls never duplicate border/focus rules. */
export function controlClass(hasError = false, extra = '') {
  return `${CONTROL_BASE} ${
    hasError ? 'border-err focus:border-err' : 'border-border focus:border-accent'
  }${extra ? ` ${extra}` : ''}`;
}

function FieldWrap({ id, label, hint, error, srOnlyLabel = false, className = '', children }) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {label && (
        <label htmlFor={id} className={srOnlyLabel ? 'sr-only' : 'text-xs font-medium text-muted'}>
          {label}
        </label>
      )}
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-err">
          {error}
        </p>
      )}
    </div>
  );
}

export const Input = forwardRef(function Input(
  {
    id: givenId,
    label,
    hint,
    error,
    mono = false,
    srOnlyLabel = false,
    wrapperClassName = '',
    className = '',
    ...props
  },
  ref,
) {
  const autoId = useId();
  const id = givenId ?? autoId;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <FieldWrap
      id={id}
      label={label}
      hint={hint}
      error={error}
      srOnlyLabel={srOnlyLabel}
      className={wrapperClassName}
    >
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        className={`${CONTROL_BASE} ${
          error ? 'border-err focus:border-err' : 'border-border focus:border-accent'
        } ${mono ? 'font-mono' : ''} ${className}`}
        {...props}
      />
    </FieldWrap>
  );
});

export const Textarea = forwardRef(function Textarea(
  {
    id: givenId,
    label,
    hint,
    error,
    mono = false,
    srOnlyLabel = false,
    wrapperClassName = '',
    className = '',
    ...props
  },
  ref,
) {
  const autoId = useId();
  const id = givenId ?? autoId;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <FieldWrap
      id={id}
      label={label}
      hint={hint}
      error={error}
      srOnlyLabel={srOnlyLabel}
      className={wrapperClassName}
    >
      <textarea
        ref={ref}
        id={id}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        className={`${CONTROL_BASE} ${
          error ? 'border-err focus:border-err' : 'border-border focus:border-accent'
        } ${mono ? 'font-mono text-[13px]' : ''} ${className}`}
        {...props}
      />
    </FieldWrap>
  );
});

export const Select = forwardRef(function Select(
  {
    id: givenId,
    label,
    hint,
    error,
    mono = false,
    srOnlyLabel = false,
    wrapperClassName = '',
    className = '',
    children,
    ...props
  },
  ref,
) {
  const autoId = useId();
  const id = givenId ?? autoId;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <FieldWrap
      id={id}
      label={label}
      hint={hint}
      error={error}
      srOnlyLabel={srOnlyLabel}
      className={wrapperClassName}
    >
      <select
        ref={ref}
        id={id}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        className={`${CONTROL_BASE} ${
          error ? 'border-err focus:border-err' : 'border-border focus:border-accent'
        } ${mono ? 'font-mono' : ''} ${className}`}
        {...props}
      >
        {children}
      </select>
    </FieldWrap>
  );
});

export function Switch({
  id: givenId,
  checked,
  onChange,
  label,
  hint,
  disabled = false,
  className = '',
}) {
  const autoId = useId();
  const id = givenId ?? autoId;
  return (
    <div className={`flex items-start justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        <label htmlFor={id} className="cursor-pointer text-sm font-medium text-fg">
          {label}
        </label>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={Boolean(checked)}
        disabled={disabled}
        onClick={() => onChange?.(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-[var(--radius-control)] border transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
          checked ? 'border-accent bg-accent' : 'border-border-strong bg-surface-2'
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-3.5 w-3.5 rounded-[2px] transition-transform duration-150 ${
            checked ? 'translate-x-4 bg-on-accent' : 'translate-x-0.5 bg-muted'
          }`}
        />
      </button>
    </div>
  );
}
