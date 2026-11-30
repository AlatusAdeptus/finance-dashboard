export const SEED_CATEGORIES = [
  { id: 'salary', name: 'Salary', type: 'income' },
  { id: 'other-income', name: 'Other Income', type: 'income' },
  { id: 'rent', name: 'Rent', type: 'expense' },
  { id: 'groceries', name: 'Groceries', type: 'expense' },
  { id: 'transport', name: 'Transport', type: 'expense' },
  { id: 'utilities', name: 'Utilities', type: 'expense' },
  { id: 'eating-out', name: 'Eating Out', type: 'expense' },
  { id: 'subscriptions', name: 'Subscriptions', type: 'expense' },
  { id: 'other', name: 'Other', type: 'expense' },
  { id: 'uncategorized', name: 'Uncategorized', type: 'any' },
];

export const UNCATEGORIZED = 'uncategorized';

export const DEFAULTS = {
  transactions: [],
  categories: SEED_CATEGORIES,
  budgets: {},
  rules: [],
  settings: { currencySymbol: '$', importMappings: {} },
};
