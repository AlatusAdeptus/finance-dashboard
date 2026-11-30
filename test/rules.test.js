import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDescription, matchRule, findRuleMatches } from '../src/domain/rules.js';
import { SEED_CATEGORIES } from '../src/store/seeds.js';

test('normalizeDescription trims, lowercases and collapses whitespace', () => {
  assert.equal(normalizeDescription('  TESCO   Stores\t123 '), 'tesco stores 123');
});

test('matchRule matches normalized substrings', () => {
  assert.equal(matchRule('  TESCO   Stores 123', [{ contains: 'tesco stores', categoryId: 'groceries' }]), 'groceries');
});

test('first matching rule wins', () => {
  const rules = [
    { contains: 'amazon', categoryId: 'other' },
    { contains: 'amazon prime', categoryId: 'subscriptions' },
  ];
  assert.equal(matchRule('AMAZON PRIME', rules), 'other');
});

test('no match and empty contains return null', () => {
  assert.equal(matchRule('Shell', [{ contains: 'tesco', categoryId: 'groceries' }]), null);
  assert.equal(matchRule('Shell', [{ contains: '   ', categoryId: 'groceries' }]), null);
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
