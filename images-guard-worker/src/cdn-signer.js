// Shared Instagram-style Signed CDN URL + Transformation Policy codec (cm-cdn-v1).
// Pure Web Standards (Web Crypto API) so it runs identically in Cloudflare Workers and Node.js.

export const SIGNING_VERSION = 'cm-cdn-v1';
export const DEFAULT_CCB = '1-0';
export const MAX_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days upper sanity bound

const HEX_EXP_RE = /^[0-9A-Fa-f]{8,12}$/;
const HEX_SIG_RE = /^[0-9a-f]{64}$/;
const VERSIONED_PATH_RE = /^\/v\/(t[0-9]+(?:\.[a-z0-9_-]{1,24})?)\/(.+)$/;

const FORMAT_MAP = {
  webp: 'image/webp',
  avif: 'image/avif',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  auto: 'auto',
};

const FIT_MAP = {
  sd: 'scale-down',
  cv: 'cover',
  ct: 'contain',
  cr: 'crop',
  pd: 'pad',
};

const FIT_REVERSE_MAP = {
  'scale-down': 'sd',
  cover: 'cv',
  contain: 'ct',
  crop: 'cr',
  pad: 'pd',
};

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

export function encodeBase64UrlJson(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeBase64UrlJson(value) {
  if (!value || typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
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

/**
 * Splits `/v/<tier>/<objectKey>` into `{ tier, objectKey, versioned }`,
 * or returns `{ tier: null, objectKey: pathname.slice(1), versioned: false }`.
 */
export function parseCdnPathname(pathname) {
  const match = VERSIONED_PATH_RE.exec(pathname);
  if (match) {
    return { tier: match[1], objectKey: match[2], versioned: true };
  }
  return { tier: null, objectKey: pathname.startsWith('/') ? pathname.slice(1) : pathname, versioned: false };
}

/**
 * Builds an Instagram-style `stp` token such as `dst-webp_w720_q80` or `dst-avif_w400_h400_fcv_q75`.
 */
export function buildStp({ format = 'webp', width, height, fit, quality, dpr } = {}) {
  if (format === 'orig') return 'orig';
  const normalizedFormat = format === 'jpeg' ? 'jpg' : String(format || 'webp').toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(FORMAT_MAP, normalizedFormat)) {
    throw new Error(`Unsupported format: ${format}`);
  }
  const parts = [`dst-${normalizedFormat}`];
  if (width !== undefined && width !== null) {
    const w = Math.round(Number(width));
    if (!Number.isInteger(w) || w < 32 || w > 2048) throw new Error('Invalid width');
    parts.push(`w${w}`);
  }
  if (height !== undefined && height !== null) {
    const h = Math.round(Number(height));
    if (!Number.isInteger(h) || h < 32 || h > 2048) throw new Error('Invalid height');
    parts.push(`h${h}`);
  }
  if (fit) {
    const shortFit = FIT_MAP[fit] ? fit : FIT_REVERSE_MAP[fit];
    if (!shortFit) throw new Error(`Unsupported fit: ${fit}`);
    if (shortFit !== 'sd') parts.push(`f${shortFit}`);
  }
  if (quality !== undefined && quality !== null) {
    const q = Math.round(Number(quality));
    if (!Number.isInteger(q) || q < 35 || q > 95) throw new Error('Invalid quality');
    parts.push(`q${q}`);
  }
  if (dpr !== undefined && dpr !== null) {
    const d = Math.round(Number(dpr));
    if (!Number.isInteger(d) || d < 1 || d > 3) throw new Error('Invalid dpr');
    if (d > 1) parts.push(`dpr${d}`);
  }
  return parts.join('_');
}

/**
 * Parses `stp` query parameter into normalized transform options.
 * Returns `{ original: true }` when omitted or `orig`, or `{ error }` on invalid syntax.
 */
export function parseStp(stp) {
  if (!stp || stp === 'orig') return { original: true, canonical: 'orig' };
  if (typeof stp !== 'string' || stp.length > 96 || !/^[a-z0-9_-]+$/i.test(stp)) {
    return { error: 'Invalid stp format' };
  }
  const tokens = stp.split('_').filter(Boolean);
  let format = null;
  let width = null;
  let height = null;
  let fit = 'scale-down';
  let quality = 80;
  let dpr = null;

  for (const token of tokens) {
    if (token.startsWith('dst-')) {
      const fmt = token.slice(4).toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(FORMAT_MAP, fmt)) {
        return { error: `Unsupported destination format: ${fmt}` };
      }
      format = fmt === 'jpeg' ? 'jpg' : fmt;
    } else if (/^w(\d{2,4})$/.test(token)) {
      const w = Number(token.slice(1));
      if (w < 32 || w > 2048) return { error: 'Width out of range (32..2048)' };
      width = w;
    } else if (/^h(\d{2,4})$/.test(token)) {
      const h = Number(token.slice(1));
      if (h < 32 || h > 2048) return { error: 'Height out of range (32..2048)' };
      height = h;
    } else if (/^f([a-z]{2})$/.test(token)) {
      const code = token.slice(1);
      if (!Object.prototype.hasOwnProperty.call(FIT_MAP, code)) {
        return { error: `Unsupported fit code: ${code}` };
      }
      fit = FIT_MAP[code];
    } else if (/^[qe](\d{2})$/.test(token)) {
      const q = Number(token.slice(1));
      if (q < 35 || q > 95) return { error: 'Quality out of range (35..95)' };
      quality = q;
    } else if (/^dpr([1-3])$/.test(token)) {
      dpr = Number(token.slice(3));
    } else if (/^tt\d+$/.test(token)) {
      // Optional Instagram-like transfer hint tag (signed, ignored by encoder)
    } else {
      return { error: `Unknown stp directive: ${token}` };
    }
  }

  if (!format && width === null && height === null) {
    return { error: 'stp requires at least format or dimension' };
  }

  const effectiveFormat = format || 'auto';
  return {
    original: false,
    format: effectiveFormat,
    mime: FORMAT_MAP[effectiveFormat],
    width,
    height,
    fit,
    quality,
    dpr,
    canonical: buildStp({ format: effectiveFormat, width, height, fit, quality, dpr }),
  };
}

/**
 * Resolves output MIME type from parsed `stp` and request `Accept` header.
 */
export function resolveOutputMime(parsedStp, acceptHeader = '') {
  if (!parsedStp || parsedStp.original) return null;
  if (parsedStp.mime !== 'auto') return parsedStp.mime;
  const accept = String(acceptHeader || '').toLowerCase();
  if (accept.includes('image/avif')) return 'image/avif';
  if (accept.includes('image/webp')) return 'image/webp';
  return 'image/jpeg';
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

/**
 * Generates an Instagram-style signed CampusMate CDN URL.
 */
export async function signCdnUrl({
  origin,
  tier,
  objectKey,
  stp,
  ccb = DEFAULT_CCB,
  efg,
  v,
  ttlSeconds = 21600,
  secret,
  now = Date.now(),
}) {
  const cleanOrigin = String(origin).replace(/\/$/, '');
  const cleanKey = String(objectKey).replace(/^\/+/, '');
  const pathname = tier ? `/v/${tier}/${cleanKey}` : `/${cleanKey}`;
  const expSeconds = Math.floor(now / 1000) + Math.max(1, Math.min(MAX_TTL_SECONDS, Math.floor(ttlSeconds)));
  const oe = formatHexExpiry(expSeconds);
  const efgValue = efg && typeof efg === 'object' ? encodeBase64UrlJson(efg) : (efg || '');
  const stpValue = stp || '';
  const ccbValue = ccb || '';
  const vValue = v !== undefined && v !== null ? String(v) : '';

  const message = buildCanonicalSigningString({
    pathname,
    stp: stpValue,
    ccb: ccbValue,
    efg: efgValue,
    v: vValue,
    oe,
  });

  const key = await importHmacKey(secret, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  const oh = bytesToHex(new Uint8Array(mac));

  const url = new URL(`${cleanOrigin}${pathname}`);
  if (stpValue) url.searchParams.set('stp', stpValue);
  if (ccbValue) url.searchParams.set('ccb', ccbValue);
  if (efgValue) url.searchParams.set('efg', efgValue);
  if (vValue) url.searchParams.set('v', vValue);
  url.searchParams.set('oe', oe);
  url.searchParams.set('oh', oh);
  return url.toString();
}

/**
 * Verifies an incoming CDN request URL's `oe` (hex expiry) and `oh` (HMAC-SHA256).
 * Uses constant-time Web Crypto verification (`crypto.subtle.verify`).
 */
export async function verifyCdnSignature(url, secret, now = Date.now()) {
  const parsedUrl = url instanceof URL ? url : new URL(url);
  const oeRaw = parsedUrl.searchParams.get('oe');
  const ohRaw = parsedUrl.searchParams.get('oh');

  if (!oeRaw || !ohRaw) {
    return { valid: false, reason: 'signature_required' };
  }

  const expSeconds = parseHexExpiry(oeRaw);
  if (!expSeconds) {
    return { valid: false, reason: 'invalid_expiry' };
  }

  const nowSeconds = Math.floor(now / 1000);
  if (expSeconds <= nowSeconds) {
    return { valid: false, reason: 'url_expired', expSeconds };
  }

  const ohNormalized = ohRaw.toLowerCase();
  if (!HEX_SIG_RE.test(ohNormalized)) {
    return { valid: false, reason: 'invalid_signature' };
  }

  const sigBytes = hexToBytes(ohNormalized);
  if (!sigBytes) {
    return { valid: false, reason: 'invalid_signature' };
  }

  const trimmedSecret = typeof secret === 'string' ? secret.trim() : '';
  if (trimmedSecret.length < 16) {
    return { valid: false, reason: 'signing_key_not_configured' };
  }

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
      stp: parsedUrl.searchParams.get('stp') || '',
      ccb: parsedUrl.searchParams.get('ccb') || DEFAULT_CCB,
      efg: parsedUrl.searchParams.get('efg') || '',
      v: parsedUrl.searchParams.get('v') || '',
    };
  } catch {
    return { valid: false, reason: 'invalid_signature' };
  }
}
