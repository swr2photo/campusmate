import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatchCelebrationStore } from './matchCelebration.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: async (key) => (data.has(key) ? data.get(key) : null),
    setItem: async (key, value) => { data.set(key, value); },
  };
}

const KEY = (uid) => `@campusmate:match-celebrated:v1:${uid}`;

test('a new match plays once and the same partner never plays again', async () => {
  const store = createMatchCelebrationStore();
  await store.setAccount('me', memoryStorage());
  assert.equal(await store.present({ partner: { id: 'p1', name: 'มายด์' } }), true);
  assert.equal(store.getCurrent().partner.name, 'มายด์');
  store.finish(store.getCurrent().id);
  assert.equal(store.getCurrent(), null);
  assert.equal(await store.present({ partner: { id: 'p1' } }), false);
  assert.equal(store.getCurrent(), null);
});

test('an existing match, a missing partner or no account never plays', async () => {
  const store = createMatchCelebrationStore();
  assert.equal(await store.present({ partner: { id: 'p1' } }), false);
  await store.setAccount('me', memoryStorage());
  assert.equal(await store.present({ partner: { id: 'p1' }, alreadyMatched: true }), false);
  assert.equal(await store.present({ partner: {} }), false);
  assert.equal(await store.present(), false);
  assert.equal(store.getCurrent(), null);
  // alreadyMatched did not use up the partner's one celebration.
  assert.equal(await store.present({ partner: { id: 'p1' } }), true);
});

test('celebrated partners persist per account across restarts', async () => {
  const storage = memoryStorage();
  const first = createMatchCelebrationStore();
  await first.setAccount('me', storage);
  await first.present({ partner: { id: 'p1' } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(JSON.parse(storage.data.get(KEY('me'))), ['p1']);

  const restarted = createMatchCelebrationStore();
  await restarted.setAccount('me', storage);
  assert.equal(await restarted.present({ partner: { id: 'p1' } }), false);

  const otherAccount = createMatchCelebrationStore();
  await otherAccount.setAccount('someone-else', storage);
  assert.equal(await otherAccount.present({ partner: { id: 'p1' } }), true);
});

test('a match during the first read waits for it instead of replaying', async () => {
  let release;
  const storage = {
    getItem: () => new Promise((resolve) => { release = () => resolve(JSON.stringify(['p1'])); }),
    setItem: async () => {},
  };
  const store = createMatchCelebrationStore();
  void store.setAccount('me', storage);
  const pending = store.present({ partner: { id: 'p1' } });
  await new Promise((resolve) => setImmediate(resolve));
  release();
  assert.equal(await pending, false);
});

test('two matches in a row queue instead of stacking', async () => {
  const store = createMatchCelebrationStore();
  await store.setAccount('me', memoryStorage());
  const seen = [];
  store.subscribe(() => seen.push(store.getCurrent()?.partner.id || null));
  await store.present({ partner: { id: 'p1' } });
  await store.present({ partner: { id: 'p2' } });
  assert.equal(store.getCurrent().partner.id, 'p1');
  store.finish('me:p2'); // not the one on screen: ignored
  assert.equal(store.getCurrent().partner.id, 'p1');
  store.finish('me:p1');
  assert.equal(store.getCurrent().partner.id, 'p2');
  store.finish('me:p2');
  assert.equal(store.getCurrent(), null);
  assert.deepEqual(seen, ['p1', 'p1', 'p2', null]);
});

test('signing out clears what is on screen and blocks late matches', async () => {
  const store = createMatchCelebrationStore();
  await store.setAccount('me', memoryStorage());
  await store.present({ partner: { id: 'p1' } });
  await store.setAccount(null);
  assert.equal(store.getCurrent(), null);
  assert.equal(await store.present({ partner: { id: 'p2' } }), false);
});

test('a broken or oversized history is tolerated and trimmed', async () => {
  const broken = memoryStorage({ [KEY('me')]: '{not json' });
  const store = createMatchCelebrationStore();
  await store.setAccount('me', broken);
  assert.equal(await store.present({ partner: { id: 'p1' } }), true);

  const many = Array.from({ length: 300 }, (_, index) => `old-${index}`);
  const full = memoryStorage({ [KEY('me')]: JSON.stringify(many) });
  const trimmed = createMatchCelebrationStore();
  await trimmed.setAccount('me', full);
  await trimmed.present({ partner: { id: 'newest' } });
  await new Promise((resolve) => setImmediate(resolve));
  const saved = JSON.parse(full.data.get(KEY('me')));
  assert.equal(saved.length, 300);
  assert.equal(saved.at(-1), 'newest');
  assert.equal(saved.includes('old-0'), false);
});

test('a delayed result cannot celebrate after changing accounts or signing back into the same account', async () => {
  const store = createMatchCelebrationStore();
  const storage = memoryStorage();
  await store.setAccount('first', storage);
  const session = store.captureSession();
  await store.setAccount('second', storage);
  assert.equal(store.isCurrentSession(session), false);
  assert.equal(await store.present({ partner: { id: 'p1' }, session }), false);
  assert.equal(store.getCurrent(), null);
  await store.setAccount('first', storage);
  assert.equal(await store.present({ partner: { id: 'p1' }, session }), false);
  assert.equal(await store.present({ partner: { id: 'p1' }, session: store.captureSession() }), true);
});

test('changing account during hydration discards the pending celebration and preserves each account history', async () => {
  let release;
  const reads = [];
  const storage = {
    getItem: key => {
      reads.push(key);
      return key === KEY('first') ? new Promise(resolve => { release = resolve; }) : Promise.resolve('["p2"]');
    },
    setItem: async () => {},
  };
  const store = createMatchCelebrationStore();
  const hydration = store.setAccount('first', storage);
  const pending = store.present({ partner: { id: 'p1' } });
  await new Promise(resolve => setImmediate(resolve));
  await store.setAccount('second', storage);
  release('["p1"]');
  await hydration;
  assert.equal(await pending, false);
  assert.deepEqual(reads, [KEY('first'), KEY('second')]);
  assert.equal(await store.present({ partner: { id: 'p2' } }), false);
  assert.equal(await store.present({ partner: { id: 'p1' } }), true);
});

test('overlapping history writes remain ordered and scoped when the account changes', async () => {
  const data = new Map();
  let release;
  let count = 0;
  const storage = {
    getItem: async key => data.get(key) || null,
    setItem: async (key, value) => {
      count += 1;
      if (count === 1) await new Promise(resolve => { release = resolve; });
      data.set(key, value);
    },
  };
  const store = createMatchCelebrationStore();
  await store.setAccount('first', storage);
  await store.present({ partner: { id: 'p1' } });
  await store.present({ partner: { id: 'p2' } });
  const hydration = store.setAccount('second', storage);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(count, 1);
  release();
  await hydration;
  assert.deepEqual(JSON.parse(data.get(KEY('first'))), ['p1', 'p2']);
  assert.equal(await store.present({ partner: { id: 'p3' } }), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(JSON.parse(data.get(KEY('second'))), ['p3']);
});

test('an old modal dismissal cannot close a new session with the same partner', async () => {
  const store = createMatchCelebrationStore();
  await store.setAccount('me');
  await store.present({ partner: { id: 'p1' } });
  const old = store.getCurrent();
  await store.setAccount(null);
  await store.setAccount('me');
  await store.present({ partner: { id: 'p1' } });
  store.finish(old.id, old.session);
  assert.equal(store.getCurrent().partner.id, 'p1');
  store.finish(store.getCurrent().id, store.getCurrent().session);
  assert.equal(store.getCurrent(), null);
});
