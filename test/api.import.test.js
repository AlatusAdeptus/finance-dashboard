import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { makeApp } from './helpers.js';

const mapping = { hasHeader: true, dateColumn: 0, dateFormat: 'YYYY-MM-DD', descriptionColumn: 1, amountMode: 'signed', amountColumn: 2, decimalComma: false };
const csv = [
  'Date,Description,Amount',
  '2026-12-01,TESCO STORES,-20.00',
  '2026-12-02,SHELL,-40.00',
  '2026-12-03,ACME PAYROLL,2500.00',
  '2026-12-04,BROKEN,abc',
].join('\n');

test('preview returns at most 10 rows and the column count', async () => {
  const { app } = await makeApp();
  const lines = ['a,b,c'];
  for (let i = 0; i < 15; i++) lines.push(`${i},x,y,z`);
  const r = await request(app).post('/api/import/preview').send({ csvText: lines.join('\n') }).expect(200);
  assert.equal(r.body.rows.length, 10);
  assert.equal(r.body.columnCount, 4);
  await request(app).post('/api/import/preview').send({ csvText: '' }).expect(400);
  await request(app).post('/api/import/preview').send({ csvText: 'a,"b\n' }).expect(400);
});

test('parse applies rules and defaults to uncategorized', async () => {
  const { app } = await makeApp();
  await request(app).post('/api/rules').send({ contains: 'tesco', categoryId: 'groceries' }).expect(201);
  const r = await request(app).post('/api/import/parse').send({ csvText: csv, mapping }).expect(200);
  assert.deepEqual(r.body.rows.map((x) => [x.status, x.categoryId]), [
    ['new', 'groceries'], ['new', 'uncategorized'], ['new', 'uncategorized'], ['error', undefined],
  ]);
  assert.deepEqual(r.body.counts, { new: 3, duplicate: 0, error: 1 });
});

test('import never puts an expense into an income category', async () => {
  const { app, store } = await makeApp();
  await request(app).post('/api/rules').send({ contains: 'paypal', categoryId: 'salary' }).expect(201);
  const text = 'Date,Description,Amount\n2026-12-01,PAYPAL *SHOP,-20.00\n2026-12-02,PAYPAL TRANSFER IN,50.00';
  await request(app).post('/api/import/commit').send({ csvText: text, mapping }).expect(200);
  const txs = await store.read('transactions');
  assert.equal(txs.find((t) => t.type === 'expense').categoryId, 'uncategorized');
  assert.equal(txs.find((t) => t.type === 'income').categoryId, 'salary');
});

test('commit then recommit imports nothing new', async () => {
  const { app, store } = await makeApp();
  const first = await request(app).post('/api/import/commit').send({ csvText: csv, mapping }).expect(200);
  assert.deepEqual(first.body, { imported: 3, duplicates: 0, errors: 1 });
  const again = await request(app).post('/api/import/commit').send({ csvText: csv, mapping }).expect(200);
  assert.deepEqual(again.body, { imported: 0, duplicates: 3, errors: 1 });
  const txs = await store.read('transactions');
  assert.equal(txs.length, 3);
  assert.ok(txs.every((t) => t.source === 'import' && t.importHash && t.createdAt && t.id));
  assert.equal(txs.find((t) => t.description === 'ACME PAYROLL').type, 'income');
});

test('overlapping export keeps the second identical purchase', async () => {
  const { app, store } = await makeApp();
  const one = 'Date,Description,Amount\n2026-12-01,COFFEE,-3.10';
  const two = 'Date,Description,Amount\n2026-12-01,COFFEE,-3.10\n2026-12-01,COFFEE,-3.10\n2026-12-02,LUNCH,-9.00';
  await request(app).post('/api/import/commit').send({ csvText: one, mapping }).expect(200);
  const r = await request(app).post('/api/import/commit').send({ csvText: two, mapping }).expect(200);
  assert.equal(r.body.imported, 2);
  const coffees = (await store.read('transactions')).filter((t) => t.description === 'COFFEE');
  assert.equal(coffees.length, 2);
});

test('saveMappingAs stores the mapping', async () => {
  const { app, store } = await makeApp();
  await request(app).post('/api/import/commit').send({ csvText: csv, mapping, saveMappingAs: ' My bank ' }).expect(200);
  assert.deepEqual((await store.read('settings')).importMappings, { 'My bank': mapping });
});

test('invalid mapping gives 400', async () => {
  const { app } = await makeApp();
  await request(app).post('/api/import/parse').send({ csvText: csv, mapping: { ...mapping, amountColumn: 9 } }).expect(400);
  await request(app).post('/api/import/commit').send({ csvText: csv, mapping: { ...mapping, amountColumn: 9 } }).expect(400);
});
