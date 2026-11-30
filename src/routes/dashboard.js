import express from 'express';
import { httpError } from '../httpError.js';
import { isValidMonth } from '../domain/dates.js';
import { monthSummary } from '../domain/summary.js';

export default function dashboardRouter(store) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const { month } = req.query;
    if (!isValidMonth(month)) throw httpError(400, 'month must be YYYY-MM');
    const [transactions, categories, budgets, settings] = await Promise.all([
      store.read('transactions'),
      store.read('categories'),
      store.read('budgets'),
      store.read('settings'),
    ]);
    res.json({ ...monthSummary({ transactions, categories, budgets, month }), currencySymbol: settings.currencySymbol });
  });

  return router;
}
