import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveForward, MAX_IN_FLIGHT, MAX_PER_MINUTE } from '../lib/browserForward.js';

vi.mock('../api/endpoints.js', () => ({ forwardFromBrowser: vi.fn() }));
import { forwardFromBrowser } from '../api/endpoints.js';
import { useBrowserForward } from './useBrowserForward.js';

const HOOK = 'https://api.test/hook/abc';
const req = (seq) => ({ id: `r${seq}`, seq, method: 'POST', headers: {}, rawBody: `{"n":${seq}}` });

function setup(initial, opts = {}) {
  return renderHook(
    ({ requests, ready }) => useBrowserForward('abc', HOOK, requests, { ready, ...opts }),
    { initialProps: { requests: initial, ready: true } },
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  forwardFromBrowser.mockResolvedValue({ status: 200, latencyMs: 5 });
});

describe('useBrowserForward', () => {
  it('forwards only requests that arrive after the inbox loads', async () => {
    saveForward('abc', { enabled: true, url: 'http://localhost:3000/wh' });
    const { result, rerender } = setup([req(2), req(1)]);
    expect(forwardFromBrowser).not.toHaveBeenCalled();

    rerender({ requests: [req(3), req(2), req(1)], ready: true });
    await waitFor(() => expect(result.current.results.r3).toMatchObject({ status: 200 }));
    expect(forwardFromBrowser).toHaveBeenCalledTimes(1);
    expect(forwardFromBrowser.mock.calls[0][0]).toBe('http://localhost:3000/wh');
    expect(forwardFromBrowser.mock.calls[0][1]).toMatchObject({ method: 'POST', body: '{"n":3}' });
  });

  it('never forwards older pages loaded later', async () => {
    saveForward('abc', { enabled: true, url: 'http://localhost:3000/wh' });
    const { rerender } = setup([req(10)]);
    rerender({ requests: [req(10), req(9), req(8)], ready: true });
    await act(async () => {});
    expect(forwardFromBrowser).not.toHaveBeenCalled();
  });

  it('waits for the inbox to be ready before taking the baseline', async () => {
    saveForward('abc', { enabled: true, url: 'http://localhost:3000/wh' });
    const { rerender } = renderHook(
      ({ requests, ready }) => useBrowserForward('abc', HOOK, requests, { ready }),
      { initialProps: { requests: [], ready: false } },
    );
    rerender({ requests: [req(5), req(4)], ready: true }); // first page arrives
    await act(async () => {});
    expect(forwardFromBrowser).not.toHaveBeenCalled();
  });

  it('switching on starts from now: the first new arrival is sent, nothing earlier', async () => {
    const { result, rerender } = setup([req(1)]);
    rerender({ requests: [req(2), req(1)], ready: true }); // arrives while off
    act(() => result.current.setSettings({ enabled: true, url: 'http://localhost:3000/wh' }));
    expect(forwardFromBrowser).not.toHaveBeenCalled();
    rerender({ requests: [req(3), req(2), req(1)], ready: true });
    await waitFor(() => expect(forwardFromBrowser).toHaveBeenCalledTimes(1));
    expect(forwardFromBrowser.mock.calls[0][1].body).toBe('{"n":3}');
  });

  it('does nothing while the target is invalid, e.g. points at a bin', async () => {
    saveForward('abc', { enabled: true, url: 'https://api.test/hook/other' });
    const { result, rerender } = setup([]);
    expect(result.current.enabled).toBe(false);
    rerender({ requests: [req(1)], ready: true });
    await act(async () => {});
    expect(forwardFromBrowser).not.toHaveBeenCalled();
  });

  it('runs at most MAX_IN_FLIGHT at once, then drains the queue', async () => {
    saveForward('abc', { enabled: true, url: 'http://localhost:3000/wh' });
    const pending = [];
    forwardFromBrowser.mockImplementation(
      () => new Promise((resolve) => pending.push(() => resolve({ status: 202, latencyMs: 1 }))),
    );
    const { result, rerender } = setup([]);
    const burst = Array.from({ length: MAX_IN_FLIGHT + 2 }, (_, i) => req(i + 1)).reverse();
    rerender({ requests: burst, ready: true });
    expect(forwardFromBrowser).toHaveBeenCalledTimes(MAX_IN_FLIGHT);
    expect(result.current.results.r1).toEqual({ pending: true });
    await act(async () => pending.shift()());
    expect(forwardFromBrowser).toHaveBeenCalledTimes(MAX_IN_FLIGHT + 1);
    // Forwarded oldest first.
    expect(forwardFromBrowser.mock.calls.map((c) => c[1].body)[0]).toBe('{"n":1}');
  });

  it('switches itself off past MAX_PER_MINUTE and says so', async () => {
    saveForward('abc', { enabled: true, url: 'http://localhost:3000/wh' });
    const onTripped = vi.fn();
    const { result, rerender } = setup([], { onTripped });
    const flood = Array.from({ length: MAX_PER_MINUTE + 5 }, (_, i) => req(i + 1));
    rerender({ requests: flood, ready: true });
    await act(async () => {});
    expect(forwardFromBrowser).toHaveBeenCalledTimes(MAX_PER_MINUTE);
    expect(onTripped).toHaveBeenCalledTimes(1);
    expect(result.current.settings.enabled).toBe(false);
    expect(JSON.parse(localStorage.getItem('hooksmith.forward')).abc.enabled).toBe(false);
  });

  it('forwardNow sends one request on demand and reports a bad target', async () => {
    const { result } = setup([req(1)]);
    expect(result.current.forwardNow(req(1))).toMatch(/full URL/);
    act(() => result.current.setSettings({ enabled: false, url: 'http://localhost:3000/wh' }));
    let problem;
    act(() => {
      problem = result.current.forwardNow(req(1));
    });
    expect(problem).toBeNull();
    await waitFor(() => expect(result.current.results.r1).toMatchObject({ status: 200 }));
  });

  it('keeps error results, and ignores answers that come back after unmount', async () => {
    saveForward('abc', { enabled: true, url: 'http://localhost:3000/wh' });
    let finish;
    forwardFromBrowser.mockImplementation(() => new Promise((r) => (finish = r)));
    const { result, rerender, unmount } = setup([]);
    rerender({ requests: [req(1)], ready: true });
    const signal = forwardFromBrowser.mock.calls[0][2].signal;
    unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => finish({ error: 'Blocked', latencyMs: 3 }));
    expect(result.current.results.r1).toEqual({ pending: true });
  });
});
