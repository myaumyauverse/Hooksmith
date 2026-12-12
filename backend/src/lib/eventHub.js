// Why: in-memory publish/subscribe keyed by bin slug, so a captured request reaches every open live
// stream of that bin. In memory means one server process only; several instances would need Redis
// pub/sub or MongoDB change streams (see LIMITATIONS.md).
// Publishing is called from the catcher, which must never fail: a subscriber that throws is logged
// and skipped, and the other subscribers still get the message.
import { logger } from '../config/logger.js';

/**
 * @typedef {{ event: string, data: unknown, id?: number|null, text?: string }} HubMessage
 * @typedef {{ deliver: (message: HubMessage) => void, close: () => void }} Subscriber
 */

export function createHub() {
  /** @type {Map<string, Set<Subscriber>>} */
  const channels = new Map();

  /** @returns {() => void} unsubscribe (safe to call more than once) */
  function subscribe(key, subscriber) {
    let subs = channels.get(key);
    if (!subs) {
      subs = new Set();
      channels.set(key, subs);
    }
    subs.add(subscriber);
    return () => {
      subs.delete(subscriber);
      // Drop empty channels so a server that saw many bins does not keep a key per bin forever.
      if (subs.size === 0 && channels.get(key) === subs) channels.delete(key);
    };
  }

  /** @param {HubMessage} message  shared by all subscribers (they may cache its formatted `text`) */
  function publish(key, message) {
    const subs = channels.get(key);
    if (!subs) return;
    // Copy first: a subscriber may unsubscribe itself while being delivered to.
    for (const subscriber of [...subs]) {
      try {
        subscriber.deliver(message);
      } catch (err) {
        logger.error({ err, key }, 'Live stream subscriber failed');
      }
    }
  }

  const count = (key) => channels.get(key)?.size ?? 0;

  /** Closes every subscriber of one key, e.g. when its bin is deleted. */
  function closeKey(key) {
    const subs = channels.get(key);
    if (!subs) return;
    for (const subscriber of [...subs]) {
      try {
        subscriber.close();
      } catch (err) {
        logger.error({ err, key }, 'Closing live stream subscriber failed');
      }
    }
    channels.delete(key);
  }

  /** Closes every subscriber, e.g. on shutdown so open streams do not keep the server alive. */
  function closeAll() {
    for (const subs of [...channels.values()]) {
      for (const subscriber of [...subs]) {
        try {
          subscriber.close();
        } catch (err) {
          logger.error({ err }, 'Closing live stream subscriber failed');
        }
      }
    }
    channels.clear();
  }

  return { subscribe, publish, count, closeKey, closeAll };
}

/** The process-wide hub for captured-request events. */
export const requestEvents = createHub();
