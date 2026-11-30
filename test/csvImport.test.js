import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCsv, parseRecords, validateMapping } from '../src/import/csvImport.js';

const signed = { hasHeader: true, dateColumn: 0, dateFormat: 'YYYY-MM-DD', descriptionColumn: 1, amountMode: 'signed', amountColumn: 2, decimalComma: false };
const dc = { hasHeader: false, dateColumn: 0, dateFormat: 'YYYY-MM-DD', descriptionColumn: 1, amountMode: 'debitCredit', debitColumn: 2, creditColumn: 3, decimalComma: false };

test('readCsv handles BOM, CRLF, quoted commas, blank lines', () => {
  assert.deepEqual(readCsv('﻿Date,Desc,Amount\r\n2026-12-01,"Shop, Inc",-5.00\r\n\r\n'), [
    ['Date', 'Desc', 'Amount'],
    ['2026-12-01', 'Shop, Inc', '-5.00'],
  ]);
});

test('signed mode', () => {
  const rows = parseRecords(
    [['Date', 'Desc', 'Amount'], ['2026-12-01', 'Shop', '-5.00'], ['2026-12-02', 'Pay', '+2000']],
    signed,
  );
  assert.deepEqual(rows, [
    { line: 2, date: '2026-12-01', description: 'Shop', amount: 5, type: 'expense' },
    { line: 3, date: '2026-12-02', description: 'Pay', amount: 2000, type: 'income' },
  ]);
});

test('signed mode with invertSign', () => {
  const [row] = parseRecords([['2026-12-01', 'Shop', '5.00']], { ...signed, hasHeader: false, invertSign: true });
  assert.equal(row.type, 'expense');
  assert.equal(row.amount, 5);
  assert.equal(row.line, 1);
});

test('debit/credit mode', () => {
  const rows = parseRecords(
    [
      ['2026-12-01', 'Shop', '12.50', ''],
      ['2026-12-02', 'Salary', '', '£1,000.00'],
      ['2026-12-03', 'Nothing', '', ''],
      ['2026-12-04', 'Zero', '0.00', ''],
    ],
    dc,
  );
  assert.deepEqual(rows[0], { line: 1, date: '2026-12-01', description: 'Shop', amount: 12.5, type: 'expense' });
  assert.deepEqual(rows[1], { line: 2, date: '2026-12-02', description: 'Salary', amount: 1000, type: 'income' });
  assert.equal(rows[2].status, 'error');
  assert.equal(rows[2].error, 'No amount');
  assert.equal(rows[3].status, 'error');
  assert.equal(rows[3].error, 'Zero amount');
});

test('decimal comma', () => {
  const [row] = parseRecords([['2026-12-01', 'Shop', '-1.234,56']], { ...signed, hasHeader: false, decimalComma: true });
  assert.equal(row.amount, 1234.56);
  assert.equal(row.type, 'expense');
});

test('bad rows become errors and the others still parse', () => {
  const rows = parseRecords(
    [
      ['31/02/2026', 'Bad date', '-1'],
      ['01/12/2026', 'Good', '-1'],
      ['02/12/2026', 'Bad amount', 'abc'],
      ['03/12/2026', '  ', '-1'],
      ['04/12/2026'],
    ],
    { ...signed, hasHeader: false, dateFormat: 'DD/MM/YYYY' },
  );
  assert.equal(rows[0].error, "Unrecognized date '31/02/2026' for format DD/MM/YYYY");
  assert.equal(rows[1].date, '2026-12-01');
  assert.equal(rows[1].status, undefined);
  assert.equal(rows[2].error, "Unrecognized amount 'abc'");
  assert.equal(rows[3].error, 'Missing description');
  assert.equal(rows[4].status, 'error');
  assert.deepEqual(rows.map((r) => r.line), [1, 2, 3, 4, 5]);
});

test('validateMapping checks columns and format', () => {
  assert.deepEqual(validateMapping(signed, 3), { ok: true });
  assert.equal(validateMapping({ ...signed, amountColumn: 3 }, 3).ok, false);
  assert.equal(validateMapping({ ...signed, dateFormat: 'X' }, 3).ok, false);
  assert.equal(validateMapping({ ...signed, amountMode: 'x' }, 3).ok, false);
  assert.equal(validateMapping({ ...dc, creditColumn: undefined }, 4).ok, false);
  assert.equal(validateMapping({ ...dc, debitColumn: 1.5 }, 4).ok, false);
  assert.equal(validateMapping(null, 4).ok, false);
});
