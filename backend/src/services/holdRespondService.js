// Why: manages pending Hold & Respond requests (M15), waiting up to listenSeconds for a manual
// response from POST /api/requests/:id/respond while guaranteeing timer & abort cleanup.
import { AppError } from '../lib/AppError.js';
import { requestEvents } from '../lib/eventHub.js';
import { CapturedRequest } from '../models/CapturedRequest.js';
import { toPublicRequest } from './requestService.js';
import { buildManualResponse } from './responseService.js';

/**
 * In-memory resolver registry keyed by CapturedRequest ID string. Each held connection owns one
 * timeout handle and an optional caller-abort listener; every exit path clears all resources once.
 */
export function createHoldRegistry() {
  const pending = new Map();

  return {
    /**
     * Waits up to `timeoutMs` for `resolve(requestId, reply)` or `signal` abort.
     * @returns {Promise<{ kind: 'resolved', reply: object } | { kind: 'timeout' } | { kind: 'aborted' }>}
     */
    hold(requestId, timeoutMs, signal) {
      const key = String(requestId);
      if (signal?.aborted) return Promise.resolve({ kind: 'aborted' });

      return new Promise((resolvePromise) => {
        let settled = false;

        const cleanup = () => {
          pending.delete(key);
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
        };

        const settle = (outcome) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolvePromise(outcome);
        };

        const onAbort = () => settle({ kind: 'aborted' });
        const timer = setTimeout(() => settle({ kind: 'timeout' }), Math.max(0, timeoutMs));
        timer.unref?.();

        signal?.addEventListener('abort', onAbort, { once: true });
        pending.set(key, { settle });
      });
    },

    /** Resolves one held request with `reply`; returns false if not currently held. */
    resolve(requestId, reply) {
      const entry = pending.get(String(requestId));
      if (!entry) return false;
      entry.settle({ kind: 'resolved', reply });
      return true;
    },

    has(requestId) {
      return pending.has(String(requestId));
    },

    size() {
      return pending.size;
    },

    /** Flushes all open holds on graceful shutdown so HTTP keep-alives do not stall server.close. */
    closeAll() {
      for (const entry of [...pending.values()]) {
        entry.settle({ kind: 'timeout' });
      }
    },
  };
}

export const holdRegistry = createHoldRegistry();

/**
 * Answers a currently pending webhook capture manually. Guards double-resolves with 409 via an
 * atomic `{ _id, pending: true }` transition so only the first caller wins.
 */
export async function respondToRequest(
  capturedRequest,
  bin,
  replyInput,
  { registry = holdRegistry } = {},
) {
  if (!capturedRequest?.pending) {
    throw new AppError(409, 'RESPONSE_ALREADY_SENT', 'This request has already been answered');
  }

  const finalReply = buildManualResponse(bin, replyInput);
  const latencyMs = capturedRequest.receivedAt
    ? Math.max(0, Date.now() - new Date(capturedRequest.receivedAt).getTime())
    : 0;

  const updated = await CapturedRequest.findOneAndUpdate(
    { _id: capturedRequest._id, pending: true },
    {
      $set: {
        pending: false,
        pendingUntil: null,
        responseStatus: finalReply.status,
        responseLatencyMs: latencyMs,
      },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) {
    throw new AppError(409, 'RESPONSE_ALREADY_SENT', 'This request has already been answered');
  }

  registry.resolve(capturedRequest._id, finalReply);

  const publicReq = toPublicRequest(updated);
  requestEvents.publish(bin.slug, { event: 'updated', data: publicReq });
  return { request: publicReq };
}

/**
 * Finalizes a pending request in MongoDB when it times out or the caller disconnects before a manual
 * response arrives. Only updates if still `pending: true`, so a racing respond wins cleanly.
 */
export async function finalizePending(requestId, binSlug, { responseStatus, responseLatencyMs }) {
  const updated = await CapturedRequest.findOneAndUpdate(
    { _id: requestId, pending: true },
    {
      $set: {
        pending: false,
        pendingUntil: null,
        responseStatus,
        responseLatencyMs,
      },
    },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) return null;
  const publicReq = toPublicRequest(updated);
  requestEvents.publish(binSlug, { event: 'updated', data: publicReq });
  return publicReq;
}
