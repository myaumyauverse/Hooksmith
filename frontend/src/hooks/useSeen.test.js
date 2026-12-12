import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useSeen } from './useSeen.js';
import { loadSeen, saveSeen } from '../lib/seen.js';

const r = (seq) => ({ id: `r${seq}`, seq });

describe('useSeen', () => {
  it('treats what is there on the first visit as read, then marks new arrivals', () => {
    const { result, rerender } = renderHook(({ list }) => useSeen('abc', list, { ready: true }), {
      initialProps: { list: [r(2), r(1)] },
    });
    expect(result.current.unreadCount).toBe(0);
    expect(loadSeen('abc').lastSeen).toBe(2);
    rerender({ list: [r(4), r(3), r(2), r(1)] });
    expect([...result.current.unreadIds]).toEqual(['r4', 'r3']);
  });

  it('opening one marks it read; mark all read clears the rest and persists', () => {
    saveSeen('abc', { lastSeen: 1, opened: [] });
    const list = [r(3), r(2), r(1)];
    const { result } = renderHook(() => useSeen('abc', list, { ready: true }));
    expect(result.current.unreadCount).toBe(2);
    act(() => result.current.markOpened(3));
    expect([...result.current.unreadIds]).toEqual(['r2']);
    act(() => result.current.markAllRead());
    expect(result.current.unreadCount).toBe(0);
    expect(loadSeen('abc')).toEqual({ lastSeen: 3, opened: [] });
  });

  it('waits for the first page before deciding what was already there', () => {
    const { result } = renderHook(() => useSeen('abc', [], { ready: false }));
    expect(loadSeen('abc').lastSeen).toBeNull();
    expect(result.current.unreadCount).toBe(0);
  });
});
