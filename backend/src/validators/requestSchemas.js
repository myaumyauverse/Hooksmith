// Why: input rules for routes that act on one captured request (replay now; tags, pin and delete later).
import { z } from 'zod';
import { HEADER_VALUE_MAX, isSafeHeaderName, isSafeHeaderValue } from '../lib/headers.js';
import { MAX_URL_LENGTH } from '../lib/ssrfGuard.js';

export const requestIdParamsSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/i, 'must be a request id'),
});

// Read-only routes on a request by id also name its bin (see requestService.getRequestInBin).
const binSlug = z.string({ error: 'is required' }).trim().toLowerCase().min(1).max(64);

export const binQuerySchema = z.object({ bin: binSlug });

const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

// The guard in safeFetch decides whether the target is reachable (private addresses, DNS);
// this only rejects input that is clearly wrong, so the user gets a 400 with a field message.
export const replaySchema = z.strictObject({
  targetUrl: z
    .string({ error: 'is required' })
    .trim()
    .min(1, 'is required')
    .max(MAX_URL_LENGTH)
    .refine(isHttpUrl, 'must be an http:// or https:// URL'),
  overrideHeaders: z
    .record(
      // zod drops a "__proto__" key from records (JSON.parse keeps it as an own key), so it can
      // never change a prototype here; the replay.integration test checks that.
      z.string().refine(isSafeHeaderName, 'must be a valid header name (letters, digits, -)'),
      z.string().max(HEADER_VALUE_MAX).refine(isSafeHeaderValue, 'must not contain line breaks'),
    )
    .refine((h) => Object.keys(h).length <= 50, 'at most 50 headers')
    .optional(),
  // The /api JSON parser already caps the whole request at 256kb.
  overrideBody: z.string().optional(),
});
