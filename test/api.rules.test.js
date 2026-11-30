import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { makeApp, expense } from './helpers.js';

async function seedNetflix(app) {
  for (let i = 0; i < 3; i++) {
    await request(app).post('/api/transactions')
      .send(expense({ description: 'NETFLIX.COM', amount: 9.99, categoryId: 'uncategorized' })).expect(201);
  }
  await request(app).post('/api/transactions')
    .send(expense({ description: 'Netflix', amount: 9.99, categoryId: 'eating-out' })).expect(201);
}

test('creating a rule previews uncategorized matches without changing them', async () => {
  const { app, store } = await makeApp();
  await seedNetflix(app);
  const before = await store.read('transactions');
  const r = await request(app).post('/api/rules').send({ contains: ' netflix ', categoryId: 'subscriptions' }).expect(201);
  assert.equal(r.body.rule.contains, 'netflix');
  assert.equal(r.body.matches.length, 3);
  assert.deepEqual(await store.read('transactions'), before);
  const m = await request(app).get(`/api/rules/${r.body.rule.id}/matches`).expect(200);
  assert.equal(m.body.matches.length, 3);
});

test('apply moves only uncategorized matches', async () => {
  const { app, store } = await makeApp();
  await seedNetflix(app);
  const { body } = await request(app).post('/api/rules').send({ contains: 'netflix', categoryId: 'subscriptions' }).expect(201);
  const a = await request(app).post(`/api/rules/${body.rule.id}/apply`).expect(200);
  assert.deepEqual(a.body, { moved: 3 });
  const txs = await store.read('transactions');
  assert.equal(txs.filter((t) => t.categoryId === 'subscriptions').length, 3);
  assert.equal(txs.filter((t) => t.categoryId === 'eating-out').length, 1);
});

test('rule validation', async () => {
  const { app } = await makeApp();
  await request(app).post('/api/rules').send({ contains: '  ', categoryId: 'subscriptions' }).expect(400);
  await request(app).post('/api/rules').send({ contains: 'x', categoryId: 'uncategorized' }).expect(400);
  await request(app).post('/api/rules').send({ contains: 'x', categoryId: 'nope' }).expect(400);
});

test('list, edit and delete rules', async () => {
  const { app } = await makeApp();
  const { body } = await request(app).post('/api/rules').send({ contains: 'tesco', categoryId: 'groceries' }).expect(201);
  const id = body.rule.id;
  const upd = await request(app).put(`/api/rules/${id}`).send({ contains: 'tesco stores', categoryId: 'other' }).expect(200);
  assert.deepEqual(upd.body, { id, contains: 'tesco stores', categoryId: 'other' });
  assert.equal((await request(app).get('/api/rules').expect(200)).body.length, 1);
  await request(app).delete(`/api/rules/${id}`).expect(204);
  assert.deepEqual((await request(app).get('/api/rules').expect(200)).body, []);
  await request(app).delete(`/api/rules/${id}`).expect(404);
  await request(app).put('/api/rules/nope').send({ contains: 'a', categoryId: 'other' }).expect(404);
  await request(app).get('/api/rules/nope/matches').expect(404);
  await request(app).post('/api/rules/nope/apply').expect(404);
});
