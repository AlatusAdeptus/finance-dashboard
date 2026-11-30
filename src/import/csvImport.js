import { parse } from 'csv-parse/sync';
import { parseAmount, AmountParseError, fromCents } from '../domain/money.js';
import { parseDate, DATE_FORMATS } from '../domain/dates.js';

export function readCsv(text) {
  return parse(text, { bom: true, relax_column_count: true, skip_empty_lines: true, trim: true });
}

export function columnCountOf(records) {
  return records.reduce((max, r) => Math.max(max, r.length), 0);
}

const isColumn = (v, count) => Number.isInteger(v) && v >= 0 && v < count;

export function validateMapping(m, columnCount) {
  const bad = (error) => ({ ok: false, error });
  if (!m || typeof m !== 'object') return bad('Mapping is required');
  if (!DATE_FORMATS.includes(m.dateFormat)) return bad('Choose a date format');
  if (!isColumn(m.dateColumn, columnCount)) return bad('Choose the date column');
  if (!isColumn(m.descriptionColumn, columnCount)) return bad('Choose the description column');
  if (m.amountMode === 'signed') {
    if (!isColumn(m.amountColumn, columnCount)) return bad('Choose the amount column');
  } else if (m.amountMode === 'debitCredit') {
    if (!isColumn(m.debitColumn, columnCount)) return bad('Choose the debit column');
    if (!isColumn(m.creditColumn, columnCount)) return bad('Choose the credit column');
  } else {
    return bad('Choose how amounts are shown');
  }
  return { ok: true };
}

function netCents(record, m) {
  const opts = { decimalComma: Boolean(m.decimalComma) };
  if (m.amountMode === 'signed') {
    const cents = parseAmount(record[m.amountColumn], opts);
    if (cents === null) return { error: 'No amount' };
    return { cents: m.invertSign ? -cents : cents };
  }
  const debit = parseAmount(record[m.debitColumn], opts);
  const credit = parseAmount(record[m.creditColumn], opts);
  if (debit === null && credit === null) return { error: 'No amount' };
  return { cents: (credit ?? 0) - Math.abs(debit ?? 0) };
}

export function parseRecords(records, mapping) {
  const start = mapping.hasHeader ? 1 : 0;
  const rows = [];
  for (let i = start; i < records.length; i++) {
    const record = records[i];
    const line = i + 1;
    const rawDescription = (record[mapping.descriptionColumn] ?? '').trim();
    const error = (message) => ({ line, description: rawDescription, status: 'error', error: message });

    const rawDate = record[mapping.dateColumn] ?? '';
    const date = parseDate(rawDate, mapping.dateFormat);
    if (!date) { rows.push(error(`Unrecognized date '${rawDate}' for format ${mapping.dateFormat}`)); continue; }
    if (!rawDescription) { rows.push(error('Missing description')); continue; }

    let net;
    try {
      net = netCents(record, mapping);
    } catch (err) {
      if (!(err instanceof AmountParseError)) throw err;
      rows.push(error(err.message));
      continue;
    }
    if (net.error) { rows.push(error(net.error)); continue; }
    if (net.cents === 0) { rows.push(error('Zero amount')); continue; }

    rows.push({
      line,
      date,
      description: rawDescription,
      amount: fromCents(Math.abs(net.cents)),
      type: net.cents > 0 ? 'income' : 'expense',
    });
  }
  return rows;
}
