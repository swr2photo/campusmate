import nacl from 'tweetnacl';
import { rpc } from './api';
import { base64ToBytes, bytesToBase64, type EncryptionIdentity } from './crypto';

const PIN_SALT_PREFIX = 'campusmate_pin_v1_';
const BACKUP_KDF = 'pbkdf2-sha256';
const BACKUP_ITERATIONS = 50_000;
const SERVER_SHARE_LENGTH = 32;
const STORAGE_PREFIX = 'campusmate_web_e2ee_identity_';

function utf8(value: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(value);
}

function freshBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', freshBytes(utf8(value)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function computePinVerificationHash(pin: string, userId: string): Promise<string> {
  return sha256Hex(`auth_proof:${PIN_SALT_PREFIX}:${userId}:${pin}`);
}

async function deriveEncryptionKey(pin: string, userId: string, salt: string, iterations: number): Promise<Uint8Array> {
  const baseKey = await crypto.subtle.importKey('raw', freshBytes(utf8(pin)), 'PBKDF2', false, ['deriveBits']);
  const info = JSON.stringify(['campusmate:key-backup:enc:v2', userId, salt]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: freshBytes(utf8(info)), iterations },
    baseKey,
    nacl.secretbox.keyLength * 8,
  );
  return new Uint8Array(bits);
}

async function deriveSharedEncryptionKey(
  pin: string,
  userId: string,
  salt: string,
  serverShare: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const pinKey = await deriveEncryptionKey(pin, userId, salt, iterations);
  const material = new Uint8Array(pinKey.length + serverShare.length);
  material.set(pinKey);
  material.set(serverShare, pinKey.length);
  try {
    const hkdfKey = await crypto.subtle.importKey('raw', freshBytes(material), 'HKDF', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: freshBytes(utf8(salt)),
        info: freshBytes(utf8(`campusmate:key-backup:enc:v3:${userId}`)),
      },
      hkdfKey,
      nacl.secretbox.keyLength * 8,
    );
    return new Uint8Array(bits);
  } finally {
    pinKey.fill(0);
    material.fill(0);
  }
}

function parseIdentity(raw: string): EncryptionIdentity | null {
  const parsed = JSON.parse(raw) as { deviceId?: unknown; publicKey?: unknown; secretKey?: unknown };
  if (typeof parsed.deviceId !== 'string' || typeof parsed.publicKey !== 'string' || typeof parsed.secretKey !== 'string') {
    return null;
  }
  const publicKey = base64ToBytes(parsed.publicKey);
  const secretKey = base64ToBytes(parsed.secretKey);
  if (publicKey.length !== nacl.box.publicKeyLength || secretKey.length !== nacl.box.secretKeyLength) return null;
  if (!nacl.verify(nacl.box.keyPair.fromSecretKey(secretKey).publicKey, publicKey)) return null;
  return { deviceId: parsed.deviceId, publicKey, secretKey };
}

export async function recoverWebIdentityWithPin(pin: string, userId: string): Promise<EncryptionIdentity> {
  if (!/^\d{6}$/.test(pin)) throw new Error('รหัส PIN ต้องเป็นตัวเลข 6 หลัก');
  const pinHash = await computePinVerificationHash(pin, userId);
  const { encryptedBundle, serverShare: sealedShare } = await rpc<{ encryptedBundle?: string; serverShare?: string | null }>(
    'recoverKeyBackup',
    { pinHash },
  );
  if (!encryptedBundle) throw new Error('ไม่พบข้อมูลกุญแจที่สำรองไว้');
  if (encryptedBundle.length > 16384) throw new Error('ข้อมูลสำรองกุญแจไม่ถูกต้อง');

  const bundle = JSON.parse(encryptedBundle) as {
    v?: number;
    kdf?: string;
    iterations?: number;
    salt?: string;
    nonce?: string;
    ciphertext?: string;
  };
  if (bundle.v !== 2 && bundle.v !== 3) throw new Error('ไม่รองรับรูปแบบข้อมูลสำรองกุญแจนี้');
  if (
    bundle.kdf !== BACKUP_KDF ||
    typeof bundle.iterations !== 'number' ||
    bundle.iterations < 10_000 ||
    bundle.iterations > 1_000_000 ||
    typeof bundle.salt !== 'string' ||
    base64ToBytes(bundle.salt).length !== 16 ||
    typeof bundle.nonce !== 'string' ||
    typeof bundle.ciphertext !== 'string'
  ) {
    throw new Error('ไม่รองรับรูปแบบข้อมูลสำรองกุญแจนี้');
  }

  const nonce = base64ToBytes(bundle.nonce);
  const ciphertext = base64ToBytes(bundle.ciphertext);
  if (nonce.length !== nacl.secretbox.nonceLength || ciphertext.length < nacl.secretbox.overheadLength) {
    throw new Error('ข้อมูลสำรองกุญแจไม่ถูกต้อง');
  }

  let encryptionKey: Uint8Array;
  if (bundle.v === 2) {
    encryptionKey = await deriveEncryptionKey(pin, userId, bundle.salt, bundle.iterations);
  } else {
    if (typeof sealedShare !== 'string') throw new Error('ข้อมูลสำรองกุญแจไม่ครบ กรุณาลองใหม่อีกครั้ง');
    const share = base64ToBytes(sealedShare);
    if (share.length !== SERVER_SHARE_LENGTH) throw new Error('ข้อมูลสำรองกุญแจไม่ครบ กรุณาลองใหม่อีกครั้ง');
    try {
      encryptionKey = await deriveSharedEncryptionKey(pin, userId, bundle.salt, share, bundle.iterations);
    } finally {
      share.fill(0);
    }
  }

  let plaintext: Uint8Array | null;
  try {
    plaintext = nacl.secretbox.open(ciphertext, nonce, encryptionKey);
  } finally {
    encryptionKey.fill(0);
  }
  if (!plaintext) throw new Error('ถอดรหัสกุญแจไม่สำเร็จ รหัส PIN อาจไม่ถูกต้อง');

  let identityData: { v?: number; deviceId?: string; publicKey?: string; secretKey?: string };
  try {
    identityData = JSON.parse(new TextDecoder().decode(plaintext));
  } finally {
    plaintext.fill(0);
  }
  if (identityData.v !== 1 || typeof identityData.deviceId !== 'string') {
    throw new Error('ไม่รองรับรูปแบบกุญแจสำรองนี้');
  }
  const identity = parseIdentity(
    JSON.stringify({
      deviceId: identityData.deviceId,
      publicKey: identityData.publicKey,
      secretKey: identityData.secretKey,
    }),
  );
  if (!identity) throw new Error('ข้อมูลกุญแจสำรองไม่ถูกต้อง');

  try {
    localStorage.setItem(
      `${STORAGE_PREFIX}${userId}`,
      JSON.stringify({
        deviceId: identity.deviceId,
        publicKey: bytesToBase64(identity.publicKey),
        secretKey: bytesToBase64(identity.secretKey),
      }),
    );
  } catch {
    throw new Error('เบราว์เซอร์นี้ไม่อนุญาตให้บันทึกกุญแจ กรุณาเปิดการจัดเก็บข้อมูลแล้วลองใหม่');
  }
  return identity;
}

export function hasStoredWebIdentity(userId: string): boolean {
  try {
    return Boolean(localStorage.getItem(`${STORAGE_PREFIX}${userId}`));
  } catch {
    return false;
  }
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

export async function createWebPinBackup(pin: string, userId: string, identity: EncryptionIdentity): Promise<void> {
  if (!/^\d{6}$/.test(pin)) throw new Error('รหัส PIN ต้องเป็นตัวเลข 6 หลัก');
  const status = await rpc<{ serverShare?: boolean }>('getKeyBackupStatus', {});
  const serverShare = status?.serverShare === true ? randomBytes(SERVER_SHARE_LENGTH) : null;
  const salt = bytesToBase64(randomBytes(16));
  const pinHash = await computePinVerificationHash(pin, userId);
  const encryptionKey = serverShare
    ? await deriveSharedEncryptionKey(pin, userId, salt, serverShare, BACKUP_ITERATIONS)
    : await deriveEncryptionKey(pin, userId, salt, BACKUP_ITERATIONS);
  const payload = utf8(
    JSON.stringify({
      v: 1,
      deviceId: identity.deviceId,
      publicKey: bytesToBase64(identity.publicKey),
      secretKey: bytesToBase64(identity.secretKey),
      backedUpAt: Date.now(),
    }),
  );
  const nonce = randomBytes(nacl.secretbox.nonceLength);
  let ciphertext: Uint8Array;
  try {
    ciphertext = nacl.secretbox(payload, nonce, encryptionKey);
  } finally {
    encryptionKey.fill(0);
    payload.fill(0);
  }
  const encryptedBundle = JSON.stringify({
    v: serverShare ? 3 : 2,
    kdf: BACKUP_KDF,
    iterations: BACKUP_ITERATIONS,
    salt,
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
  });
  try {
    await rpc('setKeyBackup', {
      pinHash,
      encryptedBundle,
      ...(serverShare ? { serverShare: bytesToBase64(serverShare) } : {}),
    });
  } finally {
    serverShare?.fill(0);
  }
}