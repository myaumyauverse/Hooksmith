// Why: one live stream of a bin's events, independent of HTTP (the controller passes a write/end sink).
//
// Resume without gaps: the stream subscribes to live events FIRST, then replays from MongoDB what the
// client missed (seq > Last-Event-ID). Live events that arrive during the replay are held back and sent
// after it, skipping any seq the replay already sent. Subscribing after the replay instead would lose
// a request captured between the query and the subscribe.
//
// Why the replay starts REPLAY_OVERLAP before Last-Event-ID: seq is taken before the request is saved,
// so two simultaneous hits can be saved (and streamed) in the order 6, 5. A client that saw 6 and then
// disconnected would ask for "after 6" and never get 5. Re-sending a few recent seqs closes that gap;
// clients drop ids they already have. See docs/PROBLEMS_SOLVED.md.
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { requestEvents } from '../lib/eventHub.js';
import { formatEvent, heartbeat } from '../lib/sse.js';
import { listSince } from './requestService.js';

export const REPLAY_OVERLAP = 10;
const REPLAY_BATCH = 100;
const RETRY_MS = 3000;

/** Each message is formatted once, however many streams of the bin are open. */
function textOf(message) {
  message.text ??= formatEvent(message);
  return message.text;
}

/**
 * @param {string} slug
 * @param {{ write: (text: string) => boolean|void, end: () => void,
 *           drain?: () => Promise<void> }} sink  write returns false when the client's buffer is
 *   full; drain then resolves once it has room (or the stream closed). Replay waits for it between
 *   batches, so a client that does not read cannot make the server buffer a whole bin.
 * @param {{ lastEventId?: number|null, heartbeatMs?: number }} [options]
 * @returns {{ close: () => void, ready: Promise<void> }} close is idempotent; ready settles once the
 *   replay is done and the stream is live (for tests)
 */
export function openStream(slug, sink, { lastEventId = null, heartbeatMs } = {}) {
  let closed = false;
  /** Live messages held back during the replay; null once the stream is live. */
  let held = [];
  const replayed = new Set();

  let full = false;
  const write = (text) => {
    if (closed) return;
    if (sink.write(text) === false) full = true;
  };

  const unsubscribe = requestEvents.subscribe(slug, {
    deliver(message) {
      if (closed) return;
      if (held) held.push(message);
      else write(textOf(message));
    },
    close: () => close(),
  });

  const timer = setInterval(() => write(heartbeat()), heartbeatMs ?? env.SSE_HEARTBEAT_MS);
  timer.unref();

  function close() {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    unsubscribe();
    held = null;
    sink.end();
  }

  async function replay() {
    if (lastEventId !== null) {
      let after = Math.max(0, lastEventId - REPLAY_OVERLAP);
      for (;;) {
        const items = await listSince(slug, after, REPLAY_BATCH);
        if (closed) return;
        for (const item of items) {
          write(formatEvent({ event: 'request', id: item.seq, data: item }));
          replayed.add(item.seq);
        }
        if (items.length < REPLAY_BATCH) break;
        if (full && sink.drain) {
          await sink.drain();
          full = false;
          if (closed) return;
        }
        after = items[items.length - 1].seq;
      }
    }
    const pending = held;
    held = null;
    for (const message of pending) {
      if (message.id == null || !replayed.has(message.id)) write(textOf(message));
    }
    replayed.clear();
  }

  // Tells EventSource how long to wait before reconnecting.
  write(`retry: ${RETRY_MS}\n\n`);
  const ready = replay().catch((err) => {
    // Ending the stream makes the client reconnect with its Last-Event-ID, which retries the replay.
    logger.error({ err, binSlug: slug }, 'Live stream replay failed');
    close();
  });

  return { close, ready };
}

/** Number of open streams for a bin (tests and diagnostics). */
export const streamCount = (slug) => requestEvents.count(slug);

/** Ends every open stream, so graceful shutdown is not held up by connections that never finish. */
export const closeAllStreams = () => requestEvents.closeAll();
