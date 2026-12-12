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
    await userEvent.click(screen.getByRole('button', { name: 'Create playground' }));

    expect(await screen.findByText('workspace')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ alias: 'my-bin' });
    expect(findLocalBin('my-bin').manageToken).toBe('secret');
  });

  it('shows the API error when the alias is taken', async () => {
    respond(409, { error: { code: 'ALIAS_TAKEN', message: 'The alias "x" is already in use' } });
    renderLanding();
    await userEvent.click(screen.getByRole('button', { name: 'Create playground' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already in use');
  });

  it('lists recent bins from local storage', () => {
    localStorage.setItem('hooksmith.bins', JSON.stringify([{ slug: 'old-bin' }]));
    renderLanding();
    expect(screen.getByRole('link', { name: 'old-bin' })).toHaveAttribute('href', '/b/old-bin');
  });

  it('warns before forgetting and keeps the bin when cancelled', async () => {
    localStorage.setItem('hooksmith.bins', JSON.stringify([{ slug: 'old-bin', manageToken: 't' }]));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderLanding();
    await userEvent.click(screen.getByRole('button', { name: 'Forget old-bin' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/stays live/));
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/won't be able to change/));
    expect(screen.getByRole('link', { name: 'old-bin' })).toBeInTheDocument();
    expect(findLocalBin('old-bin')).not.toBeNull();
  });

  it('forgets the bin once confirmed', async () => {
    localStorage.setItem('hooksmith.bins', JSON.stringify([{ slug: 'old-bin', manageToken: 't' }]));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderLanding();
    await userEvent.click(screen.getByRole('button', { name: 'Forget old-bin' }));
    expect(screen.queryByRole('link', { name: 'old-bin' })).not.toBeInTheDocument();
    expect(findLocalBin('old-bin')).toBeNull();
  });

  it('explains on hover that Forget does not delete the bin', () => {
    localStorage.setItem('hooksmith.bins', JSON.stringify([{ slug: 'old-bin' }]));
    renderLanding();
    expect(screen.getByRole('button', { name: 'Forget old-bin' })).toHaveAttribute(
      'title',
      expect.stringMatching(/does not delete the bin/),
    );
  });
});
