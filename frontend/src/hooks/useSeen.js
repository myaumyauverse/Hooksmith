// Why: read/unread state for one bin (see lib/seen.js). On the first visit everything already there
// counts as read, so only what arrives while you watch is marked new.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { isUnread, loadSeen, saveSeen } from '../lib/seen.js';

export function useSeen(slug, requests, { ready }) {
  const [seen, setSeen] = useState(() => loadSeen(slug));

  useEffect(() => setSeen(loadSeen(slug)), [slug]);

  // First visit: mark what is already in the bin as read once the first page is in.
  useEffect(() => {
    if (!ready || seen.lastSeen !== null) return;
    const next = { lastSeen: requests[0]?.seq ?? 0, opened: [] };
    setSeen(next);
    saveSeen(slug, next);
  }, [ready, seen.lastSeen, requests, slug]);

  const update = useCallback(
    (fn) =>
      setSeen((prev) => {
        const next = fn(prev);
        saveSeen(slug, next);
        return next;
      }),
    [slug],
  );

  const markOpened = useCallback(
    (seq) =>
      update((prev) =>
        prev.lastSeen === null || seq <= prev.lastSeen || prev.opened.includes(seq)
          ? prev
          : { ...prev, opened: [...prev.opened, seq] },
      ),
    [update],
  );

  const markAllRead = useCallback(() => {
    const newest = requests.reduce((m, r) => Math.max(m, r.seq), 0);
    update((prev) => ({ lastSeen: Math.max(prev.lastSeen ?? 0, newest), opened: [] }));
  }, [requests, update]);

  const unreadIds = useMemo(
    () => new Set(requests.filter((r) => isUnread(r, seen)).map((r) => r.id)),
    [requests, seen],
  );

  return { unreadIds, unreadCount: unreadIds.size, markOpened, markAllRead };
}
