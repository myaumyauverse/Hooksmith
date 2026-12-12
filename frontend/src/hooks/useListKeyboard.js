// Why: keyboard navigation for the request list. j/k move the selection down/up, "/" focuses the
// quick filter. Keys are ignored while typing in a field, with a modifier held, or while a dialog is
// open, so the shortcuts never steal real input.
import { useEffect, useRef } from 'react';

const isTyping = (el) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/**
 * @param {{ ids: string[], selectedId?: string, onSelect: (id: string) => void,
 *           filterRef: { current: HTMLInputElement | null } }} options  ids in display order
 */
export function useListKeyboard({ ids, selectedId, onSelect, filterRef }) {
  const latest = useRef({ ids, selectedId, onSelect });
  useEffect(() => {
    latest.current = { ids, selectedId, onSelect };
  });

  useEffect(() => {
    function onKeyDown(e) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTyping(e.target) || document.querySelector('[role="dialog"]')) return;
      if (e.key === '/') {
        e.preventDefault(); // otherwise the "/" is typed into the filter
        filterRef.current?.focus();
        return;
      }
      if (e.key !== 'j' && e.key !== 'k') return;
      const { ids: list, selectedId: current, onSelect: select } = latest.current;
      if (list.length === 0) return;
      const at = list.indexOf(current);
      const next =
        at === -1 ? 0 : Math.min(list.length - 1, Math.max(0, at + (e.key === 'j' ? 1 : -1)));
      if (list[next] !== current) select(list[next]);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filterRef]);
}
