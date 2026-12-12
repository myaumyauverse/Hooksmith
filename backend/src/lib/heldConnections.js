// Why: a delayed response keeps a socket open for up to 30s, so a flood of delayed hits could exhaust
// the server's sockets and memory. This counts held responses per bin and overall; when either cap is
// reached the catcher sheds load (503 + Retry-After) instead of holding more. In-memory, so the caps
// apply per server process (see LIMITATIONS.md).
import { env } from '../config/env.js';

/**
 * @param {{ global: number, perBin: number }} limits
 */
export function createHoldLimiter({ global, perBin }) {
  let total = 0;
  const byBin = new Map();

  return {
    /**
     * @param {string} slug
     * @returns {(() => void) | null} release function, or null when a cap is reached. Calling release
     *   more than once is harmless, so it can be wired to several exit paths.
     */
    acquire(slug) {
      const held = byBin.get(slug) ?? 0;
      if (total >= global || held >= perBin) return null;
      total += 1;
      byBin.set(slug, held + 1);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        total -= 1;
        const left = byBin.get(slug) - 1;
        if (left > 0) byBin.set(slug, left);
        else byBin.delete(slug);
      };
    },
    /** @returns {{ total: number, bin: number }} */
    count(slug) {
      return { total, bin: byBin.get(slug) ?? 0 };
    },
  };
}

export const heldConnections = createHoldLimiter({
  global: env.MAX_HELD_CONNECTIONS,
  perBin: env.MAX_HELD_CONNECTIONS_PER_BIN,
});
