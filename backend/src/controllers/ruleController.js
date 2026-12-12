// Why: HTTP glue for managing per-bin automation rules (all routes require manage token).
import * as ruleService from '../services/ruleService.js';

export async function listRules(req, res) {
  const rules = await ruleService.listRules(res.locals.bin);
  res.json({ rules });
}

export async function createRule(req, res) {
  const rule = await ruleService.createRule(res.locals.bin.slug, req.body);
  res.status(201).json({ rule });
}

export async function updateRule(req, res) {
  const rule = await ruleService.updateRule(res.locals.bin, req.params.ruleId, req.body);
  res.json({ rule });
}

export async function deleteRule(req, res) {
  res.json(await ruleService.deleteRule(res.locals.bin, req.params.ruleId));
}
