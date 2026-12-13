// Why: accessible ARIA tablist + tabpanel primitive supporting underline (inspector) & segmented (landing) styles.
import { useRef } from 'react';

export default function Tabs({
  tabs,
  value,
  onChange,
  ariaLabel,
  idPrefix = 'tab',
  variant = 'underline',
  bordered = true,
  className = '',
}) {
  const listRef = useRef(null);

  function handleKeyDown(e, index) {
    const enabled = tabs.map((t, i) => ({ t, i })).filter(({ t }) => !t.disabled);
    const pos = enabled.findIndex(({ i }) => i === index);
    if (pos === -1) return;

    let targetIndex = null;
    if (e.key === 'ArrowRight') targetIndex = enabled[(pos + 1) % enabled.length].i;
    else if (e.key === 'ArrowLeft')
      targetIndex = enabled[(pos - 1 + enabled.length) % enabled.length].i;
    else if (e.key === 'Home') targetIndex = enabled[0].i;
    else if (e.key === 'End') targetIndex = enabled[enabled.length - 1].i;

    if (targetIndex === null) return;
    e.preventDefault();
    const target = tabs[targetIndex];
    onChange(target.id);
    listRef.current?.querySelectorAll('[role="tab"]')[targetIndex]?.focus();
  }

  const containerClass =
    variant === 'segmented'
      ? 'inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-border bg-surface-2 p-1'
      : `flex items-center gap-1 overflow-x-auto overflow-y-hidden ${bordered ? 'border-b border-border' : ''}`;

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`${containerClass} ${className}`}
    >
      {tabs.map((tab, index) => {
        const active = tab.id === value;
        const btnClass =
          variant === 'segmented'
            ? active
              ? 'rounded-[var(--radius-control)] bg-surface text-fg border border-border-strong'
              : 'rounded-[var(--radius-control)] border border-transparent text-muted hover:text-fg'
            : active
              ? `${bordered ? '-mb-px ' : ''}border-b-2 border-accent text-fg`
              : `${bordered ? '-mb-px ' : ''}border-b-2 border-transparent text-muted hover:text-fg`;

        return (
          <button
            key={tab.id}
            id={`${idPrefix}-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            disabled={tab.disabled}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={`inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${btnClass}`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="font-mono text-xs text-muted">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({ idPrefix = 'tab', id, active = true, className = '', children }) {
  if (!active) return null;
  return (
    <div
      id={`${idPrefix}-panel-${id}`}
      role="tabpanel"
      aria-labelledby={`${idPrefix}-tab-${id}`}
      className={className}
    >
      {children}
    </div>
  );
}
