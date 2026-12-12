import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BinsSidebar from './BinsSidebar.jsx';

describe('BinsSidebar', () => {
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
});
