import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function runServer(env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, ...env } });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => child.kill(), 10000);
    child.on('exit', (code) => { clearTimeout(timer); resolve({ code, out }); });
  });
}

test('server reports a taken port and exits with code 1', async () => {
  const blocker = net.createServer().listen(0, '127.0.0.1');
  await new Promise((r) => blocker.once('listening', r));
  const port = blocker.address().port;
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fin-srv-'));
  try {
    const { code, out } = await runServer({ PORT: String(port), DATA_DIR: dataDir, AUTO_EXIT: '' });
    assert.equal(code, 1);
    assert.match(out, new RegExp(`Cannot start: port ${port} is not available`));
    assert.doesNotMatch(out, /running at/);
  } finally {
    blocker.close();
  }
});
