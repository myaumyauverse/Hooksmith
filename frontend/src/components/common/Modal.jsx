// Why: unified dialog shell supporting centered modals and >=1024px right-side sheets with focus trap.
import { useId } from 'react';
import { useDialog } from '../../hooks/useDialog.js';
import Button from './Button.jsx';
import { CloseIcon } from './icons.jsx';

export default function Modal({
  title,
  description,
  footer,
  layout = 'modal',
  onClose,
  children,
  className = 'max-w-lg',
}) {
  const id = useId();
  const dialogRef = useDialog(onClose);
  const isSheet = layout === 'sheet';

  return (
    <div
      className={`fixed inset-0 z-40 flex bg-black/60 ${
        isSheet
          ? 'items-center justify-center p-4 lg:items-stretch lg:justify-end lg:p-0'
          : 'items-center justify-center p-4'
      }`}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={description ? `${id}-desc` : undefined}
        className={`flex max-h-full w-full flex-col overflow-hidden border border-border bg-surface text-fg ${
          isSheet
            ? 'rounded-[var(--radius-panel)] lg:h-full lg:max-w-2xl lg:rounded-none lg:border-y-0 lg:border-r-0'
            : 'rounded-[var(--radius-panel)]'
        } ${className}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight text-fg">
              {title}
            </h2>
            {description && (
              <p id={`${id}-desc`} className="mt-0.5 text-sm text-muted">
                {description}
              </p>
            )}
          </div>
          <Button variant="secondary" size="sm" onClick={onClose} aria-label="Close">
            <CloseIcon />
            <span>Close</span>
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>

        {footer && (
          <div className="flex items-center justify-between gap-3 border-t border-border bg-surface-2/60 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
