import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import nacl from 'tweetnacl';
import * as envelopeEviction from '../src/services/envelopeEviction.mjs';

const require = createRequire(import.meta.url), ts = require('typescript');
function load(path, modules) {
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => {
    if (!(name in modules)) throw Error(`Unmocked import ${name}`);
    return modules[name];
  }, module, module.exports);
  return module.exports;
}
const b64 = bytes => Buffer.from(bytes).toString('base64');
const identity = { deviceId: 'alice-phone', ...nacl.box.keyPair() };
const bobOld = { deviceId: 'bob-old', ...nacl.box.keyPair() };
const bobNew = { deviceId: 'bob-new', ...nacl.box.keyPair() };
const device = value => ({ [value.deviceId]: { publicKey: b64(value.publicKey) } });
function fixture({ conflict = false, switchAccount = false } = {}) {
  const calls = [];
  const client = { user: { uid: 'alice' }, sessionVersion: 1 };
  let conversation, attempts = 0;
  const profiles = [{ id: 'alice', encryptionDevices: device(identity) },
    { id: 'bob', encryptionDevices: { ...device(bobOld), ...device(bobNew) } }];
  const exports = load('src/services/chatEncryptionService.js', {
    '../utils/messageReply': {}, 'react-native': { Platform: { OS: 'ios' } },
    '@react-native-async-storage/async-storage': {}, 'tweetnacl': nacl,
    'expo-secure-store': { AFTER_FIRST_UNLOCK: 1, getItemAsync: async () => JSON.stringify({ deviceId: identity.deviceId, publicKey: b64(identity.publicKey), secretKey: b64(identity.secretKey) }) },
    'expo-crypto': { getRandomBytes: n => new Uint8Array(randomBytes(n)) },
    'firebase/firestore': {}, './dbService': { requireFirebase: () => { throw Error('Rust recovery must not use Firestore'); } },
    './secureDiscoveryService': {},
    './envelopeEviction.mjs': envelopeEviction,
    './rust/backend': { RUST_BACKEND: true, rustClient: () => client,
      waitForRustSession: async () => client.user?.uid,
      rpc: async (name, data) => {
        calls.push({ name, data });
        if (name === 'publishEncryptionDevice') return {};
        if (name === 'getConversation') return { conversation };
        if (name === 'getConversationEncryptionProfiles') {
          if (switchAccount) { client.user = { uid: 'someone-else' }; client.sessionVersion++; }
          return { profiles };
        }
        if (name === 'chatSaveEncryption') {
          attempts++;
          if (conflict && attempts === 1) {
            conversation.encryptionRevision++;
            throw Object.assign(Error('revision changed'), { code: 'functions/aborted' });
          }
          conversation.encryption = data.encryption;
          return {};
        }
        throw Error(`Unmocked RPC ${name}`);
      } },
  });
  const setup = exports.createConversationEncryption(['alice', 'bob'], { bob: { encryptionDevices: device(bobOld) } }, 'alice', identity);
  conversation = { participants: ['alice', 'bob'], encryption: setup.encryption, encryptionRevision: 3 };
  return { ...exports, calls, client, profiles, conversation, key: setup.conversationKey,
    run: (targetUserId = 'bob', newDeviceId = bobNew.deviceId) => exports.handlePeerKeyRecoveryRequest({ conversationId: 'room', targetUserId, newDeviceId }) };
}

test('Rust silent recovery wraps the existing room key for the server-authorized new device', async () => {
  const f = fixture();
  assert.equal(await f.run(), true);
  assert.equal(f.calls.find(call => call.name === 'chatSaveEncryption').data.revision, 3);
  assert.deepEqual(f.getConversationKey(f.conversation.encryption, 'bob', bobNew), f.key);
  assert.equal(await f.run(), true);
  assert.equal(f.calls.filter(call => call.name === 'chatSaveEncryption').length, 1);
});

test('outsiders, unpublished devices, and missing local envelopes cannot create or rotate room keys', async () => {
  const outsider = fixture(); assert.equal(await outsider.run('mallory'), false);
  const unknownDevice = fixture(); assert.equal(await unknownDevice.run('bob', 'not-published'), false);
  const noEnvelope = fixture(); delete noEnvelope.conversation.encryption.keyEnvelopes.alice;
  assert.equal(await noEnvelope.run(), false);
  for (const f of [outsider, unknownDevice, noEnvelope]) assert.equal(f.calls.some(call => call.name === 'chatSaveEncryption'), false);
});

test('concurrent envelope updates retry with the latest revision; account changes stop the write', async () => {
  const f = fixture({ conflict: true }); assert.equal(await f.run(), true);
  assert.deepEqual(f.calls.filter(call => call.name === 'chatSaveEncryption').map(call => call.data.revision), [3, 4]);
  const changed = fixture({ switchAccount: true }); assert.equal(await changed.run(), false);
  assert.equal(changed.calls.some(call => call.name === 'chatSaveEncryption'), false);
});

test('iOS registers the background task at entry and returns the native fetch result; Expo Go skips native registration', async () => {
  for (const [platform, available] of [['ios', true], ['android', true], ['ios', false], ['web', false]]) {
    let handler; const registrations = [];
    const task = available ? { isTaskDefined: () => false, defineTask: (_, callback) => { handler = callback; } } : null;
    load('src/services/notificationBackgroundTask.js', {
      './optionalTaskManager': { getTaskManager: () => task }, 'react-native': { Platform: { OS: platform } },
      './notificationConstants': { BACKGROUND_NOTIFICATION_TASK: 'task' },
      'expo-notifications': { registerTaskAsync: async name => registrations.push(name) },
      'react-native-notify-kit': { onBackgroundEvent: () => {} },
      './notificationService': { handleBackgroundNotificationTask: async () => 'new-data' },
    });
    assert.equal(registrations.length, available && platform !== 'web' ? 1 : 0);
    if (handler) assert.equal(await handler({ data: {} }), 'new-data');
  }
});

test('notification decoder accepts APNs data and native request wrappers without losing identifiers', () => {
  const { extractBackgroundNotificationData: decode } = load('src/services/notificationPayload.js', {});
  const data = { type: 'peer_key_request', conversationId: 'room', targetUserId: 'bob', newDeviceId: 'new' };
  for (const payload of [data, { data }, { request: { content: { data } } }, { content: { data } }, { data: { dataString: JSON.stringify(data) } }]) {
    const result = decode(payload);
    for (const [key, value] of Object.entries(data)) assert.equal(result[key], value);
  }
});

test('native sessions migrate to background-readable, device-bound Keychain storage', async () => {
  let storage; const writes = [], reads = [];
  const session = JSON.stringify({ user: { uid: 'alice' }, accessToken: 'synthetic-token' });
  const exported = load('src/services/rustBackendClient.js', {
    'expo/fetch': { fetch: () => { throw Error('No network needed'); } },
    'expo-secure-store': {
      AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 4,
      getItemAsync: async (key, options) => { reads.push({ key, options }); return session; },
      setItemAsync: async (...args) => writes.push(args), deleteItemAsync: async () => {},
    },
    'react-native': { Platform: { OS: 'ios' } },
    './rustBackendProtocol.mjs': { normalizeRustOrigin: () => 'https://example.test', createRustBackendClient: options => { storage = options.storage; return {}; } },
    './passkeyMfa': {},
  });
  exported.getRustBackendClient();
  assert.equal((await storage.read()).user.uid, 'alice');
  await storage.write({ user: { uid: 'alice' } });
  assert.equal(reads[0].options.keychainAccessible, 4);
  assert.equal(writes.length, 2);
  assert.ok(writes.every(([, , options]) => options.keychainAccessible === 4));
});
