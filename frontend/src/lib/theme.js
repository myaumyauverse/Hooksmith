// Why: light/dark theme. No saved choice = follow the system setting; clicking the toggle saves an
// explicit choice in localStorage. index.html runs the same rule inline before first paint, so the
// page never flashes the wrong theme; keep the two in sync.

export const THEME_KEY = 'hooksmith.theme';

export function readSavedTheme() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage disabled: the toggle still works for this page view.
  }
}

export const systemPrefersDark = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-color-scheme: dark)').matches;

/** @returns {'light'|'dark'} */
export const resolveTheme = (saved, systemDark) => saved ?? (systemDark ? 'dark' : 'light');

export function applyTheme(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
}
