// Why: input rules for routes that act on one captured request (replay, signature, tags/pin/note).
import { z } from 'zod';
import {
  HEADER_NAME_MAX,
  HEADER_VALUE_MAX,
  isSafeHeaderName,
  isSafeHeaderValue,
} from '../lib/headers.js';
import { MAX_URL_LENGTH } from '../lib/ssrfGuard.js';
import { ALGOS, ENCODINGS, SCHEMES } from '../services/signatureService.js';
import { CONTENT_TYPE_RE, RESPONSE_BODY_MAX, responseHeaderSchema } from './binSchemas.js';

export const requestIdParamsSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/i, 'must be a request id'),
});

// Read-only routes on a request by id also name its bin (see requestService.getRequestInBin).
const binSlug = z.string({ error: 'is required' }).trim().toLowerCase().min(1).max(64);

export const binQuerySchema = z.object({ bin: binSlug });

const objectId = z
  .string({ error: 'is required' })
  .regex(/^[a-f0-9]{24}$/i, 'must be a request id');

export const diffQuerySchema = z.object({ bin: binSlug, a: objectId, b: objectId });

// Any field left out falls back to the bin's saved signature settings.
export const verifySignatureSchema = z
  .strictObject({
    secret: z.string().min(1).max(256),
    scheme: z.enum(SCHEMES),
    header: z
      .string()
      .trim()
      .max(HEADER_NAME_MAX)
      .refine(
        (h) => h === '' || isSafeHeaderName(h),
        'must be a valid header name (letters, digits, -)',
      )
      .transform((h) => h.toLowerCase()),
    algo: z.enum(ALGOS),
    encoding: z.enum(ENCODINGS),
    prefix: z.string().max(50).refine(isSafeHeaderValue, 'must not contain line breaks'),
  })
  .partial();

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
export const respondRequestSchema = z.strictObject({
  status: z.number().int().min(200).max(599).default(200),
  contentType: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(CONTENT_TYPE_RE, 'must look like type/subtype, e.g. application/json')
    .default('application/json'),
  body: z.string().max(RESPONSE_BODY_MAX, 'must be at most 100KB').default('{"ok":true}'),
  headers: z.array(responseHeaderSchema).max(20, 'at most 20 headers').optional(),
});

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

export const TAG_MAX = 10;
const TAG_RE = /^[a-z0-9][a-z0-9._-]{0,31}$/;

// Partial update of the owner's annotations; the captured data itself is never editable.
export const updateRequestSchema = z
  .strictObject({
    tags: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(TAG_RE, 'must be 1-32 characters: letters, digits, . _ -'),
      )
      .max(TAG_MAX, `at most ${TAG_MAX} tags`)
      .transform((tags) => [...new Set(tags)]),
    pinned: z.boolean(),
    note: z.string().max(1000, 'must be at most 1000 characters'),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
