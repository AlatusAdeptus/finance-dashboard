import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { makeApp, expense } from './helpers.js';

test('create then list for the month', async () => {
  const { app } = await makeApp();
  const created = await request(app).post('/api/transactions').send(expense()).expect(201);
  assert.equal(created.body.source, 'manual');
  assert.ok(created.body.id);
  assert.ok(created.body.createdAt);
  const list = await request(app).get('/api/transactions?month=2026-12').expect(200);
  assert.deepEqual(list.body.map((t) => t.id), [created.body.id]);
  const other = await request(app).get('/api/transactions?month=2026-11').expect(200);
  assert.deepEqual(other.body, []);
});

test('missing or invalid month gives 400', async () => {
  const { app } = await makeApp();
  await request(app).get('/api/transactions?month=2026-13').expect(400);
  const r = await request(app).get('/api/transactions').expect(400);
  assert.ok(r.body.error);
});

test('search and category filters', async () => {
  const { app } = await makeApp();
  await request(app).post('/api/transactions').send(expense()).expect(201);
  await request(app).post('/api/transactions').send(expense({ description: 'Shell', categoryId: 'transport' })).expect(201);
  const q = await request(app).get('/api/transactions?month=2026-12&q=tesc').expect(200);
  assert.deepEqual(q.body.map((t) => t.description), ['TESCO STORES']);
  const c = await request(app).get('/api/transactions?month=2026-12&categoryId=transport').expect(200);
  assert.deepEqual(c.body.map((t) => t.description), ['Shell']);
});

test('PUT keeps createdAt and source; DELETE removes', async () => {
  const { app } = await makeApp();
  const { body: tx } = await request(app).post('/api/transactions').send(expense()).expect(201);
  const { body: upd } = await request(app)
    .put(`/api/transactions/${tx.id}`)
    .send(expense({ amount: 50, categoryId: 'eating-out' }))
    .expect(200);
  assert.equal(upd.amount, 50);
  assert.equal(upd.categoryId, 'eating-out');
  assert.equal(upd.createdAt, tx.createdAt);
  assert.equal(upd.source, 'manual');
  assert.equal(upd.id, tx.id);
  await request(app).delete(`/api/transactions/${tx.id}`).expect(204);
  const list = await request(app).get('/api/transactions?month=2026-12').expect(200);
  assert.deepEqual(list.body, []);
});

test('invalid transaction gives 400 with error', async () => {
  const { app } = await makeApp();
  const r = await request(app).post('/api/transactions').send(expense({ type: 'income' })).expect(400);
  assert.match(r.body.error, /type/i);
});

test('unknown id gives 404', async () => {
  const { app } = await makeApp();
  await request(app).put('/api/transactions/nope').send(expense()).expect(404);
  await request(app).delete('/api/transactions/nope').expect(404);
});

test('broken data file returns 500 naming it', async () => {
  const { app, dataDir } = await makeApp();
  const file = path.join(dataDir, 'transactions.json');
  await fs.writeFile(file, '{oops');
  const r = await request(app).get('/api/transactions?month=2026-12').expect(500);
  assert.match(r.body.error, /transactions\.json/);
  await request(app).post('/api/transactions').send(expense()).expect(500);
  assert.equal(await fs.readFile(file, 'utf8'), '{oops');
});

test('requests with a foreign Host header are refused', async () => {
  const { app } = await makeApp();
  await request(app).get('/api/transactions?month=2026-12').set('Host', 'evil.example:3000').expect(403);
  await request(app).get('/').set('Host', 'evil.example').expect(403);
  await request(app).get('/api/transactions?month=2026-12').set('Host', 'localhost:3000').expect(200);
  await request(app).get('/api/transactions?month=2026-12').set('Host', '127.0.0.1:3000').expect(200);
  await request(app).get('/api/transactions?month=2026-12').set('Host', '[::1]:3000').expect(200);
});

test('unknown API route gives JSON 404', async () => {
  const { app } = await makeApp();
  const r = await request(app).get('/api/nope').expect(404);
  assert.ok(r.body.error);
});
