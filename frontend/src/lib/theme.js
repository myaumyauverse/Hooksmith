// Why: light/dark theme. Dark is Hooksmith's default until the user toggles to light, which is
// stored in localStorage. index.html runs the same check before first paint to prevent theme flash.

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

/** @returns {'light'|'dark'} */
export const resolveTheme = (saved) => saved ?? 'dark';

export function applyTheme(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
}
