import express from 'express';
import { randomUUID } from 'node:crypto';
import { httpError } from '../httpError.js';
import { findRuleMatches } from '../domain/rules.js';
import { UNCATEGORIZED } from '../store/seeds.js';

function validateRuleInput(body, categories) {
  const contains = typeof body?.contains === 'string' ? body.contains.trim() : '';
  if (!contains) throw httpError(400, 'Rule text is required');
  if (contains.length > 100) throw httpError(400, 'Rule text must be 100 characters or fewer');
  const categoryId = body?.categoryId;
  if (categoryId === UNCATEGORIZED || !categories.some((c) => c.id === categoryId)) {
    throw httpError(400, 'Choose a category for the rule');
  }
  return { contains, categoryId };
}

export default function rulesRouter(store) {
  const router = express.Router();

  async function findRule(id) {
    const rule = (await store.read('rules')).find((r) => r.id === id);
    if (!rule) throw httpError(404, 'Rule not found');
    return rule;
  }

  router.get('/', async (req, res) => {
    res.json(await store.read('rules'));
  });

  router.post('/', async (req, res) => {
    const categories = await store.read('categories');
    const rule = { id: randomUUID(), ...validateRuleInput(req.body, categories) };
    await store.update('rules', (rules) => [...rules, rule]);
    const matches = findRuleMatches(rule, await store.read('transactions'), categories);
    res.status(201).json({ rule, matches });
  });

  router.put('/:id', async (req, res) => {
    const input = validateRuleInput(req.body, await store.read('categories'));
    let updated;
    await store.update('rules', (rules) => {
      const i = rules.findIndex((r) => r.id === req.params.id);
      if (i === -1) throw httpError(404, 'Rule not found');
      updated = { ...rules[i], ...input };
      const next = [...rules];
      next[i] = updated;
      return next;
    });
    res.json(updated);
  });

  router.delete('/:id', async (req, res) => {
    await store.update('rules', (rules) => {
      if (!rules.some((r) => r.id === req.params.id)) throw httpError(404, 'Rule not found');
      return rules.filter((r) => r.id !== req.params.id);
    });
    res.status(204).end();
  });

  router.get('/:id/matches', async (req, res) => {
    const rule = await findRule(req.params.id);
    const matches = findRuleMatches(rule, await store.read('transactions'), await store.read('categories'));
    res.json({ matches });
  });

  router.post('/:id/apply', async (req, res) => {
    let moved = 0;
    await store.update(['rules', 'categories', 'transactions'], (d) => {
      const rule = d.rules.find((r) => r.id === req.params.id);
      if (!rule) throw httpError(404, 'Rule not found');
      const ids = new Set(findRuleMatches(rule, d.transactions, d.categories).map((t) => t.id));
      moved = ids.size;
      return {
        rules: d.rules,
        categories: d.categories,
        transactions: d.transactions.map((t) => (ids.has(t.id) ? { ...t, categoryId: rule.categoryId } : t)),
      };
    });
    res.json({ moved });
  });

  return router;
}
