// Why: request shapes for the bin and request-listing endpoints, validated once by the validate() middleware.
// strictObject rejects unknown keys so a typo in a field name fails loudly instead of being ignored.
import { z } from 'zod';

export const createBinSchema = z.strictObject({
  name: z.string().trim().max(100).optional(),
});

export const slugParamsSchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(64),
});
