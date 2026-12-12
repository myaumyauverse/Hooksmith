// Why: MongoDB's TTL index removes an expired bin and requests that have their own expiresAt, but
// requests that never expire (expiry 'never', or pinned) would outlive a bin that is deleted or
// expires later. The sweep deletes requests whose bin no longer exists. It runs on a timer, never in
// the catcher's path, and a failed run is logged and retried next time.
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Bin } from '../models/Bin.js';
import { CapturedRequest } from '../models/CapturedRequest.js';

/** @returns {Promise<{ orphanBins: number, deleted: number }>} */
export async function sweepOrphans() {
  // distinct uses the {binSlug, ...} indexes; the bin lookup is one query for all slugs.
  const slugs = await CapturedRequest.distinct('binSlug');
  if (slugs.length === 0) return { orphanBins: 0, deleted: 0 };
  const live = new Set(await Bin.distinct('slug', { slug: { $in: slugs } }));
  const orphans = slugs.filter((s) => !live.has(s));
  if (orphans.length === 0) return { orphanBins: 0, deleted: 0 };
  const { deletedCount } = await CapturedRequest.deleteMany({ binSlug: { $in: orphans } });
  return { orphanBins: orphans.length, deleted: deletedCount };
}

/**
 * Starts the periodic sweep. @returns {() => void} stop (clears the timer; safe to call twice)
 */
export function startCleanup({ intervalMs = env.CLEANUP_INTERVAL_MS, sweep = sweepOrphans } = {}) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return; // a slow sweep is never overlapped by the next tick
    running = true;
    try {
      const result = await sweep();
      if (result.deleted > 0) logger.info(result, 'Cleanup removed requests of deleted bins');
    } catch (err) {
      logger.error({ err }, 'Cleanup sweep failed');
    } finally {
      running = false;
    }
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
