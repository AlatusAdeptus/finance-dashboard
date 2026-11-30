import express from 'express';
import { httpError } from '../httpError.js';
import { toCents, fromCents } from '../domain/money.js';

export default function budgetsRouter(store) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    res.json(await store.read('budgets'));
  });

  router.put('/:categoryId', async (req, res) => {
    const { categoryId } = req.params;
    const category = (await store.read('categories')).find((c) => c.id === categoryId);
    if (!category || category.type !== 'expense') throw httpError(400, 'Budgets can only be set on expense categories');
    const limit = req.body?.limit;
    if (limit !== null && (typeof limit !== 'number' || !Number.isFinite(limit) || toCents(limit) <= 0)) {
      throw httpError(400, 'limit must be a number greater than 0, or null to clear');
    }
    const budgets = await store.update('budgets', (b) => {
      const { [categoryId]: _old, ...rest } = b;
      return limit === null ? rest : { ...rest, [categoryId]: fromCents(toCents(limit)) };
    });
    res.json(budgets);
  });

  return router;
}
