import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { makeApp, expense } from './helpers.js';

test('dashboard summarizes the month with the currency symbol', async () => {
  const { app } = await makeApp();
  await request(app).post('/api/transactions').send(expense({ amount: 420 })).expect(201);
  await request(app).post('/api/transactions').send(expense({ amount: 3000, type: 'income', categoryId: 'salary', description: 'Pay' })).expect(201);
  await request(app).put('/api/budgets/groceries').send({ limit: 600 }).expect(200);
  await request(app).put('/api/settings').send({ currencySymbol: '£' }).expect(200);
  const { body } = await request(app).get('/api/dashboard?month=2026-12').expect(200);
  assert.equal(body.totalIn, 3000);
  assert.equal(body.totalOut, 420);
  assert.equal(body.net, 2580);
  assert.equal(body.currencySymbol, '£');
  assert.deepEqual(body.budgets, [{ categoryId: 'groceries', name: 'Groceries', limit: 600, spent: 420, over: false }]);
  assert.equal(body.recent.length, 2);
});

test('dashboard rejects a bad month', async () => {
  const { app } = await makeApp();
  await request(app).get('/api/dashboard?month=bad').expect(400);
});
