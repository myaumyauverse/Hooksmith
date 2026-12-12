import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useShareImport } from './useShareImport.js';
import { checkManageToken } from '../api/endpoints.js';

vi.mock('../api/endpoints.js', () => ({ checkManageToken: vi.fn() }));

const TOKEN = 'b2'.repeat(32);

function Probe({ onImported, onRefused }) {
  const status = useShareImport('abc', { onImported, onRefused });
  const loc = useLocation();
  return (
    <p>
      <span data-testid="status">{status}</span>
      <span data-testid="url">{`${loc.pathname}${loc.search}${loc.hash}`}</span>
    </p>
  );
}

function renderAt(url) {
  const onImported = vi.fn();
  const onRefused = vi.fn();
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/b/:slug" element={<Probe onImported={onImported} onRefused={onRefused} />} />
      </Routes>
    </MemoryRouter>,
  );
  return { onImported, onRefused };
}

beforeEach(() => vi.clearAllMocks());

describe('useShareImport', () => {
  it('checks a valid token, imports it and strips the fragment', async () => {
    checkManageToken.mockResolvedValue(null);
    const { onImported, onRefused } = renderAt(`/b/abc?x=1#manage=${TOKEN}`);
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('imported'));
    expect(checkManageToken).toHaveBeenCalledWith('abc', TOKEN, expect.anything());
    expect(onImported).toHaveBeenCalledWith(TOKEN);
    expect(onRefused).not.toHaveBeenCalled();
    expect(screen.getByTestId('url')).toHaveTextContent(/^\/b\/abc\?x=1$/);
  });

  it('refuses a wrong token and does not import it, but still strips the fragment', async () => {
    checkManageToken.mockRejectedValue(Object.assign(new Error('no'), { status: 403 }));
    const { onImported, onRefused } = renderAt(`/b/abc#manage=${TOKEN}`);
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('refused'));
    expect(onImported).not.toHaveBeenCalled();
    expect(onRefused).toHaveBeenCalledWith(expect.stringMatching(/not valid/));
    expect(screen.getByTestId('url')).toHaveTextContent(/^\/b\/abc$/);
  });

  it('refuses when the server cannot be reached', async () => {
    checkManageToken.mockRejectedValue(Object.assign(new Error('down'), { status: 0 }));
    const { onImported, onRefused } = renderAt(`/b/abc#manage=${TOKEN}`);
    await waitFor(() =>
      expect(onRefused).toHaveBeenCalledWith(expect.stringMatching(/Could not check/)),
    );
    expect(onImported).not.toHaveBeenCalled();
  });

  it('ignores a malformed fragment without calling the server and strips it', async () => {
    const { onImported, onRefused } = renderAt('/b/abc#manage=nope');
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('refused'));
    expect(checkManageToken).not.toHaveBeenCalled();
    expect(onImported).not.toHaveBeenCalled();
    expect(onRefused).toHaveBeenCalledWith(expect.stringMatching(/malformed/));
    expect(screen.getByTestId('url')).toHaveTextContent(/^\/b\/abc$/);
  });

  it('does nothing without a manage fragment and leaves other fragments alone', () => {
    const { onRefused } = renderAt('/b/abc#section');
    expect(screen.getByTestId('status')).toHaveTextContent('idle');
    expect(screen.getByTestId('url')).toHaveTextContent('/b/abc#section');
    expect(checkManageToken).not.toHaveBeenCalled();
    expect(onRefused).not.toHaveBeenCalled();
  });
});
