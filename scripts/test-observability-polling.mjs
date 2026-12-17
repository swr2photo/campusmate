import test from 'node:test';
import assert from 'node:assert/strict';
import { createObservabilityPoller } from '../web/src/lib/observability-polling.mjs';

const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
function fixture() {
  let next = 0;
  const jobs = new Map(); const listeners = new Set();
  const visibility = { hidden: false, addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) };
  const timers = { setTimeout: fn => { jobs.set(++next, fn); return next; }, clearTimeout: id => jobs.delete(id) };
  return { visibility, timers, jobs, listeners, hide(hidden) { visibility.hidden = hidden; for (const fn of listeners) fn(); }, run() { const [id, fn] = jobs.entries().next().value; jobs.delete(id); fn(); } };
}

test('one in-flight request; completion schedules one next fetch', async () => {
  const f = fixture(); let resolve; let calls = 0; const data = [];
  const p = createObservabilityPoller({ ...f, load: () => { calls++; return new Promise(r => { resolve = r; }); }, onData: v => data.push(v), onError: assert.fail, intervalMs: 30_000 });
  p.refresh(); p.refresh(); assert.equal(calls, 1);
  resolve({ requests: 42 }); await flush(); assert.equal(data[0].requests, 42); assert.equal(f.jobs.size, 1);
  f.run(); assert.equal(calls, 2); p.dispose(); resolve({ requests: 99 }); await flush();
  assert.equal(data.length, 1); assert.equal(f.jobs.size, 0); assert.equal(f.listeners.size, 0);
});

test('hidden tabs do not poll; visibility resumes a fresh request', async () => {
  const f = fixture(); f.visibility.hidden = true; let calls = 0;
  const p = createObservabilityPoller({ ...f, load: async () => ++calls, onData: () => {}, onError: assert.fail, intervalMs: 30_000 });
  await flush(); assert.equal(calls, 0); assert.equal(f.jobs.size, 0);
  f.hide(false); await flush(); assert.equal(calls, 1); assert.equal(f.jobs.size, 1);
  f.hide(true); assert.equal(f.jobs.size, 0); p.refresh(); assert.equal(calls, 1); p.dispose();
});

test('failure reports an error without discarding previous data and retry can recover', async () => {
  const f = fixture(); let calls = 0; const data = []; const errors = [];
  const p = createObservabilityPoller({ ...f, load: async () => { if (++calls === 2) throw new Error('offline'); return calls; }, onData: v => data.push(v), onError: e => errors.push(e.message), intervalMs: 60_000 });
  await flush(); f.run(); await flush(); assert.deepEqual(data, [1]); assert.deepEqual(errors, ['offline']);
  p.refresh(); await flush(); assert.deepEqual(data, [1, 3]); p.dispose();
});
