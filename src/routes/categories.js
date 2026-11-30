import express from 'express';
import { randomUUID } from 'node:crypto';
import { httpError } from '../httpError.js';
import { validateCategoryInput } from '../domain/validate.js';
import { UNCATEGORIZED } from '../store/seeds.js';

export default function categoriesRouter(store) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    res.json(await store.read('categories'));
  });

  router.post('/', async (req, res) => {
    let created;
    await store.update('categories', (cats) => {
      const v = validateCategoryInput(req.body, cats);
      if (!v.ok) throw httpError(400, v.error);
      created = { id: randomUUID(), ...v.value };
      return [...cats, created];
    });
    res.status(201).json(created);
  });

  router.put('/:id', async (req, res) => {
    const { id } = req.params;
    let updated;
    await store.update('categories', (cats) => {
      const i = cats.findIndex((c) => c.id === id);
      if (i === -1) throw httpError(404, 'Category not found');
      if (id === UNCATEGORIZED) throw httpError(400, 'Uncategorized is built in and cannot be renamed');
      const v = validateCategoryInput({ name: req.body?.name, type: cats[i].type }, cats, { excludeId: id });
      if (!v.ok) throw httpError(400, v.error);
      updated = { ...cats[i], name: v.value.name };
      const next = [...cats];
      next[i] = updated;
      return next;
    });
    res.json(updated);
  });

  router.delete('/:id', async (req, res) => {
    const { id } = req.params;
    if (id === UNCATEGORIZED) throw httpError(400, 'Uncategorized is built in and cannot be deleted');
    let moved = 0;
    await store.update(['transactions', 'budgets', 'rules', 'categories'], (d) => {
      if (!d.categories.some((c) => c.id === id)) throw httpError(404, 'Category not found');
      const transactions = d.transactions.map((t) => {
        if (t.categoryId !== id) return t;
        moved++;
        return { ...t, categoryId: UNCATEGORIZED };
      });
      const { [id]: _removed, ...budgets } = d.budgets;
      return {
        transactions,
        budgets,
        rules: d.rules.filter((r) => r.categoryId !== id),
        categories: d.categories.filter((c) => c.id !== id),
      };
    });
    res.json({ movedTransactions: moved });
  });

  return router;
}
