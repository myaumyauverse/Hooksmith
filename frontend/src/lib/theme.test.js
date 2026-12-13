import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEME_KEY, applyTheme, readSavedTheme, resolveTheme, saveTheme } from './theme.js';

afterEach(() => document.documentElement.classList.remove('dark'));

describe('theme', () => {
  it('defaults to dark until an explicit choice is saved', () => {
    expect(resolveTheme(null)).toBe('dark');
    expect(resolveTheme('light')).toBe('light');
    expect(resolveTheme('dark')).toBe('dark');
  });

  it('reads only valid saved values', () => {
    expect(readSavedTheme()).toBeNull();
    localStorage.setItem(THEME_KEY, 'neon');
    expect(readSavedTheme()).toBeNull();
    saveTheme('light');
    expect(readSavedTheme()).toBe('light');
  });

  it('survives storage that throws', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readSavedTheme()).toBeNull();
    spy.mockRestore();
  });

  it('toggles the dark class on <html>', () => {
    applyTheme('dark');
    expect(document.documentElement).toHaveClass('dark');
    applyTheme('light');
    expect(document.documentElement).not.toHaveClass('dark');
  });
});
