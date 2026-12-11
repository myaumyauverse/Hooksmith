// Why: copy-to-clipboard with a short "copied" flag; the reset timer is cleared on unmount.
import { useCallback, useEffect, useRef, useState } from 'react';

export function useClipboard(resetMs = 1500) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = useCallback(
    async (text) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        return false; // insecure context or permission denied
      }
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), resetMs);
      return true;
    },
    [resetMs],
  );

  return { copied, copy };
}
