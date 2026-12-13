import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Landing from './Landing.jsx';
import { findLocalBin } from '../hooks/useLocalBins.js';

const respond = (status, body) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));

function renderLanding(initialPath = '/') {
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<Landing initialTab="home" />} />
        <Route path="/how-it-works" element={<Landing initialTab="how-it-works" />} />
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

  it('marks saved bins the server no longer has, and removes them on request', async () => {
    localStorage.setItem(
      'hooksmith.bins',
      JSON.stringify([{ slug: 'alive', manageToken: 't' }, { slug: 'gone1' }, { slug: 'gone2' }]),
    );
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      String(url).endsWith('/alive')
        ? new Response(JSON.stringify({ bin: { slug: 'alive' } }), { status: 200 })
        : new Response(JSON.stringify({ error: { code: 'BIN_NOT_FOUND', message: 'nope' } }), {
            status: 404,
          }),
    );
    renderLanding();
    expect(await screen.findAllByText('expired, or not on this server')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'alive' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'gone1' })).toBeNull();

    await userEvent.click(
      screen.getByRole('button', { name: 'Remove 2 missing bins from this list' }),
    );
    expect(JSON.parse(localStorage.getItem('hooksmith.bins'))).toEqual([
      { slug: 'alive', manageToken: 't' },
    ]);
  });

  it('keeps bins as links when the server cannot be reached', async () => {
    localStorage.setItem('hooksmith.bins', JSON.stringify([{ slug: 'maybe' }]));
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    renderLanding();
    expect(await screen.findByRole('link', { name: 'maybe' })).toBeInTheDocument();
    await screen.findByRole('link', { name: 'maybe' });
    expect(screen.queryByText('expired, or not on this server')).toBeNull();
  });

  it('opens How it works as a top tab, switches steps, and returns to Home with pre-filled alias on Try it', async () => {
    renderLanding();
    const homeTab = screen.getByRole('tab', { name: 'Home' });
    const howTab = screen.getByRole('tab', { name: 'How it works' });
    expect(homeTab).toHaveAttribute('aria-selected', 'true');
    expect(howTab).toHaveAttribute('aria-selected', 'false');
    expect(
      screen.queryByRole('heading', { name: 'Your first webhook bin in 2 minutes' }),
    ).not.toBeInTheDocument();

    await userEvent.click(howTab);
    expect(howTab).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('heading', { name: 'Your first webhook bin in 2 minutes' }),
    ).toBeInTheDocument();

    const stepButton = screen.getByRole('button', { name: /05.*Automate with rules/i });
    await userEvent.click(stepButton);
    expect(stepButton).toHaveAttribute('aria-current', 'step');

    const tryButtons = screen.getAllByRole('button', { name: /Try it/i });
    expect(tryButtons).toHaveLength(6);
    await userEvent.click(tryButtons[2]);

    expect(homeTab).toHaveAttribute('aria-selected', 'true');
    const aliasInput = screen.getByPlaceholderText('my-stripe-test');
    expect(aliasInput).toHaveValue('chaos-lab');
    expect(aliasInput).toHaveFocus();
  });

  it('opens directly on the How it works tab when visiting /how-it-works', async () => {
    renderLanding('/how-it-works');
    expect(screen.getByRole('tab', { name: 'How it works' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      screen.getByRole('heading', { name: 'Your first webhook bin in 2 minutes' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Home' }));
    expect(screen.getByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByPlaceholderText('my-stripe-test')).toBeInTheDocument();
  });
});
