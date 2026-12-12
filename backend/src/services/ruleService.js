// Why: manages per-bin automation rules (list, create, update, delete, rerun) in MongoDB.
import crypto from 'node:crypto';
import { Bin } from '../models/Bin.js';
import { CapturedRequest } from '../models/CapturedRequest.js';
import { AppError } from '../lib/AppError.js';
import { MAX_RULES_PER_BIN, RERUN_MAX } from '../validators/ruleSchemas.js';
import { matchesRule } from './ruleEngine.js';
import { enqueueRuleActions } from './queueService.js';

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
  return { deleted: 1, id: ruleId };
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
