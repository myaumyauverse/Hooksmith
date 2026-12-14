import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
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
        <Route path="/docs" element={<Landing initialTab="docs" />} />
        <Route path="/b/:slug" element={<p>workspace</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Landing', () => {
  it('creates a bin, remembers its token and opens the workspace', async () => {
    const fetchMock = respond(201, { bin: { slug: 'my-bin' }, manageToken: 'secret' });
    renderLanding();
    const form = screen.getByRole('form', { name: 'Create a playground' });
    await userEvent.type(within(form).getByPlaceholderText('my-stripe-test'), 'my-bin');
    await userEvent.click(within(form).getByRole('button', { name: 'Create playground' }));

    expect(await screen.findByText('workspace')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ alias: 'my-bin' });
    expect(findLocalBin('my-bin').manageToken).toBe('secret');
  });

  it('shows the API error when the alias is taken', async () => {
    respond(409, { error: { code: 'ALIAS_TAKEN', message: 'The alias "x" is already in use' } });
    renderLanding();
    const form = screen.getByRole('form', { name: 'Create a playground' });
    await userEvent.click(within(form).getByRole('button', { name: 'Create playground' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already in use');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('creates a random-slug bin straight from the hero button', async () => {
    const fetchMock = respond(201, { bin: { slug: 'rand-1' }, manageToken: 's' });
    renderLanding();
    await userEvent.type(screen.getByPlaceholderText('my-stripe-test'), 'ignored');
    await userEvent.click(screen.getAllByRole('button', { name: 'Create playground' })[0]);
    expect(await screen.findByText('workspace')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({});
  });

  it('lists recent bins from local storage in the Playgrounds table', () => {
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

  it('renders the app preview, replays a request, and switches self-host snippets', async () => {
    renderLanding();
    expect(screen.getAllByText('Stripe signature valid').length).toBeGreaterThan(0);

    await userEvent.click(screen.getByRole('button', { name: /503 chaos/i }));
    expect(screen.getByText('Chaos failFirstN (1/2)')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Replay' }));
    expect(screen.getByText(/Replayed → localhost:3000/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Localhost CLI' }));
    expect(screen.getByText(/node cli\/bin\.js listen my-stripe-test/)).toBeInTheDocument();
  });

  it('pauses the hero preview from its control', async () => {
    renderLanding();
    const pause = screen.getByRole('button', { name: 'Pause preview' });
    await userEvent.click(pause);
    expect(screen.getByRole('button', { name: 'Play preview' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('links sections from the header and marks the current page', () => {
    renderLanding('/docs');
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(within(nav).getByRole('link', { name: 'Features' })).toHaveAttribute(
      'href',
      '/#features',
    );
    expect(within(nav).getByRole('link', { name: 'Docs' })).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByRole('heading', { name: 'Hooksmith Developer Reference' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /OpenAPI Swagger UI/ })).toHaveAttribute(
      'href',
      expect.stringContaining('/api/docs'),
    );
  });

  it('opens How it works, syncs the active step, and sends Try it back home with the alias', async () => {
    let observerCallback;
    const observeMock = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb) {
          observerCallback = cb;
        }
        observe = observeMock;
        disconnect = vi.fn();
      },
    );

    try {
      renderLanding('/how-it-works');
      expect(
        screen.getByRole('heading', { name: 'Your first webhook bin in 2 minutes' }),
      ).toBeInTheDocument();
      expect(observeMock).toHaveBeenCalledTimes(8);

      const step4El = document.getElementById('how-step-hold-respond');
      act(() => {
        observerCallback([
          { isIntersecting: true, target: step4El, boundingClientRect: { top: 80 } },
        ]);
      });
      expect(screen.getByRole('button', { name: /04.*Hold & respond live/i })).toHaveAttribute(
        'aria-current',
        'step',
      );

      const tryButtons = screen.getAllByRole('button', { name: /Try it/i });
      expect(tryButtons).toHaveLength(8);
      await userEvent.click(tryButtons[2]);

      const aliasInput = await screen.findByPlaceholderText('my-stripe-test');
      expect(aliasInput).toHaveValue('chaos-lab');
      expect(aliasInput).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
