import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router-dom';

// Replace the real pages: one that crashes and a plain landing page with a link to it.
vi.mock('./pages/BinWorkspace.jsx', () => ({
  default: function Crash() {
    throw new Error('bin page exploded');
  },
}));
vi.mock('./pages/Landing.jsx', () => ({
  default: () => (
    <main>
      <h1>Landing</h1>
      <Link to="/b/abc">open bin</Link>
    </main>
  ),
}));

const { default: App } = await import('./App.jsx');

describe('App error boundary', () => {
  it('a crashing page shows the error, and going to another page recovers', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/b/abc']}>
        <App />
        <Link to="/">home link outside the page</Link>
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('bin page exploded');
    await user.click(screen.getByRole('link', { name: 'home link outside the page' }));
    expect(screen.getByRole('heading', { name: 'Landing' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    console.error.mockRestore();
  });
});
