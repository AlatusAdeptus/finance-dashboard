import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStore, ensureDataFiles, DataFileError } from '../src/store/jsonStore.js';
import { SEED_CATEGORIES } from '../src/store/seeds.js';

async function tempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'fin-'));
}

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

test('ensureDataFiles creates all five files with defaults', async () => {
  const dir = await tempDir();
  await ensureDataFiles(dir);
  const store = createStore(dir);
  assert.deepEqual(await store.read('categories'), SEED_CATEGORIES);
  assert.deepEqual(await store.read('settings'), { currencySymbol: '$', importMappings: {} });
  assert.deepEqual(await store.read('transactions'), []);
  assert.deepEqual(await store.read('budgets'), {});
  assert.deepEqual(await store.read('rules'), []);
});

test('ensureDataFiles leaves existing files alone', async () => {
  const dir = await tempDir();
  await fs.writeFile(path.join(dir, 'budgets.json'), '{"rent":900}');
  await ensureDataFiles(dir);
  assert.deepEqual(await createStore(dir).read('budgets'), { rent: 900 });
});

test('update writes atomically and leaves no tmp file', async () => {
  const dir = await tempDir();
  await ensureDataFiles(dir);
  const store = createStore(dir);
  await store.update('rules', (r) => [...r, { id: 'a' }]);
  assert.equal((await store.read('rules')).length, 1);
  assert.equal(await exists(path.join(dir, 'rules.json.tmp')), false);
  assert.equal(await exists(path.join(dir, 'budgets.json.tmp')), false);
});

test('concurrent updates do not lose writes', async () => {
  const dir = await tempDir();
  await ensureDataFiles(dir);
  const store = createStore(dir);
  await Promise.all(
    Array.from({ length: 20 }, (_, i) => store.update('transactions', (t) => [...t, { id: i }])),
  );
  assert.equal((await store.read('transactions')).length, 20);
});

test('read throws DataFileError naming the file', async () => {
  const dir = await tempDir();
  await ensureDataFiles(dir);
  await fs.writeFile(path.join(dir, 'transactions.json'), '{oops');
  await assert.rejects(createStore(dir).read('transactions'), (err) => {
    assert.ok(err instanceof DataFileError);
    assert.equal(err.file, 'transactions.json');
    assert.match(err.message, /transactions\.json is not valid JSON/);
    return true;
  });
});

test('update never writes a broken file', async () => {
  const dir = await tempDir();
  await ensureDataFiles(dir);
  const file = path.join(dir, 'transactions.json');
  await fs.writeFile(file, '{oops');
  await assert.rejects(createStore(dir).update('transactions', () => []), DataFileError);
  assert.equal(await fs.readFile(file, 'utf8'), '{oops');
});

test('multi-file update writes every named file', async () => {
  const dir = await tempDir();
  await ensureDataFiles(dir);
  const store = createStore(dir);
  await store.update(['budgets', 'rules'], () => ({ budgets: { x: 1 }, rules: [{ id: 'r' }] }));
  assert.deepEqual(await store.read('budgets'), { x: 1 });
  assert.deepEqual(await store.read('rules'), [{ id: 'r' }]);
});

test('read accepts a file saved with a UTF-8 BOM', async () => {
  const dir = await tempDir();
  await ensureDataFiles(dir);
  await fs.writeFile(path.join(dir, 'rules.json'), '﻿[{"id":"r"}]');
  assert.deepEqual(await createStore(dir).read('rules'), [{ id: 'r' }]);
});

test('checkAll throws the first broken file', async () => {
  const dir = await tempDir();
  await ensureDataFiles(dir);
  await fs.writeFile(path.join(dir, 'rules.json'), '[');
  await assert.rejects(createStore(dir).checkAll(), (e) => e instanceof DataFileError && e.file === 'rules.json');
});
