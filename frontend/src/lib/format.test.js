import { describe, expect, it } from 'vitest';
import { formatBytes, formatRelativeTime, prettyJson } from './format.js';

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [undefined, '0 B'],
    [512, '512 B'],
    [2048, '2.0 KB'],
    [1572864, '1.5 MB'],
  ])('%s -> %s', (input, out) => expect(formatBytes(input)).toBe(out));
});

describe('formatRelativeTime', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');
  it.each([
    ['2026-01-01T12:00:00Z', 'just now'],
    ['2026-01-01T11:59:30Z', '30s ago'],
    ['2026-01-01T11:55:00Z', '5m ago'],
    ['2026-01-01T09:00:00Z', '3h ago'],
  ])('%s -> %s', (input, out) => expect(formatRelativeTime(input, now)).toBe(out));

  it('returns empty text for an invalid date', () => {
    expect(formatRelativeTime('nope', now)).toBe('');
  });
});

describe('prettyJson', () => {
  it('indents valid JSON', () => expect(prettyJson('{"a":1}')).toBe('{\n  "a": 1\n}'));
  it('returns null for non-JSON or empty text', () => {
    expect(prettyJson('{bad')).toBeNull();
    expect(prettyJson('')).toBeNull();
    expect(prettyJson(undefined)).toBeNull();
  });
});
