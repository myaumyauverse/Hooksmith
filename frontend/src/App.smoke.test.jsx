// Why: renders the real app tree (StrictMode, router, toasts, real api/endpoints.js) with only the
// network faked. Page tests mock the API module, which once hid a crash in exportUrl that left the
// workspace as a blank page.
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App.jsx';
import { ToastProvider } from './components/common/Toast.jsx';

const BIN = { slug: 'smoke1', hookUrl: 'http://localhost:5000/hook/smoke1' };

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      const body = String(url).includes('/requests')
        ? { items: [], nextCursor: null, total: 0 }
        : { bin: BIN };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  vi.stubGlobal(
    'EventSource',
    class {
      close() {}
      addEventListener() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

function renderAt(url) {
  return render(
    <StrictMode>
      <ToastProvider>
        <MemoryRouter initialEntries={[url]}>
          <App />
        </MemoryRouter>
      </ToastProvider>
    </StrictMode>,
  );
}

describe('app smoke', () => {
  it('renders the workspace with the real API module', async () => {
    renderAt('/b/smoke1');
    expect(await screen.findByTestId('hook-url')).toHaveTextContent(BIN.hookUrl);
    expect(screen.getByRole('link', { name: /Export as CSV|CSV/ })).toHaveAttribute(
      'href',
      expect.stringContaining('format=csv'),
    );
  });

  it('renders the form builder with the real API module', async () => {
    renderAt('/b/smoke1/form');
    expect(await screen.findByTestId('form-html')).toHaveTextContent('/hook/smoke1');
  });

  it('renders the landing page', () => {
    renderAt('/');
    expect(screen.getAllByText(/Hooksmith/).length).toBeGreaterThan(0);
  });
});
