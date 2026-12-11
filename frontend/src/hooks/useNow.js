// Why: a clock that re-renders its component every intervalMs, so "5m ago" labels stay correct even
// when no new data arrives. The interval is cleared on unmount.
import { useEffect, useState } from 'react';

export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
