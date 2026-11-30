import { createHash } from 'node:crypto';
import { toCents } from './money.js';
import { normalizeDescription } from './rules.js';

export function importHash({ date, amount, type, description }) {
  const key = `${date}|${toCents(amount)}|${type}|${normalizeDescription(description)}`;
  return createHash('sha256').update(key).digest('hex');
}

/**
 * Count-based duplicate marking: for each hash, the first S copies in the file
 * (S = copies already saved) are duplicates; the rest are new.
 */
export function markDuplicates(rows, existingTransactions) {
  const saved = new Map();
  for (const tx of existingTransactions) {
    const h = tx.importHash ?? importHash(tx);
    saved.set(h, (saved.get(h) ?? 0) + 1);
  }
  const seen = new Map();
  return rows.map((row) => {
    if (row.status === 'error') return row;
    const hash = importHash(row);
    const k = (seen.get(hash) ?? 0) + 1;
    seen.set(hash, k);
    return { ...row, hash, status: k <= (saved.get(hash) ?? 0) ? 'duplicate' : 'new' };
  });
}
