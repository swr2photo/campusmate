// Shared Instagram-style Signed CDN URL verifier (cm-cdn-v1) for encrypted chat media.
// Ciphertext (.enc) files are never image-transformed; only access expiry (oe) & HMAC (oh) are verified.

export const SIGNING_VERSION = 'cm-cdn-v1';
export const DEFAULT_CCB = '1-0';
export const MAX_TTL_SECONDS = 30 * 24 * 60 * 60;

const HEX_EXP_RE = /^[0-9A-Fa-f]{8,12}$/;
const HEX_SIG_RE = /^[0-9a-f]{64}$/;
const VERSIONED_PATH_RE = /^\/v\/(t[0-9]+(?:\.[a-z0-9_-]{1,24})?)\/(.+)$/;

export function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function formatHexExpiry(unixSeconds) {
  const sec = Math.floor(Number(unixSeconds));
  if (!Number.isSafeInteger(sec) || sec <= 0) throw new Error('Invalid expiry timestamp');
  return sec.toString(16).toUpperCase().padStart(8, '0');
}

export function parseHexExpiry(oe) {
  if (typeof oe !== 'string' || !HEX_EXP_RE.test(oe)) return null;
  const parsed = parseInt(oe, 16);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function parseCdnPathname(pathname) {
  const match = VERSIONED_PATH_RE.exec(pathname);
  if (match) {
    return { tier: match[1], objectKey: match[2], versioned: true };
  }
  return { tier: null, objectKey: pathname.startsWith('/') ? pathname.slice(1) : pathname, versioned: false };
}

export function buildCanonicalSigningString({ pathname, stp = '', ccb = '', efg = '', v = '', oe = '' }) {
  return [
    SIGNING_VERSION,
    pathname,
    `stp=${stp || ''}`,
    `ccb=${ccb || ''}`,
    `efg=${efg || ''}`,
    `v=${v || ''}`,
    `oe=${String(oe || '').toUpperCase()}`,
  ].join('\n');
}

async function importHmacKey(secret, usages) {
  const trimmed = typeof secret === 'string' ? secret.trim() : '';
  if (trimmed.length < 16) throw new Error('Signing secret must be at least 16 characters');
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(trimmed),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages
  );
}

export async function signCdnUrl({
  origin,
  tier = 't2.chat',
  objectKey,
  ccb = DEFAULT_CCB,
  efg = '',
  ttlSeconds = 21600,
  secret,
  now = Date.now(),
}) {
  const cleanOrigin = String(origin).replace(/\/$/, '');
  const cleanKey = String(objectKey).replace(/^\/+/, '');
  const pathname = tier ? `/v/${tier}/${cleanKey}` : `/${cleanKey}`;
  const expSeconds = Math.floor(now / 1000) + Math.max(1, Math.min(MAX_TTL_SECONDS, Math.floor(ttlSeconds)));
  const oe = formatHexExpiry(expSeconds);
  const ccbValue = ccb || '';
  const efgValue = efg || '';

  const message = buildCanonicalSigningString({
    pathname,
    stp: '',
    ccb: ccbValue,
    efg: efgValue,
    v: '',
    oe,
  });

  const key = await importHmacKey(secret, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  const oh = bytesToHex(new Uint8Array(mac));

  const url = new URL(`${cleanOrigin}${pathname}`);
  if (ccbValue) url.searchParams.set('ccb', ccbValue);
  if (efgValue) url.searchParams.set('efg', efgValue);
  url.searchParams.set('oe', oe);
  url.searchParams.set('oh', oh);
  return url.toString();
}

export async function verifyCdnSignature(url, secret, now = Date.now()) {
  const parsedUrl = url instanceof URL ? url : new URL(url);
  const oeRaw = parsedUrl.searchParams.get('oe');
  const ohRaw = parsedUrl.searchParams.get('oh');

  if (!oeRaw || !ohRaw) return { valid: false, reason: 'signature_required' };
  const expSeconds = parseHexExpiry(oeRaw);
  if (!expSeconds) return { valid: false, reason: 'invalid_expiry' };

  const nowSeconds = Math.floor(now / 1000);
  if (expSeconds <= nowSeconds) return { valid: false, reason: 'url_expired', expSeconds };

  const ohNormalized = ohRaw.toLowerCase();
  if (!HEX_SIG_RE.test(ohNormalized)) return { valid: false, reason: 'invalid_signature' };
  const sigBytes = hexToBytes(ohNormalized);
  if (!sigBytes) return { valid: false, reason: 'invalid_signature' };

  const trimmedSecret = typeof secret === 'string' ? secret.trim() : '';
  if (trimmedSecret.length < 16) return { valid: false, reason: 'signing_key_not_configured' };

  const message = buildCanonicalSigningString({
    pathname: parsedUrl.pathname,
    stp: parsedUrl.searchParams.get('stp') || '',
    ccb: parsedUrl.searchParams.get('ccb') || '',
    efg: parsedUrl.searchParams.get('efg') || '',
    v: parsedUrl.searchParams.get('v') || '',
    oe: oeRaw.toUpperCase(),
  });

  try {
    const key = await importHmacKey(trimmedSecret, ['verify']);
    const ok = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(message));
    if (!ok) return { valid: false, reason: 'invalid_signature' };
    return {
      valid: true,
      expSeconds,
      remainingSeconds: Math.max(0, expSeconds - nowSeconds),
    };
  } catch {
    return { valid: false, reason: 'invalid_signature' };
  }
}
