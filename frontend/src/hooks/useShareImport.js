// Why: opening an edit link (/b/<slug>#manage=<token>) imports the token into this browser.
// The token is checked against the server first, so a wrong token is never saved, and the
// fragment is removed from the address bar either way so it is not left in history or screenshots.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { checkManageToken } from '../api/endpoints.js';
import { hasManageFragment, parseManageFragment } from '../lib/shareLink.js';

/**
 * @param {string} slug
 * @param {{ onImported: (token: string) => void, onRefused: (reason: string) => void }} handlers
 * @returns {'idle' | 'checking' | 'imported' | 'refused'}
 */
export function useShareImport(slug, { onImported, onRefused }) {
  const location = useLocation();
  const navigate = useNavigate();
  // Read once on mount: the effect strips the fragment, and StrictMode runs effects twice.
  const [fragment] = useState(() => ({
    present: hasManageFragment(location.hash),
    token: parseManageFragment(location.hash),
  }));
  const [status, setStatus] = useState(fragment.present ? 'checking' : 'idle');
  const handlers = useRef({ onImported, onRefused });
  handlers.current = { onImported, onRefused };

  useEffect(() => {
    if (!fragment.present) return undefined;
    navigate({ pathname: location.pathname, search: location.search }, { replace: true });
    if (!fragment.token) {
      setStatus('refused');
      handlers.current.onRefused('That edit link is malformed, so it was ignored.');
      return undefined;
    }
    const ctrl = new AbortController();
    checkManageToken(slug, fragment.token, { signal: ctrl.signal })
      .then(() => {
        setStatus('imported');
        handlers.current.onImported(fragment.token);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setStatus('refused');
        handlers.current.onRefused(
          err?.status === 403 || err?.status === 401
            ? 'That edit link is not valid for this bin, so it was not saved.'
            : 'Could not check the edit link, so it was not saved. Try opening it again.',
        );
      });
    return () => ctrl.abort();
    // location is read once on purpose: this runs once per mount, after the fragment is captured.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, fragment]);

  return status;
}
