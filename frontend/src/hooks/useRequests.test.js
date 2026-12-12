import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  MAX_STREAM_ERRORS,
  PAGE_SIZE,
  POLL_MS,
  addRequest,
  appendOlder,
  mergeLatest,
  useRequests,
} from './useRequests.js';
import { listRequests } from '../api/endpoints.js';

vi.mock('../api/endpoints.js', () => ({
  listRequests: vi.fn(),
  streamUrl: (slug, last) => `/api/bins/${slug}/stream?lastEventId=${last}`,
}));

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

describe('appendOlder', () => {
  it('appends without duplicates', () => {
    const r = (seq) => ({ id: `r${seq}`, seq });
    expect(appendOlder([r(3), r(2)], [r(2), r(1)]).map((x) => x.seq)).toEqual([3, 2, 1]);
  });
});

describe('addRequest', () => {
  const r = (seq) => ({ id: `r${seq}`, seq });
  it('puts a new request first', () => {
    expect(addRequest([r(2), r(1)], r(3)).map((x) => x.seq)).toEqual([3, 2, 1]);
  });
  it('places an out-of-order request by seq', () => {
    expect(addRequest([r(5), r(3)], r(4)).map((x) => x.seq)).toEqual([5, 4, 3]);
    expect(addRequest([r(5)], r(1)).map((x) => x.seq)).toEqual([5, 1]);
  });
  it('ignores a request it already has (replayed after a reconnect)', () => {
    const prev = [r(2), r(1)];
    expect(addRequest(prev, r(1))).toBe(prev);
  });
  it(`keeps at most ${PAGE_SIZE}`, () => {
    const prev = Array.from({ length: PAGE_SIZE }, (_, i) => r(PAGE_SIZE - i));
    const next = addRequest(prev, r(PAGE_SIZE + 1));
    expect(next).toHaveLength(PAGE_SIZE);
    expect(next[0].seq).toBe(PAGE_SIZE + 1);
    expect(next.at(-1).seq).toBe(2);
  });
});

describe('useRequests (polling, no EventSource)', () => {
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

/** Minimal EventSource stand-in: tests drive open, events and errors by hand. */
class FakeEventSource {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  static instances = [];
  constructor(url) {
    this.url = url;
    this.readyState = FakeEventSource.CONNECTING;
    this.listeners = {};
    this.closed = false;
    FakeEventSource.instances.push(this);
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  close() {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }
  open() {
    this.readyState = FakeEventSource.OPEN;
    act(() => this.onopen?.());
  }
  emit(type, data) {
    act(() => this.listeners[type]?.forEach((fn) => fn({ data: JSON.stringify(data) })));
  }
  fail({ closed = false } = {}) {
    this.readyState = closed ? FakeEventSource.CLOSED : FakeEventSource.CONNECTING;
    act(() => this.onerror?.());
  }
}

describe('useRequests (live over EventSource)', () => {
  const latest = () => FakeEventSource.instances.at(-1);
  const seqs = (result) => result.current.requests.map((r) => r.seq);

  beforeEach(() => {
    FakeEventSource.instances = [];
    vi.stubGlobal('EventSource', FakeEventSource);
  });
  afterEach(() => vi.unstubAllGlobals());

  async function startLive(initial = page(2, 1)) {
    listRequests.mockResolvedValue(initial);
    const hook = renderHook(() => useRequests('abc'));
    await tick(0);
    latest().open();
    return hook;
  }

  it('loads the first page once, then opens the stream from the newest seq', async () => {
    const { result } = await startLive();
    expect(latest().url).toBe('/api/bins/abc/stream?lastEventId=2');
    expect(result.current.mode).toBe('live');
    expect(seqs(result)).toEqual([2, 1]);
    await tick(POLL_MS * 5);
    expect(listRequests).toHaveBeenCalledTimes(1);
  });

  it('starts from 0 when the bin is empty', async () => {
    await startLive(page());
    expect(latest().url).toBe('/api/bins/abc/stream?lastEventId=0');
  });

  it('adds pushed requests and drops replayed duplicates', async () => {
    const { result } = await startLive();
    latest().emit('request', { id: 'r3', seq: 3 });
    latest().emit('request', { id: 'r2', seq: 2 });
    expect(seqs(result)).toEqual([3, 2, 1]);
  });

  it('applies updated and deleted events from any tab', async () => {
    const { result } = await startLive();
    latest().emit('updated', { id: 'r1', seq: 1, pinned: true, tags: ['x'] });
    expect(result.current.requests[1]).toMatchObject({ id: 'r1', pinned: true, tags: ['x'] });
    latest().emit('deleted', { id: 'r2' });
    expect(seqs(result)).toEqual([1]);
  });

  it('loads older pages with the cursor and keeps them when new requests arrive', async () => {
    listRequests.mockResolvedValueOnce({ ...page(4, 3), nextCursor: 3 });
    const { result } = renderHook(() => useRequests('abc'));
    await tick(0);
    latest().open();
    expect(result.current.hasOlder).toBe(true);
    listRequests.mockResolvedValueOnce(page(2, 1));
    await act(() => result.current.loadOlder());
    expect(listRequests).toHaveBeenLastCalledWith('abc', { limit: PAGE_SIZE, cursor: 3 });
    expect(seqs(result)).toEqual([4, 3, 2, 1]);
    expect(result.current.hasOlder).toBe(false);
    latest().emit('request', { id: 'r5', seq: 5 });
    expect(seqs(result)).toEqual([5, 4, 3, 2, 1]);
  });

  it('empties the list on a cleared event', async () => {
    const { result } = await startLive();
    latest().emit('cleared', { deleted: 2 });
    expect(result.current.requests).toEqual([]);
  });

  it('on bin-deleted closes the stream for good and tells the page', async () => {
    const onBinDeleted = vi.fn();
    listRequests.mockResolvedValue(page(2, 1));
    renderHook(() => useRequests('abc', { onBinDeleted }));
    await tick(0);
    const source = latest();
    source.open();
    source.emit('bin-deleted', { slug: 'abc' });
    expect(source.closed).toBe(true);
    expect(onBinDeleted).toHaveBeenCalledTimes(1);
    await tick(POLL_MS * 5);
    // No reconnect and no polling of a bin that no longer exists.
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(listRequests).toHaveBeenCalledTimes(1);
  });

  it('ignores an event whose data is not JSON', async () => {
    const { result } = await startLive();
    act(() => latest().listeners.request[0]({ data: 'not json' }));
    expect(seqs(result)).toEqual([2, 1]);
  });

  it('a dropped live stream shows a banner and stays on the stream while the browser reconnects', async () => {
    const { result } = await startLive();
    for (let i = 0; i < MAX_STREAM_ERRORS + 2; i += 1) latest().fail();
    expect(result.current.error.message).toMatch(/reconnecting/);
    expect(result.current.mode).toBe('live');
    expect(latest().closed).toBe(false);
    expect(FakeEventSource.instances).toHaveLength(1);

    latest().open();
    expect(result.current.error).toBeNull();
  });

  it(`falls back to polling when the stream never opens after ${MAX_STREAM_ERRORS} errors`, async () => {
    listRequests.mockResolvedValue(page(1));
    const { result } = renderHook(() => useRequests('abc'));
    await tick(0);
    const source = latest();
    for (let i = 0; i < MAX_STREAM_ERRORS - 1; i += 1) source.fail();
    expect(result.current.mode).toBe('connecting');
    source.fail();
    expect(source.closed).toBe(true);
    expect(result.current.mode).toBe('polling');
    await tick(0);
    expect(listRequests).toHaveBeenCalledTimes(2);
    await tick();
    expect(listRequests).toHaveBeenCalledTimes(3);
    expect(FakeEventSource.instances).toHaveLength(1);
  });

  it('falls back to polling when the browser closes the stream (bin gone), and polling stops on 404', async () => {
    const { result } = await startLive();
    listRequests.mockRejectedValue(Object.assign(new Error('not found'), { status: 404 }));
    latest().fail({ closed: true });
    await tick(0);
    expect(result.current.error.status).toBe(404);
    await tick(POLL_MS * 5);
    expect(listRequests).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('retries the first load until it works, then goes live', async () => {
    listRequests
      .mockRejectedValueOnce(Object.assign(new Error('down'), { status: 0 }))
      .mockResolvedValue(page(1));
    const { result } = renderHook(() => useRequests('abc'));
    await tick(0);
    expect(result.current.error.message).toBe('down');
    expect(FakeEventSource.instances).toHaveLength(0);
    await tick();
    expect(FakeEventSource.instances).toHaveLength(1);
    latest().open();
    expect(result.current.mode).toBe('live');
  });

  it('does not open a stream for a bin that is gone', async () => {
    listRequests.mockRejectedValue(Object.assign(new Error('not found'), { status: 404 }));
    renderHook(() => useRequests('gone'));
    await tick(POLL_MS * 3);
    expect(FakeEventSource.instances).toHaveLength(0);
  });

  it('refresh does not fetch while live (events are pushed)', async () => {
    const { result } = await startLive();
    await act(() => result.current.refresh());
    expect(listRequests).toHaveBeenCalledTimes(1);
  });

  it('closes the stream on unmount and on slug change', async () => {
    listRequests.mockResolvedValue(page(1));
    const { rerender, unmount } = renderHook(({ slug }) => useRequests(slug), {
      initialProps: { slug: 'abc' },
    });
    await tick(0);
    const first = latest();
    rerender({ slug: 'def' });
    expect(first.closed).toBe(true);
    await tick(0);
    expect(latest().url).toBe('/api/bins/def/stream?lastEventId=1');
    unmount();
    expect(latest().closed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
