import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BinWorkspace from './BinWorkspace.jsx';
import { ToastProvider } from '../components/common/Toast.jsx';
import { STORAGE_KEY } from '../hooks/useLocalBins.js';
import {
  checkManageToken,
  clearRequests,
  deleteBin,
  forwardFromBrowser,
  getBin,
  listRequests,
  sendTestWebhook,
  updateBin,
} from '../api/endpoints.js';

vi.mock('../api/endpoints.js', async (importOriginal) => ({
  // The real URL builder, not a stub: a stub here once hid a crash that blanked the page.
  exportUrl: (await importOriginal()).exportUrl,
  checkManageToken: vi.fn(),
  updateRequest: vi.fn(),
  deleteRequest: vi.fn(),
  getBin: vi.fn(),
  listRequests: vi.fn(),
  sendTestWebhook: vi.fn(),
  clearRequests: vi.fn(),
  deleteBin: vi.fn(),
  updateBin: vi.fn(),
  forwardFromBrowser: vi.fn(),
}));

const BIN = { slug: 'abc', hookUrl: 'http://localhost:5000/hook/abc' };
const req = (seq, method = 'POST') => ({
  id: `r${seq}`,
  seq,
  method,
  path: '/',
  headers: {},
  query: {},
  rawBody: '',
  sizeBytes: 0,
  receivedAt: new Date().toISOString(),
});
const notFound = () => Object.assign(new Error('Bin not found'), { status: 404 });

let stored;
beforeEach(() => {
  vi.clearAllMocks();
  stored = [req(1, 'GET')];
  getBin.mockResolvedValue({ bin: BIN });
  listRequests.mockImplementation(async () => ({
    items: [...stored],
    nextCursor: null,
    total: stored.length,
  }));
});

function renderWorkspace(url = '/b/abc') {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[url]}>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<h1>Home page</h1>} />
          <Route path="/b/:slug" element={<BinWorkspace />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  return user;
}

describe('BinWorkspace', () => {
  it('shows the hook URL and the captured requests', async () => {
    renderWorkspace();
    expect(await screen.findByTestId('hook-url')).toHaveTextContent(BIN.hookUrl);
    expect(await screen.findByRole('button', { name: /GET/ })).toBeInTheDocument();
    // jsdom's 1024px window counts as desktop, where the newest request opens by itself.
    await waitFor(() => expect(screen.queryByText('Select a request')).toBeNull());
  });

  it('leaves the inspector empty on narrow screens until a request is picked', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      renderWorkspace();
      expect(await screen.findByRole('button', { name: /GET/ })).toBeInTheDocument();
      expect(screen.getByText('Select a request')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows not found for a missing bin and never polls it', async () => {
    getBin.mockRejectedValue(notFound());
    renderWorkspace();
    expect(await screen.findByText(/does not exist on this server/)).toBeInTheDocument();
    expect(listRequests).not.toHaveBeenCalled();
    // Not in this browser's list: nothing to remove.
    expect(screen.queryByRole('button', { name: 'Remove from my recent bins' })).toBeNull();
  });

  it('offers to remove a missing bin from the recent list', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ slug: 'abc' }, { slug: 'keep' }]));
    getBin.mockRejectedValue(notFound());
    const user = renderWorkspace();
    await user.click(await screen.findByRole('button', { name: 'Remove from my recent bins' }));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toEqual([{ slug: 'keep' }]);
  });

  it('shows an error when the bin cannot be loaded', async () => {
    getBin.mockRejectedValue(Object.assign(new Error('Server down'), { status: 500 }));
    renderWorkspace();
    expect(await screen.findByRole('alert')).toHaveTextContent('Server down');
  });

  it('recovers from the error page with Retry once the server is back', async () => {
    getBin
      .mockRejectedValueOnce(Object.assign(new Error('Server down'), { status: 502 }))
      .mockResolvedValue({ bin: BIN });
    const user = renderWorkspace();
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('hook-url')).toHaveTextContent(BIN.hookUrl);
  });

  it('opens a request in the inspector when clicked', async () => {
    const user = renderWorkspace();
    await user.click(await screen.findByRole('button', { name: /GET/ }));
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });

  it('selects the test webhook it just sent', async () => {
    sendTestWebhook.mockImplementation(async () => {
      stored = [req(2), ...stored];
      return { request: stored[0] };
    });
    const user = renderWorkspace();
    await user.click(await screen.findByRole('button', { name: 'Send test webhook' }));
    await waitFor(() => expect(screen.getByText(/^#2 ·/)).toBeInTheDocument());
    expect(sendTestWebhook).toHaveBeenCalledWith('abc', 'stripe');
  });

  it('clears with the stored token and deselects the request', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ slug: 'abc', manageToken: 'tok' }]));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    clearRequests.mockImplementation(async () => {
      stored = [];
      return { deleted: 1 };
    });
    const user = renderWorkspace();
    await user.click(await screen.findByRole('button', { name: /GET/ }));
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(clearRequests).toHaveBeenCalledWith('abc', 'tok');
    expect(await screen.findByText('Waiting for the first request')).toBeInTheDocument();
    expect(screen.getByText('Send your first request')).toBeInTheDocument();
  });

  it('offers Delete bin only with the manage token', async () => {
    renderWorkspace();
    await screen.findByTestId('hook-url');
    expect(screen.queryByRole('button', { name: 'Delete bin' })).toBeNull();
  });

  it('deletes the bin after typing its id, forgets it here and goes home', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        { slug: 'abc', manageToken: 'tok' },
        { slug: 'other', manageToken: 't2' },
      ]),
    );
    deleteBin.mockResolvedValue({ deleted: { requests: 1, jobs: 0 } });
    const user = renderWorkspace();
    await user.click(await screen.findByRole('button', { name: 'Delete bin' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete this bin' });
    await user.type(within(dialog).getByLabelText(/to confirm/), 'abc');
    await user.click(within(dialog).getByRole('button', { name: 'Delete bin' }));
    expect(deleteBin).toHaveBeenCalledWith('abc', 'tok');
    expect(await screen.findByRole('heading', { name: 'Home page' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).map((b) => b.slug)).toEqual(['other']);
    expect(screen.getByText('Deleted abc and 1 request')).toBeInTheDocument();
  });

  it('reads the manage token from storage once, not on every render', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const user = renderWorkspace();
    // Selecting requests re-renders the page several times.
    const row = await screen.findByRole('button', { name: /GET/ });
    await user.click(row);
    await user.click(screen.getByRole('tab', { name: /Headers/ }));
    await user.click(row);
    expect(getItem.mock.calls.filter(([k]) => k === STORAGE_KEY)).toHaveLength(1);
  });

  it('disables the Response button without a manage token', async () => {
    renderWorkspace();
    const button = await screen.findByRole('button', { name: /^Response/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', expect.stringMatching(/Only the browser/));
  });

  it('saves the response and shows the new summary without reloading the bin', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ slug: 'abc', manageToken: 'tok' }]));
    updateBin.mockResolvedValue({
      bin: { ...BIN, response: { status: 500, contentType: 'text/plain', body: 'down' } },
    });
    const user = renderWorkspace();
    expect(await screen.findByTestId('response-summary')).toHaveTextContent('200 application/json');
    await user.click(screen.getByRole('button', { name: /^Response/ }));
    await user.click(screen.getByRole('button', { name: '500' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(screen.getByTestId('response-summary')).toHaveTextContent('500 text/plain'),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Response saved')).toBeInTheDocument();
    expect(getBin).toHaveBeenCalledTimes(1);
  });
});

describe('BinWorkspace: share links', () => {
  const TOKEN = 'd4'.repeat(32);

  it('imports a valid edit link: saves the token and unlocks the manage actions', async () => {
    checkManageToken.mockResolvedValue(null);
    renderWorkspace(`/b/abc#manage=${TOKEN}`);
    expect(await screen.findByText(/Edit link accepted/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))[0]).toMatchObject({
      slug: 'abc',
      manageToken: TOKEN,
    });
    expect(await screen.findByRole('button', { name: 'Clear' })).toBeInTheDocument();
    expect(screen.queryByText('View only')).toBeNull();
  });

  it('refuses a wrong edit link and saves nothing', async () => {
    checkManageToken.mockRejectedValue(Object.assign(new Error('bad'), { status: 403 }));
    renderWorkspace(`/b/abc#manage=${TOKEN}`);
    expect(await screen.findByText(/not valid for this bin/)).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
    expect(screen.getByText('View only')).toBeInTheDocument();
  });

  it('opens the share modal from the top bar', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ slug: 'abc', manageToken: TOKEN }]));
    const user = renderWorkspace();
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    expect(screen.getByRole('dialog', { name: 'Share this bin' })).toBeInTheDocument();
    expect(screen.getByTestId('share-edit')).toHaveValue(
      `${window.location.origin}/b/abc#manage=${TOKEN}`,
    );
  });
});

describe('BinWorkspace: search and sort', () => {
  it('searches the server and shows matches instead of the live list, then clears', async () => {
    const user = renderWorkspace();
    await screen.findByRole('button', { name: /GET/ });
    listRequests.mockImplementation(async (slug, query) =>
      query.filters
        ? { items: [req(9, 'POST')], nextCursor: null }
        : { items: [...stored], nextCursor: null },
    );
    await user.click(screen.getByRole('button', { name: /^Search/ }));
    await user.type(screen.getByLabelText('Search text'), 'payment');
    await user.click(within(screen.getByRole('search')).getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('1 match')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /POST/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /GET \// })).toBeNull();
    expect(listRequests).toHaveBeenLastCalledWith(
      'abc',
      expect.objectContaining({ filters: expect.objectContaining({ q: 'payment' }) }),
      expect.anything(),
    );
    await user.click(within(screen.getByRole('search')).getByRole('button', { name: 'Clear' }));
    expect(await screen.findByText('1 request')).toBeInTheDocument();
  });

  it('reverses the live list with the sort toggle', async () => {
    stored = [req(2, 'POST'), req(1, 'GET')];
    const user = renderWorkspace();
    await screen.findByRole('button', { name: /POST/ });
    const rows = () =>
      within(screen.getByRole('list', { name: 'Captured requests' }))
        .getAllByRole('button')
        .map((b) => b.textContent.slice(0, 4));
    expect(rows()[0]).toMatch(/POST/);
    await user.click(screen.getByRole('button', { name: /Sort:/ }));
    expect(rows()[0]).toMatch(/GET/);
  });

  it('opens retention & privacy only with the token', async () => {
    renderWorkspace();
    expect(await screen.findByRole('button', { name: 'Privacy' })).toBeDisabled();
  });
});

describe('BinWorkspace: counter and unread', () => {
  it('shows stored / kept and marks requests read', async () => {
    getBin.mockResolvedValue({ bin: { ...BIN, retention: { maxRequests: 50 } } });
    localStorage.setItem('hooksmith.seen', JSON.stringify({ abc: { lastSeen: 0, opened: [] } }));
    const user = renderWorkspace();
    expect(await screen.findByTestId('list-count')).toHaveTextContent('1 / 50');
    expect(screen.getByLabelText('unread')).toBeInTheDocument();
    expect(document.title).toBe('(1) abc · Hooksmith');
    await user.click(screen.getByRole('button', { name: 'Mark 1 read' }));
    expect(screen.queryByLabelText('unread')).toBeNull();
    expect(document.title).toBe('abc · Hooksmith');
  });
});

describe('BinWorkspace: browser forwarding', () => {
  beforeEach(() => localStorage.clear());

  it('saves a forward target and shows forwarding as on', async () => {
    const user = renderWorkspace();
    expect(await screen.findByTestId('forward-summary')).toHaveTextContent('off');
    await user.click(screen.getByRole('button', { name: /Forward off/ }));
    await user.click(screen.getByLabelText('Forward new requests automatically'));
    await user.type(screen.getByLabelText('Target URL'), 'http://localhost:3000/wh');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByTestId('forward-summary')).toHaveTextContent('on');
    expect(JSON.parse(localStorage.getItem('hooksmith.forward')).abc).toEqual({
      enabled: true,
      url: 'http://localhost:3000/wh',
    });
    // The request already in the inbox is not sent.
    expect(forwardFromBrowser).not.toHaveBeenCalled();
  });

  it('forwards the selected request on demand and shows the result on the row', async () => {
    localStorage.setItem(
      'hooksmith.forward',
      JSON.stringify({ abc: { enabled: false, url: 'http://localhost:3000/wh' } }),
    );
    forwardFromBrowser.mockResolvedValue({ status: 204, latencyMs: 12 });
    const user = renderWorkspace();
    await user.click(await screen.findByRole('button', { name: /GET/ }));
    await user.click(screen.getByRole('button', { name: 'Forward now' }));
    expect(forwardFromBrowser).toHaveBeenCalledWith(
      'http://localhost:3000/wh',
      { method: 'GET', headers: {} },
      expect.objectContaining({ timeoutMs: 15000 }),
    );
    const list = screen.getByRole('list', { name: 'Captured requests' });
    expect(await within(list).findByText('⇢ 204')).toBeInTheDocument();
    expect(screen.getByText('12 ms')).toBeInTheDocument();
  });

  it('shows why a forward failed', async () => {
    localStorage.setItem(
      'hooksmith.forward',
      JSON.stringify({ abc: { enabled: false, url: 'http://localhost:3000/wh' } }),
    );
    forwardFromBrowser.mockResolvedValue({ error: 'Blocked or unreachable', latencyMs: 3 });
    const user = renderWorkspace();
    await user.click(await screen.findByRole('button', { name: /GET/ }));
    await user.click(screen.getByRole('button', { name: 'Forward now' }));
    expect(await screen.findByText('Blocked or unreachable')).toBeInTheDocument();
    expect(screen.getAllByText('⇢ failed').length).toBeGreaterThan(0);
  });

  it('disables Forward now until a target is set', async () => {
    const user = renderWorkspace();
    await user.click(await screen.findByRole('button', { name: /GET/ }));
    expect(screen.getByRole('button', { name: 'Forward now' })).toBeDisabled();
  });

  it('keeps the guided tour closed by default and opens only on clicking Start guided tour', async () => {
    const user = renderWorkspace();
    await screen.findByTestId('hook-url');
    expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Start guided tour' }));
    expect(screen.getByRole('dialog', { name: 'Guided tour' })).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();

    for (let step = 1; step < 6; step += 1) {
      await user.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByText(`Step ${step + 1} of 6`)).toBeInTheDocument();
    }

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog', { name: 'Guided tour' })).toBeNull();
  });
});
