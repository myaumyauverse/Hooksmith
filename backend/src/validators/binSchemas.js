// Why: request shapes for the bin and request-listing endpoints, validated once by the validate() middleware.
// strictObject rejects unknown keys so a typo in a field name fails loudly instead of being ignored.
import { z } from 'zod';
import { aliasProblem } from '../lib/alias.js';
import { PRESET_NAMES } from '../lib/samplePayloads.js';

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

export const slugParamsSchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(64),
});

export const listRequestsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  // seq of the last request on the previous page; omitted for the first page.
  cursor: z.coerce.number().int().positive().optional(),
});

// Only a preset name: the target is always the bin itself, never a caller-supplied URL.
export const testWebhookSchema = z.strictObject({
  preset: z.enum(PRESET_NAMES).default('stripe'),
});
