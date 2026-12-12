// Why: the Server-Sent Events wire format in one pure place. An event is plain text: optional `id:` and
// `event:` lines, one `data:` line per line of payload, then a blank line. JSON.stringify never emits a
// raw newline, but strings passed as data might, so every line is prefixed or the event would be cut.

/**
 * @param {{ event?: string, data?: unknown, id?: number|string|null }} message
 * @returns {string} one complete SSE event, ending in a blank line
 */
export function formatEvent({ event, data, id }) {
  let out = '';
  if (id !== undefined && id !== null) out += `id: ${id}\n`;
  if (event) out += `event: ${event}\n`;
  const payload = typeof data === 'string' ? data : JSON.stringify(data ?? null);
  for (const line of payload.split(/\r\n|\r|\n/)) out += `data: ${line}\n`;
  return `${out}\n`;
}

/** A comment line: ignored by EventSource, but keeps proxies from closing a quiet connection. */
export const heartbeat = () => ': ping\n\n';

/**
 * Where the client says it got to. The browser sends the `Last-Event-ID` header on reconnect; the
 * `lastEventId` query parameter covers the first connect (EventSource cannot set headers) and simple
 * clients. Anything that is not a non-negative integer counts as "none": the stream still works, live only.
 * @returns {number|null}
 */
export function parseLastEventId(header, query) {
  for (const value of [header, query]) {
    if (typeof value === 'string' && /^\d{1,15}$/.test(value.trim())) return Number(value.trim());
  }
  return null;
}
