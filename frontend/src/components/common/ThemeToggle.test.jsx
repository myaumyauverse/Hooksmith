import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ThemeToggle from './ThemeToggle.jsx';
import { THEME_KEY } from '../../lib/theme.js';

const html = document.documentElement;

function mockSystem(dark) {
  const listeners = new Set();
  window.matchMedia = vi.fn(() => ({
    matches: dark,
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
  }));
  return listeners;
}

afterEach(() => {
  delete window.matchMedia;
  html.classList.remove('dark');
});

describe('ThemeToggle', () => {
  it('starts from the system setting when nothing is saved', () => {
    mockSystem(true);
    render(<ThemeToggle />);
    expect(html).toHaveClass('dark');
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeInTheDocument();
  });

  it('defaults to light without matchMedia', () => {
    render(<ThemeToggle />);
    expect(html).not.toHaveClass('dark');
  });

  it('toggles and remembers the choice', async () => {
    mockSystem(false);
    const user = userEvent.setup();
    const { unmount } = render(<ThemeToggle />);
    await user.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(html).toHaveClass('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    unmount();
    render(<ThemeToggle />); // a later visit uses the saved choice, not the (light) system
    expect(html).toHaveClass('dark');
  });

  it('follows system changes until a choice is saved', () => {
    const listeners = mockSystem(false);
    render(<ThemeToggle />);
    expect(html).not.toHaveClass('dark');
    act(() => listeners.forEach((fn) => fn({ matches: true })));
    expect(html).toHaveClass('dark');
  });
});
