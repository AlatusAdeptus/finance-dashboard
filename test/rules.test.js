import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDescription, matchRule, findRuleMatches } from '../src/domain/rules.js';
import { SEED_CATEGORIES } from '../src/store/seeds.js';

test('normalizeDescription trims, lowercases and collapses whitespace', () => {
  assert.equal(normalizeDescription('  TESCO   Stores\t123 '), 'tesco stores 123');
});

test('matchRule matches normalized substrings', () => {
  assert.equal(matchRule('  TESCO   Stores 123', [{ contains: 'tesco stores', categoryId: 'groceries' }], 'expense', SEED_CATEGORIES), 'groceries');
});

test('first matching rule wins', () => {
  const rules = [
    { contains: 'amazon', categoryId: 'other' },
    { contains: 'amazon prime', categoryId: 'subscriptions' },
  ];
  assert.equal(matchRule('AMAZON PRIME', rules, 'expense', SEED_CATEGORIES), 'other');
});

test('matchRule skips rules whose category type does not fit the transaction', () => {
  const rules = [
    { contains: 'paypal', categoryId: 'salary' },
    { contains: 'paypal', categoryId: 'other' },
  ];
  assert.equal(matchRule('PAYPAL *SHOP', rules, 'expense', SEED_CATEGORIES), 'other');
  assert.equal(matchRule('PAYPAL *SHOP', rules, 'income', SEED_CATEGORIES), 'salary');
  assert.equal(matchRule('PAYPAL *SHOP', [rules[0]], 'expense', SEED_CATEGORIES), null);
});

test('no match and empty contains return null', () => {
  assert.equal(matchRule('Shell', [{ contains: 'tesco', categoryId: 'groceries' }], 'expense', SEED_CATEGORIES), null);
  assert.equal(matchRule('Shell', [{ contains: '   ', categoryId: 'groceries' }], 'expense', SEED_CATEGORIES), null);
});

test('findRuleMatches returns only uncategorized transactions of the matching type', () => {
  const txs = [
    { id: '1', description: 'NETFLIX.COM', type: 'expense', categoryId: 'uncategorized' },
    { id: '2', description: 'Netflix', type: 'expense', categoryId: 'eating-out' },
    { id: '3', description: 'netflix refund', type: 'income', categoryId: 'uncategorized' },
    { id: '4', description: 'Spotify', type: 'expense', categoryId: 'uncategorized' },
  ];
  const rule = { id: 'r', contains: 'netflix', categoryId: 'subscriptions' };
  assert.deepEqual(findRuleMatches(rule, txs, SEED_CATEGORIES).map((t) => t.id), ['1']);
});
