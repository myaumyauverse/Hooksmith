// Why: current theme state, defaulting to dark until the user switches with ThemeToggle.
import { useCallback, useEffect, useState } from 'react';
import { applyTheme, readSavedTheme, resolveTheme, saveTheme } from '../lib/theme.js';

export function useTheme() {
  const [saved, setSaved] = useState(readSavedTheme);
  const theme = resolveTheme(saved);

  useEffect(() => applyTheme(theme), [theme]);

  const toggle = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    saveTheme(next);
    setSaved(next);
  }, [theme]);

  return { theme, toggle };
}
