// Why: zero-dependency SSE client for the Hooksmith CLI, parsing event streams and resuming
// with Last-Event-ID on reconnect while skipping overlapping replay events.

const DEFAULT_MAX_SEEN_IDS = 1000;

/**
 * Normalizes a non-negative delay in milliseconds, capped by maxDelayMs, with small jitter
 * so multiple CLI instances reconnecting after a server restart do not thundering-herd.
 */
export function computeBackoffMs(attempt, initialDelayMs = 500, maxDelayMs = 30_000, jitter = 0.2) {
  const exp = initialDelayMs * 2 ** Math.max(0, attempt);
  const capped = Math.min(maxDelayMs, exp);
  if (jitter <= 0) return capped;
  const spread = capped * jitter;
  return Math.max(0, Math.round(capped - spread + Math.random() * spread * 2));
}

function defaultSleep(ms, signal) {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Incremental Server-Sent Events parser per the WHATWG EventSource spec subset needed here.
 * Keeps `lastEventId` sticky across events and resets `event`/`data` after each blank line.
 */
export function createSseParser(onEvent) {
  let buffer = '';
  let eventName = '';
  let dataLines = [];
  let lastEventId = null;
  let hasField = false;

  function dispatch() {
    if (!hasField && dataLines.length === 0) {
      eventName = '';
      return;
    }
    const payload = {
      id: lastEventId,
      event: eventName || 'message',
      data: dataLines.join('\n'),
    };
    eventName = '';
    dataLines = [];
    hasField = false;
    onEvent(payload);
  }

  function processLine(line) {
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) {
      // Comment / heartbeat (e.g. `: ping`), nothing to dispatch.
      return;
    }
    const colonIdx = line.indexOf(':');
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    let value = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'event') {
      eventName = value;
      hasField = true;
    } else if (field === 'data') {
      dataLines.push(value);
      hasField = true;
    } else if (field === 'id') {
      if (!value.includes('\0')) {
        lastEventId = value;
        hasField = true;
      }
    }
  }

  return {
    push(chunk) {
      buffer += chunk;
      let start = 0;
      for (let i = 0; i < buffer.length; i += 1) {
        const ch = buffer[i];
        if (ch === '\r') {
          // Wait for the next byte when '\r' lands at the chunk boundary so '\r\n' isn't split into two breaks.
          if (i + 1 >= buffer.length) break;
          const line = buffer.slice(start, i);
          if (buffer[i + 1] === '\n') {
            i += 1;
          }
          start = i + 1;
          processLine(line);
        } else if (ch === '\n') {
          const line = buffer.slice(start, i);
          start = i + 1;
          processLine(line);
        }
      }
      buffer = buffer.slice(start);
    },
    flush() {
      if (buffer.length > 0) {
        const line = buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer;
        processLine(line);
        buffer = '';
      }
      dispatch();
    },
    getLastEventId() {
      return lastEventId;
    },
  };
}

/**
 * Bounded insertion-ordered tracker to deduplicate `request` events replayed across the
 * backend's REPLAY_OVERLAP window on reconnect.
 */
export function createSeenTracker(maxEntries = DEFAULT_MAX_SEEN_IDS) {
  const seen = new Set();
  return {
    has(key) {
      return seen.has(key);
    },
    add(key) {
      if (key === null || key === undefined || key === '') return;
      if (seen.has(key)) return;
      seen.add(key);
      if (seen.size > maxEntries) {
        const oldest = seen.values().next().value;
        seen.delete(oldest);
      }
    },
  };
}

export class FatalSseError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'FatalSseError';
    this.status = status;
  }
}

function dedupeKeyForEvent(evt) {
  if (evt.event !== 'request') return null;
  if (evt.id !== null && evt.id !== undefined && evt.id !== '') {
    return `id:${evt.id}`;
  }
  return null;
}

/**
 * Connects to an SSE endpoint, streams parsed events to `onEvent`, and reconnects with
 * `Last-Event-ID` and exponential backoff until `signal` aborts or a fatal HTTP status (e.g. 404)
 * is returned.
 */
export async function connectSse({
  url,
  fetchImpl = fetch,
  signal,
  onEvent,
  onOpen,
  onReconnect,
  onError,
  initialDelayMs = 500,
  maxDelayMs = 30_000,
  jitter = 0.2,
  sleepImpl = defaultSleep,
}) {
  if (typeof onEvent !== 'function') {
    throw new TypeError('onEvent callback is required');
  }

  let attempt = 0;
  let lastEventId = null;
  const seen = createSeenTracker();

  while (!signal?.aborted) {
    if (attempt > 0) {
      const delayMs = computeBackoffMs(attempt - 1, initialDelayMs, maxDelayMs, jitter);
      onReconnect?.({ attempt, delayMs, lastEventId });
      await sleepImpl(delayMs, signal);
      if (signal?.aborted) break;
    }

    const headers = { Accept: 'text/event-stream' };
    if (lastEventId !== null && lastEventId !== '') {
      headers['Last-Event-ID'] = lastEventId;
    }

    try {
      const res = await fetchImpl(url, { method: 'GET', headers, signal });
      if (!res.ok) {
        if (res.status === 404 || res.status === 400 || res.status === 401 || res.status === 403) {
          throw new FatalSseError(`Stream failed with HTTP ${res.status} (${url})`, res.status);
        }
        throw new Error(`Stream returned HTTP ${res.status}`);
      }
      if (!res.body) {
        throw new Error('Stream response had no readable body');
      }

      attempt = 0;
      onOpen?.({ url, lastEventId });

      const decoder = new TextDecoder();
      const parser = createSseParser((evt) => {
        if (evt.id !== null && evt.id !== undefined && evt.id !== '') {
          lastEventId = evt.id;
        }
        const key = dedupeKeyForEvent(evt);
        if (key && seen.has(key)) return;
        if (key) seen.add(key);
        onEvent(evt);
      });

      const reader = res.body.getReader();
      try {
        while (!signal?.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            parser.push(decoder.decode(value, { stream: true }));
          }
        }
        const tail = decoder.decode();
        if (tail) parser.push(tail);
      } finally {
        reader.releaseLock();
      }

      if (signal?.aborted) break;
      // Stream closed cleanly by server/proxy; reconnect with Last-Event-ID.
      attempt += 1;
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError') break;
      if (err instanceof FatalSseError) throw err;
      attempt += 1;
      onError?.(err, { attempt, lastEventId });
    }
  }
}
