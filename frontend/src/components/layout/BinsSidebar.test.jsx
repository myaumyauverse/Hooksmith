import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import BinsSidebar from './BinsSidebar.jsx';
import AppShell, { SIDEBAR_STORAGE_KEY } from './AppShell.jsx';

describe('BinsSidebar', () => {
  beforeEach(() => localStorage.clear());

  it('lists bins, marks the current one and flags view-only bins', () => {
    render(
      <MemoryRouter>
        <BinsSidebar
          currentSlug="b"
          bins={[
            { slug: 'a', manageToken: 't', name: 'Stripe' },
            { slug: 'b', manageToken: 't' },
            { slug: 'c' },
          ]}
        />
      </MemoryRouter>,
    );
    const nav = screen.getByRole('navigation', { name: 'Your bins' });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Stripe' })).toHaveAttribute('href', '/b/a');
    expect(screen.getByRole('link', { name: 'b' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /c\s*view/ })).toBeInTheDocument();
  });

  it('says when there are no saved bins', () => {
    render(
      <MemoryRouter>
        <BinsSidebar bins={[]} />
      </MemoryRouter>,
    );
    expect(screen.getByText('No saved bins.')).toBeInTheDocument();
  });

  it('renders collapsed rail with expand button when collapsed', async () => {
    const onToggle = vi.fn();
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <BinsSidebar bins={[{ slug: 'a' }]} collapsed onToggle={onToggle} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('navigation', { name: 'Your bins' })).toBeNull();
    const btn = screen.getByRole('button', { name: 'Expand bins sidebar' });
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    await user.click(btn);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('collapses and expands in AppShell and remembers the choice', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AppShell bins={[{ slug: 'a' }]} currentSlug="a">
          <div>workspace</div>
        </AppShell>
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Collapse bins sidebar' }));
    expect(screen.queryByRole('navigation', { name: 'Your bins' })).toBeNull();
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('true');

    await user.click(screen.getByRole('button', { name: 'Expand bins sidebar' }));
    expect(screen.getByRole('navigation', { name: 'Your bins' })).toBeInTheDocument();
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('false');
  });
});
