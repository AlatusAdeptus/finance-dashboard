import fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULTS } from './seeds.js';

export const FILES = {
  transactions: 'transactions.json',
  categories: 'categories.json',
  budgets: 'budgets.json',
  rules: 'rules.json',
  settings: 'settings.json',
};

export class DataFileError extends Error {
  constructor(file, cause) {
    super(`${file} is not valid JSON: ${cause.message}`);
    this.name = 'DataFileError';
    this.file = file;
  }
}

const RETRYABLE = new Set(['EPERM', 'EBUSY', 'EACCES']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function writeJsonAtomic(filePath, data, { retries = 5, delayMs = 50 } = {}) {
  const tmp = `${filePath}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, filePath);
      return;
    } catch (err) {
      if (!RETRYABLE.has(err.code) || attempt >= retries) {
        await fs.rm(tmp, { force: true });
        throw err;
      }
      await sleep(delayMs);
    }
  }
}

export async function ensureDataFiles(dataDir) {
  await fs.mkdir(dataDir, { recursive: true });
  for (const [name, file] of Object.entries(FILES)) {
    const p = path.join(dataDir, file);
    try {
      await fs.access(p);
    } catch {
      await writeJsonAtomic(p, structuredClone(DEFAULTS[name]));
    }
  }
}

function fileFor(name) {
  const file = FILES[name];
  if (!file) throw new Error(`Unknown data file: ${name}`);
  return file;
}

export function createStore(dataDir) {
  let queue = Promise.resolve();

  async function read(name) {
    const file = fileFor(name);
    // Windows editors may save UTF-8 with a BOM; JSON.parse rejects it, so drop it.
    const text = (await fs.readFile(path.join(dataDir, file), 'utf8')).replace(/^﻿/, '');
    try {
      return JSON.parse(text);
    } catch (err) {
      throw new DataFileError(file, err);
    }
  }

  function update(names, fn) {
    const single = !Array.isArray(names);
    const list = single ? [names] : names;
    list.forEach(fileFor);
    const run = async () => {
      const current = {};
      for (const name of list) current[name] = await read(name);
      const result = await fn(single ? current[names] : current);
      for (const name of list) {
        const value = single ? result : result[name];
        await writeJsonAtomic(path.join(dataDir, FILES[name]), value);
      }
      return result;
    };
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  }

  async function checkAll() {
    for (const name of Object.keys(FILES)) await read(name);
  }

  return { read, update, checkAll };
}
