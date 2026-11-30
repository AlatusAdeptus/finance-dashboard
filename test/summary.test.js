import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthSummary } from '../src/domain/summary.js';
import { SEED_CATEGORIES } from '../src/store/seeds.js';

let n = 0;
const tx = (date, amount, type, categoryId, extra = {}) => ({
  id: `t${++n}`, date, amount, type, categoryId, description: 'x', createdAt: `2026-12-01T00:00:${String(n).padStart(2, '0')}Z`, ...extra,
});
const summarize = (transactions, month = '2026-12', budgets = {}) =>
  monthSummary({ transactions, categories: SEED_CATEGORIES, budgets, month });

test('totals are exact in cents', () => {
  const s = summarize([
    tx('2026-12-02', 0.1, 'expense', 'groceries'),
    tx('2026-12-03', 0.2, 'expense', 'groceries'),
    tx('2026-12-04', 1000, 'income', 'salary'),
  ]);
  assert.equal(s.totalOut, 0.3);
  assert.equal(s.totalIn, 1000);
  assert.equal(s.net, 999.7);
  assert.equal(s.month, '2026-12');
});

test('month boundary', () => {
  const txs = [tx('2026-11-30', 5, 'expense', 'groceries'), tx('2026-12-01', 7, 'expense', 'groceries')];
  assert.equal(summarize(txs, '2026-11').totalOut, 5);
  assert.equal(summarize(txs, '2026-12').totalOut, 7);
});

test('uncategorized expenses appear in byCategory and totals', () => {
  const s = summarize([
    tx('2026-12-02', 40, 'expense', 'uncategorized'),
    tx('2026-12-02', 60, 'expense', 'groceries'),
    tx('2026-12-02', 25, 'income', 'uncategorized'),
  ]);
  assert.deepEqual(s.byCategory, [
    { categoryId: 'groceries', name: 'Groceries', spent: 60 },
    { categoryId: 'uncategorized', name: 'Uncategorized', spent: 40 },
  ]);
  assert.equal(s.totalOut, 100);
  assert.equal(s.totalIn, 25);
  assert.equal(s.uncategorizedCount, 2);
});

test('budget progress', () => {
  const s = summarize(
    [tx('2026-12-02', 420, 'expense', 'groceries'), tx('2026-12-03', 210, 'expense', 'eating-out')],
    '2026-12',
    { groceries: 600, 'eating-out': 200, deleted: 50 },
  );
  assert.deepEqual(s.budgets, [
    { categoryId: 'eating-out', name: 'Eating Out', limit: 200, spent: 210, over: true },
    { categoryId: 'groceries', name: 'Groceries', limit: 600, spent: 420, over: false },
  ]);
});

test('budget with no spending shows zero', () => {
  const s = summarize([], '2026-12', { rent: 900 });
  assert.deepEqual(s.budgets, [{ categoryId: 'rent', name: 'Rent', limit: 900, spent: 0, over: false }]);
  assert.deepEqual(s.byCategory, []);
  assert.deepEqual(s.recent, []);
  assert.equal(s.net, 0);
});

test('recent is capped at 10 and sorted newest first', () => {
  const txs = [];
  for (let d = 1; d <= 12; d++) txs.push(tx(`2026-12-${String(d).padStart(2, '0')}`, 1, 'expense', 'other'));
  const sameDayLater = tx('2026-12-12', 2, 'expense', 'other');
  const s = summarize([...txs, sameDayLater, tx('2026-11-30', 1, 'expense', 'other')]);
  assert.equal(s.recent.length, 10);
  assert.equal(s.recent[0].id, sameDayLater.id);
  assert.equal(s.recent[1].date, '2026-12-12');
  assert.equal(s.recent[9].date, '2026-12-04');
});
