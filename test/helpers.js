import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStore, ensureDataFiles } from '../src/store/jsonStore.js';
import { createApp } from '../src/app.js';

export async function makeApp() {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fin-api-'));
  await ensureDataFiles(dataDir);
  const store = createStore(dataDir);
  const app = createApp({ store });
  return { app, store, dataDir };
}

export const expense = (over = {}) => ({
  date: '2026-12-05', description: 'TESCO STORES', amount: 42.1, type: 'expense', categoryId: 'groceries', ...over,
});
