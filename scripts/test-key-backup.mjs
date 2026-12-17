import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import nacl from 'tweetnacl';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

const require = createRequire(import.meta.url), ts = require('typescript');
const source = readFileSync('src/services/keyBackupService.js', 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const b64 = value => Buffer.from(value).toString('base64');
const bytes = value => new Uint8Array(Buffer.from(value, 'base64'));
const digest = value => createHash('sha256').update(value).digest('hex');
const identity = { deviceId: 'phone-original', ...nacl.box.keyPair() };
const pin = '012345', uid = 'alice';

function fixture({ native = false, swapOnRecovery = false, swapDuringKdf = false, serverShare = false } = {}) {
  let bundle, share;
  const calls = [], writes = [];
  const module = { exports: {} };
  const client = { ready: async () => ({ uid }), user: { uid }, sessionVersion: 1 };
  const modules = {
    tweetnacl: nacl,
    'expo-crypto': { CryptoDigestAlgorithm: { SHA256: 'SHA256' }, digestStringAsync: async (_, value) => digest(value), getRandomBytes: n => new Uint8Array(randomBytes(n)) },
    './chatEncryptionService': { bytesToBase64: b64, base64ToBytes: bytes },
    'expo-secure-store': { AFTER_FIRST_UNLOCK: 1, setItemAsync: async (...args) => writes.push(args) },
    '@noble/hashes/pbkdf2.js': { pbkdf2Async: swapDuringKdf ? async () => { client.user = { uid: 'bob' }; return new Uint8Array(32); } : pbkdf2Async }, '@noble/hashes/sha2.js': { sha256 }, '@noble/hashes/hkdf.js': { hkdf },
    './rust/backend': { RUST_BACKEND: native, rustClient: () => client, rpc: async (name, data) => {
      calls.push({ name, data });
      if (name === 'getKeyBackupStatus') return { hasBackup: Boolean(bundle), serverShare };
      if (name === 'setKeyBackup') { bundle = data.encryptedBundle; share = data.serverShare; return { success: true }; }
      if (swapOnRecovery) { client.user = { uid: 'bob' }; client.sessionVersion++; }
      return { encryptedBundle: bundle, serverShare: share };
    } },
  };
  new Function('require', 'module', 'exports', code)(name => {
    if (!(name in modules)) throw Error(`Unmocked ${name}`);
    return modules[name];
  }, module, module.exports);
  return { ...module.exports, calls, writes, get bundle() { return bundle; }, set bundle(value) { bundle = value; },
    get share() { return share; }, set share(value) { share = value; } };
}

function legacyBundle(payload = { v: 1, deviceId: identity.deviceId, publicKey: b64(identity.publicKey), secretKey: b64(identity.secretKey) }) {
  let hex = digest(`campusmate_pin_v1_:${uid}:${pin}`);
  for (let i = 0; i < 5; i++) hex = digest(`${hex}:${i}:${pin}`);
  const nonce = new Uint8Array(randomBytes(24));
  return JSON.stringify({ nonce: b64(nonce), ciphertext: b64(nacl.secretbox(new TextEncoder().encode(JSON.stringify(payload)), nonce, new Uint8Array(Buffer.from(hex, 'hex')))) });
}

test('salted PBKDF2 backup roundtrip: authentication proof cannot decrypt; storage namespace stays compatible', async () => {
  const f = fixture();
  await f.createPinBackup(pin, uid, identity);
  const sent = f.calls.find(call => call.name === 'setKeyBackup').data, bundle = JSON.parse(sent.encryptedBundle);
  assert.deepEqual(Object.keys(sent).sort(), ['encryptedBundle', 'pinHash']);
  assert.equal(sent.pinHash, digest(`auth_proof:campusmate_pin_v1_:${uid}:${pin}`));
  assert.equal(bundle.v, 2); assert.equal(bundle.kdf, 'pbkdf2-sha256'); assert.equal(bundle.iterations, 50_000);
  assert.equal(bytes(bundle.salt).length, 16);
  const key = new Uint8Array(pbkdf2Sync(pin, JSON.stringify(['campusmate:key-backup:enc:v2', uid, bundle.salt]), 50_000, 32, 'sha256'));
  assert.notEqual(Buffer.from(key).toString('hex'), sent.pinHash);
  assert.equal(nacl.secretbox.open(bytes(bundle.ciphertext), bytes(bundle.nonce), new Uint8Array(Buffer.from(sent.pinHash, 'hex'))), null);
  assert.equal(JSON.parse(new TextDecoder().decode(nacl.secretbox.open(bytes(bundle.ciphertext), bytes(bundle.nonce), key))).secretKey, b64(identity.secretKey));
  const restored = await f.recoverFromPinBackup(pin, uid);
  assert.deepEqual(restored.secretKey, identity.secretKey);
  assert.equal(f.writes[0][0], 'campusmate_e2ee_identity_v1_alice');
  assert.equal(f.writes[0][2].keychainAccessible, 1);
  assert.equal('synchronizable' in f.writes[0][2], false);
  assert.equal('accessGroup' in f.writes[0][2], false);
  await f.createPinBackup(pin, uid, identity);
  assert.notEqual(JSON.parse(f.bundle).salt, bundle.salt);
});

test('a changed account during derivation or recovery cannot upload or restore another account key', async () => {
  const create = fixture({ native: true, swapDuringKdf: true });
  await assert.rejects(create.createPinBackup(pin, uid, identity));
  assert.equal(create.calls.some(call => call.name === 'setKeyBackup'), false);
  const recover = fixture({ native: true, swapOnRecovery: true }); recover.bundle = legacyBundle();
  await assert.rejects(recover.recoverFromPinBackup(pin, uid));
  assert.equal(recover.writes.length, 0);
});

test('historical unversioned backups restore the exact existing identity', async () => {
  const f = fixture(); f.bundle = legacyBundle();
  const restored = await f.recoverFromPinBackup(pin, uid);
  assert.deepEqual(restored, identity);
  assert.equal(f.writes.length, 1);
});

test('wrong PIN/user and corrupt ciphertext never overwrite local identity', async () => {
  const f = fixture(); f.bundle = legacyBundle();
  await assert.rejects(f.recoverFromPinBackup('999999', uid));
  await assert.rejects(f.recoverFromPinBackup(pin, 'bob'));
  const bundle = JSON.parse(f.bundle); const encrypted = bytes(bundle.ciphertext); encrypted[0] ^= 1;
  f.bundle = JSON.stringify({ ...bundle, ciphertext: b64(encrypted) });
  await assert.rejects(f.recoverFromPinBackup(pin, uid));
  assert.equal(f.writes.length, 0);
});

test('unsupported KDF parameters and malformed/mismatched key pairs cannot be restored', async () => {
  const f = fixture();
  for (const value of [null, { v: 9 }, { v: 2, kdf: 'pbkdf2-sha256', iterations: 1e12, salt: b64(randomBytes(16)) }]) {
    f.bundle = JSON.stringify(value);
    await assert.rejects(f.recoverFromPinBackup(pin, uid));
  }
  f.bundle = legacyBundle({ v: 1, deviceId: identity.deviceId, publicKey: b64(randomBytes(32)), secretKey: b64(identity.secretKey) });
  await assert.rejects(f.recoverFromPinBackup(pin, uid));
  assert.equal(f.writes.length, 0);
  const before = f.calls.length;
  await assert.rejects(f.createPinBackup('123', uid, identity));
  await assert.rejects(f.createPinBackup(pin, '', identity));
  await assert.rejects(f.createPinBackup(pin, uid, { ...identity, publicKey: new Uint8Array(32) }));
  assert.equal(f.calls.length, before);
});

test('v3 backups need both the PIN and the server share; neither half opens the bundle', async () => {
  const f = fixture({ serverShare: true });
  await f.createPinBackup(pin, uid, identity);
  const sent = f.calls.find(call => call.name === 'setKeyBackup').data, bundle = JSON.parse(sent.encryptedBundle);
  assert.equal(bundle.v, 3);
  assert.equal(bundle.iterations, 50_000);
  const share = bytes(sent.serverShare);
  assert.equal(share.length, 32);
  assert.equal(sent.encryptedBundle.includes(sent.serverShare), false);
  const open = key => nacl.secretbox.open(bytes(bundle.ciphertext), bytes(bundle.nonce), key);
  const pinKey = new Uint8Array(pbkdf2Sync(pin, JSON.stringify(['campusmate:key-backup:enc:v2', uid, bundle.salt]), 50_000, 32, 'sha256'));
  // A database copy (bundle, no share): the PIN-derived key alone fails.
  assert.equal(open(pinKey), null);
  assert.equal(open(share), null);
  const key = hkdf(sha256, new Uint8Array([...pinKey, ...share]), new TextEncoder().encode(bundle.salt),
    new TextEncoder().encode(`campusmate:key-backup:enc:v3:${uid}`), 32);
  assert.equal(JSON.parse(new TextDecoder().decode(open(key))).secretKey, b64(identity.secretKey));
  assert.deepEqual(await f.recoverFromPinBackup(pin, uid), identity);
  // Without its share (or with another one) a v3 backup never restores.
  for (const value of [null, b64(randomBytes(32)), b64(randomBytes(8))]) {
    f.share = value;
    await assert.rejects(f.recoverFromPinBackup(pin, uid));
  }
  assert.equal(f.writes.length, 1);
});
