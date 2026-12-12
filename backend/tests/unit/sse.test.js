import { describe, it, expect } from '@jest/globals';
import { formatEvent, heartbeat, parseLastEventId } from '../../src/lib/sse.js';

describe('formatEvent', () => {
  it('writes id, event and JSON data, ending in a blank line', () => {
    expect(formatEvent({ event: 'request', id: 7, data: { a: 1 } })).toBe(
      'id: 7\nevent: request\ndata: {"a":1}\n\n',
    );
  });

  it('omits id and event when not given', () => {
    expect(formatEvent({ data: { ok: true } })).toBe('data: {"ok":true}\n\n');
    expect(formatEvent({ event: 'cleared', id: null, data: {} })).toBe(
      'event: cleared\ndata: {}\n\n',
    );
  });

  it('keeps id 0', () => {
    expect(formatEvent({ id: 0, data: 1 })).toBe('id: 0\ndata: 1\n\n');
  });

  it('prefixes every line of a multi-line string so the event is not cut short', () => {
    expect(formatEvent({ data: 'a\nb\r\nc\rd' })).toBe('data: a\ndata: b\ndata: c\ndata: d\n\n');
  });

  it('keeps newlines inside JSON strings escaped on one data line', () => {
    const text = formatEvent({ data: { body: 'line1\n\nline2' } });
    expect(text.split('\n').filter((l) => l.startsWith('data: '))).toHaveLength(1);
    expect(text).toBe('data: {"body":"line1\\n\\nline2"}\n\n');
  });
});

describe('heartbeat', () => {
  it('is an SSE comment', () => {
    expect(heartbeat()).toBe(': ping\n\n');
  });
});

describe('parseLastEventId', () => {
  it('prefers the header over the query', () => {
    expect(parseLastEventId('12', '3')).toBe(12);
  });

  it('falls back to the query when the header is missing or invalid', () => {
    expect(parseLastEventId(undefined, '3')).toBe(3);
    expect(parseLastEventId('abc', '3')).toBe(3);
  });

  it('accepts 0 and surrounding spaces', () => {
    expect(parseLastEventId(' 0 ', undefined)).toBe(0);
  });

  it.each([undefined, '', '-1', '1.5', '1e3', 'abc', '9999999999999999', ['1']])(
    'treats %p as none',
    (value) => {
      expect(parseLastEventId(value, value)).toBeNull();
    },
  );
});
