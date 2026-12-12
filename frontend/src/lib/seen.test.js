import { describe, expect, it } from 'vitest';
import { SEEN_KEY, isUnread, loadSeen, saveSeen } from './seen.js';

describe('seen storage', () => {
  it('starts as never visited and survives junk', () => {
    expect(loadSeen('a')).toEqual({ lastSeen: null, opened: [] });
    localStorage.setItem(SEEN_KEY, '[1,2]');
    expect(loadSeen('a')).toEqual({ lastSeen: null, opened: [] });
    localStorage.setItem(SEEN_KEY, '{"a":{"lastSeen":"x"}}');
    expect(loadSeen('a').lastSeen).toBeNull();
    localStorage.setItem(SEEN_KEY, '{bad');
    expect(loadSeen('a').lastSeen).toBeNull();
    expect(loadSeen('__proto__').lastSeen).toBeNull();
  });

  it('saves per bin and drops opened seqs that are already below lastSeen', () => {
    saveSeen('a', { lastSeen: 5, opened: [3, 7, 9] });
    saveSeen('b', { lastSeen: 1, opened: [] });
    expect(loadSeen('a')).toEqual({ lastSeen: 5, opened: [7, 9] });
    expect(loadSeen('b').lastSeen).toBe(1);
  });

  it('marks unread only after the first visit, above lastSeen and not opened', () => {
    const state = { lastSeen: 5, opened: [7] };
    expect(isUnread({ seq: 5 }, state)).toBe(false);
    expect(isUnread({ seq: 6 }, state)).toBe(true);
    expect(isUnread({ seq: 7 }, state)).toBe(false);
    expect(isUnread({ seq: 9 }, { lastSeen: null, opened: [] })).toBe(false);
  });
});
