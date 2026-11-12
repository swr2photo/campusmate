import nacl from 'tweetnacl';
import * as Crypto from 'expo-crypto';
import { rpc, RUST_BACKEND, rustClient } from './rust/backend';
import { bytesToBase64, base64ToBytes } from './chatEncryptionService';
import * as SecureStore from 'expo-secure-store';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

const PIN_SALT_PREFIX = 'campusmate_pin_v1_';
const IDENTITY_STORAGE_PREFIX = 'campusmate_e2ee_identity_v1_';
const BACKUP_KDF = 'pbkdf2-sha256';
const BACKUP_ITERATIONS = 50_000;
const SERVER_SHARE_LENGTH = 32;
const SECURE_STORE_IDENTITY_OPTIONS = {
  // Supports access after the first unlock, not automatic iCloud Keychain sync.
  // SDK 58 SecureStore has no synchronizable option. Keep the existing service
  // and access group so previously stored identities remain readable.
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

function identityStorageKey(userId) {
  return `${IDENTITY_STORAGE_PREFIX}${String(userId).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
}

/**
 * Derives a 32-byte key from PIN for client-side encryption of the private key bundle.
 */
async function deriveLegacyEncryptionKey(pin, userId) {
  const input = `${PIN_SALT_PREFIX}:${userId}:${pin}`;
  let hashHex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
  // Historical v1 format: one digest plus five extra rounds. Recovery only;
  // changing this would permanently invalidate existing encrypted backups.
  for (let i = 0; i < 5; i++) {
    hashHex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${hashHex}:${i}:${pin}`);
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = parseInt(hashHex.substr(i * 2, 2), 16);
  }
  return bytes;
}

async function deriveEncryptionKey(pin, userId, salt, iterations = BACKUP_ITERATIONS) {
  return pbkdf2Async(sha256, new TextEncoder().encode(String(pin)),
    new TextEncoder().encode(JSON.stringify(['campusmate:key-backup:enc:v2', userId, salt])),
    { c: iterations, dkLen: nacl.secretbox.keyLength, asyncTick: 1000 });
}

/**
 * v3: a six-digit PIN alone falls to an offline search, so the bundle key also
 * needs a random share the server keeps sealed and returns only after a
 * correct, rate-limited PIN check. Neither half opens the bundle by itself.
 */
async function deriveSharedEncryptionKey(pin, userId, salt, serverShare, iterations = BACKUP_ITERATIONS) {
  const pinKey = await deriveEncryptionKey(pin, userId, salt, iterations);
  const material = new Uint8Array(pinKey.length + serverShare.length);
  material.set(pinKey);
  material.set(serverShare, pinKey.length);
  try {
    return hkdf(sha256, material, new TextEncoder().encode(salt),
      new TextEncoder().encode(`campusmate:key-backup:enc:v3:${userId}`), nacl.secretbox.keyLength);
  } finally {
    pinKey.fill(0);
    material.fill(0);
  }
}

function decodeServerShare(value) {
  const share = typeof value === 'string' ? base64ToBytes(value) : null;
  if (share?.length !== SERVER_SHARE_LENGTH) throw new Error('ข้อมูลสำรองกุญแจไม่ครบ กรุณาลองใหม่อีกครั้ง');
  return share;
}

function validatePinAndUser(pin, userId) {
  if (!/^\d{6}$/.test(String(pin))) throw new Error('รหัส PIN ต้องเป็นตัวเลข 6 หลัก');
  if (typeof userId !== 'string' || !userId.trim()) throw new Error('กรุณาเข้าสู่ระบบก่อนสำรองหรือกู้คืนกุญแจ');
}

function validateIdentity(identity) {
  if (typeof identity?.deviceId !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(identity.deviceId)
    || identity.secretKey?.length !== nacl.box.secretKeyLength
    || identity.publicKey?.length !== nacl.box.publicKeyLength
    || !nacl.verify(nacl.box.keyPair.fromSecretKey(identity.secretKey).publicKey, identity.publicKey)) {
    throw new Error('ข้อมูลกุญแจสำรองไม่ถูกต้อง');
  }
}

async function accountGuard(userId) {
  if (!RUST_BACKEND) return () => {};
  const client = rustClient();
  await client.ready();
  const version = client.sessionVersion;
  const assertCurrent = () => {
    if (client.user?.uid !== userId || client.sessionVersion !== version) {
      throw new Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มสำรองหรือกู้คืนกุญแจใหม่');
    }
  };
  assertCurrent();
  return assertCurrent;
}

/**
 * Domain-separated authentication proof, hashed with Argon2id by the server.
 * Keep this v1 proof for API/old-client compatibility. It is never used as the
 * encryption key; changing the encryption KDF does not change the verifier.
 */
async function computePinVerificationHash(pin, userId) {
  const input = `auth_proof:${PIN_SALT_PREFIX}:${userId}:${pin}`;
  return await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
}

/**
 * Backs up the current user's E2EE identity using a 6-digit PIN.
 */
export async function createPinBackup(pin, userId, identity) {
  validatePinAndUser(pin, userId);
  validateIdentity(identity);
  const assertCurrent = await accountGuard(userId);
  // Use the server share whenever this server can seal one.
  const status = await rpc('getKeyBackupStatus');
  assertCurrent();
  const serverShare = status?.serverShare === true ? Crypto.getRandomBytes(SERVER_SHARE_LENGTH) : null;
  const salt = bytesToBase64(Crypto.getRandomBytes(16));
  const encryptionKey = serverShare
    ? await deriveSharedEncryptionKey(pin, userId, salt, serverShare)
    : await deriveEncryptionKey(pin, userId, salt);
  const pinHash = await computePinVerificationHash(pin, userId);

  // Bundle the identity: deviceId, publicKey, secretKey
  const payload = JSON.stringify({
    v: 1,
    deviceId: identity.deviceId,
    publicKey: bytesToBase64(identity.publicKey),
    secretKey: bytesToBase64(identity.secretKey),
    backedUpAt: Date.now(),
  });

  const payloadBytes = new TextEncoder().encode(payload);
  const nonce = Crypto.getRandomBytes(nacl.secretbox.nonceLength);
  let ciphertext;
  try {
    ciphertext = nacl.secretbox(payloadBytes, nonce, encryptionKey);
  } finally {
    encryptionKey.fill(0);
    payloadBytes.fill(0);
  }

  const encryptedBundle = JSON.stringify({
    v: serverShare ? 3 : 2,
    kdf: BACKUP_KDF,
    iterations: BACKUP_ITERATIONS,
    salt,
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
  });

  assertCurrent();
  try {
    return await rpc('setKeyBackup', {
      pinHash,
      encryptedBundle,
      ...(serverShare ? { serverShare: bytesToBase64(serverShare) } : {}),
    });
  } finally {
    // The share leaves this device once, to the server that seals it.
    serverShare?.fill(0);
  }
}

/**
 * Checks whether the current user has an active key backup and whether attempts are locked.
 */
export async function getKeyBackupStatus() {
  return await rpc('getKeyBackupStatus');
}

/**
 * Which identity this device holds, without creating one: `null` when none is
 * stored or it cannot be parsed (the chat code replaces those with a fresh
 * key). Only the device id leaves this function, never key material.
 */
export async function peekLocalIdentity(userId) {
  const raw = await SecureStore.getItemAsync(identityStorageKey(userId), SECURE_STORE_IDENTITY_OPTIONS);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.deviceId !== 'string' || !parsed.deviceId
      || base64ToBytes(parsed.publicKey).length !== nacl.box.publicKeyLength
      || base64ToBytes(parsed.secretKey).length !== nacl.box.secretKeyLength) return null;
    return { deviceId: parsed.deviceId };
  } catch {
    return null;
  }
}

/**
 * Recovers E2EE identity using the 6-digit PIN and restores it into SecureStore.
 */
export async function recoverFromPinBackup(pin, userId) {
  validatePinAndUser(pin, userId);
  const assertCurrent = await accountGuard(userId);

  const pinHash = await computePinVerificationHash(pin, userId);
  const { encryptedBundle, serverShare: sealedShare } = await rpc('recoverKeyBackup', { pinHash });
  assertCurrent();

  if (!encryptedBundle) {
    throw new Error('ไม่พบข้อมูลกุญแจที่สำรองไว้');
  }

  if (typeof encryptedBundle !== 'string' || encryptedBundle.length > 16384) throw new Error('ข้อมูลสำรองกุญแจไม่ถูกต้อง');
  const bundle = JSON.parse(encryptedBundle);
  const legacy = bundle?.v === undefined || bundle?.v === 1;
  if (!legacy && (![2, 3].includes(bundle.v) || bundle.kdf !== BACKUP_KDF
    || typeof bundle.iterations !== 'number' || bundle.iterations < 10_000 || bundle.iterations > 1_000_000
    || typeof bundle.salt !== 'string' || base64ToBytes(bundle.salt).length !== 16)) {
    throw new Error('ไม่รองรับรูปแบบข้อมูลสำรองกุญแจนี้');
  }
  const nonce = base64ToBytes(bundle.nonce);
  const ciphertext = base64ToBytes(bundle.ciphertext);
  if (nonce.length !== nacl.secretbox.nonceLength || ciphertext.length < nacl.secretbox.overheadLength) {
    throw new Error('ข้อมูลสำรองกุญแจไม่ถูกต้อง');
  }
  let encryptionKey;
  if (legacy) encryptionKey = await deriveLegacyEncryptionKey(pin, userId);
  else if (bundle.v === 2) encryptionKey = await deriveEncryptionKey(pin, userId, bundle.salt, bundle.iterations);
  else {
    const share = decodeServerShare(sealedShare);
    try {
      encryptionKey = await deriveSharedEncryptionKey(pin, userId, bundle.salt, share, bundle.iterations);
    } finally {
      share.fill(0);
    }
  }
  assertCurrent();
  let decryptedBytes;
  try {
    decryptedBytes = nacl.secretbox.open(ciphertext, nonce, encryptionKey);
  } finally {
    encryptionKey.fill(0);
  }
  if (!decryptedBytes) {
    throw new Error('ถอดรหัสกุญแจไม่สำเร็จ รหัส PIN อาจไม่ถูกต้อง');
  }

  let identityData;
  try {
    identityData = JSON.parse(new TextDecoder().decode(decryptedBytes));
  } finally {
    decryptedBytes.fill(0);
  }
  if (identityData.v !== 1) throw new Error('ไม่รองรับรูปแบบกุญแจสำรองนี้');
  const restoredIdentity = {
    deviceId: identityData.deviceId,
    publicKey: base64ToBytes(identityData.publicKey),
    secretKey: base64ToBytes(identityData.secretKey),
  };
  validateIdentity(restoredIdentity);

  // Restore into SecureStore with keychainAccessible: AFTER_FIRST_UNLOCK
  const storageKey = identityStorageKey(userId);
  assertCurrent();
  await SecureStore.setItemAsync(
    storageKey,
    JSON.stringify({
      deviceId: restoredIdentity.deviceId,
      publicKey: identityData.publicKey,
      secretKey: identityData.secretKey,
    }),
    SECURE_STORE_IDENTITY_OPTIONS
  );

  return restoredIdentity;
}
