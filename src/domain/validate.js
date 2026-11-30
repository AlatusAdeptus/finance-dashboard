import { toCents, fromCents } from './money.js';
import { isValidIsoDate } from './dates.js';

const TYPES = ['income', 'expense'];
const fail = (error) => ({ ok: false, error });

export function validateTransaction(input, categories) {
  const { date, description, amount, type, categoryId } = input ?? {};
  if (!isValidIsoDate(date)) return fail('Date must be a real date in YYYY-MM-DD format');
  const desc = typeof description === 'string' ? description.trim() : '';
  if (!desc) return fail('Description is required');
  if (desc.length > 200) return fail('Description must be 200 characters or fewer');
  if (typeof amount !== 'number' || !Number.isFinite(amount) || toCents(amount) <= 0) {
    return fail('Amount must be a number greater than 0');
  }
  if (!TYPES.includes(type)) return fail("Type must be 'income' or 'expense'");
  const category = categories.find((c) => c.id === categoryId);
  if (!category) return fail('Unknown category');
  if (category.type !== 'any' && category.type !== type) {
    return fail(`Category '${category.name}' is for ${category.type}, but this transaction type is ${type}`);
  }
  return {
    ok: true,
    value: { date, description: desc, amount: fromCents(toCents(amount)), type, categoryId },
  };
}

export function validateCategoryInput(input, categories, { excludeId } = {}) {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  const type = input?.type;
  if (!name) return fail('Name is required');
  if (name.length > 50) return fail('Name must be 50 characters or fewer');
  if (!TYPES.includes(type)) return fail("Type must be 'income' or 'expense'");
  const lower = name.toLowerCase();
  if (categories.some((c) => c.id !== excludeId && c.name.toLowerCase() === lower)) {
    return fail(`A category named '${name}' already exists`);
  }
  return { ok: true, value: { name, type } };
}
