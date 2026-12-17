import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { redact, sanitizeEvent } = require('../src/utils/startup-log-protocol.cjs');
const { createStartupLogMiddleware, ENDPOINT } = require('./startup-log-middleware.cjs');
const root = process.cwd();
const captureId = 'a'.repeat(24);

test('startup events admit only phase/boolean/version/timing metadata; account data is discarded', () => {
  const value = sanitizeEvent({ phase: 'auth-state', elapsedMs: 12.6, uid: 'private-id', token: 'secret', meta: {
    ready: true, signedIn: true, email: 'private@example.test', token: 'secret', sdk: '58.0.0', expoGo: '58.0.7', workletsCPP: '0.13.0', os: '26.1', screen: '/chat/private-room', lagMs: Infinity,
  } });
  assert.deepEqual(value, { phase: 'auth-state', elapsedMs: 13, meta: { ready: true, signedIn: true, sdk: '58.0.0', expoGo: '58.0.7', os: '26.1', workletsCPP: '0.13.0' } });
  assert.equal(sanitizeEvent({ phase: 'send-private-message', meta: {} }), null);
  assert.equal(JSON.stringify(value).includes('private'), false);
});

test('error text redacts credentials, emails and URL queries while retaining the stack position', () => {
  const text = redact('TypeError accessToken="secret123" Bearer othersecret person@example.test https://device.local:8082/index.bundle?token=secret:123:4');
  assert.doesNotMatch(text, /secret123|othersecret|person@example|device.local|token=/);
  assert.match(text, /index\.bundle:123:4/);
  const error = sanitizeEvent({ phase: 'js-error', error: { name: 'TypeError', message: 'password: secret', stack: 'x'.repeat(9000) } });
  assert.equal(error.error.stack.length, 2400);
  assert.doesNotMatch(error.error.message, /secret/);
  assert.equal(sanitizeEvent({ phase: 'home-mounted', error: { message: 'private' } }).error, undefined);
});

test('capture destination must stay inside the project diagnostic directory', () => {
  assert.throws(() => createStartupLogMiddleware({ root, directory: path.join(root, '..', 'foreign'), captureId }));
  assert.throws(() => createStartupLogMiddleware({ root, directory: path.join(root, 'artifacts/ios-startup-logs'), captureId }));
});

test('Metro collector requires the session header, bounds requests, and writes sanitized ordered events', () => {
  const base = path.join(root, 'artifacts/ios-startup-logs');
  fs.mkdirSync(base, { recursive: true });
  const directory = fs.mkdtempSync(path.join(base, 'test-'));
  try {
    const middleware = createStartupLogMiddleware({ root, directory, captureId });
    function call({ url = ENDPOINT, method = 'POST', id = captureId, body = '{}' } = {}) {
      const request = new EventEmitter(); request.url = url; request.method = method;
      request.headers = { 'x-campusmate-startup-session': id };
      const response = { statusCode: 200, writableEnded: false, end() { this.writableEnded = true; } };
      let next = false;
      middleware(request, response, () => { next = true; });
      request.emit('data', Buffer.from(body)); request.emit('end');
      return { response, next };
    }
    assert.equal(call({ url: '/status' }).next, true);
    assert.equal(call({ method: 'GET' }).response.statusCode, 405);
    assert.equal(call({ id: 'wrong' }).response.statusCode, 403);
    assert.equal(call({ body: 'not json' }).response.statusCode, 400);
    assert.equal(call({ body: 'x'.repeat(17000) }).response.statusCode, 413);
    const body = JSON.stringify({ events: [{ phase: 'auth-state', meta: { ready: true, signedIn: true, uid: 'private-id' } }, { phase: 'heartbeat', meta: { lagMs: 321, framePending: true } }] });
    assert.equal(call({ body }).response.statusCode, 204);
    const records = fs.readFileSync(path.join(directory, 'startup.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(records.map(item => item.sequence), [1, 2]);
    assert.match(records[0].sourceHash, /^[a-f0-9]{64}$/);
    assert.equal(JSON.stringify(records).includes('private-id'), false);
    assert.equal(records[1].meta.framePending, true);
  } finally {
    // Delete only this exact test-owned directory, verified under the log root.
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(base));
    assert.match(path.basename(directory), /^test-/);
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

function clientHarness({ dev = true, platform = 'ios', id = captureId } = {}) {
  const babel = require('@babel/core'), presetRequire = createRequire(require.resolve('babel-preset-expo'));
  const code = babel.transformSync(fs.readFileSync('src/utils/startupDiagnostics.js', 'utf8'), {
    configFile: false, babelrc: false, plugins: [presetRequire('@babel/plugin-transform-modules-commonjs')],
  }).code;
  const timers = new Map(), intervals = new Map(), frames = new Map(), requests = [], originalCalls = [];
  let counter = 0, removed = 0, originCalls = 0;
  const original = (...args) => originalCalls.push(args);
  let currentHandler = original;
  const sandbox = {
    __DEV__: dev, process: { env: { EXPO_PUBLIC_STARTUP_CAPTURE_ID: id } }, AbortController,
    setTimeout(fn, delay) { const n = ++counter; timers.set(n, { fn, delay }); return n; }, clearTimeout(n) { timers.delete(n); },
    setInterval(fn) { const n = ++counter; intervals.set(n, fn); return n; }, clearInterval(n) { intervals.delete(n); },
    requestAnimationFrame(fn) { const n = ++counter; frames.set(n, fn); return n; }, cancelAnimationFrame(n) { frames.delete(n); },
    fetch(url, options) { requests.push({ url, options }); return Promise.resolve({ status: 204 }); },
    ErrorUtils: { getGlobalHandler: () => currentHandler, setGlobalHandler: handler => { currentHandler = handler; } },
  };
  const imports = {
    'react-native': { Platform: { OS: platform, Version: '26.1' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() { removed++; } }) } },
    'expo-constants': { __esModule: true, default: { expoVersion: '58.0.7', expoConfig: { sdkVersion: '58.0.0' } } },
    'expo/internal/bundle-origin': { getBundleOrigin() { originCalls++; return 'http://metro.local:8082'; } },
    './startup-log-protocol.cjs': { sanitizeEvent },
  };
  const module = { exports: {} };
  sandbox.module = module; sandbox.exports = module.exports;
  sandbox.require = name => { assert.ok(imports[name], name); return imports[name]; };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);
  return { api: module.exports, requests, intervals, frames, originalCalls, sandbox, original,
    get handler() { return currentHandler; }, get removed() { return removed; }, get originCalls() { return originCalls; },
    fireZeroTimers() { for (const [n, timer] of [...timers]) if (timer.delay === 0) { timers.delete(n); timer.fn(); } },
  };
}

test('production, Android and a normal Metro session never enable startup telemetry', () => {
  for (const options of [{ dev: false }, { platform: 'android' }, { id: '' }]) {
    const h = clientHarness(options); h.api.installStartupDiagnostics(); h.api.recordStartupPhase('home-mounted'); h.fireZeroTimers();
    assert.equal(h.requests.length, 0); assert.equal(h.intervals.size, 0); assert.equal(h.handler, h.original); assert.equal(h.originCalls, 0);
  }
});

test('diagnostic sessions send safe startup events to the actual bundle origin and install once', async () => {
  const h = clientHarness(); h.api.installStartupDiagnostics(); const handler = h.handler;
  h.api.installStartupDiagnostics(); assert.equal(h.handler, handler); assert.equal(h.intervals.size, 1);
  h.api.recordStartupPhase('auth-state', { ready: true, signedIn: true, token: 'private' });
  h.fireZeroTimers(); await Promise.resolve();
  assert.equal(h.requests.length, 1); assert.equal(h.requests[0].url, 'http://metro.local:8082/_campusmate/startup-diagnostics');
  const body = JSON.parse(h.requests[0].options.body);
  assert.deepEqual(body.events.map(item => item.phase), ['bundle-loaded', 'auth-state']);
  assert.equal(JSON.stringify(body).includes('private'), false);
  h.sandbox.__campusmateStartupDiagnostics.dispose(); assert.equal(h.intervals.size, 0); assert.equal(h.handler, h.original); assert.equal(h.removed, 1);
});

test('JS failures retain the original error handler and logging cannot replace the fatal error', () => {
  const h = clientHarness(); h.api.installStartupDiagnostics();
  const error = new TypeError('Cannot read property of null'); h.handler(error, true);
  assert.equal(h.originalCalls.length, 1); assert.equal(h.originalCalls[0][0], error); assert.equal(h.originalCalls[0][1], true);
  const hostile = { get name() { throw Error('Cannot inspect'); } }; h.handler(hostile, true);
  assert.equal(h.originalCalls.length, 2);
  const newerHandler = () => {}; h.sandbox.ErrorUtils.setGlobalHandler(newerHandler);
  h.sandbox.__campusmateStartupDiagnostics.dispose(); assert.equal(h.handler, newerHandler);
});

test('heartbeat and frame sampling stop completely when capture is disposed', () => {
  const h = clientHarness(); h.api.installStartupDiagnostics();
  for (const callback of h.intervals.values()) callback();
  assert.equal(h.frames.size, 1);
  h.sandbox.__campusmateStartupDiagnostics.dispose();
  assert.equal(h.frames.size, 0); assert.equal(h.intervals.size, 0);
});
