export const DEFAULT_CAMPUS_WEB_ORIGIN = 'https://getcampusmate.app';
const PENDING_PROMO_STORAGE_KEY = 'campusmate_pending_promo_v1';
const MANUAL_CODE_REGEX = /^[A-Za-z0-9_-]{4,36}$/;

function isTrustedCampusUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'campusmate:') return true;
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'getcampusmate.app' ||
      host.endsWith('.getcampusmate.app') ||
      host === 'campusmate.app' ||
      host === 'campusmate-7f1ab.web.app' ||
      host === 'campusmate-7f1ab.firebaseapp.com' ||
      host === 'localhost' ||
      host === '127.0.0.1'
    );
  } catch {
    return false;
  }
}

export function extractCampusQrCandidate(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { valid: false, value: '', reason: 'กรุณาสแกน QR Code หรือกรอกโค้ด' };
  }
  if (trimmed.startsWith('CMQR1.')) {
    const parts = trimmed.split('.');
    if (parts.length === 3 && parts[1].length >= 8 && parts[2].length >= 16) {
      return { valid: true, value: trimmed };
    }
    return { valid: false, value: trimmed, reason: 'รูปแบบ QR Code ของ CampusMate ไม่สมบูรณ์' };
  }
  const qIndex = trimmed.indexOf('?');
  if (qIndex >= 0) {
    const query = trimmed.slice(qIndex + 1).split('#')[0] || '';
    const params = new URLSearchParams(query);
    const trustedHost = isTrustedCampusUrl(trimmed);
    for (const key of ['d', 'qr', 'promo', 'cmqr', 'ref']) {
      const candidate = (params.get(key) || '').trim();
      if (candidate.startsWith('CMQR1.')) {
        const parts = candidate.split('.');
        if (parts.length === 3 && parts[1].length >= 8 && parts[2].length >= 16) {
          return { valid: true, value: candidate };
        }
      }
      if (trustedHost && MANUAL_CODE_REGEX.test(candidate)) {
        return { valid: true, value: candidate.toUpperCase() };
      }
    }
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('promptpay') ||
    trimmed.includes('://') ||
    trimmed.includes('\n') ||
    trimmed.length > 48
  ) {
    return {
      valid: false,
      value: trimmed,
      reason: 'QR Code นี้ไม่ใช่คิวอาร์โค้ดพิเศษของ CampusMate',
    };
  }
  const code = trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 4 || code.length > 36) {
    return { valid: false, value: trimmed, reason: 'รหัสโปรโมชั่นต้องยาว 4-36 ตัวอักษร' };
  }
  return { valid: true, value: code };
}

function normalizeOrigin(origin, fallbackOrigin = DEFAULT_CAMPUS_WEB_ORIGIN) {
  const chosen = String(origin || fallbackOrigin).trim().replace(/\/+$/, '');
  return chosen || DEFAULT_CAMPUS_WEB_ORIGIN;
}

export function buildCampusShareLink(qrPayload, origin) {
  const checked = extractCampusQrCandidate(qrPayload);
  const token = checked.valid ? checked.value : String(qrPayload || '').trim();
  const browserOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : DEFAULT_CAMPUS_WEB_ORIGIN;
  const baseOrigin = normalizeOrigin(origin || browserOrigin);
  return `${baseOrigin}/promo?promo=${encodeURIComponent(token)}`;
}

export function buildCampusQrScanValue(qrPayload, origin = DEFAULT_CAMPUS_WEB_ORIGIN) {
  const checked = extractCampusQrCandidate(qrPayload);
  const token = checked.valid ? checked.value : String(qrPayload || '').trim();
  if (!token) return '';
  const url = `${normalizeOrigin(origin)}/promo?promo=${encodeURIComponent(token)}`;
  // Keep within QR Versions 1-15 byte capacity cleanly.
  return url.length <= 390 ? url : token;
}

export function extractPromoTokenFromSearch(search) {
  const params = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  for (const key of ['promo', 'qr', 'cmqr', 'ref', 'd']) {
    const raw = (params.get(key) || '').trim();
    if (!raw) continue;
    if (raw.startsWith('CMQR1.')) {
      const check = extractCampusQrCandidate(raw);
      if (check.valid) return check.value;
    } else if (MANUAL_CODE_REGEX.test(raw)) {
      return raw.toUpperCase();
    }
  }
  return '';
}

function decodeBase64UrlUtf8(input) {
  const normalized = String(input || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(padded, 'base64').toString('utf8');
  }
  if (typeof atob === 'function') {
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return '';
}

export function decodePublicCampusQrPreview(raw) {
  const checked = extractCampusQrCandidate(raw);
  if (!checked.valid) return null;
  const token = checked.value;
  if (token.startsWith('CMQR1.')) {
    try {
      const payloadPart = token.split('.')[1];
      const parsed = JSON.parse(decodeBase64UrlUtf8(payloadPart));
      const code = String(parsed?.c || '').trim().toUpperCase();
      const kind = parsed?.k === 'ref' ? 'ref' : 'promo';
      return { kind, code: code || 'CAMPUSMATE', token };
    } catch {
      return { kind: 'promo', code: 'CAMPUSMATE', token };
    }
  }
  return { kind: 'code', code: token, token };
}

export function savePendingPromo(raw) {
  const checked = extractCampusQrCandidate(raw);
  const token = checked.valid ? checked.value : '';
  if (!token || typeof window === 'undefined') return '';
  try {
    window.localStorage.setItem(
      PENDING_PROMO_STORAGE_KEY,
      JSON.stringify({ token, savedAt: Date.now() }),
    );
  } catch {}
  return token;
}

export function readPendingPromo(maxAgeMs = 7 * 86_400_000) {
  if (typeof window === 'undefined') return '';
  try {
    const raw = window.localStorage.getItem(PENDING_PROMO_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    const token = typeof parsed?.token === 'string' ? parsed.token.trim() : '';
    const savedAt = Number(parsed?.savedAt || 0);
    if (!token || (savedAt > 0 && Date.now() - savedAt > maxAgeMs)) {
      window.localStorage.removeItem(PENDING_PROMO_STORAGE_KEY);
      return '';
    }
    const checked = extractCampusQrCandidate(token);
    if (!checked.valid) {
      window.localStorage.removeItem(PENDING_PROMO_STORAGE_KEY);
      return '';
    }
    return checked.value;
  } catch {
    return '';
  }
}

export function clearPendingPromo() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PENDING_PROMO_STORAGE_KEY);
  } catch {}
}

export function formatRemainingPlusWindow(activeUntilMs, nowMs = Date.now()) {
  const diffMs = activeUntilMs - nowMs;
  if (diffMs <= 0) return 'หมดอายุแล้ว';
  const totalHours = Math.ceil(diffMs / 3_600_000);
  if (totalHours < 24) return `เหลือ ${totalHours} ชั่วโมง`;
  const days = Math.floor(diffMs / 86_400_000);
  const remHours = Math.floor((diffMs % 86_400_000) / 3_600_000);
  return remHours > 0 ? `เหลือ ${days} วัน ${remHours} ชม.` : `เหลือ ${days} วัน`;
}

export function formatThaiDateTime(ms) {
  return new Date(ms).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
