import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { makeApp } from './helpers.js';
import { createApp } from '../src/app.js';

test('health identifies the app', async () => {
  const { app } = await makeApp();
  const r = await request(app).get('/api/health').expect(200);
  assert.deepEqual(r.body, { app: 'finance-dashboard' });
});

test('heartbeat calls beat', async () => {
  const { store } = await makeApp();
  let n = 0;
  const app = createApp({ store, autoExit: { beat: () => { n++; } } });
  await request(app).post('/api/heartbeat').expect(204);
  assert.equal(n, 1);
});

test('health check also counts as a beat, so a window opening right now gets time to load', async () => {
  const { store } = await makeApp();
  let n = 0;
  const app = createApp({ store, autoExit: { beat: () => { n++; } } });
  await request(app).get('/api/health').expect(200);
  assert.equal(n, 1);
});

test('heartbeat without auto-exit is harmless', async () => {
  const { app } = await makeApp();
  await request(app).post('/api/heartbeat').expect(204);
});
