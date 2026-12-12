import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { BIN_RETRY_MS, useBin } from './useBin.js';
import { getBin } from '../api/endpoints.js';

vi.mock('../api/endpoints.js', () => ({ getBin: vi.fn() }));

// Braces matter: a function returned from beforeEach is run by Vitest as a teardown.
beforeEach(() => {
  getBin.mockReset();
});

describe('useBin', () => {
  it('loads the bin', async () => {
    getBin.mockResolvedValue({ bin: { slug: 'abc' } });
    const { result } = renderHook(() => useBin('abc'));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.bin).toEqual({ slug: 'abc' });
    expect(result.current.notFound).toBe(false);
  });

  it('flags a 404 as notFound', async () => {
    getBin.mockRejectedValue(Object.assign(new Error('nope'), { status: 404 }));
    const { result } = renderHook(() => useBin('gone'));
    await waitFor(() => expect(result.current.notFound).toBe(true));
    expect(result.current.bin).toBeNull();
  });

  it('aborts the old request when the slug changes and ignores its result', async () => {
    const signals = [];
    getBin.mockImplementation(
      (slug, { signal }) =>
        new Promise((resolve, reject) => {
          signals.push(signal);
          signal.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
          if (slug === 'b') resolve({ bin: { slug: 'b' } });
        }),
    );
    const { result, rerender } = renderHook(({ slug }) => useBin(slug), {
      initialProps: { slug: 'a' },
    });
    rerender({ slug: 'b' });
    await waitFor(() => expect(result.current.bin).toEqual({ slug: 'b' }));
    expect(signals[0].aborted).toBe(true);
    expect(result.current.error).toBeNull();
  });

  describe('retrying after a server error', () => {
    const down = () => Object.assign(new Error('Request failed with status 502'), { status: 502 });
    const tick = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('retries on its own and recovers when the server is back', async () => {
      getBin.mockRejectedValueOnce(down()).mockResolvedValue({ bin: { slug: 'abc' } });
      const { result } = renderHook(() => useBin('abc'));
      await tick(0);
      expect(result.current.error.status).toBe(502);
      await tick(BIN_RETRY_MS - 1);
      expect(getBin).toHaveBeenCalledTimes(1);
      await tick(1);
      expect(getBin).toHaveBeenCalledTimes(2);
      expect(result.current.bin).toEqual({ slug: 'abc' });
      expect(result.current.error).toBeNull();
    });

    it('keeps the error showing (not a spinner) while it retries', async () => {
      getBin.mockRejectedValue(down());
      const { result } = renderHook(() => useBin('abc'));
      await tick(0);
      await tick(BIN_RETRY_MS);
      expect(getBin).toHaveBeenCalledTimes(2);
      expect(result.current.loading).toBe(false);
      expect(result.current.error.status).toBe(502);
    });

    it('does not retry a 404', async () => {
      getBin.mockRejectedValue(Object.assign(new Error('nope'), { status: 404 }));
      renderHook(() => useBin('gone'));
      await tick(0);
      await tick(BIN_RETRY_MS * 3);
      expect(getBin).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('retry() loads again right away', async () => {
      getBin.mockRejectedValueOnce(down()).mockResolvedValue({ bin: { slug: 'abc' } });
      const { result } = renderHook(() => useBin('abc'));
      await tick(0);
      await act(() => result.current.retry());
      await tick(0);
      expect(getBin).toHaveBeenCalledTimes(2);
      expect(result.current.bin).toEqual({ slug: 'abc' });
    });

    it('clears the retry timer on unmount', async () => {
      getBin.mockRejectedValue(down());
      const { unmount } = renderHook(() => useBin('abc'));
      await tick(0);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
