import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { interestCardItems, sanitizeInterestCards } from '../src/data/profileInterestCards.js';
import { optimisticMessageEdit, mergeMessageEdit, settleMessageEdit } from '../src/utils/messageEditState.js';
import { beginInboxBulkRead, overlayInboxBulkRead, inboxBulkUnreadCount } from '../src/utils/notificationInboxCache.js';
const babel = createRequire(import.meta.url)('@babel/core');
function declarations(file) {
  const text = readFileSync(file, 'utf8'), nodes = new Map();
  const ast = babel.parseSync(text, { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] } });
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'FunctionDeclaration') nodes.set(node.id.name, text.slice(node.start, node.end));
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      const value = node.init?.type === 'CallExpression' && node.init.callee.name === 'useCallback' ? node.init.arguments[0] : node.init;
      if (value) nodes.set(node.id.name, `const ${node.id.name} = ${text.slice(value.start, value.end)};`);
    }
    for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') walk(value);
  }
  walk(ast); return nodes;
}
const service = declarations('src/services/firestoreService.js');
const app = declarations('src/context/AppContext.js');
const inbox = declarations('src/context/NotificationInboxContext.js');
function load(nodes, names, mocks = {}) {
  const context = vm.createContext({ console, ...mocks });
  vm.runInContext(names.map(name => { assert.ok(nodes.has(name), name); return nodes.get(name); }).join('\n') + `;globalThis.api={${names.join(',')}};`, context);
  return context.api;
}
const plain = value => JSON.parse(JSON.stringify(value));

test('Interests reach the actual Rust save payload and simulated read-back; omission preserves and explicit empty clears', async () => {
  let stored = {}, lastPatch;
  const api = load(service, ['publicProfileFields', 'privateProfileFields', 'profileTextLimits', 'RUST_PROFILE_FIELDS',
    'sanitizeProfileText', 'withoutUndefined', 'sanitizeProfileForFirestore', 'mergeProfileInput', 'rustProfilePatch', 'rustCreateUserProfile'], {
    sanitizeInterestCards, getStudentAcademicProfile: () => ({}),
    rustUid: () => 'owner',
    normalizeProfileRecord: (id, profile) => ({ id, ...profile }),
    rustMyProfile: async () => ({ profile: stored }), rustProfileRecord: (id, value) => ({ id, ...value.profile }),
    rustSaveProfile: async patch => { lastPatch = patch; stored = { ...stored, ...patch }; },
  });
  const saved = await api.rustCreateUserProfile('owner', { interestCards: { eating: [' ชาบู ', 'ชาบู'], games: ['ROV'] } });
  assert.deepEqual(plain(lastPatch.interestCards), { eating: ['ชาบู'], games: ['ROV'] });
  assert.deepEqual(plain(saved.interestCards), plain(stored.interestCards));
  await api.rustCreateUserProfile('owner', { name: 'New name' });
  assert.deepEqual(plain(lastPatch.interestCards), { eating: ['ชาบู'], games: ['ROV'] });
  assert.deepEqual(plain(stored.interestCards), { eating: ['ชาบู'], games: ['ROV'] });
  await api.rustCreateUserProfile('owner', { interestCards: {} });
  assert.deepEqual(plain(stored.interestCards), {});
});

const original = { id: 'm1', senderId: 'owner', text: 'before', createdAt: Date.now(), ciphertext: 'old', nonce: 'old-nonce' };
test('saving an Interests card includes the typed draft without requiring an extra plus tap', () => {
  let saved;
  const editor = declarations('src/screens/ProfileFieldScreen.js');
  const api = load(editor, ['cardItemsToSave', 'submit'], {
    useMemo: fn => fn(), card: 'eating', items: ['ชาบู'], draft: ' หมูกระทะ ',
    interestCardItems, sanitizeInterestCards, profile: { interestCards: { games: ['ROV'] } },
    save: value => { saved = value; },
  });
  api.submit();
  assert.deepEqual(plain(saved.interestCards), { eating: ['ชาบู', 'หมูกระทะ'], games: ['ROV'] });
});
test('an edit displays immediately over a stale live frame and keeps incoming reactions', () => {
  const edited = optimisticMessageEdit(original, 'after', 'request-1');
  const displayed = mergeMessageEdit(edited, { ...original, reactions: { friend: 'heart' } });
  assert.equal(displayed.text, 'after');
  assert.deepEqual(displayed.reactions, { friend: 'heart' });
  assert.equal(displayed.isEdited, true);
});
test('acknowledgement removes the overlay; a newer edit from another device is accepted', () => {
  const edited = settleMessageEdit(optimisticMessageEdit(original, 'after', 'request-1', 100), 'request-1');
  const ack = { ...original, text: 'after', isEdited: true, editedAt: 100, ciphertext: 'new' };
  assert.equal(mergeMessageEdit(edited, ack), ack);
  const otherDevice = { ...ack, text: 'other device', editedAt: 101 };
  assert.equal(mergeMessageEdit(edited, otherDevice), otherDevice);
});
test('failure restores the previous text without undoing reactions or a later local edit', () => {
  const edited = optimisticMessageEdit(original, 'after', 'request-1');
  const failed = settleMessageEdit({ ...edited, reactions: { friend: 'heart' } }, 'request-1', true);
  assert.equal(failed.text, 'before'); assert.equal(failed.localEdit, undefined);
  assert.deepEqual(failed.reactions, { friend: 'heart' });
  const later = optimisticMessageEdit(edited, 'newest', 'request-2');
  assert.equal(settleMessageEdit(later, 'request-1', true), later);
  const deleted = { ...original, text: '', unsent: true };
  assert.equal(mergeMessageEdit(edited, deleted), deleted);
});

function editFixture(write, extra = {}) {
  let rooms = [{ id: 'room', messages: [original], lastMessage: original.text }];
  const mocks = { user: { id: 'owner' }, activeUserIdRef: { current: 'owner' }, isOnline: true,
    conversations: rooms, toCachedTimestampMillis: value => Number(value || 0),
    optimisticMessageEdit, settleMessageEdit, sortConversationMessages: messages => messages,
    setConversations: update => { rooms = update(rooms); }, editMessage: write, ...extra };
  const api = load(app, ['editMessageInChat'], mocks);
  return { run: () => api.editMessageInChat('room', 'm1', 'after'), rooms: () => rooms, mocks };
}
test('chat handler updates before a delayed server response and rolls back a rejected edit', async () => {
  let reject;
  const f = editFixture(() => new Promise((_, no) => { reject = no; }));
  const pending = f.run();
  assert.equal(f.rooms()[0].messages[0].text, 'after');
  reject(new Error('server rejected'));
  await assert.rejects(pending, /server rejected/);
  assert.equal(f.rooms()[0].messages[0].text, 'before');
  assert.equal(f.rooms()[0].lastMessage, 'before');
});
test('a false server result is a failure; offline and expired edits cannot look saved', async () => {
  const rejected = editFixture(async () => false);
  await assert.rejects(rejected.run());
  assert.equal(rejected.rooms()[0].messages[0].text, 'before');
  let writes = 0;
  const offline = editFixture(async () => { writes++; return true; }, { isOnline: false });
  await assert.rejects(offline.run()); assert.equal(writes, 0);
  const expiredMessage = { ...original, createdAt: Date.now() - 301000 };
  const expired = editFixture(async () => { writes++; return true; }, { conversations: [{ id: 'room', messages: [expiredMessage] }] });
  await assert.rejects(expired.run()); assert.equal(writes, 0);
});
test('the cache accepts an edited older message even when the last message did not change', () => {
  const last = { id: 'm2', text: 'last', createdAt: original.createdAt + 1 };
  let rooms = [{ id: 'room', messages: [original, last] }];
  const api = load(app, ['preferDecryptedMessage', 'cacheConversationMessages'], {
    mergeMessageEdit, setConversations: update => { rooms = update(rooms); },
    sortConversationMessages: messages => messages.sort((a, b) => a.createdAt - b.createdAt),
    toCachedTimestampMillis: value => Number(value || 0),
  });
  api.cacheConversationMessages('room', [{ ...original, text: 'after', isEdited: true }, last]);
  assert.equal(rooms[0].messages[0].text, 'after');
});

for (const platform of ['', '.ios']) {
  const screen = declarations(`src/screens/ChatRoomScreen${platform}.js`);
  test(`${platform || 'android'} room displays pending edits over the direct subscription`, () => {
    const api = load(screen, ['preferCachedDecryption'], { mergeMessageEdit });
    const edited = optimisticMessageEdit(original, 'after', 'request-1');
    assert.equal(api.preferCachedDecryption([original], [edited])[0].text, 'after');
  });
  test(`${platform || 'android'} failed edits retain the draft, but never restore into another room`, async () => {
    let restored = original, draft = 'after', reject;
    const scope = { current: 'owner:room' };
    const mocks = { editingMessage: original, inputText: 'after', draft: 'after', setDraft: value => { draft = value; }, chat: { id: 'room' }, isMatchActive: true,
      sendingRef: { current: false }, editScopeRef: scope,
      editDraftRef: { current: { id: original.id, text: 'after' } },
      messageState: { get: () => draft, set: value => { draft = value; } }, setHasText() {},
      runTextFieldCommand: async () => {}, toDate: value => new Date(value),
      setSending() {}, setEditingMessage: value => { restored = value; }, setInputText: value => { draft = value; },
      showAlert() {}, console: { error() {} }, handleCancelEdit: async () => { restored = null; draft = ''; },
      editMessageInChat: () => new Promise((_, no) => { reject = no; }),
    };
    const api = load(screen, ['handleSend'], mocks);
    const pending = api.handleSend();
    await new Promise(resolve => setImmediate(resolve));
    reject(new Error('failed')); await pending;
    assert.equal(restored, original); assert.equal(draft, 'after');
    const otherRoom = api.handleSend();
    await new Promise(resolve => setImmediate(resolve));
    scope.current = 'owner:other-room'; restored = null; draft = ''; reject(new Error('failed')); await otherRoom;
    assert.equal(restored, null); assert.equal(draft, '');
  });
}

const notices = [{ id: 'n1', createdAt: 100, readAt: null }, { id: 'n2', createdAt: 200, readAt: null }];
test('bulk read is immediate while newly arriving notifications remain unread', () => {
  const bulk = beginInboxBulkRead('owner', notices, 2);
  const arrival = { id: 'new', createdAt: 300, readAt: null };
  const rows = overlayInboxBulkRead([...notices, arrival], bulk);
  assert.ok(rows[0].readAt); assert.ok(rows[1].readAt); assert.equal(rows[2].readAt, null);
  assert.equal(inboxBulkUnreadCount(3, [...notices, arrival], bulk), 1);
  assert.equal(inboxBulkUnreadCount(1, [...notices.map(n => ({ ...n, readAt: 400 })), arrival], bulk), 1);
});
function bulkFixture(call) {
  let bulk = null, retry = 0;
  const flight = { current: null }, ref = { current: null }, active = { current: 'owner' };
  const api = load(inbox, ['markAll'], { uid: 'owner', activeUid: active, bulkFlight: flight, bulkReadRef: ref,
    beginInboxBulkRead, rows: notices, current: { count: 2 }, retryRevision: 0,
    setBulkRead: value => { bulk = value; }, setRetryRevision: fn => { retry = fn(retry); }, inboxCall: call });
  return { run: api.markAll, bulk: () => bulk, retry: () => retry, ref, active };
}
test('mark all is single-flight, optimistic before the network, and restores on error', async () => {
  let reject, calls = 0;
  const f = bulkFixture(() => { calls++; return new Promise((_, no) => { reject = no; }); });
  const pending = f.run(); assert.equal(f.run(), pending); assert.equal(calls, 1);
  assert.ok(overlayInboxBulkRead(notices, f.bulk()).every(row => row.readAt));
  reject(new Error('offline')); await assert.rejects(pending, /offline/);
  assert.equal(f.bulk(), null); assert.equal(f.ref.current, null);
});
test('successful bulk read stays visible until a new server subscription, with no stale-account refresh', async () => {
  const f = bulkFixture(async () => ({})); await f.run();
  assert.equal(f.retry(), 1); assert.equal(f.ref.current.refreshRevision, 1);
  assert.ok(f.bulk());
  let resolve;
  const switched = bulkFixture(() => new Promise(yes => { resolve = yes; }));
  const pending = switched.run(); switched.active.current = 'other'; resolve({ hasMore: true });
  await pending; assert.equal(switched.retry(), 0);
});
