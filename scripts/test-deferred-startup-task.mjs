import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url), babel = require('@babel/core');
const presetRequire = createRequire(require.resolve('babel-preset-expo'));
function harness(withIdle = true) {
  let next = 0;
  const timers = new Map(), idle = new Map();
  const sandbox = { setTimeout(fn, delay) { const id = next++; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); } };
  if (withIdle) Object.assign(sandbox, {
    requestIdleCallback(fn) { const id = next++; idle.set(id, fn); return id; },
    cancelIdleCallback(id) { idle.delete(id); },
  });
  const context = vm.createContext(sandbox), modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file);
    const module = { exports: {} };
    const code = babel.transformSync(readFileSync(`src/utils/${file}`, 'utf8'), {
      babelrc: false, configFile: false, plugins: [presetRequire('@babel/plugin-transform-modules-commonjs')],
    }).code;
    context.module = module; context.exports = module.exports;
    context.require = name => load(name.replace('./', ''));
    vm.runInContext(code, context);
    modules.set(file, module.exports);
    return module.exports;
  }
  // Evaluate the dependency first so loading it cannot change CommonJS globals
  // while the caller module is being evaluated in this test context.
  load('scheduleIdleTask.js');
  const { scheduleDeferredTask } = load('scheduleDeferredTask.js');
  function fireTimer() {
    const [id, timer] = timers.entries().next().value;
    timers.delete(id); timer.fn(); return timer.delay;
  }
  function fireIdle() { const [id, fn] = idle.entries().next().value; idle.delete(id); fn(); }
  return { scheduleDeferredTask, timers, idle, fireTimer, fireIdle };
}
test('startup task waits for idle and the requested delay, then runs once', () => {
  const h = harness(); let calls = 0;
  h.scheduleDeferredTask(() => calls++, 1200);
  assert.equal(calls, 0); assert.equal(h.timers.size, 0);
  h.fireIdle(); assert.equal(calls, 0);
  assert.equal(h.fireTimer(), 1200); assert.equal(calls, 1);
  assert.equal(h.timers.size, 0);
});
test('logout/unmount cancels a pending idle callback, including a late callback race', () => {
  const h = harness(); let calls = 0;
  const task = h.scheduleDeferredTask(() => calls++);
  const late = [...h.idle.values()][0]; task.cancel(); task.cancel(); late();
  assert.equal(calls, 0); assert.equal(h.idle.size, 0); assert.equal(h.timers.size, 0);
});
test('logout/unmount after idle cancels the delayed subscription', () => {
  const h = harness(); let calls = 0;
  const task = h.scheduleDeferredTask(() => calls++);
  h.fireIdle(); const late = [...h.timers.values()][0].fn;
  task.cancel(); late();
  assert.equal(calls, 0); assert.equal(h.timers.size, 0);
});
test('the timer fallback works without InteractionManager or requestIdleCallback', () => {
  const h = harness(false); let calls = 0;
  h.scheduleDeferredTask(() => calls++, 0);
  assert.equal(h.fireTimer(), 80); assert.equal(calls, 1);
  const task = h.scheduleDeferredTask(() => calls++);
  task.cancel(); assert.equal(h.timers.size, 0); assert.equal(calls, 1);
});
