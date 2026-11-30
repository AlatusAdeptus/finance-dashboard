import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { makeApp } from './helpers.js';

test('currency symbol persists and is validated', async () => {
  const { app } = await makeApp();
  const r = await request(app).put('/api/settings').send({ currencySymbol: ' £ ', importMappings: { x: 1 } }).expect(200);
  assert.deepEqual(r.body, { currencySymbol: '£', importMappings: {} });
  assert.equal((await request(app).get('/api/settings').expect(200)).body.currencySymbol, '£');
  await request(app).put('/api/settings').send({ currencySymbol: '' }).expect(400);
  await request(app).put('/api/settings').send({ currencySymbol: 'TOOLONG' }).expect(400);
});

test('delete saved import mapping', async () => {
  const { app, store } = await makeApp();
  await store.update('settings', (s) => ({ ...s, importMappings: { 'My bank': { hasHeader: true } } }));
  await request(app).delete('/api/settings/mappings/My%20bank').expect(204);
  assert.deepEqual((await store.read('settings')).importMappings, {});
  await request(app).delete('/api/settings/mappings/nope').expect(404);
});
