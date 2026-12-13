// Why: request shapes for the bin and request-listing endpoints, validated once by the validate() middleware.
// strictObject rejects unknown keys so a typo in a field name fails loudly instead of being ignored.
import { z } from 'zod';
import { env } from '../config/env.js';
import { aliasProblem } from '../lib/alias.js';
import { PRESET_NAMES } from '../lib/samplePayloads.js';
import {
  HEADER_NAME_MAX,
  HEADER_VALUE_MAX,
  isReservedResponseHeader,
  isSafeHeaderName,
  isSafeHeaderValue,
} from '../lib/headers.js';
import { MAX_DELAY_MS } from '../lib/delay.js';
import { Q_MAX, SORTS } from '../lib/requestFilter.js';
import { EXPIRY_MODES } from '../lib/retention.js';
import { isValidPath } from '../lib/redact.js';
import { ALGOS, ENCODINGS, SCHEMES } from '../services/signatureService.js';

export const createBinSchema = z.strictObject({
  name: z.string().trim().max(100).optional(),
  // Lowercased before checking, so "My-Bin" becomes "my-bin" instead of being rejected.
  alias: z
    .string()
    .trim()
    .toLowerCase()
    .superRefine((alias, ctx) => {
      const problem = aliasProblem(alias);
      if (problem) ctx.addIssue({ code: 'custom', message: problem });
    })
    .optional(),
});

// type/subtype plus optional ;param=value pairs. Rejecting anything else (CR/LF above all) keeps a
// stored value from smuggling extra headers into every catcher response.
const TOKEN = '[a-z0-9!#$&^_.+-]+';
export const CONTENT_TYPE_RE = new RegExp(
  `^${TOKEN}/${TOKEN}(\\s*;\\s*${TOKEN}=(?:${TOKEN}|"[^"\\r\\n]*"))*$`,
  'i',
);

export const RESPONSE_BODY_MAX = 100 * 1024;

export const responseHeaderSchema = z.strictObject({
  key: z
    .string()
    .trim()
    .min(1)
    .max(HEADER_NAME_MAX)
    .refine(isSafeHeaderName, 'must be a valid header name (letters, digits, -)')
    .refine((k) => !isReservedResponseHeader(k), 'is set by the server and cannot be changed'),
  value: z.string().max(HEADER_VALUE_MAX).refine(isSafeHeaderValue, 'must not contain line breaks'),
});

const responseConfigSchema = z
  .strictObject({
    status: z.number().int().min(200).max(599),
    contentType: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(CONTENT_TYPE_RE, 'must look like type/subtype, e.g. application/json'),
    body: z.string().max(RESPONSE_BODY_MAX, 'must be at most 100KB'),
    headers: z.array(responseHeaderSchema).max(20, 'at most 20 headers'),
    cors: z.boolean(),
    templating: z.boolean(),
    delayMs: z.number().int().min(0).max(MAX_DELAY_MS),
    jitterPct: z.number().int().min(0).max(50),
    listenSeconds: z.number().int().min(0).max(30),
  })
  .partial();

// chaos.hits is not here on purpose: the server resets it, clients never set it.
const chaosConfigSchema = z
  .strictObject({
    failRatePct: z.number().int().min(0).max(100),
    failStatus: z.number().int().min(400).max(599),
    failFirstN: z.number().int().min(0).max(50),
    dropConnection: z.boolean(),
  })
  .partial();

// The secret may be sent as '' to clear it; it is never sent back (see toPublicBin).
const signatureConfigSchema = z
  .strictObject({
    enabled: z.boolean(),
    secret: z.string().max(256, 'must be at most 256 characters'),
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

const retentionConfigSchema = z
  .strictObject({
    // The model allows 5000; MAX_REQUESTS_CEILING can lower that for a small deployment.
    maxRequests: z.number().int().min(10).max(Math.min(5000, env.MAX_REQUESTS_CEILING)),
    expiry: z.enum(EXPIRY_MODES),
  })
  .partial();

// Redaction applies to requests captured after the change (it runs at ingest).
const redactionConfigSchema = z
  .strictObject({
    headers: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .min(1)
          .max(HEADER_NAME_MAX)
          .refine(isSafeHeaderName, 'must be a valid header name (letters, digits, -)'),
      )
      .max(20, 'at most 20 headers')
      .transform((list) => [...new Set(list)]),
    bodyPaths: z
      .array(
        z
          .string()
          .trim()
          .refine(
            isValidPath,
            'must be dot-separated keys or *, e.g. card.number or items.*.token',
          ),
      )
      .max(20, 'at most 20 paths')
      .transform((list) => [...new Set(list)]),
  })
  .partial();

const hasKeys = (obj) => Boolean(obj) && Object.keys(obj).length > 0;

// Partial update: only the fields sent are changed, so it must contain at least one.
export const updateBinSchema = z
  .strictObject({
    name: z.string().trim().max(100).optional(),
    response: responseConfigSchema.optional(),
    chaos: chaosConfigSchema.optional(),
    signature: signatureConfigSchema.optional(),
    retention: retentionConfigSchema.optional(),
    redaction: redactionConfigSchema.optional(),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      hasKeys(v.response) ||
      hasKeys(v.chaos) ||
      hasKeys(v.signature) ||
      hasKeys(v.retention) ||
      hasKeys(v.redaction),
    {
      message: 'Nothing to update',
    },
  );

export const slugParamsSchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(64),
});

const METHOD_RE = /^[A-Z][A-Z-]{0,19}$/;

/** Filters shared by the request list and the export (see lib/requestFilter.js). */
export const requestFilterFields = {
  q: z.string().trim().max(Q_MAX, `must be at most ${Q_MAX} characters`).optional(),
  // "POST" or "GET,POST"
  method: z
    .string()
    .trim()
    .toUpperCase()
    .transform((v) =>
      v
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean),
    )
    .refine(
      (list) => list.length <= 10 && list.every((m) => METHOD_RE.test(m)),
      'must be HTTP methods',
    )
    .optional(),
  status: z
    .string()
    .trim()
    .regex(/^([1-5]\d\d|[1-5]xx)$/i, 'must be a status code like 404 or a class like 5xx')
    .optional(),
  since: z.coerce.date({ error: 'must be a date' }).optional(),
  until: z.coerce.date({ error: 'must be a date' }).optional(),
  pinned: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  tag: z.string().trim().min(1).max(32).optional(),
  sort: z.enum(SORTS).default('desc'),
};

export const listRequestsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  // seq of the last request on the previous page; omitted for the first page.
  cursor: z.coerce.number().int().positive().optional(),
  ...requestFilterFields,
});

export const exportQuerySchema = z.object({
  format: z.enum(['json', 'csv', 'har']).default('json'),
  ...requestFilterFields,
});

// Only a preset name: the target is always the bin itself, never a caller-supplied URL.
export const testWebhookSchema = z.strictObject({
  preset: z.enum(PRESET_NAMES).default('stripe'),
});
