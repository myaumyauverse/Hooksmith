import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useMediaQuery } from './useMediaQuery.js';

describe('useMediaQuery', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is false where matchMedia does not exist', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result } = renderHook(() => useMediaQuery('(min-width: 1024px)'));
    expect(result.current).toBe(false);
  });

  it('follows the media query as it changes', () => {
    let listener;
    const mql = {
      matches: true,
      addEventListener: (_, fn) => (listener = fn),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('matchMedia', () => mql);
    const { result, unmount } = renderHook(() => useMediaQuery('(min-width: 1024px)'));
    expect(result.current).toBe(true);
    act(() => listener({ matches: false }));
    expect(result.current).toBe(false);
    unmount();
    expect(mql.removeEventListener).toHaveBeenCalled();
  });
});
