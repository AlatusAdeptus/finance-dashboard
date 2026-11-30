import { UNCATEGORIZED } from '../store/seeds.js';

export function normalizeDescription(s) {
  return String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function ruleMatches(rule, description) {
  const needle = normalizeDescription(rule.contains);
  return needle !== '' && normalizeDescription(description).includes(needle);
}

function fitsType(rule, type, categories) {
  const category = categories.find((c) => c.id === rule.categoryId);
  return Boolean(category) && (category.type === 'any' || category.type === type);
}

/** First rule that matches the description AND whose category accepts this transaction type. */
export function matchRule(description, rules, type, categories) {
  const rule = rules.find((r) => fitsType(r, type, categories) && ruleMatches(r, description));
  return rule ? rule.categoryId : null;
}

export function findRuleMatches(rule, transactions, categories) {
  return transactions.filter(
    (t) => t.categoryId === UNCATEGORIZED && fitsType(rule, t.type, categories) && ruleMatches(rule, t.description),
  );
}
