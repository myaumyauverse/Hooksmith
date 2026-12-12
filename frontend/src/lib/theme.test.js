import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEME_KEY, applyTheme, readSavedTheme, resolveTheme, saveTheme } from './theme.js';

afterEach(() => document.documentElement.classList.remove('dark'));

describe('theme', () => {
  it('follows the system until a choice is saved', () => {
    expect(resolveTheme(null, true)).toBe('dark');
    expect(resolveTheme(null, false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('reads only valid saved values', () => {
    expect(readSavedTheme()).toBeNull();
    localStorage.setItem(THEME_KEY, 'neon');
    expect(readSavedTheme()).toBeNull();
    saveTheme('dark');
    expect(readSavedTheme()).toBe('dark');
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
