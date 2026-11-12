// Screen logic for the E2EE PIN key backup: PIN rules, server error mapping,
// and the restore offer for a device that signs in without its chat key.
// A PIN only ever passes through here as an argument: nothing in this module
// stores, logs or returns it.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { bytesToBase64, clearConversationKeyCache, getOrCreateEncryptionIdentity } from './chatEncryptionService';
import { createPinBackup, getKeyBackupStatus, peekLocalIdentity, recoverFromPinBackup } from './keyBackupService';
import { RUST_BACKEND, rpc, waitForRustSession } from './rust/backend';

export const PIN_LENGTH = 6;
const PIN_PATTERN = /^\d{6}$/;
const OFFER_PREFIX = 'campusmate_key_restore_offer_v1_';

const defaultDeps = {
  storage: AsyncStorage,
  peekLocalIdentity,
  getKeyBackupStatus,
  recoverFromPinBackup,
  createPinBackup,
  getOrCreateEncryptionIdentity,
  clearConversationKeyCache: () => clearConversationKeyCache(),
  waitForSession: waitForRustSession,
  rpc,
  bytesToBase64,
};

/** The backup RPCs exist only on the Rust backend; the web build keeps its key elsewhere. */
export function keyBackupAvailable() {
  return RUST_BACKEND && Platform.OS !== 'web';
}

export function sanitizePinInput(text) {
  return String(text ?? '').replace(/\D/g, '').slice(0, PIN_LENGTH);
}

/** Repeated digits, straight runs and repeated short groups are the first PINs anyone tries. */
export function isGuessablePin(pin) {
  if (!PIN_PATTERN.test(pin)) return false;
  if (/^(\d)\1+$/.test(pin) || /^(\d\d)\1\1$/.test(pin) || /^(\d{3})\1$/.test(pin)) return true;
  const steps = new Set();
  for (let i = 1; i < pin.length; i++) steps.add((Number(pin[i]) - Number(pin[i - 1]) + 10) % 10);
  return steps.size === 1 && (steps.has(1) || steps.has(9));
}

/** The reason a new PIN cannot be used, or null. */
export function validateNewPin(pin, confirmation) {
  if (!PIN_PATTERN.test(pin)) return 'รหัส PIN ต้องเป็นตัวเลข 6 หลัก';
  if (isGuessablePin(pin)) return 'รหัส PIN นี้เดาง่ายเกินไป ลองใช้ตัวเลขที่ไม่เรียงกันและไม่ซ้ำกัน';
  if (confirmation !== pin) return 'รหัส PIN ทั้งสองช่องไม่ตรงกัน';
  return null;
}

export function formatWait(minutes) {
  const total = Math.max(1, Math.ceil(Number(minutes) || 1));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hours) return `${total} นาที`;
  return rest ? `${hours} ชั่วโมง ${rest} นาที` : `${hours} ชั่วโมง`;
}

export function lockMessage(minutes) {
  return `กรอกรหัส PIN ผิดหลายครั้ง ลองใหม่ได้ในอีก ${formatWait(minutes)}`;
}

/** Lock state from `getKeyBackupStatus()`, or null when a PIN may be tried now. */
export function lockFromStatus(status, now = Date.now()) {
  if (!status?.isLocked) return null;
  const until = Number(status.lockedUntil);
  const known = Number.isFinite(until) && until > now;
  const retryAfterMinutes = known ? Math.ceil((until - now) / 60_000) : 1;
  return { retryAfterMinutes, until: known ? until : now + 60_000, message: lockMessage(retryAfterMinutes) };
}

/** Lock state from a `KEY_BACKUP_LOCKED` error's `retryAfterMinutes`. */
export function lockFromMinutes(minutes, now = Date.now()) {
  const retryAfterMinutes = Math.max(1, Math.ceil(Number(minutes) || 1));
  return { retryAfterMinutes, until: now + retryAfterMinutes * 60_000, message: lockMessage(retryAfterMinutes) };
}

/** What the screen says about the attempts left before (or after) a lockout. */
export function attemptsMessage(status) {
  if (!status?.hasBackup || status.isLocked) return '';
  const remaining = Math.max(0, Math.floor(Number(status.remainingAttempts) || 0));
  if (!remaining) return 'ถ้ากรอกผิดอีกครั้ง จะถูกล็อกนานขึ้น';
  return `กรอกรหัส PIN ได้อีก ${remaining} ครั้ง`;
}

const errorCode = (error) => String(error?.code || '').replace(/^functions\//, '');

/** Maps a failed restore to something the screen can show and act on. */
export function describeRecoveryError(error, now = Date.now()) {
  if (error?.details?.reason === 'KEY_BACKUP_LOCKED') {
    const lock = lockFromMinutes(error.details.retryAfterMinutes, now);
    return { kind: 'locked', lock, message: lock.message };
  }
  switch (errorCode(error)) {
    case 'permission-denied':
      return { kind: 'wrong-pin', message: error.message || 'รหัส PIN ไม่ถูกต้อง' };
    case 'resource-exhausted':
      return { kind: 'busy', message: 'คำขอมากเกินไป กรุณารอสักครู่แล้วลองอีกครั้ง' };
    case 'not-found':
      return { kind: 'missing', message: 'ไม่พบข้อมูลสำรองกุญแจสำหรับบัญชีนี้' };
    case 'unavailable':
      return { kind: 'unavailable', message: error.message || 'ระบบกู้คืนกุญแจยังไม่พร้อม กรุณาลองใหม่ภายหลัง' };
    default:
      return { kind: 'error', message: error?.message || 'กู้คืนกุญแจไม่สำเร็จ ลองอีกครั้งนะ' };
  }
}

// ── Restore offer ──────────────────────────────────────────────────────────
// A device that signs in without a chat key gets a fresh one a few seconds
// later (AppContext), so "this device had no key" is written down before
// that happens. The marker then lasts until the user restores or declines,
// and while it is set this device must not back up its fresh key over the
// older one the server still holds.

const offerKey = (userId) => `${OFFER_PREFIX}${String(userId).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
const listeners = new Set();
const snoozed = new Set();

export function subscribeRestoreOffer(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emitOfferChange(userId) {
  listeners.forEach((listener) => {
    try { listener(userId); } catch { /* a listener's failure is its own */ }
  });
}

/** "ไว้ทีหลัง": hide the startup prompt until the next launch; the offer stays. */
export function snoozeRestoreOffer(userId) {
  snoozed.add(String(userId));
  emitOfferChange(userId);
}

export function isRestoreOfferSnoozed(userId) {
  return snoozed.has(String(userId));
}

async function readOffer(userId, storage) {
  try { return Boolean(await storage.getItem(offerKey(userId))); } catch { return false; }
}

async function clearOffer(userId, storage) {
  try { await storage.removeItem(offerKey(userId)); } catch { /* re-checked at next launch */ }
}

/**
 * Startup check. Returns `{ offer: true, status }` when this signed-in device
 * should be offered a restore. Skips the network when the device already had
 * its key and no offer is open, so a normal launch costs no RPC. Throws when
 * the status cannot be read (offline); the marker survives for the next try.
 */
export async function detectRestoreOffer(userId, deps = defaultDeps) {
  if (!userId) return { offer: false };
  const marked = await readOffer(userId, deps.storage);
  let local;
  try { local = await deps.peekLocalIdentity(userId); } catch { return { offer: false }; }
  if (local && !marked) return { offer: false };
  if (!marked) {
    try { await deps.storage.setItem(offerKey(userId), String(Date.now())); } catch { /* best effort */ }
  }
  if ((await deps.waitForSession()) !== userId) return { offer: false };
  const status = await deps.getKeyBackupStatus();
  if (!status?.hasBackup) {
    await clearOffer(userId, deps.storage);
    return { offer: false, status };
  }
  return { offer: true, status };
}

/**
 * Everything the backup screen needs. `restorable` means this device should
 * restore (or explicitly decline) before it may back up its own key.
 */
export async function loadKeyBackupState(userId, deps = defaultDeps) {
  const [marked, local, status] = await Promise.all([
    readOffer(userId, deps.storage),
    deps.peekLocalIdentity(userId).catch(() => undefined),
    deps.getKeyBackupStatus(),
  ]);
  const hasBackup = status?.hasBackup === true;
  if (!hasBackup && marked) await clearOffer(userId, deps.storage);
  return { status, restorable: hasBackup && (marked || local === null), hasLocalIdentity: Boolean(local) };
}

/** "ไม่กู้คืน": keep this device's new key and stop offering the old one. */
export async function declineRestore(userId, deps = defaultDeps) {
  await deps.storage.removeItem(offerKey(userId));
  emitOfferChange(userId);
}

/**
 * Backs up this device's chat key under a new PIN (replacing any earlier
 * backup and its attempt counter). Refuses while a restore is still open,
 * which would overwrite the only copy of the older key.
 */
export async function createBackupFromPin(pin, confirmation, userId, deps = defaultDeps) {
  const problem = validateNewPin(pin, confirmation);
  if (problem) throw Object.assign(new Error(problem), { code: 'invalid-pin' });
  if (await readOffer(userId, deps.storage)) {
    throw Object.assign(new Error('กู้คืนกุญแจเดิม หรือเลือกไม่กู้คืนก่อน จึงจะสำรองกุญแจของเครื่องนี้ได้'), { code: 'restore-pending' });
  }
  const identity = await deps.getOrCreateEncryptionIdentity(userId);
  return deps.createPinBackup(pin, userId, identity);
}

/**
 * Restores the backed-up key onto this device, then publishes it again and
 * retires the key it replaced (its secret is gone from this device).
 * Returns only the device id and whether the publish went through.
 */
export async function restoreFromPin(pin, userId, deps = defaultDeps) {
  const previous = await deps.peekLocalIdentity(userId).catch(() => null);
  const identity = await deps.recoverFromPinBackup(pin, userId);
  try {
    // The app may have written a fresh key between the restore's read and write.
    const stored = await deps.peekLocalIdentity(userId).catch(() => null);
    if (stored?.deviceId !== identity.deviceId) {
      throw new Error('เครื่องนี้สร้างกุญแจใหม่ระหว่างกู้คืน กรุณากู้คืนอีกครั้ง');
    }
    deps.clearConversationKeyCache();
    await clearOffer(userId, deps.storage);
    emitOfferChange(userId);
    let published = true;
    try {
      await republishDevice(identity, previous?.deviceId, deps);
    } catch {
      published = false;
    }
    return { deviceId: identity.deviceId, published };
  } finally {
    identity.secretKey?.fill?.(0);
  }
}

const MAX_DEVICES = 5;

async function republishDevice(identity, replacedDeviceId, { rpc: call, bytesToBase64: encode }) {
  if (replacedDeviceId && replacedDeviceId !== identity.deviceId) {
    // Peers would otherwise keep wrapping room keys for a key nobody holds.
    await call('removeEncryptionDevice', { deviceId: replacedDeviceId }).catch(() => {});
  }
  const publish = () => call('publishEncryptionDevice', { deviceId: identity.deviceId, publicKey: encode(identity.publicKey) });
  try {
    await publish();
  } catch (error) {
    if (errorCode(error) !== 'resource-exhausted') throw error;
    // The same code also means throttled: retire a device only when all slots are really taken.
    const { devices = [] } = await call('listMyEncryptionDevices');
    const oldest = devices.find((device) => device.deviceId !== identity.deviceId);
    if (devices.length < MAX_DEVICES || !oldest) throw error;
    await call('removeEncryptionDevice', { deviceId: oldest.deviceId });
    await publish();
  }
}
