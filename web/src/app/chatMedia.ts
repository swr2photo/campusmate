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
  uploadHeaders?: Record<string, string>;
};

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
  return ticket.downloadUrl;
}

const decryptedCache = new Map<string, string>();

/** Downloads and decrypts a chat media blob into an object URL for display or playback. */
export async function loadDecryptedMedia(
  mediaUrl: string,
  mediaType: 'image' | 'audio',
  conversationKey: Uint8Array,
  audioMimeType?: string,
): Promise<string> {
  const cacheKey = `${mediaUrl}|${mediaType}|${audioMimeType ?? ""}`;
  const cached = decryptedCache.get(cacheKey);
  if (cached) return cached;
  const response = await fetch(mediaUrl, { redirect: 'error', cache: 'force-cache' });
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
