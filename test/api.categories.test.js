import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { makeApp, expense } from './helpers.js';

test('create, reject duplicate, rename', async () => {
  const { app } = await makeApp();
  const { body: pets } = await request(app).post('/api/categories').send({ name: 'Pets', type: 'expense' }).expect(201);
  assert.equal(pets.name, 'Pets');
  assert.ok(pets.id);
  await request(app).post('/api/categories').send({ name: 'pets', type: 'expense' }).expect(400);
  const { body: renamed } = await request(app).put(`/api/categories/${pets.id}`).send({ name: 'Pet care' }).expect(200);
  assert.equal(renamed.name, 'Pet care');
  assert.equal(renamed.type, 'expense');
  const { body: all } = await request(app).get('/api/categories').expect(200);
  assert.ok(all.some((c) => c.name === 'Pet care'));
});

test('uncategorized cannot be renamed or deleted', async () => {
  const { app } = await makeApp();
  await request(app).put('/api/categories/uncategorized').send({ name: 'Misc' }).expect(400);
  await request(app).delete('/api/categories/uncategorized').expect(400);
});

test('unknown category gives 404', async () => {
  const { app } = await makeApp();
  await request(app).put('/api/categories/nope').send({ name: 'X' }).expect(404);
  await request(app).delete('/api/categories/nope').expect(404);
});

test('delete moves transactions and cleans budgets and rules', async () => {
  const { app, store } = await makeApp();
  const { body: tx } = await request(app).post('/api/transactions').send(expense()).expect(201);
  await store.update(['budgets', 'rules'], () => ({
    budgets: { groceries: 600, rent: 900 },
    rules: [{ id: 'r1', contains: 'tesco', categoryId: 'groceries' }, { id: 'r2', contains: 'landlord', categoryId: 'rent' }],
  }));
  const r = await request(app).delete('/api/categories/groceries').expect(200);
  assert.deepEqual(r.body, { movedTransactions: 1 });
  const txs = await store.read('transactions');
  assert.equal(txs.find((t) => t.id === tx.id).categoryId, 'uncategorized');
  assert.deepEqual(await store.read('budgets'), { rent: 900 });
  assert.deepEqual((await store.read('rules')).map((x) => x.id), ['r2']);
  assert.ok(!(await store.read('categories')).some((c) => c.id === 'groceries'));
});
