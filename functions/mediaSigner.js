import crypto from 'node:crypto';

export const SIGNING_VERSION = 'cm-cdn-v1';
export const DEFAULT_CCB = '1-0';
export const DEFAULT_IMAGE_TTL_SECONDS = 24 * 60 * 60;
export const DEFAULT_CHAT_TTL_SECONDS = 6 * 60 * 60;
export const MAX_TTL_SECONDS = 30 * 24 * 60 * 60;

export const DEFAULT_ORIGINS = {
  profile: 'https://images.getcampusmate.app',
  profileAliases: ['https://pub-73287d4af57d4e788f89d95e71d2ea70.r2.dev'],
  chat: 'https://media.getcampusmate.app',
  chatAliases: ['https://pub-50c04ae03d1b4222b7402a2b1ff02c62.r2.dev'],
  place: 'https://photos.getcampusmate.app',
};

export const MEDIA_PRESETS = {
  avatar_sm: 'dst-webp_w256_h256_fcv_q80',
  avatar_md: 'dst-webp_w512_q82',
  avatar: 'dst-webp_w512_q82',
  card: 'dst-webp_w720_q80',
  gallery: 'dst-webp_w720_q80',
  full: 'dst-webp_w1080_q85',
  place_thumb: 'dst-webp_w480_q78',
  place_full: 'dst-webp_w1080_q82',
  avif_card: 'dst-avif_w720_q75',
  avif_full: 'dst-avif_w1080_q78',
  jpg_full: 'dst-jpg_w1080_q85',
  auto_card: 'dst-auto_w720_q80',
  orig: '',
};

const AVATAR_KEY_RE = /^users\/[A-Za-z0-9_-]{1,128}\/avatar\.(?:jpe?g|png|webp)$/i;
const GALLERY_KEY_RE = /^profile_gallery\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128}\.(?:jpe?g|png|webp)$/i;
const CHAT_KEY_RE = /^chat_media\/[A-Za-z0-9_-]{1,256}\/[A-Za-z0-9_-]{1,160}\.enc$/;
const PLACE_KEY_RE = /^places\/spot-[a-z0-9-]{1,70}\/[a-f0-9]{64}(?:-320)?\.webp$/;
const VERSIONED_PATH_RE = /^\/v\/(t[0-9]+(?:\.[a-z0-9_-]{1,24})?)\/(.+)$/;

const FIT_CODES = {
  sd: 'sd',
  'scale-down': 'sd',
  cv: 'cv',
  cover: 'cv',
  ct: 'ct',
  contain: 'ct',
  cr: 'cr',
  crop: 'cr',
  pd: 'pd',
  pad: 'pd',
};

function cleanOrigin(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    return `https://${parsed.hostname.toLowerCase()}`;
  } catch {
    return null;
  }
}

export function formatHexExpiry(unixSeconds) {
  const sec = Math.floor(Number(unixSeconds));
  if (!Number.isSafeInteger(sec) || sec <= 0) throw new Error('Invalid expiry timestamp');
  return sec.toString(16).toUpperCase().padStart(8, '0');
}

export function stripVersionPrefix(pathname) {
  const match = VERSIONED_PATH_RE.exec(pathname || '');
  const key = match ? match[2] : String(pathname || '').replace(/^\/+/, '');
  if (!key || key.includes('..') || key.includes('//')) return null;
  return key;
}

export function stripSignedCdnUrl(raw) {
  if (typeof raw !== 'string') return raw;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return raw;
    const key = stripVersionPrefix(parsed.pathname);
    if (!key) return raw;
    const hasSigned = parsed.pathname.startsWith('/v/')
      || ['oe', 'oh', 'stp', 'ccb', 'efg'].some((p) => parsed.searchParams.has(p));
    if (!hasSigned) return raw;
    const v = parsed.searchParams.get('v');
    parsed.pathname = `/${key}`;
    parsed.search = '';
    if (v) parsed.searchParams.set('v', v);
    return parsed.toString();
  } catch {
    return raw;
  }
}

export function buildStpFromSpec(spec = {}) {
  if (!spec || typeof spec !== 'object') return '';
  if (spec.preset !== undefined && spec.preset !== null && spec.preset !== '') {
    if (!Object.prototype.hasOwnProperty.call(MEDIA_PRESETS, spec.preset)) {
      throw new Error(`Unsupported media preset: ${spec.preset}`);
    }
    return MEDIA_PRESETS[spec.preset];
  }
  const hasCustom = ['format', 'width', 'height', 'fit', 'quality', 'dpr'].some(
    (key) => spec[key] !== undefined && spec[key] !== null && spec[key] !== ''
  );
  if (!hasCustom) return '';
  const fmtRaw = String(spec.format || 'webp').toLowerCase();
  if (fmtRaw === 'orig') return '';
  const fmt = fmtRaw === 'jpeg' ? 'jpg' : fmtRaw;
  if (!['webp', 'avif', 'jpg', 'auto'].includes(fmt)) {
    throw new Error(`Unsupported format: ${spec.format}`);
  }
  const parts = [`dst-${fmt}`];
  if (spec.width !== undefined && spec.width !== null) {
    const w = Math.round(Number(spec.width));
    if (!Number.isInteger(w) || w < 32 || w > 2048) throw new Error('Invalid width');
    parts.push(`w${w}`);
  }
  if (spec.height !== undefined && spec.height !== null) {
    const h = Math.round(Number(spec.height));
    if (!Number.isInteger(h) || h < 32 || h > 2048) throw new Error('Invalid height');
    parts.push(`h${h}`);
  }
  if (spec.fit) {
    const code = FIT_CODES[String(spec.fit).toLowerCase()];
    if (!code) throw new Error(`Unsupported fit: ${spec.fit}`);
    if (code !== 'sd') parts.push(`f${code}`);
  }
  if (spec.quality !== undefined && spec.quality !== null) {
    const q = Math.round(Number(spec.quality));
    if (!Number.isInteger(q) || q < 35 || q > 95) throw new Error('Invalid quality');
    parts.push(`q${q}`);
  }
  if (spec.dpr !== undefined && spec.dpr !== null) {
    const d = Math.round(Number(spec.dpr));
    if (!Number.isInteger(d) || d < 1 || d > 3) throw new Error('Invalid dpr');
    if (d > 1) parts.push(`dpr${d}`);
  }
  return parts.join('_');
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

export function parseKnownMediaUrl(raw, env = process.env) {
  if (typeof raw !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const origin = `https://${parsed.hostname.toLowerCase()}`;
  const objectKey = stripVersionPrefix(parsed.pathname);
  if (!objectKey) return null;
  const v = parsed.searchParams.get('v') || '';

  const profileOrigin = cleanOrigin(env.PROFILE_MEDIA_ORIGIN || env.EXPO_PUBLIC_PROFILE_CDN_DOMAIN) || DEFAULT_ORIGINS.profile;
  const chatOrigin = cleanOrigin(env.CAMPUSMATE_R2_WORKER_DOMAIN || env.CLOUDFLARE_R2_CDN_DOMAIN) || DEFAULT_ORIGINS.chat;
  const placeOrigin = cleanOrigin(env.PLACE_PHOTOS_ORIGIN) || DEFAULT_ORIGINS.place;

  const profileHosts = new Set([profileOrigin, ...DEFAULT_ORIGINS.profileAliases]);
  const chatHosts = new Set([chatOrigin, ...DEFAULT_ORIGINS.chatAliases]);

  if (profileHosts.has(origin)) {
    if (AVATAR_KEY_RE.test(objectKey)) {
      return { kind: 'avatar', canonicalOrigin: profileOrigin, tier: 't1.avatar', objectKey, v };
    }
    if (GALLERY_KEY_RE.test(objectKey)) {
      return { kind: 'gallery', canonicalOrigin: profileOrigin, tier: 't1.gallery', objectKey, v };
    }
    return null;
  }

  if (chatHosts.has(origin) && CHAT_KEY_RE.test(objectKey)) {
    const room = objectKey.slice('chat_media/'.length).split('/')[0];
    return { kind: 'chat', canonicalOrigin: chatOrigin, tier: 't2.chat', objectKey, room, v: '' };
  }

  if (origin === placeOrigin && PLACE_KEY_RE.test(objectKey)) {
    return { kind: 'place', canonicalOrigin: placeOrigin, tier: 't3.place', objectKey, v: '' };
  }

  return null;
}

export function signCdnUrl({
  origin,
  tier,
  objectKey,
  stp = '',
  ccb = DEFAULT_CCB,
  efg = null,
  v = '',
  ttlSeconds = DEFAULT_IMAGE_TTL_SECONDS,
  secret,
  now = Date.now(),
}) {
  const trimmedSecret = typeof secret === 'string' ? secret.trim() : '';
  if (trimmedSecret.length < 16) throw new Error('Signing secret must be at least 16 characters');
  const clean = String(origin).replace(/\/$/, '');
  const cleanKey = String(objectKey).replace(/^\/+/, '');
  const pathname = tier ? `/v/${tier}/${cleanKey}` : `/${cleanKey}`;
  const ttl = Math.max(60, Math.min(MAX_TTL_SECONDS, Math.floor(ttlSeconds)));
  const expSeconds = Math.floor(now / 1000) + ttl;
  const oe = formatHexExpiry(expSeconds);
  const efgValue = efg && typeof efg === 'object'
    ? Buffer.from(JSON.stringify(efg)).toString('base64url')
    : (typeof efg === 'string' ? efg : '');
  const vValue = v !== undefined && v !== null ? String(v) : '';
  const stpValue = stp || '';
  const ccbValue = ccb || '';

  const message = buildCanonicalSigningString({
    pathname,
    stp: stpValue,
    ccb: ccbValue,
    efg: efgValue,
    v: vValue,
    oe,
  });
  const oh = crypto.createHmac('sha256', trimmedSecret).update(message).digest('hex');

  const url = new URL(`${clean}${pathname}`);
  if (stpValue) url.searchParams.set('stp', stpValue);
  if (ccbValue) url.searchParams.set('ccb', ccbValue);
  if (efgValue) url.searchParams.set('efg', efgValue);
  if (vValue) url.searchParams.set('v', vValue);
  url.searchParams.set('oe', oe);
  url.searchParams.set('oh', oh);
  return { url: url.toString(), expiresAt: expSeconds };
}

export function signMediaUrl(raw, { secret, spec, ttlSeconds, now = Date.now(), env = process.env } = {}) {
  const parsed = parseKnownMediaUrl(raw, env);
  if (!parsed) return null;
  let stp = '';
  if (parsed.kind !== 'chat') {
    const requested = buildStpFromSpec(spec);
    if (requested) {
      stp = requested;
    } else if (!(spec?.preset === 'orig' || spec?.format === 'orig')) {
      stp = parsed.kind === 'avatar'
        ? MEDIA_PRESETS.avatar_md
        : parsed.kind === 'place'
          ? MEDIA_PRESETS.place_full
          : MEDIA_PRESETS.full;
    }
  }
  const efg = stp ? { k: parsed.kind, p: stp } : { k: parsed.kind };
  const defaultTtl = parsed.kind === 'chat' ? DEFAULT_CHAT_TTL_SECONDS : DEFAULT_IMAGE_TTL_SECONDS;
  return signCdnUrl({
    origin: parsed.canonicalOrigin,
    tier: parsed.tier,
    objectKey: parsed.objectKey,
    stp,
    ccb: DEFAULT_CCB,
    efg,
    v: parsed.v,
    ttlSeconds: ttlSeconds ?? defaultTtl,
    secret,
    now,
  });
}
