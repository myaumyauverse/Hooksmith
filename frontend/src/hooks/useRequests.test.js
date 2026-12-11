import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { POLL_MS, mergeLatest, useRequests } from './useRequests.js';
import { listRequests } from '../api/endpoints.js';

vi.mock('../api/endpoints.js', () => ({ listRequests: vi.fn() }));

const page = (...seqs) => ({ items: seqs.map((s) => ({ id: `r${s}`, seq: s })), nextCursor: null });
const tick = (ms = POLL_MS) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  listRequests.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('mergeLatest', () => {
  it('keeps the previous array when nothing changed', () => {
    const prev = page(2, 1).items;
    expect(mergeLatest(prev, page(2, 1).items)).toBe(prev);
  });
  it('takes the new page when requests arrived or were cleared', () => {
    const prev = page(1).items;
    expect(mergeLatest(prev, page(2, 1).items).map((r) => r.seq)).toEqual([2, 1]);
    expect(mergeLatest(prev, [])).toEqual([]);
  });
});

describe('useRequests', () => {
  it('loads, then polls every POLL_MS and shows new requests', async () => {
    listRequests.mockResolvedValueOnce(page(1)).mockResolvedValue(page(2, 1));
    const { result } = renderHook(() => useRequests('abc'));
    await tick(0);
    expect(result.current.loading).toBe(false);
    expect(result.current.requests.map((r) => r.seq)).toEqual([1]);

    await tick(POLL_MS - 1);
    expect(listRequests).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(listRequests).toHaveBeenCalledTimes(2);
    expect(result.current.requests.map((r) => r.seq)).toEqual([2, 1]);
    expect(listRequests).toHaveBeenCalledWith('abc', { limit: 50 }, expect.any(Object));
  });

  it('keeps the list and keeps polling after an error', async () => {
    listRequests
      .mockResolvedValueOnce(page(1))
      .mockRejectedValueOnce(Object.assign(new Error('down'), { status: 0 }))
      .mockResolvedValue(page(2, 1));
    const { result } = renderHook(() => useRequests('abc'));
    await tick(0);
    await tick();
    expect(result.current.error.message).toBe('down');
    expect(result.current.requests).toHaveLength(1);
    await tick();
    expect(result.current.error).toBeNull();
    expect(result.current.requests).toHaveLength(2);
  });

  it('refresh polls immediately', async () => {
    listRequests.mockResolvedValue(page(1));
    const { result } = renderHook(() => useRequests('abc'));
    await tick(0);
    await act(() => result.current.refresh());
    expect(listRequests).toHaveBeenCalledTimes(2);
  });

  it('stops polling after unmount', async () => {
    listRequests.mockResolvedValue(page(1));
    const { unmount } = renderHook(() => useRequests('abc'));
    await tick(0);
    unmount();
    await tick(POLL_MS * 5);
    expect(listRequests).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('pauses while the tab is hidden and resumes on return', async () => {
    listRequests.mockResolvedValue(page(1));
    renderHook(() => useRequests('abc'));
    await tick(0);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    await tick(POLL_MS * 3);
    expect(listRequests).toHaveBeenCalledTimes(1);

    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await tick(0);
    expect(listRequests).toHaveBeenCalledTimes(2);
  });

  it('stops polling for good when the bin is gone (404)', async () => {
    listRequests.mockRejectedValue(Object.assign(new Error('not found'), { status: 404 }));
    const { result } = renderHook(() => useRequests('gone'));
    await tick(0);
    await tick(POLL_MS * 5);
    expect(listRequests).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(result.current.error.status).toBe(404);

    document.dispatchEvent(new Event('visibilitychange'));
    await act(() => result.current.refresh());
    expect(listRequests).toHaveBeenCalledTimes(1);
  });

  it('does not poll until enabled', async () => {
    listRequests.mockResolvedValue(page(1));
    const { rerender } = renderHook(({ enabled }) => useRequests('abc', { enabled }), {
      initialProps: { enabled: false },
    });
    await tick(POLL_MS * 3);
    expect(listRequests).not.toHaveBeenCalled();
    rerender({ enabled: true });
    await tick(0);
    expect(listRequests).toHaveBeenCalledTimes(1);
  });
});
