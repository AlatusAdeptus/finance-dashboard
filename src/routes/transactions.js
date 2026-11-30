import express from 'express';
import { randomUUID } from 'node:crypto';
import { httpError } from '../httpError.js';
import { validateTransaction } from '../domain/validate.js';
import { isValidMonth, monthOf } from '../domain/dates.js';
import { normalizeDescription } from '../domain/rules.js';
import { sortNewestFirst } from '../domain/summary.js';

export default function transactionsRouter(store) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const { month, categoryId, q } = req.query;
    if (!isValidMonth(month)) throw httpError(400, 'month must be YYYY-MM');
    const needle = typeof q === 'string' ? normalizeDescription(q) : '';
    const txs = (await store.read('transactions'))
      .filter((t) => monthOf(t.date) === month)
      .filter((t) => !categoryId || t.categoryId === categoryId)
      .filter((t) => !needle || normalizeDescription(t.description).includes(needle))
      .sort(sortNewestFirst);
    res.json(txs);
  });

  router.post('/', async (req, res) => {
    const categories = await store.read('categories');
    const v = validateTransaction(req.body, categories);
    if (!v.ok) throw httpError(400, v.error);
    const tx = { id: randomUUID(), ...v.value, source: 'manual', createdAt: new Date().toISOString() };
    await store.update('transactions', (txs) => [...txs, tx]);
    res.status(201).json(tx);
  });

  router.put('/:id', async (req, res) => {
    const categories = await store.read('categories');
    const v = validateTransaction(req.body, categories);
    let updated;
    await store.update('transactions', (txs) => {
      const i = txs.findIndex((t) => t.id === req.params.id);
      if (i === -1) throw httpError(404, 'Transaction not found');
      if (!v.ok) throw httpError(400, v.error);
      updated = { ...txs[i], ...v.value };
      const next = [...txs];
      next[i] = updated;
      return next;
    });
    res.json(updated);
  });

  router.delete('/:id', async (req, res) => {
    await store.update('transactions', (txs) => {
      if (!txs.some((t) => t.id === req.params.id)) throw httpError(404, 'Transaction not found');
      return txs.filter((t) => t.id !== req.params.id);
    });
    res.status(204).end();
  });

  return router;
}
