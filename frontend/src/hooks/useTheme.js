// Why: the current theme as React state, following system changes until the user picks one.
import { useCallback, useEffect, useState } from 'react';
import {
  applyTheme,
  readSavedTheme,
  resolveTheme,
  saveTheme,
  systemPrefersDark,
} from '../lib/theme.js';

export function useTheme() {
  const [saved, setSaved] = useState(readSavedTheme);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  const theme = resolveTheme(saved, systemDark);

  useEffect(() => applyTheme(theme), [theme]);

  useEffect(() => {
    if (saved || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setSystemDark(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [saved]);

  const toggle = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    saveTheme(next);
    setSaved(next);
  }, [theme]);

  return { theme, toggle };
}
