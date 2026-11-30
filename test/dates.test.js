import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDate, isValidIsoDate, isValidMonth, monthOf, DATE_FORMATS } from '../src/domain/dates.js';

test('DATE_FORMATS lists the four supported formats', () => {
  assert.deepEqual(DATE_FORMATS, ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'DD.MM.YYYY']);
});

test('parseDate handles each format', () => {
  assert.equal(parseDate('2026-12-01', 'YYYY-MM-DD'), '2026-12-01');
  assert.equal(parseDate('1/2/2026', 'DD/MM/YYYY'), '2026-02-01');
  assert.equal(parseDate('1/2/2026', 'MM/DD/YYYY'), '2026-01-02');
  assert.equal(parseDate('31.12.2026', 'DD.MM.YYYY'), '2026-12-31');
  assert.equal(parseDate(' 29/02/2028 ', 'DD/MM/YYYY'), '2028-02-29');
});

test('parseDate rejects impossible dates', () => {
  assert.equal(parseDate('31/02/2026', 'DD/MM/YYYY'), null);
  assert.equal(parseDate('29/02/2026', 'DD/MM/YYYY'), null);
  assert.equal(parseDate('2026-13-01', 'YYYY-MM-DD'), null);
  assert.equal(parseDate('2026-00-10', 'YYYY-MM-DD'), null);
});

test('parseDate ignores a trailing time', () => {
  assert.equal(parseDate('2026-01-31 10:22:33', 'YYYY-MM-DD'), '2026-01-31');
  assert.equal(parseDate('2026-01-31T10:22:33Z', 'YYYY-MM-DD'), '2026-01-31');
  assert.equal(parseDate('31/12/2026 10:22', 'DD/MM/YYYY'), '2026-12-31');
  assert.equal(parseDate('31/12/2026x', 'DD/MM/YYYY'), null);
});

test('parseDate rejects text in the wrong format', () => {
  assert.equal(parseDate('2026-12-01', 'DD/MM/YYYY'), null);
  assert.equal(parseDate('', 'YYYY-MM-DD'), null);
  assert.equal(parseDate(undefined, 'YYYY-MM-DD'), null);
  assert.equal(parseDate('2026-12-01', 'NOPE'), null);
});

test('isValidIsoDate, isValidMonth and monthOf', () => {
  assert.equal(isValidIsoDate('2026-02-28'), true);
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('2026-2-3'), false);
  assert.equal(isValidMonth('2026-12'), true);
  assert.equal(isValidMonth('2026-13'), false);
  assert.equal(isValidMonth(undefined), false);
  assert.equal(monthOf('2026-11-30'), '2026-11');
});
