import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importHash, markDuplicates } from '../src/domain/dedup.js';

const A = { date: '2026-12-01', amount: 3.1, type: 'expense', description: 'COFFEE' };
const B = { date: '2026-12-02', amount: 9, type: 'expense', description: 'LUNCH' };
const saved = (row) => ({ ...row, importHash: importHash(row) });

test('same file imported twice adds nothing', () => {
  const out = markDuplicates([{ ...A }, { ...A }], [saved(A), saved(A)]);
  assert.deepEqual(out.map((r) => r.status), ['duplicate', 'duplicate']);
});

test('two identical purchases in one file both count', () => {
  const out = markDuplicates([{ ...A }, { ...A }], []);
  assert.deepEqual(out.map((r) => r.status), ['new', 'new']);
});

test('overlapping export keeps the extra copy', () => {
  const out = markDuplicates([{ ...A }, { ...B }, { ...A }], [saved(A)]);
  assert.deepEqual(out.map((r) => r.status), ['duplicate', 'new', 'new']);
  assert.equal(out[0].hash, importHash(A));
});

test('existing manual transactions without importHash still count', () => {
  const out = markDuplicates([{ ...A }], [{ ...A }]);
  assert.deepEqual(out.map((r) => r.status), ['duplicate']);
});

test('hash ignores case and spacing in description', () => {
  assert.equal(
    importHash({ ...A, description: 'Coffee  Shop' }),
    importHash({ ...A, description: ' coffee shop' }),
  );
  assert.notEqual(importHash(A), importHash({ ...A, amount: 3.11 }));
  assert.notEqual(importHash(A), importHash({ ...A, type: 'income' }));
});

test('error rows pass through', () => {
  const err = { line: 3, status: 'error', error: 'No amount' };
  const out = markDuplicates([err], []);
  assert.deepEqual(out[0], err);
});
