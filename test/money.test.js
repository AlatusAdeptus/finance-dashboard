import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, AmountParseError, toCents, fromCents } from '../src/domain/money.js';

test('parseAmount handles signed plain numbers', () => {
  assert.equal(parseAmount('-45.20'), -4520);
  assert.equal(parseAmount(' -45.20 '), -4520);
  assert.equal(parseAmount('100'), 10000);
  assert.equal(parseAmount('+2000'), 200000);
});

test('parseAmount strips currency symbols and thousands separators', () => {
  assert.equal(parseAmount('£1,234.56'), 123456);
  assert.equal(parseAmount('$ 12'), 1200);
  assert.equal(parseAmount('EUR 3.5'), 350);
});

test('parseAmount reads CR/DR suffixes and a trailing minus', () => {
  assert.equal(parseAmount('12.50 DR'), -1250);
  assert.equal(parseAmount('12.50 CR'), 1250);
  assert.equal(parseAmount('12.50dr'), -1250);
  assert.equal(parseAmount('45.20-'), -4520);
});

test('parseAmount rejects stray letters instead of dropping them', () => {
  assert.throws(() => parseAmount('1e3'), AmountParseError);
  assert.throws(() => parseAmount('12 apples'), AmountParseError);
  assert.throws(() => parseAmount('DR'), AmountParseError);
});

test('parseAmount treats parentheses as negative', () => {
  assert.equal(parseAmount('(12.00)'), -1200);
});

test('parseAmount supports decimal comma', () => {
  assert.equal(parseAmount('1.234,56', { decimalComma: true }), 123456);
  assert.equal(parseAmount('-3,5', { decimalComma: true }), -350);
});

test('parseAmount returns null for blank cells', () => {
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('   '), null);
  assert.equal(parseAmount(undefined), null);
});

test('parseAmount rejects garbage and too many decimals', () => {
  assert.throws(() => parseAmount('abc'), AmountParseError);
  assert.throws(() => parseAmount('1.234'), AmountParseError);
  assert.throws(() => parseAmount('1-2'), AmountParseError);
  assert.throws(() => parseAmount('1.2.3'), AmountParseError);
});

test('cents helpers avoid float drift', () => {
  assert.equal(toCents(0.1) + toCents(0.2), 30);
  assert.equal(fromCents(toCents(0.1) + toCents(0.2)), 0.3);
  assert.equal(toCents(10.005), 1001);
});
