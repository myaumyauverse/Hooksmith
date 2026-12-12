// Why: shared dialog shell (backdrop, Escape to close, labelled title) for newer modals.
import { useEffect, useId } from 'react';
import Button from './Button.jsx';

export default function Modal({ title, onClose, children, className = 'max-w-lg' }) {
  const id = useId();

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className={`flex max-h-full w-full flex-col gap-4 overflow-auto rounded-lg bg-white p-5 shadow-xl ${className}`}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            {title}
          </h2>
          <Button variant="secondary" onClick={onClose} aria-label="Close">
            Close
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
