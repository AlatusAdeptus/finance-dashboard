import { toCents, fromCents } from './money.js';
import { monthOf } from './dates.js';
import { UNCATEGORIZED } from '../store/seeds.js';

export function sortNewestFirst(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  return String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));
}

export function monthSummary({ transactions, categories, budgets, month }) {
  const inMonth = transactions.filter((t) => monthOf(t.date) === month);
  const catById = new Map(categories.map((c) => [c.id, c]));

  let inCents = 0;
  let outCents = 0;
  const spentCents = new Map();
  for (const t of inMonth) {
    const c = toCents(t.amount);
    if (t.type === 'income') {
      inCents += c;
    } else {
      outCents += c;
      spentCents.set(t.categoryId, (spentCents.get(t.categoryId) ?? 0) + c);
    }
  }

  const byCategory = [...spentCents.entries()]
    .filter(([, cents]) => cents > 0)
    .map(([categoryId, cents]) => ({
      categoryId,
      name: catById.get(categoryId)?.name ?? catById.get(UNCATEGORIZED)?.name ?? 'Uncategorized',
      spent: fromCents(cents),
    }))
    .sort((a, b) => b.spent - a.spent);

  const budgetRows = Object.entries(budgets)
    .filter(([categoryId]) => catById.has(categoryId))
    .map(([categoryId, limit]) => {
      const spent = spentCents.get(categoryId) ?? 0;
      return {
        categoryId,
        name: catById.get(categoryId).name,
        limit,
        spent: fromCents(spent),
        over: spent > toCents(limit),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    month,
    totalIn: fromCents(inCents),
    totalOut: fromCents(outCents),
    net: fromCents(inCents - outCents),
    byCategory,
    budgets: budgetRows,
    uncategorizedCount: inMonth.filter((t) => t.categoryId === UNCATEGORIZED).length,
    recent: [...inMonth].sort(sortNewestFirst).slice(0, 10),
  };
}
