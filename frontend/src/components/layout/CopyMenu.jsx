// Why: everything worth copying about a bin in one menu (hook URL, slug, share links, cURL).
// WAI-ARIA menu button: arrows move, Home/End jump, Escape or Tab closes and returns focus.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useClipboard } from '../../hooks/useClipboard.js';
import { useToast } from '../../hooks/useToast.js';
import { buildShareLinks } from '../../lib/shareLink.js';
import { buildSnippets } from '../../lib/snippets.js';
import { ChevronDownIcon } from '../common/icons.jsx';

export function copyItems({ hookUrl, slug, manageToken, origin }) {
  const links = buildShareLinks(origin, slug, manageToken);
  const items = [
    { id: 'url', label: 'Hook URL', value: hookUrl },
    { id: 'slug', label: 'Slug (ID)', value: slug },
    { id: 'view', label: 'View link', value: links.view },
  ];
  if (links.edit) items.push({ id: 'edit', label: 'Edit link (full control)', value: links.edit });
  items.push({ id: 'curl', label: 'cURL command', value: buildSnippets(hookUrl).curl });
  return items;
}

export default function CopyMenu({ hookUrl, slug, manageToken, origin = window.location.origin }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const buttonRef = useRef(null);
  const itemRefs = useRef([]);
  const rootRef = useRef(null);
  const { copy } = useClipboard();
  const { showToast } = useToast();
  const items = useMemo(
    () => copyItems({ hookUrl, slug, manageToken, origin }),
    [hookUrl, slug, manageToken, origin],
  );

  useEffect(() => {
    if (open) itemRefs.current[active]?.focus();
  }, [open, active]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => !rootRef.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  function close(focusButton = true) {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }

  async function choose(item) {
    close();
    if (await copy(item.value)) showToast(`${item.label} copied`, 'success');
    else showToast('Copy failed, the browser blocked the clipboard', 'error');
  }

  function onMenuKey(e) {
    const last = items.length - 1;
    const moves = {
      ArrowDown: () => setActive((a) => (a === last ? 0 : a + 1)),
      ArrowUp: () => setActive((a) => (a === 0 ? last : a - 1)),
      Home: () => setActive(0),
      End: () => setActive(last),
      Escape: () => close(),
      Tab: () => close(false),
    };
    if (moves[e.key]) {
      if (e.key !== 'Tab') e.preventDefault();
      e.stopPropagation();
      moves[e.key]();
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={`${id}-menu`}
        aria-label="More to copy"
        onClick={() => {
          setActive(0);
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setActive(e.key === 'ArrowUp' ? items.length - 1 : 0);
            setOpen(true);
          }
        }}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border border-border bg-surface text-muted transition-colors duration-150 hover:border-border-strong hover:bg-surface-2 hover:text-fg"
      >
        <ChevronDownIcon />
      </button>
      {open && (
        <ul
          id={`${id}-menu`}
          role="menu"
          aria-label="Copy"
          onKeyDown={onMenuKey}
          className="absolute right-0 z-30 mt-1 w-80 max-w-[90vw] rounded-[var(--radius-panel)] border border-border bg-surface py-1"
        >
          {items.map((item, i) => (
            <li key={item.id} role="none">
              <button
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                role="menuitem"
                tabIndex={i === active ? 0 : -1}
                onClick={() => choose(item)}
                className="block w-full px-3 py-1.5 text-left transition-colors duration-150 hover:bg-surface-2 focus:bg-surface-2 focus:outline-none"
              >
                <span className="block text-sm font-medium text-fg">{item.label}</span>
                <span className="block truncate font-mono text-xs text-muted">
                  {item.value.split('\n')[0]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
