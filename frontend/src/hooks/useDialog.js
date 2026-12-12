// Why: every modal needs the same keyboard behaviour to be usable without a mouse or with a screen
// reader: focus moves into the dialog when it opens, Tab and Shift+Tab stay inside it, Escape closes
// it, and focus goes back to the button that opened it. One hook so the three dialog shells agree.
import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const focusablesIn = (el) =>
  [...el.querySelectorAll(FOCUSABLE)].filter((n) => !n.closest('[hidden], [inert]'));

/**
 * @param {() => void} onClose
 * @returns {import('react').RefObject<HTMLElement>} put it on the element with role="dialog"
 */
export function useDialog(onClose) {
  const ref = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    if (dialog && !dialog.contains(document.activeElement)) {
      // Prefer a field the dialog marked with autoFocus; else the first control; else the dialog.
      const first = focusablesIn(dialog).find((n) => n.getAttribute('aria-label') !== 'Close');
      (first ?? dialog).focus();
    }

    function onKey(e) {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !dialog) return;
      const items = focusablesIn(dialog);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (
        e.shiftKey &&
        (document.activeElement === first || !dialog.contains(document.activeElement))
      ) {
        e.preventDefault();
        last.focus();
      } else if (
        !e.shiftKey &&
        (document.activeElement === last || !dialog.contains(document.activeElement))
      ) {
        e.preventDefault();
        first.focus();
      }
    }

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      // Give focus back to whatever opened the dialog, if it is still on the page.
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus();
    };
  }, []);

  return ref;
}
