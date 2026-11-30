import express from 'express';
import { randomUUID } from 'node:crypto';
import { httpError } from '../httpError.js';
import { readCsv, columnCountOf, validateMapping, parseRecords } from '../import/csvImport.js';
import { matchRule } from '../domain/rules.js';
import { markDuplicates } from '../domain/dedup.js';
import { UNCATEGORIZED } from '../store/seeds.js';

function loadRecords(csvText) {
  if (typeof csvText !== 'string' || csvText.trim() === '') throw httpError(400, 'The file is empty');
  let records;
  try {
    records = readCsv(csvText);
  } catch (err) {
    throw httpError(400, `Could not read the CSV file: ${err.message}`);
  }
  if (records.length === 0) throw httpError(400, 'The file has no rows');
  return records;
}

function parseWithMapping(csvText, mapping) {
  const records = loadRecords(csvText);
  const v = validateMapping(mapping, columnCountOf(records));
  if (!v.ok) throw httpError(400, v.error);
  return parseRecords(records, mapping);
}

function classify(rows, transactions, rules, categories) {
  return markDuplicates(rows, transactions).map((row) => {
    if (row.status === 'error') return row;
    return { ...row, categoryId: matchRule(row.description, rules, row.type, categories) ?? UNCATEGORIZED };
  });
}

function countStatuses(rows) {
  const counts = { new: 0, duplicate: 0, error: 0 };
  for (const r of rows) counts[r.status]++;
  return counts;
}

export default function importRouter(store) {
  const router = express.Router();

  router.post('/preview', async (req, res) => {
    const records = loadRecords(req.body?.csvText);
    res.json({ rows: records.slice(0, 10), columnCount: columnCountOf(records) });
  });

  router.post('/parse', async (req, res) => {
    const parsed = parseWithMapping(req.body?.csvText, req.body?.mapping);
    const rows = classify(parsed, await store.read('transactions'), await store.read('rules'), await store.read('categories'))
      .map(({ hash: _h, ...row }) => row);
    res.json({ rows, counts: countStatuses(rows) });
  });

  router.post('/commit', async (req, res) => {
    const { csvText, mapping } = req.body ?? {};
    const saveAs = typeof req.body?.saveMappingAs === 'string' ? req.body.saveMappingAs.trim() : '';
    const parsed = parseWithMapping(csvText, mapping);
    let counts;
    await store.update(['transactions', 'rules', 'categories', 'settings'], (d) => {
      const rows = classify(parsed, d.transactions, d.rules, d.categories);
      counts = countStatuses(rows);
      const now = new Date().toISOString();
      const added = rows
        .filter((r) => r.status === 'new')
        .map((r) => ({
          id: randomUUID(),
          date: r.date,
          description: r.description,
          amount: r.amount,
          type: r.type,
          categoryId: r.categoryId,
          source: 'import',
          importHash: r.hash,
          createdAt: now,
        }));
      const settings = saveAs
        ? { ...d.settings, importMappings: { ...d.settings.importMappings, [saveAs]: mapping } }
        : d.settings;
      return { transactions: [...d.transactions, ...added], rules: d.rules, categories: d.categories, settings };
    });
    res.json({ imported: counts.new, duplicates: counts.duplicate, errors: counts.error });
  });

  return router;
}
