// Why: declarative condition evaluator for M11 automation rules. Supports eq, neq, contains,
// startsWith, exists, gt, lt, in without regex or eval (no ReDoS, no RCE).

import { buildRuleContext, resolveRequestPath } from '../lib/jsonPath.js';

export const RULE_OPS = ['eq', 'neq', 'contains', 'startsWith', 'exists', 'gt', 'lt', 'in'];

const isPrimitive = (v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

function scalarEq(actual, expected) {
  if (actual === expected) return true;
  if (actual === null || actual === undefined || expected === null || expected === undefined) {
    return actual == null && expected == null;
  }
  if (isPrimitive(actual) && isPrimitive(expected)) {
    // Allow string/number/boolean UI comparisons ("200" vs 200, "true" vs true) without JS `==`
    // pitfalls like `"" == 0` or `" " == 0`.
    return String(actual) === String(expected);
  }
  return false;
}

function toFiniteNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function listValues(expected) {
  if (Array.isArray(expected)) return expected;
  if (typeof expected === 'string') {
    return expected
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  return [];
}

/** Evaluates a single `{ path, op, value }` condition against a prebuilt rule context. */
export function evaluateCondition(condition, ctx) {
  const { path, op, value: expected } = condition ?? {};
  const actual = resolveRequestPath(ctx, path);

  switch (op) {
    case 'exists': {
      const present = actual !== undefined && actual !== null;
      return expected === false || expected === 'false' ? !present : present;
    }
    case 'eq':
      return actual !== undefined && scalarEq(actual, expected);
    case 'neq':
      if (actual === undefined) return expected !== undefined;
      return !scalarEq(actual, expected);
    case 'contains': {
      if (expected === undefined || expected === null || expected === '') return false;
      if (Array.isArray(actual)) return actual.some((item) => scalarEq(item, expected));
      if (typeof actual === 'string') return actual.includes(String(expected));
      return false;
    }
    case 'startsWith': {
      if (
        typeof actual !== 'string' ||
        expected === undefined ||
        expected === null ||
        expected === ''
      ) {
        return false;
      }
      return actual.startsWith(String(expected));
    }
    case 'gt': {
      const a = toFiniteNumber(actual);
      const b = toFiniteNumber(expected);
      return a !== null && b !== null && a > b;
    }
    case 'lt': {
      const a = toFiniteNumber(actual);
      const b = toFiniteNumber(expected);
      return a !== null && b !== null && a < b;
    }
    case 'in': {
      if (actual === undefined || actual === null || typeof actual === 'object') return false;
      const list = listValues(expected);
      return list.some((item) => scalarEq(actual, item));
    }
    default:
      return false;
  }
}

/** Returns true when `rule` is enabled and its conditions match `request` under `all` or `any`. */
export function matchesRule(rule, request, prebuiltCtx) {
  if (!rule || rule.enabled === false) return false;
  const conditions = Array.isArray(rule.conditions) ? rule.conditions : [];
  if (conditions.length === 0) return false;
  const ctx = prebuiltCtx ?? buildRuleContext(request);
  return rule.match === 'any'
    ? conditions.some((c) => evaluateCondition(c, ctx))
    : conditions.every((c) => evaluateCondition(c, ctx));
}

/** Filters `rules` down to those matching `request`, preserving rule priority order. */
export function matchingRules(rules, request) {
  if (!Array.isArray(rules) || rules.length === 0) return [];
  const ctx = buildRuleContext(request);
  return rules.filter((rule) => matchesRule(rule, request, ctx));
}
