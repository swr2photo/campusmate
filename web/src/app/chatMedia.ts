import { BACKEND_ORIGIN, identityAccessToken, rpc } from './api';
import { decryptMediaBytes, encryptMediaBytes } from './crypto';
import { decryptedMediaBlob } from './mediaBlob.mjs';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const MAX_AUDIO_SECONDS = 120;

type UploadTicket = {
  success?: boolean;
  uploadUrl?: string;
  downloadUrl?: string;
  signedDownloadUrl?: string;
  uploadHeaders?: Record<string, string>;
};

const CAMPUSMATE_CDN_HOSTS = new Set([
  'images.getcampusmate.app',
  'media.getcampusmate.app',
  'photos.getcampusmate.app',
  'pub-73287d4af57d4e788f89d95e71d2ea70.r2.dev',
  'pub-50c04ae03d1b4222b7402a2b1ff02c62.r2.dev',
]);
const VERSIONED_CDN_PATH_RE = /^\/v\/t[0-9]+(?:\.[a-z0-9_-]{1,24})?\/(.+)$/;
const HEX_EXP_RE = /^[0-9A-Fa-f]{8,12}$/;
const signedMediaCache = new Map<string, { url: string; expiresAt: number }>();

function isCampusMateMediaUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && CAMPUSMATE_CDN_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function canonicalizeMediaUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || !CAMPUSMATE_CDN_HOSTS.has(parsed.hostname.toLowerCase())) return raw;
    const match = VERSIONED_CDN_PATH_RE.exec(parsed.pathname);
    const v = parsed.searchParams.get('v');
    parsed.pathname = match ? `/${match[1]}` : parsed.pathname;
    parsed.search = '';
    if (v) parsed.searchParams.set('v', v);
    return parsed.toString();
  } catch {
    return raw;
  }
}

function parseSignedExpirySeconds(raw: string): number | null {
  try {
    const parsed = new URL(raw);
    const oe = parsed.searchParams.get('oe');
    const oh = parsed.searchParams.get('oh');
    if (!oe || !oh || !HEX_EXP_RE.test(oe) || !/^[0-9a-f]{64}$/i.test(oh)) return null;
    const sec = parseInt(oe, 16);
    return Number.isSafeInteger(sec) && sec > 0 ? sec : null;
  } catch {
    return null;
  }
}

async function resolveSignedMediaUrl(mediaUrl: string, forceRefresh = false): Promise<string> {
  if (!isCampusMateMediaUrl(mediaUrl)) return mediaUrl;
  const canonical = canonicalizeMediaUrl(mediaUrl);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!forceRefresh) {
    const cached = signedMediaCache.get(canonical);
    if (cached && cached.expiresAt > nowSec + 120) return cached.url;
    const inlineExp = parseSignedExpirySeconds(mediaUrl);
    if (inlineExp && inlineExp > nowSec + 120) {
      signedMediaCache.set(canonical, { url: mediaUrl, expiresAt: inlineExp });
      return mediaUrl;
    }
  } else {
    signedMediaCache.delete(canonical);
  }
  const signed = await rpc<{ urls?: Record<string, string | null> }>('signMediaUrls', {
    urls: [canonical],
  });
  const fresh = signed?.urls?.[canonical];
  if (typeof fresh === 'string' && fresh) {
    const exp = parseSignedExpirySeconds(fresh) ?? nowSec + 3600;
    signedMediaCache.set(canonical, { url: fresh, expiresAt: exp });
    return fresh;
  }
  return mediaUrl;
}

const UNAVAILABLE_IMAGE_CHECK = 'ยังตรวจสอบภาพไม่ได้ในขณะนี้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง';

type ModerationResult = { isSafe?: boolean | null; status?: string; policyVersion?: number; message?: string };

/** Fail-closed image check on the Rust backend, matching the mobile chat upload path. */
async function verifyChatImage(file: Blob): Promise<void> {
  const token = await identityAccessToken();
  let result: ModerationResult = {};
  try {
    const response = await fetch(`${BACKEND_ORIGIN}/v1/media/moderate`, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      headers: { 'Content-Type': file.type || 'image/jpeg', Authorization: `Bearer ${token}` },
      body: file,
    });
    result = await response.json();
  } catch {
    throw new Error(UNAVAILABLE_IMAGE_CHECK);
  }
  if (result.status === 'blocked' && result.isSafe === false && result.policyVersion === 2) {
    throw new Error(result.message || 'ภาพนี้ยังไม่ผ่านเกณฑ์การใช้งาน');
  }
  if (result.status !== 'allowed' || result.isSafe !== true || result.policyVersion !== 2) {
    throw new Error(UNAVAILABLE_IMAGE_CHECK);
  }
}

/** Encrypts the file on-device, uploads the `.enc` blob to R2, and returns the download URL. */
export async function uploadEncryptedMedia(
  conversationId: string,
  file: Blob,
  mediaType: 'image' | 'audio',
  conversationKey: Uint8Array,
): Promise<string> {
  const limit = mediaType === 'image' ? MAX_IMAGE_BYTES : MAX_AUDIO_BYTES;
  if (file.size > limit) throw new Error(mediaType === 'image' ? 'รูปภาพต้องไม่เกิน 5 MB' : 'ไฟล์เสียงต้องไม่เกิน 10 MB');
  if (mediaType === 'image') await verifyChatImage(file);
  const raw = new Uint8Array(await file.arrayBuffer());
  const packed = encryptMediaBytes(raw, conversationKey);
  const ticket = await rpc<UploadTicket>('getR2ChatUploadUrl', {
    conversationId,
    mediaType,
    extension: 'enc',
    contentType: 'application/octet-stream',
    uploadProtocolVersion: 2,
  });
  if (!ticket.success || !ticket.uploadUrl || !ticket.downloadUrl) {
    throw new Error('ระบบสื่อในแชตยังไม่พร้อมใช้งาน');
  }
  const response = await fetch(ticket.uploadUrl, {
    method: 'PUT',
    redirect: 'error',
    headers: ticket.uploadHeaders ?? { 'Content-Type': 'application/octet-stream' },
    body: new Blob([packed.buffer as ArrayBuffer]),
  });
  if (!response.ok) throw new Error('อัปโหลดไฟล์สื่อไม่สำเร็จ');
  const canonicalDownload = canonicalizeMediaUrl(ticket.downloadUrl);
  if (ticket.signedDownloadUrl) {
    const exp = parseSignedExpirySeconds(ticket.signedDownloadUrl);
    if (exp) signedMediaCache.set(canonicalDownload, { url: ticket.signedDownloadUrl, expiresAt: exp });
  }
  return canonicalDownload;
}

const decryptedCache = new Map<string, string>();

/** Downloads and decrypts a chat media blob into an object URL for display or playback. */
export async function loadDecryptedMedia(
  mediaUrl: string,
  mediaType: 'image' | 'audio',
  conversationKey: Uint8Array,
  audioMimeType?: string,
): Promise<string> {
  const canonicalUrl = canonicalizeMediaUrl(mediaUrl);
  const cacheKey = `${canonicalUrl}|${mediaType}|${audioMimeType ?? ""}`;
  const cached = decryptedCache.get(cacheKey);
  if (cached) return cached;
  const fetchUrl = await resolveSignedMediaUrl(mediaUrl, false);
  let response = await fetch(fetchUrl, { redirect: 'error', cache: 'force-cache' });
  if (response.status === 403 && isCampusMateMediaUrl(mediaUrl)) {
    const refreshedUrl = await resolveSignedMediaUrl(mediaUrl, true);
    if (refreshedUrl && refreshedUrl !== fetchUrl) {
      response = await fetch(refreshedUrl, { redirect: 'error', cache: 'no-store' });
    }
  }
  if (!response.ok) throw new Error('ดาวน์โหลดไฟล์สื่อไม่สำเร็จ');
  const packed = new Uint8Array(await response.arrayBuffer());
  const plain = decryptMediaBytes(packed, conversationKey);
  const mime = mediaType === 'image' ? 'image/jpeg' : audioMimeType || 'audio/mp4';
  const url = URL.createObjectURL(decryptedMediaBlob(plain, mime));
  decryptedCache.set(cacheKey, url);
  return url;
}

/** Returns the KLIPY GIF proxy result (trending or search) through the Rust backend. */
export async function searchGifs(query: string): Promise<{ id: string; url: string; preview: string; title: string }[]> {
  const result = query.trim()
    ? await rpc<{ data?: { data?: unknown[] } }>('klipySearch', { type: 'gifs', q: query.trim(), per_page: 24, locale: 'th' })
    : await rpc<{ data?: { data?: unknown[] } }>('klipyTrending', { type: 'gifs', per_page: 24, locale: 'th' });
  const rows = (result.data?.data ?? []) as Array<Record<string, unknown>>;
  return rows.flatMap((row) => {
    const file = row.file as Record<string, Record<string, { url?: string } | undefined> | undefined> | undefined;
    const pick = (size: string, format: string) => file?.[size]?.[format]?.url;
    const url = pick('md', 'gif') ?? pick('hd', 'gif') ?? pick('md', 'webp') ?? pick('hd', 'webp');
    const preview = pick('sm', 'webp') ?? pick('sm', 'gif') ?? pick('xs', 'webp') ?? url;
    if (!url || !preview || typeof row.id !== 'string' && typeof row.id !== 'number') return [];
    return [{ id: String(row.id), url, preview, title: typeof row.title === 'string' ? row.title : 'GIF' }];
  });
}

export function isAllowedGifUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'static.klipy.com' || url.hostname.endsWith('.klipy.com') || url.hostname === new URL(BACKEND_ORIGIN).hostname);
  } catch {
    return false;
  }
}

export { identityAccessToken, MAX_AUDIO_SECONDS };
