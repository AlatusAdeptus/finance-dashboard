import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createAutoExit, IDLE_MS, STARTUP_MS, HEARTBEAT_MS } from '../src/autoExit.js';

let calls;
const onExit = () => { calls++; };

beforeEach(() => {
  calls = 0;
  mock.timers.enable({ apis: ['setTimeout'] });
});
afterEach(() => mock.timers.reset());

test('timing constants', () => {
  assert.equal(HEARTBEAT_MS, 20000);
  assert.equal(IDLE_MS, 150000);
  assert.equal(STARTUP_MS, 120000);
});

test('exits if no window ever connects', () => {
  createAutoExit({ onExit });
  mock.timers.tick(STARTUP_MS - 1);
  assert.equal(calls, 0);
  mock.timers.tick(1);
  assert.equal(calls, 1);
});

test('each beat pushes the exit back', () => {
  const ae = createAutoExit({ onExit });
  ae.beat();
  mock.timers.tick(IDLE_MS - 1);
  ae.beat();
  mock.timers.tick(IDLE_MS - 1);
  assert.equal(calls, 0);
  mock.timers.tick(1);
  assert.equal(calls, 1);
});

test('does not exit while beats arrive once a minute', () => {
  const ae = createAutoExit({ onExit });
  for (let i = 0; i < 10; i++) {
    ae.beat();
    mock.timers.tick(60000);
  }
  assert.equal(calls, 0);
});

test('stop cancels the exit', () => {
  const ae = createAutoExit({ onExit });
  ae.stop();
  mock.timers.tick(STARTUP_MS);
  assert.equal(calls, 0);
});

test('onExit is called only once', () => {
  const ae = createAutoExit({ onExit });
  mock.timers.tick(STARTUP_MS * 3);
  ae.beat();
  mock.timers.tick(IDLE_MS * 2);
  assert.equal(calls, 1);
});
