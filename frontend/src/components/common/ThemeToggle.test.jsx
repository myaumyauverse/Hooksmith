import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ThemeToggle from './ThemeToggle.jsx';
import { THEME_KEY } from '../../lib/theme.js';

const html = document.documentElement;

afterEach(() => {
  html.classList.remove('dark');
  localStorage.clear();
});

describe('ThemeToggle', () => {
  it('defaults to dark when nothing is saved', () => {
    render(<ThemeToggle />);
    expect(html).toHaveClass('dark');
    expect(screen.getByRole('button', { name: 'Switch to light theme' })).toBeInTheDocument();
  });

  it('respects a saved light choice on initial render', () => {
    localStorage.setItem(THEME_KEY, 'light');
    render(<ThemeToggle />);
    expect(html).not.toHaveClass('dark');
    expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toBeInTheDocument();
  });

  it('toggles between dark and light and remembers the choice', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ThemeToggle />);
    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(html).not.toHaveClass('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');

    unmount();
    render(<ThemeToggle />);
    expect(html).not.toHaveClass('dark');

    await user.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(html).toHaveClass('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  });
});
