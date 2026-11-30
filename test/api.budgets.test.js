import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { makeApp } from './helpers.js';

test('set and clear a budget', async () => {
  const { app } = await makeApp();
  const set = await request(app).put('/api/budgets/groceries').send({ limit: 600.004 }).expect(200);
  assert.deepEqual(set.body, { groceries: 600 });
  assert.deepEqual((await request(app).get('/api/budgets').expect(200)).body, { groceries: 600 });
  const cleared = await request(app).put('/api/budgets/groceries').send({ limit: null }).expect(200);
  assert.deepEqual(cleared.body, {});
});

test('budgets only for existing expense categories with positive limits', async () => {
  const { app } = await makeApp();
  await request(app).put('/api/budgets/salary').send({ limit: 100 }).expect(400);
  await request(app).put('/api/budgets/uncategorized').send({ limit: 100 }).expect(400);
  await request(app).put('/api/budgets/nope').send({ limit: 100 }).expect(400);
  await request(app).put('/api/budgets/groceries').send({ limit: -1 }).expect(400);
  await request(app).put('/api/budgets/groceries').send({ limit: '100' }).expect(400);
  await request(app).put('/api/budgets/groceries').send({}).expect(400);
});
