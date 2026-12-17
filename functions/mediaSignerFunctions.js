import { getFirestore } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import {
  buildStpFromSpec,
  DEFAULT_IMAGE_TTL_SECONDS,
  MAX_TTL_SECONDS,
  parseKnownMediaUrl,
  signMediaUrl,
} from './mediaSigner.js';

const MAX_SIGN_BATCH = 50;

export function createSignMediaUrlsHandler({ getDb = () => getFirestore(), getEnv = () => process.env, now = () => Date.now() } = {}) {
  return async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'ต้องเข้าสู่ระบบก่อนขอลิงก์สื่อ');
    }

    const env = getEnv();
    const secret = (env.MEDIA_SIGNING_KEY || env.R2_UPLOAD_SIGNING_KEY || '').trim();
    if (secret.length < 16) {
      throw new HttpsError('unavailable', 'ระบบเซ็นลิงก์สื่อยังไม่พร้อมใช้งาน');
    }

    const data = request.data || {};
    const urls = Array.isArray(data.urls) ? data.urls : [];
    if (!urls.length || urls.length > MAX_SIGN_BATCH || urls.some((u) => typeof u !== 'string' || u.length > 4096)) {
      throw new HttpsError('invalid-argument', 'จำนวนหรือรูปแบบลิงก์ไม่ถูกต้อง (1-50 รายการ)');
    }

    const spec = {
      preset: data.preset,
      format: data.format,
      width: data.width,
      height: data.height,
      fit: data.fit,
      quality: data.quality,
      dpr: data.dpr,
    };

    try {
      buildStpFromSpec(spec);
    } catch (err) {
      throw new HttpsError('invalid-argument', err?.message || 'พารามิเตอร์ปรับขนาดภาพไม่ถูกต้อง');
    }

    const ttlSeconds = Number.isFinite(Number(data.ttlSeconds))
      ? Math.max(60, Math.min(MAX_TTL_SECONDS, Math.floor(Number(data.ttlSeconds))))
      : undefined;

    const db = getDb();
    const roomAccessCache = new Map();
    const timestamp = now();
    const signed = {};

    for (const raw of urls) {
      const parsed = parseKnownMediaUrl(raw, env);
      if (!parsed) {
        signed[raw] = null;
        continue;
      }

      if (parsed.kind === 'chat') {
        let allowed = roomAccessCache.get(parsed.room);
        if (allowed === undefined) {
          allowed = await checkRoomMembership(db, uid, parsed.room);
          roomAccessCache.set(parsed.room, allowed);
        }
        if (!allowed) {
          signed[raw] = null;
          continue;
        }
      }

      const result = signMediaUrl(raw, { secret, spec, ttlSeconds, now: timestamp, env });
      signed[raw] = result ? result.url : null;
    }

    const effectiveTtl = ttlSeconds ?? DEFAULT_IMAGE_TTL_SECONDS;
    return {
      urls: signed,
      expiresAt: Math.floor(timestamp / 1000) + effectiveTtl,
    };
  };
}

async function checkRoomMembership(db, uid, room) {
  try {
    if (room.startsWith('group-')) {
      const groupId = room.slice('group-'.length);
      const snap = await db.collection('groupChats').doc(groupId).get();
      if (!snap.exists) return false;
      const members = snap.data()?.memberIds || [];
      return Array.isArray(members) && members.includes(uid);
    }
    const snap = await db.collection('conversations').doc(room).get();
    if (!snap.exists) return false;
    const participants = snap.data()?.participants || [];
    return Array.isArray(participants) && participants.includes(uid);
  } catch {
    return false;
  }
}

export const signMediaUrls = onCall(
  {
    region: 'asia-southeast1',
    maxInstances: 30,
    secrets: ['MEDIA_SIGNING_KEY', 'R2_UPLOAD_SIGNING_KEY'],
  },
  createSignMediaUrlsHandler()
);
