import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Landing from './Landing.jsx';
import { findLocalBin } from '../hooks/useLocalBins.js';

const respond = (status, body) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));

function renderLanding() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/b/:slug" element={<p>workspace</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Landing', () => {
  it('creates a bin, remembers its token and opens the workspace', async () => {
    const fetchMock = respond(201, { bin: { slug: 'my-bin' }, manageToken: 'secret' });
    renderLanding();
    await userEvent.type(screen.getByPlaceholderText('my-stripe-test'), 'my-bin');
    await userEvent.click(screen.getByRole('button', { name: 'Create bin' }));

    expect(await screen.findByText('workspace')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ alias: 'my-bin' });
    expect(findLocalBin('my-bin').manageToken).toBe('secret');
  });

  it('shows the API error when the alias is taken', async () => {
    respond(409, { error: { code: 'ALIAS_TAKEN', message: 'The alias "x" is already in use' } });
    renderLanding();
    await userEvent.click(screen.getByRole('button', { name: 'Create bin' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already in use');
  });

  it('lists recent bins from local storage', () => {
    localStorage.setItem('hooksmith.bins', JSON.stringify([{ slug: 'old-bin' }]));
    renderLanding();
    expect(screen.getByRole('link', { name: 'old-bin' })).toHaveAttribute('href', '/b/old-bin');
  });
});
