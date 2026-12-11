import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useBin } from './useBin.js';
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
});
