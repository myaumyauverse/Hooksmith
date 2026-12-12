// Why: zod validation for M11 automation rules, conditions, actions, and global variables.
// Rejects unknown fields, dangerous path segments, header injection, and non-HTTP URLs.
import { z } from 'zod';
import {
  HEADER_NAME_MAX,
  HEADER_VALUE_MAX,
  isReservedResponseHeader,
  isSafeHeaderName,
  isSafeHeaderValue,
} from '../lib/headers.js';
import { RULE_OPS } from '../services/ruleEngine.js';
import { env } from '../config/env.js';
import { isFixedHostUrlTemplate } from '../lib/urlTemplate.js';

export const MAX_RULES_PER_BIN = 10;
export const MAX_VARS_PER_BIN = 20;
const BODY_MAX = 100 * 1024;
const BLOCKED_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_ROOTS = new Set(['body', 'headers', 'query', 'method', 'path']);

const TOKEN = '[a-z0-9!#$&^_.+-]+';
const CONTENT_TYPE_RE = new RegExp(
  `^${TOKEN}/${TOKEN}(\\s*;\\s*${TOKEN}=(?:${TOKEN}|"[^"\\r\\n]*"))*$`,
  'i',
);

function isSafeConditionPath(path) {
  if (!path || path.length > 120) return false;
  const parts = path.split('.');
  if (!ALLOWED_ROOTS.has(parts[0])) return false;
  if ((parts[0] === 'method' || parts[0] === 'path') && parts.length > 1) return false;
  return parts.every((seg) => seg.length > 0 && !BLOCKED_SEGMENTS.has(seg));
}

function isHttpUrl(val) {
  try {
    const u = new URL(val);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

// A templated URL must have a fixed host (no templates in the authority; {{vars.name}} may only
// appear at the very start followed by /, ?, # or end). Request values are URL-encoded at runtime.
function isTemplatedOrHttpUrl(val) {
  if (!val || /[\r\n\s]/.test(val)) return false;
  if (val.includes('{{') && val.includes('}}')) {
    return isFixedHostUrlTemplate(val);
  }
  return isHttpUrl(val);
}

/**
 * True for a URL that points at this server's own catcher (/hook/...). A rule action sent there
 * would be captured, match again and run again: a loop. Path compared decoded and lowercased, the
 * way Express routes it. (Other domains for the same server are stopped by the hop header.)
 */
export function isOwnHookUrl(val) {
  let u;
  try {
    u = new URL(val);
  } catch {
    return false;
  }
  if (u.origin !== new URL(env.PUBLIC_BASE_URL).origin) return false;
  let path = u.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep the raw path
  }
  path = path.toLowerCase();
  return path === '/hook' || path.startsWith('/hook/');
}
const OWN_HOOK_MESSAGE = 'must not be a Hooksmith hook URL on this server (it would loop)';
const notOwnHook = (val) => !isOwnHookUrl(val);

const responseHeaderSchema = z.strictObject({
  key: z
    .string()
    .trim()
    .min(1)
    .max(HEADER_NAME_MAX)
    .refine(isSafeHeaderName, 'must be a valid header name (letters, digits, -)')
    .refine((k) => !isReservedResponseHeader(k), 'is set by the server and cannot be changed'),
  value: z.string().max(HEADER_VALUE_MAX).refine(isSafeHeaderValue, 'must not contain line breaks'),
});

const outboundHeaderSchema = z.strictObject({
  key: z
    .string()
    .trim()
    .min(1)
    .max(HEADER_NAME_MAX)
    .refine(isSafeHeaderName, 'must be a valid header name (letters, digits, -)'),
  value: z.string().max(HEADER_VALUE_MAX).refine(isSafeHeaderValue, 'must not contain line breaks'),
});

const scalarValue = z.union([z.string().max(1000), z.number().finite(), z.boolean()]);

export const conditionSchema = z.strictObject({
  path: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine(
      isSafeConditionPath,
      'must start with body, headers, query, method, or path and avoid prototype keys',
    ),
  op: z.enum(RULE_OPS),
  value: z
    .union([scalarValue, z.array(scalarValue).max(50)])
    .optional()
    .default(''),
});

const respondActionSchema = z.strictObject({
  type: z.literal('respond'),
  status: z.number().int().min(200).max(599).default(200),
  contentType: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(CONTENT_TYPE_RE, 'must look like type/subtype, e.g. application/json')
    .default('application/json'),
  body: z.string().max(BODY_MAX, 'must be at most 100KB').default('{"ok":true}'),
  headers: z.array(responseHeaderSchema).max(20, 'at most 20 headers').default([]),
});

const forwardActionSchema = z.strictObject({
  type: z.literal('forward'),
  targetUrl: z
    .string()
    .trim()
    .max(2048)
    .refine(isHttpUrl, 'must be a valid http or https URL')
    .refine(notOwnHook, OWN_HOOK_MESSAGE),
});

const FIXED_HOST_MESSAGE =
  'must be an http(s) URL with a fixed host (no templates before /, ?, or #; {{vars.name}} only at start)';

const httpRequestActionSchema = z.strictObject({
  type: z.literal('http_request'),
  url: z
    .string()
    .trim()
    .max(2048)
    .refine(isTemplatedOrHttpUrl, FIXED_HOST_MESSAGE)
    .refine(notOwnHook, OWN_HOOK_MESSAGE),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).default('POST'),
  headers: z.array(outboundHeaderSchema).max(20, 'at most 20 headers').default([]),
  body: z.string().max(BODY_MAX, 'must be at most 100KB').default(''),
});

const notifyActionSchema = z.strictObject({
  type: z.literal('notify'),
  provider: z.enum(['slack', 'discord', 'generic']).default('slack'),
  webhookUrl: z
    .string()
    .trim()
    .max(2048)
    .refine(isTemplatedOrHttpUrl, FIXED_HOST_MESSAGE)
    .refine(notOwnHook, OWN_HOOK_MESSAGE),
  message: z.string().trim().min(1, 'message is required').max(4000),
});

export const actionSchema = z.discriminatedUnion('type', [
  respondActionSchema,
  forwardActionSchema,
  httpRequestActionSchema,
  notifyActionSchema,
]);

export const ruleQueueSchema = z
  .strictObject({
    concurrency: z.number().int().min(1).max(5).default(1),
    ratePerMin: z.number().int().min(1).max(600).default(60),
    maxRetries: z.number().int().min(0).max(8).default(3),
  })
  .default({ concurrency: 1, ratePerMin: 60, maxRetries: 3 });

export const createRuleSchema = z.strictObject({
  name: z.string().trim().min(1, 'Rule name is required').max(80),
  enabled: z.boolean().default(true),
  match: z.enum(['all', 'any']).default('all'),
  conditions: z.array(conditionSchema).min(1, 'At least one condition is required').max(20),
  actions: z.array(actionSchema).min(1, 'At least one action is required').max(10),
  queue: ruleQueueSchema,
});

export const updateRuleSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(80),
    enabled: z.boolean(),
    match: z.enum(['all', 'any']),
    conditions: z.array(conditionSchema).min(1).max(20),
    actions: z.array(actionSchema).min(1).max(10),
    queue: z
      .strictObject({
        concurrency: z.number().int().min(1).max(5),
        ratePerMin: z.number().int().min(1).max(600),
        maxRetries: z.number().int().min(0).max(8),
      })
      .partial(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const ruleParamsSchema = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(64),
  ruleId: z.string().trim().min(1).max(64),
});

export const listJobsQuerySchema = z.object({
  status: z.enum(['pending', 'running', 'done', 'failed', 'dead']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const jobIdParamsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'must be a job id'),
});

export const RERUN_MAX = 200;

export const rerunRuleSchema = z
  .strictObject({
    requestIds: z
      .array(z.string().regex(/^[a-f\d]{24}$/i, 'must be a request id'))
      .min(1)
      .max(RERUN_MAX)
      .optional(),
    all: z.boolean().optional(),
  })
  .refine((v) => v.all === true || (Array.isArray(v.requestIds) && v.requestIds.length > 0), {
    message: 'Specify requestIds or all: true',
  });

const VAR_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;

const varKeySchema = z
  .string()
  .trim()
  .regex(VAR_NAME_RE, 'var names must start with a letter/_ and use letters, digits, or _')
  .refine((k) => !BLOCKED_SEGMENTS.has(k), 'reserved variable name');

export const updateVarsSchema = z
  .strictObject({
    set: z.record(varKeySchema, z.string().max(2000, 'var value at most 2000 chars')).optional(),
    unset: z.array(varKeySchema).max(MAX_VARS_PER_BIN).optional(),
  })
  .refine((v) => (v.set && Object.keys(v.set).length > 0) || (v.unset && v.unset.length > 0), {
    message: 'Specify variables to set or unset',
  });
