// Why: manages per-bin automation rules (list, create, update, delete, rerun), vars, and templates.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { Bin } from '../models/Bin.js';
import { CapturedRequest } from '../models/CapturedRequest.js';
import { AppError } from '../lib/AppError.js';
import { MAX_RULES_PER_BIN, MAX_VARS_PER_BIN, RERUN_MAX } from '../validators/ruleSchemas.js';
import { logger } from '../config/logger.js';
import { MAX_RULE_HOPS, readHops } from '../lib/headers.js';
import { matchesRule, matchingRules } from './ruleEngine.js';
import { cancelPendingJobs, enqueueRuleActions } from './queueService.js';

const RULE_TEMPLATES = JSON.parse(
  fs.readFileSync(new URL('../templates/rules.json', import.meta.url), 'utf8'),
);

/**
 * Enqueues the async actions of every rule that matches a stored request. Never throws: a rule or
 * queue failure is logged and must not fail the capture (the catcher's core promise).
 * @param {object} bin
 * @param {object} record  the saved CapturedRequest (needs _id)
 * @param {object[]} [matched]  rules already matched by the caller, to avoid evaluating twice
 */
export async function enqueueMatchingRules(bin, record, matched) {
  // Sent by a rule action that already went through enough Hooksmith bins: store it, act no more.
  if (readHops(record.headers) >= MAX_RULE_HOPS) {
    logger.warn({ binSlug: bin.slug }, 'Rule actions skipped: hop limit reached (possible loop)');
    return;
  }
  let rules = matched;
  try {
    rules ??= matchingRules(bin.rules, record);
  } catch (err) {
    logger.error({ err, binSlug: bin.slug }, 'Rule evaluation failed');
    return;
  }
  await Promise.all(
    rules.map((rule) =>
      enqueueRuleActions({ binSlug: bin.slug, requestId: record._id, rule }).catch((err) =>
        logger.error({ err, binSlug: bin.slug, ruleId: rule.id }, 'Failed to enqueue rule actions'),
      ),
    ),
  );
}

export function listRuleTemplates() {
  return RULE_TEMPLATES;
}

function cleanRule(rule) {
  if (!rule) return rule;
  const obj = typeof rule.toObject === 'function' ? rule.toObject() : { ...rule };
  return obj;
}

export async function listRules(bin) {
  return (bin.rules ?? []).map(cleanRule);
}

export async function createRule(slug, input) {
  const rule = {
    id: crypto.randomUUID(),
    ...input,
  };
  // Atomic cap check: only push if fewer than MAX_RULES_PER_BIN rules exist on an active bin.
  const now = new Date();
  const updated = await Bin.findOneAndUpdate(
    {
      slug: String(slug).toLowerCase(),
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
      [`rules.${MAX_RULES_PER_BIN - 1}`]: { $exists: false },
    },
    { $push: { rules: rule } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) {
    const exists = await Bin.exists({ slug: String(slug).toLowerCase() });
    if (!exists) throw new AppError(404, 'BIN_NOT_FOUND', `Bin "${slug}" not found or expired`);
    throw new AppError(
      400,
      'RULE_LIMIT_REACHED',
      `A bin can have at most ${MAX_RULES_PER_BIN} rules`,
    );
  }
  return cleanRule(updated.rules[updated.rules.length - 1]);
}

export async function updateRule(bin, ruleId, patch) {
  const idx = (bin.rules ?? []).findIndex((r) => r.id === ruleId);
  if (idx === -1) throw new AppError(404, 'RULE_NOT_FOUND', 'Rule not found');

  const current = cleanRule(bin.rules[idx]);
  const next = {
    ...current,
    ...patch,
    queue: patch.queue ? { ...current.queue, ...patch.queue } : current.queue,
    id: current.id,
  };

  const now = new Date();
  const updated = await Bin.findOneAndUpdate(
    {
      slug: bin.slug,
      'rules.id': ruleId,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    },
    { $set: { 'rules.$': next } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw new AppError(404, 'RULE_NOT_FOUND', 'Rule not found');
  return cleanRule(updated.rules.find((r) => r.id === ruleId));
}

export async function deleteRule(bin, ruleId) {
  const exists = (bin.rules ?? []).some((r) => r.id === ruleId);
  if (!exists) throw new AppError(404, 'RULE_NOT_FOUND', 'Rule not found');

  await Bin.updateOne({ slug: bin.slug }, { $pull: { rules: { id: ruleId } } });
  // Jobs already running finish; jobs that have not started would run a rule that no longer exists.
  const cancelledJobs = await cancelPendingJobs(bin.slug, ruleId);
  return { deleted: 1, id: ruleId, cancelledJobs };
}

/**
 * Re-evaluates a rule on past requests (up to RERUN_MAX) and enqueues jobs for matches under a
 * fresh rerunKey so intentional reruns do not collide with capture-time jobs.
 */
export async function rerunRule(bin, ruleId, { requestIds, all } = {}) {
  const rawRule = (bin.rules ?? []).find((r) => r.id === ruleId);
  if (!rawRule) throw new AppError(404, 'RULE_NOT_FOUND', 'Rule not found');
  const rule = cleanRule(rawRule);

  const docs = all
    ? await CapturedRequest.find({ binSlug: bin.slug }).sort({ seq: -1 }).limit(RERUN_MAX).lean()
    : await CapturedRequest.find({
        _id: { $in: [...new Set(requestIds)] },
        binSlug: bin.slug,
      })
        .sort({ seq: -1 })
        .limit(RERUN_MAX)
        .lean();

  const rerunKey = crypto.randomUUID();
  const evalRule = { ...rule, enabled: true };
  let matched = 0;
  let enqueued = 0;

  for (const doc of docs) {
    if (!matchesRule(evalRule, doc)) continue;
    matched += 1;
    const res = await enqueueRuleActions({
      binSlug: bin.slug,
      requestId: doc._id,
      rule,
      rerunKey,
    });
    enqueued += res.enqueued;
  }

  return { rerunKey, scanned: docs.length, matched, enqueued };
}

function varsKeys(vars) {
  if (!vars) return [];
  const keys = vars instanceof Map ? [...vars.keys()] : Object.keys(vars);
  return keys.sort();
}

/** Returns masked entries so the UI knows which variable names exist without exposing secrets. */
export function listVars(bin) {
  return varsKeys(bin.vars).map((key) => ({ key, masked: '••••' }));
}

export async function updateVars(bin, { set = {}, unset = [] } = {}) {
  const keys = new Set(varsKeys(bin.vars));
  for (const k of unset) keys.delete(k);
  for (const k of Object.keys(set)) keys.add(k);
  if (keys.size > MAX_VARS_PER_BIN) {
    throw new AppError(
      400,
      'VARS_LIMIT_REACHED',
      `A bin can have at most ${MAX_VARS_PER_BIN} variables`,
    );
  }

  const update = {};
  if (Object.keys(set).length > 0) {
    update.$set = Object.fromEntries(Object.entries(set).map(([k, v]) => [`vars.${k}`, v]));
  }
  if (unset.length > 0) {
    update.$unset = Object.fromEntries(unset.map((k) => [`vars.${k}`, '']));
  }

  const updated = await Bin.findOneAndUpdate({ slug: bin.slug }, update, {
    returnDocument: 'after',
  });
  return listVars(updated);
}
