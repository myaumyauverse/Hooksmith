// Why: zod validation for M16 monitor CRUD and manual check-now endpoints.
import { z } from 'zod';
import { isOwnHookUrl } from './ruleSchemas.js';
import { MAX_URL_LENGTH } from '../lib/ssrfGuard.js';

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;
const MONITOR_METHODS = ['GET', 'HEAD', 'POST'];
const NOTIFY_PROVIDERS = ['slack', 'discord', 'generic'];

const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

export const monitorParamsSchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(64),
  monitorId: z.string().regex(OBJECT_ID_RE, 'must be a monitor id'),
});

const notifySchema = z
  .strictObject({
    enabled: z.boolean().default(false),
    provider: z.enum(NOTIFY_PROVIDERS).default('discord'),
    webhookUrl: z.string().trim().max(MAX_URL_LENGTH).default(''),
  })
  .superRefine((val, ctx) => {
    if (val.enabled || val.webhookUrl) {
      if (!isHttpUrl(val.webhookUrl)) {
        ctx.addIssue({
          code: 'custom',
          path: ['webhookUrl'],
          message: 'must be an http:// or https:// URL',
        });
      } else if (isOwnHookUrl(val.webhookUrl)) {
        ctx.addIssue({
          code: 'custom',
          path: ['webhookUrl'],
          message: 'cannot target a Hooksmith bin URL',
        });
      }
    }
  });

export const createMonitorSchema = z.strictObject({
  name: z.string().trim().min(1, 'is required').max(80),
  url: z
    .string()
    .trim()
    .min(1, 'is required')
    .max(MAX_URL_LENGTH)
    .refine(isHttpUrl, 'must be an http:// or https:// URL')
    .refine((u) => !isOwnHookUrl(u), 'cannot target a Hooksmith bin URL'),
  method: z.enum(MONITOR_METHODS).default('GET'),
  intervalSeconds: z.number().int().min(30).max(86_400).default(60),
  timeoutMs: z.number().int().min(1000).max(15_000).default(5000),
  expectedStatus: z.number().int().min(100).max(599).nullable().optional(),
  keyword: z.string().max(200).default(''),
  enabled: z.boolean().default(true),
  notify: notifySchema.optional(),
});

export const updateMonitorSchema = createMonitorSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update');
