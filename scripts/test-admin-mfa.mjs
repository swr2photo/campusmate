import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(new URL('../web/package.json', import.meta.url));
const ts = require('typescript');
const compiled = ts.transpileModule(readFileSync('web/src/lib/admin-auth.ts', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const module = { exports: {} };
vm.runInNewContext(`(function(exports){${compiled}\n})`, { URL, URLSearchParams, AbortController, TextEncoder, Uint8Array, setTimeout, clearTimeout, setInterval, clearInterval })(module.exports);
const { createAdminAuth } = module.exports;
const API = 'https://api.example.test', SITE = 'https://getcampusmate.app', TICKET = 'a'.repeat(64), CODE = 'b'.repeat(64);
const principal = uid => ({ uid, email: `${uid}@example.test`, emailVerified: true, role: 'admin' });
const tokens = (uid = 'alice', c = 'c') => ({ accessToken: c.repeat(64), refreshToken: 'd'.repeat(64), expiresIn: 900, user: principal(uid) });
const challenge = () => ({ accessToken: '', refreshToken: '', expiresIn: 0, user: principal('alice'), mfa: { required: true, ticket: TICKET, url: `${API}/v1/mfa/page`, kind: 'login', expiresIn: 300 } });
const reply = (value, status = 200) => ({ status, ok: status < 400, url: API, text: async () => JSON.stringify(value) });
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(t, handler, { stored = null, blocked = false } = {}) {
  let saved = stored, time = Date.now(); const requests = [], popups = [], states = [], users = [], handlers = new Set();
  const browser = { location: { origin: SITE }, addEventListener: (_, handler) => handlers.add(handler), removeEventListener: (_, handler) => handlers.delete(handler),
    open(url) { if (blocked) return null; const popup = { url: new URL(url), closed: false, close() { this.closed = true; }, focus() {} }; popups.push(popup); return popup; } };
  const auth = createAdminAuth({ origin: API, browser, crypto: webcrypto, now: () => time,
    storage: { getItem: () => saved, setItem: (_, value) => { saved = value; }, removeItem: () => { saved = null; } },
    fetch: async (url, opts) => { const req = { path: new URL(url).pathname, body: JSON.parse(opts.body), token: opts.headers.Authorization }; requests.push(req); return handler(req); },
  });
  let resolveReady; const ready = new Promise(resolve => { resolveReady = resolve; });
  auth.subscribeMfa(state => { states.push(state); if (state) resolveReady(); }); auth.subscribe(user => users.push(user));
  t.after(() => auth.dispose());
  return { auth, ready, requests, popups, states, users, get saved() { return saved ? JSON.parse(saved) : null; }, advance: ms => { time += ms; },
    emit: event => Promise.all([...handlers].map(handler => handler(event))),
    validMessage() { const popup = popups.at(-1), params = new URLSearchParams(popup.url.hash.slice(1)); return { origin: API, source: popup, data: { type: 'campusmate:mfa-result', state: params.get('state'), code: CODE } }; },
  };
}
for (const method of ['signIn', 'signInWithGoogle']) {
  test(`${method}: MFA challenge never becomes a stored session or a blank refresh`, async t => {
    const f = fixture(t, req => reply(req.path.endsWith('/exchange') ? tokens() : challenge()));
    const login = f.auth[method]('alice@example.test', 'password'); await f.ready;
    assert.equal(f.saved, null); assert.equal(f.states.at(-1).email, 'alice@example.test');
    assert.equal(f.users.some(Boolean), false); await assert.rejects(f.auth.request('/v1/rpc/adminConsole'));
    assert.equal(f.requests.length, 1); assert.ok(!JSON.stringify(f.states).includes(TICKET));
    f.auth.openMfa(); await f.emit(f.validMessage()); await login;
    assert.equal(f.saved.accessToken, 'c'.repeat(64)); assert.equal(f.states.at(-1), null);
    assert.equal(f.popups[0].closed, true); assert.equal(f.users.at(-1).uid, 'alice');
    const params = new URLSearchParams(f.popups[0].url.hash.slice(1));
    assert.equal(params.get('webOrigin'), SITE); assert.equal(params.has('verifier'), false);
    const exchange = f.requests.find(req => req.path.endsWith('/exchange'));
    assert.equal(createHash('sha256').update(exchange.body.verifier).digest('hex'), params.get('proof'));
  });
}
test('bad historical sessions and invalid login responses are never refreshed or persisted', async t => {
  const bad = { accessToken: '', refreshToken: '', expiresAt: 0, user: principal('alice') };
  const f = fixture(t, () => reply(bad), { stored: JSON.stringify(bad) });
  assert.equal(f.saved, null); await assert.rejects(f.auth.request('/v1/rpc/adminConsole'));
  assert.equal(f.requests.length, 0); await assert.rejects(f.auth.signIn('a', 'pw')); assert.equal(f.saved, null);
});
test('only the initiating popup, exact API origin, state and typed code can trigger exchange', async t => {
  const f = fixture(t, req => reply(req.path.endsWith('/exchange') ? tokens() : challenge()));
  const login = f.auth.signIn('a', 'pw'); await f.ready; f.auth.openMfa();
  const valid = f.validMessage();
  for (const event of [{ ...valid, origin: 'https://evil.test' }, { ...valid, source: {} },
    { ...valid, data: { ...valid.data, state: 'wrong' } }, { ...valid, data: { ...valid.data, type: 'other' } },
    { ...valid, data: { ...valid.data, code: '' } }]) await f.emit(event);
  assert.equal(f.requests.length, 1); assert.equal(f.saved, null);
  await f.emit(valid); await login; assert.equal(f.requests.length, 2);
});
test('popup blockers allow recovery, and a used/invalid recovery code can be corrected', async t => {
  let attempts = 0;
  const f = fixture(t, req => {
    if (req.path.endsWith('/recover')) return ++attempts === 1 ? reply({ error: { message: 'รหัสใช้แล้ว', code: 'permission-denied' } }, 403) : reply({ code: CODE });
    return reply(req.path.endsWith('/exchange') ? tokens() : challenge());
  }, { blocked: true });
  const login = f.auth.signInWithGoogle('google'); await f.ready; f.auth.openMfa();
  assert.ok(f.states.at(-1).error.includes('pop-up')); assert.equal(f.saved, null);
  await f.auth.recoverMfa('wrong'); assert.equal(f.states.at(-1).error, 'รหัสใช้แล้ว'); assert.equal(f.states.at(-1).busy, false);
  await f.auth.recoverMfa('correct'); await login;
  const recovery = f.requests.find(req => req.path.endsWith('/recover'));
  const exchange = f.requests.find(req => req.path.endsWith('/exchange'));
  assert.equal(createHash('sha256').update(exchange.body.verifier).digest('hex'), recovery.body.proofHash);
  assert.equal(f.saved.user.uid, 'alice');
});
test('closing and reopening the popup keeps the same proof for the server-bound ticket', async t => {
  const f = fixture(t, req => reply(req.path.endsWith('/exchange') ? tokens() : challenge()));
  const login = f.auth.signIn('a', 'pw'); await f.ready; f.auth.openMfa();
  const original = f.popups[0].url.hash; f.popups[0].closed = true;
  await new Promise(resolve => setTimeout(resolve, 550)); assert.equal(f.states.at(-1).popupOpen, false);
  f.auth.openMfa(); assert.equal(f.popups[1].url.hash, original);
  await f.emit(f.validMessage()); await login;
});
test('cancelling during exchange cannot revive the user or replace a newer sign-in', async t => {
  let resolve; const gate = new Promise(done => { resolve = done; });
  const f = fixture(t, req => req.path.endsWith('/exchange') ? gate : reply(req.body.email === 'bob' ? tokens('bob', 'e') : challenge()));
  const login = f.auth.signIn('a', 'pw'); const rejected = assert.rejects(login, /ยกเลิก/);
  await f.ready; f.auth.openMfa(); const message = f.emit(f.validMessage()); await tick();
  f.auth.cancelMfa(); await rejected; await f.auth.signIn('bob', 'pw');
  resolve(reply(tokens('alice'))); await message;
  assert.equal(f.saved.user.uid, 'bob'); assert.equal(f.popups[0].closed, true);
});
test('exchanged credentials must match the first-factor account and validate tokens', async t => {
  for (const result of [tokens('bob'), { ...tokens(), refreshToken: '' }]) {
    const f = fixture(t, req => reply(req.path.endsWith('/exchange') ? result : challenge()));
    const login = f.auth.signIn('a', 'pw'), rejected = assert.rejects(login);
    await f.ready; f.auth.openMfa(); await f.emit(f.validMessage()); await rejected;
    assert.equal(f.saved, null); assert.equal(f.states.at(-1), null);
  }
});
test('refresh is shared and an old failed refresh cannot erase a later account', async t => {
  let resolve, rotations = 0; const gate = new Promise(done => { resolve = done; });
  const f = fixture(t, req => {
    if (req.path.endsWith('/refresh')) { rotations++; return gate; }
    if (req.path.endsWith('/login')) return reply(tokens(req.body.email));
    return reply({ result: {} });
  });
  await f.auth.signIn('alice', 'pw'); f.advance(900000);
  const requests = [f.auth.request('/v1/rpc/adminConsole'), f.auth.request('/v1/rpc/adminConsole')];
  const rejected = requests.map(promise => assert.rejects(promise)); await tick(); assert.equal(rotations, 1);
  await f.auth.signIn('bob', 'pw'); resolve(reply({ error: { message: 'revoked' } }, 401)); await Promise.all(rejected);
  assert.equal(f.saved.user.uid, 'bob');
});
test('an expired challenge resets login without storing any credentials', async t => {
  const value = challenge(); value.mfa.expiresIn = 0.02;
  const f = fixture(t, () => reply(value));
  await assert.rejects(f.auth.signIn('a', 'pw'), /หมดอายุ/); assert.equal(f.states.at(-1), null); assert.equal(f.saved, null);
});

function pageFixture({ origin = SITE, opener = true, kind = 'login' } = {}) {
  const nodes = new Map(), sent = [], script = readFileSync('rust-backend/web/mfa.html', 'utf8').replace('{{WEB_ORIGINS}}', JSON.stringify([SITE])).match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  const $ = id => { if (!nodes.has(id)) nodes.set(id, { addEventListener() {} }); return nodes.get(id); };
  const popupParent = opener ? { postMessage: (data, target) => sent.push({ data, target }), focus() {} } : null;
  const context = vm.createContext({ URLSearchParams, Uint8Array, atob, btoa, document: { getElementById: $ }, history: { replaceState() {} },
    location: { pathname: '/v1/mfa/page', hash: `#ticket=${TICKET}&proof=${'c'.repeat(64)}&state=${'d'.repeat(64)}&kind=${kind}&webOrigin=${encodeURIComponent(origin)}` }, window: { opener: popupParent } });
  vm.runInContext(script, context);
  return { $, sent, finish: () => vm.runInContext(`complete({code:'${CODE}'})`, context) };
}
test('API broker sends only a code to an allowlisted opener; untrusted or missing openers fail closed', () => {
  const f = pageFixture(); f.finish(); assert.equal(f.sent[0].target, SITE); assert.equal(f.sent[0].data.code, CODE);
  assert.equal(f.sent[0].data.type, 'campusmate:mfa-result'); assert.equal('accessToken' in f.sent[0].data, false);
  for (const opts of [{ origin: 'https://evil.test' }, { opener: false }, { kind: 'enroll' }]) {
    const blocked = pageFixture(opts); assert.equal(blocked.$('verify').disabled, true); assert.throws(blocked.finish); assert.equal(blocked.sent.length, 0);
  }
});

