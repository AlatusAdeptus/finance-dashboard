import { UNCATEGORIZED } from '../store/seeds.js';

export function normalizeDescription(s) {
  return String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function ruleMatches(rule, description) {
  const needle = normalizeDescription(rule.contains);
  return needle !== '' && normalizeDescription(description).includes(needle);
}

export function matchRule(description, rules) {
  const rule = rules.find((r) => ruleMatches(r, description));
  return rule ? rule.categoryId : null;
}

export function findRuleMatches(rule, transactions, categories) {
  const category = categories.find((c) => c.id === rule.categoryId);
  if (!category) return [];
  return transactions.filter(
    (t) =>
      t.categoryId === UNCATEGORIZED &&
      (category.type === 'any' || t.type === category.type) &&
      ruleMatches(rule, t.description),
  );
}
