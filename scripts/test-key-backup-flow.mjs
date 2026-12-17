import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

function loadFlow(platform = 'ios', rustBackend = true) {
  const source = readFileSync('src/services/keyBackupFlow.js', 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  const stubs = {
    'react-native': { Platform: { OS: platform } },
    '@react-native-async-storage/async-storage': {
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
    },
    './chatEncryptionService': {
      bytesToBase64: (b) => Buffer.from(b).toString('base64'),
      clearConversationKeyCache: () => {},
      getOrCreateEncryptionIdentity: async () => ({ deviceId: 'dev-1', publicKey: new Uint8Array(32) }),
    },
    './keyBackupService': {
      createPinBackup: async () => ({ success: true }),
      getKeyBackupStatus: async () => ({ hasBackup: false }),
      peekLocalIdentity: async () => ({ deviceId: 'dev-1' }),
      recoverFromPinBackup: async () => ({ deviceId: 'restored-dev', publicKey: new Uint8Array(32), secretKey: new Uint8Array(32).fill(7) }),
    },
    './rust/backend': {
      RUST_BACKEND: rustBackend,
      rpc: async () => ({}),
      waitForRustSession: async () => 'alice',
    },
  };
  new Function('require', 'module', 'exports', code)((name) => {
    if (!(name in stubs)) throw new Error(`Unmocked import: ${name}`);
    return stubs[name];
  }, module, module.exports);
  return module.exports;
}

function makeDeps(overrides = {}) {
  const store = new Map();
  const rpcCalls = [];
  let cacheCleared = 0;
  let localIdentity = null;
  let backupStatus = { hasBackup: true, isLocked: false, remainingAttempts: 5 };

  const deps = {
    store,
    rpcCalls,
    get cacheCleared() { return cacheCleared; },
    set localIdentity(val) { localIdentity = val; },
    set backupStatus(val) { backupStatus = val; },
    storage: {
      getItem: async (k) => (store.has(k) ? store.get(k) : null),
      setItem: async (k, v) => { store.set(k, String(v)); },
      removeItem: async (k) => { store.delete(k); },
    },
    peekLocalIdentity: async () => localIdentity,
    getKeyBackupStatus: async () => {
      rpcCalls.push({ name: 'getKeyBackupStatus' });
      return backupStatus;
    },
    recoverFromPinBackup: async () => ({
      deviceId: 'restored-phone',
      publicKey: new Uint8Array(32).fill(3),
      secretKey: new Uint8Array(32).fill(9),
    }),
    createPinBackup: async (pin, uid, identity) => {
      rpcCalls.push({ name: 'createPinBackup', pin, uid, deviceId: identity.deviceId });
      return { success: true };
    },
    getOrCreateEncryptionIdentity: async () => localIdentity || {
      deviceId: 'fresh-phone',
      publicKey: new Uint8Array(32).fill(1),
      secretKey: new Uint8Array(32).fill(2),
    },
    clearConversationKeyCache: () => { cacheCleared += 1; },
    waitForSession: async () => 'alice',
    rpc: async (name, data) => {
      rpcCalls.push({ name, data });
      return {};
    },
    bytesToBase64: (b) => Buffer.from(b).toString('base64'),
    ...overrides,
  };
  return deps;
}

test('PIN sanitization and guessable-PIN rejection', () => {
  const flow = loadFlow();
  assert.equal(flow.sanitizePinInput('12a-34 5678'), '123456');
  for (const weak of ['000000', '777777', '121212', '123123', '123456', '654321', '890123', '210987']) {
    assert.equal(flow.isGuessablePin(weak), true, `Expected ${weak} to be rejected as guessable`);
    assert.match(flow.validateNewPin(weak, weak), /เดาง่าย/);
  }
  for (const strong of ['482917', '904728', '581036']) {
    assert.equal(flow.isGuessablePin(strong), false, `Expected ${strong} to be accepted`);
    assert.equal(flow.validateNewPin(strong, strong), null);
  }
  assert.match(flow.validateNewPin('12345', '12345'), /6 หลัก/);
  assert.match(flow.validateNewPin('482917', '482918'), /ไม่ตรงกัน/);
});

test('lockout formatting and recovery error mapping', () => {
  const flow = loadFlow();
  assert.equal(flow.formatWait(15), '15 นาที');
  assert.equal(flow.formatWait(60), '1 ชั่วโมง');
  assert.equal(flow.formatWait(75), '1 ชั่วโมง 15 นาที');

  const now = 1_700_000_000_000;
  const lock = flow.lockFromStatus({ isLocked: true, lockedUntil: now + 14 * 60_000 }, now);
  assert.equal(lock.retryAfterMinutes, 14);
  assert.match(lock.message, /14 นาที/);

  const lockedErr = flow.describeRecoveryError({
    code: 'functions/resource-exhausted',
    details: { reason: 'KEY_BACKUP_LOCKED', retryAfterMinutes: 15 },
  }, now);
  assert.equal(lockedErr.kind, 'locked');
  assert.equal(lockedErr.lock.retryAfterMinutes, 15);

  assert.equal(flow.describeRecoveryError({ code: 'functions/permission-denied', message: 'PIN ผิด' }).kind, 'wrong-pin');
  assert.equal(flow.describeRecoveryError({ code: 'functions/not-found' }).kind, 'missing');
  assert.equal(flow.describeRecoveryError({ code: 'functions/unavailable' }).kind, 'unavailable');
});

test('detectRestoreOffer skips network when local key exists, and preserves offer across AppContext auto-key creation', async () => {
  const flow = loadFlow();
  const deps = makeDeps();

  // 1. Device already has its key -> zero RPCs.
  deps.localIdentity = { deviceId: 'existing-phone' };
  const existing = await flow.detectRestoreOffer('alice', deps);
  assert.equal(existing.offer, false);
  assert.equal(deps.rpcCalls.length, 0);

  // 2. Keyless device signs in -> records marker and returns offer: true.
  deps.localIdentity = null;
  const firstCheck = await flow.detectRestoreOffer('alice', deps);
  assert.equal(firstCheck.offer, true);
  assert.equal(deps.rpcCalls.length, 1);

  // 3. AppContext's 3.5s deferred task creates a temporary fresh key on this device.
  //    The restore offer must still remain open, and creating a backup must be blocked
  //    so the user cannot accidentally overwrite the older backup on the server.
  deps.localIdentity = { deviceId: 'auto-created-temp-phone' };
  const stateAfterAutoKey = await flow.loadKeyBackupState('alice', deps);
  assert.equal(stateAfterAutoKey.restorable, true);
  await assert.rejects(
    () => flow.createBackupFromPin('482917', '482917', 'alice', deps),
    (err) => err.code === 'restore-pending'
  );

  // 4. Declining the restore clears the marker and allows backing up this device's key.
  await flow.declineRestore('alice', deps);
  const stateAfterDecline = await flow.loadKeyBackupState('alice', deps);
  assert.equal(stateAfterDecline.restorable, false);
  await flow.createBackupFromPin('482917', '482917', 'alice', deps);
  assert.equal(deps.rpcCalls.some((c) => c.name === 'createPinBackup'), true);
});

test('restoreFromPin restores key, retires replaced temporary device, handles 5-device limit, and zeroes secretKey', async () => {
  const flow = loadFlow();
  let secretKeyRef;
  let publishAttempts = 0;

  const deps = makeDeps({
    recoverFromPinBackup: async () => {
      const secretKey = new Uint8Array(32).fill(9);
      secretKeyRef = secretKey;
      // Simulate SecureStore now holding the restored identity
      deps.localIdentity = { deviceId: 'restored-phone' };
      return {
        deviceId: 'restored-phone',
        publicKey: new Uint8Array(32).fill(3),
        secretKey,
      };
    },
    rpc: async (name, data) => {
      deps.rpcCalls.push({ name, data });
      if (name === 'publishEncryptionDevice') {
        publishAttempts += 1;
        if (publishAttempts === 1) {
          throw Object.assign(new Error('Max 5 devices'), { code: 'functions/resource-exhausted' });
        }
      }
      if (name === 'listMyEncryptionDevices') {
        return {
          devices: [
            { deviceId: 'old-1' },
            { deviceId: 'old-2' },
            { deviceId: 'old-3' },
            { deviceId: 'old-4' },
            { deviceId: 'old-5' },
          ],
        };
      }
      return {};
    },
  });

  // Start with a keyless device that got a temporary device key before the user entered the PIN
  deps.localIdentity = null;
  await flow.detectRestoreOffer('alice', deps);
  deps.localIdentity = { deviceId: 'temp-phone' };

  const result = await flow.restoreFromPin('482917', 'alice', deps);
  assert.deepEqual(result, { deviceId: 'restored-phone', published: true });
  assert.equal(deps.cacheCleared, 1);
  assert.equal(secretKeyRef.every((b) => b === 0), true, 'secretKey buffer must be zeroed after restore');

  const rpcNames = deps.rpcCalls.map((c) => c.name);
  assert.deepEqual(rpcNames, [
    'getKeyBackupStatus',
    'removeEncryptionDevice', // retires temp-phone
    'publishEncryptionDevice', // hits 5-device cap
    'listMyEncryptionDevices',
    'removeEncryptionDevice', // retires oldest (old-1)
    'publishEncryptionDevice', // succeeds
  ]);
  assert.equal(deps.rpcCalls[1].data.deviceId, 'temp-phone');
  assert.equal(deps.rpcCalls[4].data.deviceId, 'old-1');
});
