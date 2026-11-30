import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTransaction, validateCategoryInput } from '../src/domain/validate.js';
import { SEED_CATEGORIES } from '../src/store/seeds.js';

const base = { date: '2026-12-01', description: 'Tesco', amount: 12.5, type: 'expense', categoryId: 'groceries' };

test('valid expense passes and amount is rounded through cents', () => {
  const r = validateTransaction({ ...base, amount: 10.005, description: '  Tesco  ' }, SEED_CATEGORIES);
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { ...base, amount: 10.01 });
});

test('zero and negative amounts fail', () => {
  assert.equal(validateTransaction({ ...base, amount: 0 }, SEED_CATEGORIES).ok, false);
  assert.equal(validateTransaction({ ...base, amount: -5 }, SEED_CATEGORIES).ok, false);
  assert.equal(validateTransaction({ ...base, amount: '12' }, SEED_CATEGORIES).ok, false);
});

test('blank or overlong description fails', () => {
  assert.equal(validateTransaction({ ...base, description: '   ' }, SEED_CATEGORIES).ok, false);
  assert.equal(validateTransaction({ ...base, description: 'x'.repeat(201) }, SEED_CATEGORIES).ok, false);
});

test('type must match category type', () => {
  const r = validateTransaction({ ...base, type: 'income' }, SEED_CATEGORIES);
  assert.equal(r.ok, false);
  assert.match(r.error, /type/i);
});

test('uncategorized accepts both income and expense', () => {
  assert.equal(validateTransaction({ ...base, categoryId: 'uncategorized' }, SEED_CATEGORIES).ok, true);
  assert.equal(validateTransaction({ ...base, type: 'income', categoryId: 'uncategorized' }, SEED_CATEGORIES).ok, true);
});

test('unknown category, bad type and impossible date fail', () => {
  assert.equal(validateTransaction({ ...base, categoryId: 'nope' }, SEED_CATEGORIES).ok, false);
  assert.equal(validateTransaction({ ...base, type: 'transfer' }, SEED_CATEGORIES).ok, false);
  assert.equal(validateTransaction({ ...base, date: '2026-02-30' }, SEED_CATEGORIES).ok, false);
});

test('category input: duplicate name fails case-insensitively', () => {
  const r = validateCategoryInput({ name: ' groceries ', type: 'expense' }, SEED_CATEGORIES);
  assert.equal(r.ok, false);
});

test('category input: renaming to own name passes with excludeId', () => {
  const r = validateCategoryInput({ name: 'Groceries', type: 'expense' }, SEED_CATEGORIES, { excludeId: 'groceries' });
  assert.deepEqual(r, { ok: true, value: { name: 'Groceries', type: 'expense' } });
});

test('category input: blank name, long name and bad type fail', () => {
  assert.equal(validateCategoryInput({ name: ' ', type: 'expense' }, SEED_CATEGORIES).ok, false);
  assert.equal(validateCategoryInput({ name: 'x'.repeat(51), type: 'expense' }, SEED_CATEGORIES).ok, false);
  assert.equal(validateCategoryInput({ name: 'Pets', type: 'any' }, SEED_CATEGORIES).ok, false);
  assert.deepEqual(validateCategoryInput({ name: 'Pets', type: 'expense' }, SEED_CATEGORIES), {
    ok: true, value: { name: 'Pets', type: 'expense' },
  });
});
