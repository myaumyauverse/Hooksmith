// Why: HTTP glue for managing per-bin automation rules and queue jobs (requires manage token).
import * as ruleService from '../services/ruleService.js';
import * as queueService from '../services/queueService.js';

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

export async function rerunRule(req, res) {
  res.json(await ruleService.rerunRule(res.locals.bin, req.params.ruleId, req.body));
}

export async function listVars(req, res) {
  res.json({ vars: ruleService.listVars(res.locals.bin) });
}

export async function updateVars(req, res) {
  res.json({ vars: await ruleService.updateVars(res.locals.bin, req.body) });
}

export function listTemplates(_req, res) {
  res.json({ templates: ruleService.listRuleTemplates() });
}

export async function listJobs(req, res) {
  const jobs = await queueService.listJobs(res.locals.bin.slug, req.query);
  res.json({ jobs });
}

export async function retryJob(req, res) {
  const job = await queueService.retryJob(res.locals.job);
  res.json({ job });
}
