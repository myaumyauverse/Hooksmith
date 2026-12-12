import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { STORAGE_KEY, findLocalBin, loadBins, useLocalBins } from './useLocalBins.js';

describe('useLocalBins', () => {
  it('starts empty and survives corrupt storage', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    expect(loadBins()).toEqual([]);
    localStorage.setItem(STORAGE_KEY, '{"a":1}');
    expect(loadBins()).toEqual([]);
    localStorage.setItem(STORAGE_KEY, '[null, 5, {"slug":"ok"}]');
    expect(loadBins()).toEqual([{ slug: 'ok' }]);
  });

  it('adds bins newest first, persists them and dedupes by slug', () => {
    const { result } = renderHook(() => useLocalBins());
    act(() => result.current.addBin({ slug: 'a', manageToken: 't1' }));
    act(() => result.current.addBin({ slug: 'b', manageToken: 't2' }));
    act(() => result.current.addBin({ slug: 'a', manageToken: 't3' }));
    expect(result.current.bins.map((b) => b.slug)).toEqual(['a', 'b']);
    expect(findLocalBin('a').manageToken).toBe('t3');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toHaveLength(2);
  });

  it('saveToken imports a token, keeping the saved name and moving the bin to the top', () => {
    const { result } = renderHook(() => useLocalBins());
    act(() => result.current.addBin({ slug: 'a', manageToken: undefined, name: 'Mine' }));
    act(() => result.current.addBin({ slug: 'b', manageToken: 't2' }));
    act(() => result.current.saveToken('a', 't9'));
    expect(result.current.bins[0]).toMatchObject({ slug: 'a', manageToken: 't9', name: 'Mine' });
    act(() => result.current.saveToken('new', 't7'));
    expect(findLocalBin('new').manageToken).toBe('t7');
  });

  it('removes a bin', () => {
    const { result } = renderHook(() => useLocalBins());
    act(() => result.current.addBin({ slug: 'a', manageToken: 't' }));
    act(() => result.current.removeBin('a'));
    expect(result.current.bins).toEqual([]);
    expect(findLocalBin('a')).toBeNull();
  });
});
