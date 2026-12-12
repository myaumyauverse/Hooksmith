import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  DEFAULT_TARGET,
  TARGET_KEY_PREFIX,
  loadTarget,
  toHistoryEntry,
  useReplay,
} from './useReplay.js';
import { replayRequest } from '../api/endpoints.js';

vi.mock('../api/endpoints.js', () => ({ replayRequest: vi.fn() }));

beforeEach(() => {
  replayRequest.mockReset();
  localStorage.clear();
});

const ok = { status: 200, latencyMs: 12, headers: {}, bodySnippet: 'ok', error: null };

describe('loadTarget', () => {
  it('falls back to the default and reads a saved URL per bin', () => {
    expect(loadTarget('abc')).toBe(DEFAULT_TARGET);
    localStorage.setItem(`${TARGET_KEY_PREFIX}abc`, 'http://localhost:4000/x');
    expect(loadTarget('abc')).toBe('http://localhost:4000/x');
    expect(loadTarget('other')).toBe(DEFAULT_TARGET);
  });
});

describe('toHistoryEntry', () => {
  it('matches the stored replayHistory shape', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const failed = { ...ok, status: null, bodySnippet: '', error: { code: 'TIMEOUT' } };
    expect(toHistoryEntry('http://t/', failed, now)).toEqual({
      targetUrl: 'http://t/',
      status: null,
      latencyMs: 12,
      error: 'TIMEOUT',
      responseSnippet: '',
      replayedAt: '2026-01-01T00:00:00.000Z',
    });
  });
});

describe('useReplay', () => {
  const setup = (onReplayed = vi.fn()) =>
    renderHook(() => useReplay({ slug: 'abc', requestId: 'r1', manageToken: 'tok', onReplayed }));

  it('sends only the given overrides with the manage token and reports the entry', async () => {
    replayRequest.mockResolvedValue(ok);
    const onReplayed = vi.fn();
    const { result } = setup(onReplayed);
    await act(() => result.current.replay({ targetUrl: 'http://t/', overrideHeaders: {} }));
    expect(replayRequest).toHaveBeenCalledWith('r1', { targetUrl: 'http://t/' }, 'tok', {
      signal: expect.any(AbortSignal),
    });
    expect(result.current.result).toEqual(ok);
    expect(result.current.running).toBe(false);
    expect(onReplayed).toHaveBeenCalledWith(expect.objectContaining({ status: 200 }));
    expect(localStorage.getItem(`${TARGET_KEY_PREFIX}abc`)).toBe('http://t/');
  });

  it('passes header and body overrides through, including an empty body', async () => {
    replayRequest.mockResolvedValue(ok);
    const { result } = setup();
    await act(() =>
      result.current.replay({
        targetUrl: 'http://t/',
        overrideHeaders: { a: '1' },
        overrideBody: '',
      }),
    );
    expect(replayRequest.mock.calls[0][1]).toEqual({
      targetUrl: 'http://t/',
      overrideHeaders: { a: '1' },
      overrideBody: '',
    });
  });

  it('keeps an API refusal apart from a failed replay', async () => {
    replayRequest.mockRejectedValue(
      Object.assign(new Error('Manage token mismatch'), { status: 403 }),
    );
    const onReplayed = vi.fn();
    const { result } = setup(onReplayed);
    await act(() => result.current.replay({ targetUrl: 'http://t/' }));
    expect(result.current.apiError.message).toBe('Manage token mismatch');
    expect(result.current.result).toBeNull();
    expect(onReplayed).not.toHaveBeenCalled();
  });

  it('aborts a pending replay on unmount', async () => {
    let signal;
    replayRequest.mockImplementation((id, payload, token, opts) => {
      signal = opts.signal;
      return new Promise(() => {});
    });
    const { result, unmount } = setup();
    act(() => {
      result.current.replay({ targetUrl: 'http://t/' });
    });
    expect(result.current.running).toBe(true);
    unmount();
    expect(signal.aborted).toBe(true);
  });
});
