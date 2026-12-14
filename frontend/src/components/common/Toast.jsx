// Why: renders the toast stack and owns dismiss timers cleanly on dismiss and unmount.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ToastContext } from '../../hooks/useToast.js';
import { CloseIcon } from './icons.jsx';

const DURATION_MS = 3500;
const TONES = {
  success: 'border-ok-border bg-ok-bg text-ok',
  error: 'border-err-border bg-err-bg text-err',
  info: 'border-border bg-surface text-fg',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());
  const nextId = useRef(1);

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message, tone = 'info') => {
      const id = nextId.current++;
      setToasts((list) => [...list.slice(-3), { id, message, tone }]);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), DURATION_MS),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => map.forEach(clearTimeout);
  }, []);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="fixed right-4 bottom-4 z-40 flex w-[calc(100vw-2rem)] max-w-80 flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`hs-animate-in flex items-start justify-between gap-3 rounded-[var(--radius-control)] border px-3 py-2 text-sm ${TONES[t.tone] ?? TONES.info}`}
          >
            <span>{t.message}</span>
            <button
              type="button"
              aria-label="Dismiss"
              className="mt-0.5 text-current opacity-65 transition-opacity hover:opacity-100"
              onClick={() => dismiss(t.id)}
            >
              <CloseIcon />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
