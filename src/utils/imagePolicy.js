const CAMPUSMATE_CDN_HOSTS = new Set([
  'images.getcampusmate.app',
  'media.getcampusmate.app',
  'photos.getcampusmate.app',
  'pub-73287d4af57d4e788f89d95e71d2ea70.r2.dev',
  'pub-50c04ae03d1b4222b7402a2b1ff02c62.r2.dev',
]);

const VERSIONED_PATH_RE = /^\/v\/(t[0-9]+(?:\.[a-z0-9_-]{1,24})?)\/(.+)$/;
const HEX_EXP_RE = /^[0-9A-Fa-f]{8,12}$/;

export function isRemoteImageUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

export function isLocalImageUri(url) {
  return typeof url === 'string' && /^(file:\/\/|content:\/\/|data:)/i.test(url);
}

export function isCampusMateCdnUrl(url, deliveryHost) {
  if (!isRemoteImageUrl(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const hostname = parsed.hostname.toLowerCase();
    if (CAMPUSMATE_CDN_HOSTS.has(hostname)) return true;
    const configured = String(deliveryHost || process?.env?.EXPO_PUBLIC_PROFILE_CDN_DOMAIN || '')
      .replace(/^https:\/\//i, '')
      .replace(/\/$/, '')
      .toLowerCase();
    return Boolean(configured && hostname === configured);
  } catch {
    return false;
  }
}

export function parseSignedUrlExpiry(url) {
  if (!isRemoteImageUrl(url)) return null;
  try {
    const parsed = new URL(url);
    const oe = parsed.searchParams.get('oe');
    const oh = parsed.searchParams.get('oh');
    if (!oe || !oh || !HEX_EXP_RE.test(oe) || !/^[0-9a-f]{64}$/i.test(oh)) return null;
    const seconds = parseInt(oe, 16);
    return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
  } catch {
    return null;
  }
}

export function isSignedMediaUrlExpired(url, skewSeconds = 60, now = Date.now()) {
  if (!isCampusMateCdnUrl(url)) return false;
  const expSeconds = parseSignedUrlExpiry(url);
  if (!expSeconds) return true;
  return expSeconds <= Math.floor(now / 1000) + skewSeconds;
}

/**
 * Strips `/v/<tier>/` and Instagram-style signed query parameters (`stp`, `ccb`,
 * `efg`, `oe`, `oh`) while keeping `?v=` revision so local cache keys and
 * ownership checks remain stable across URL re-signing.
 */
export function canonicalizeMediaUrl(url) {
  if (!isRemoteImageUrl(url)) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return url;
    const match = VERSIONED_PATH_RE.exec(parsed.pathname);
    const hasSignedParams = ['oe', 'oh', 'stp', 'ccb', 'efg'].some((param) => parsed.searchParams.has(param));
    if (!match && !hasSignedParams) return url;
    const v = parsed.searchParams.get('v');
    parsed.pathname = match ? `/${match[2]}` : parsed.pathname;
    parsed.search = '';
    if (v) parsed.searchParams.set('v', v);
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Legacy Storage gallery links without a download token are denied; the same object is on the profile CDN. */
export function legacyProfileGalleryCdnUrl(url) {
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'firebasestorage.googleapis.com' || parsed.searchParams.has('token')) return null;
    const object = /^\/v0\/b\/[^/]+\/o\/(profile_gallery%2F[A-Za-z0-9_-]+%2F[A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(parsed.pathname)?.[1];
    return object ? `https://images.getcampusmate.app/${decodeURIComponent(object)}` : null;
  } catch { return null; }
}

export function rewriteProfileImageUrl(url, deliveryHost) {
  const legacyGallery = legacyProfileGalleryCdnUrl(url);
  if (legacyGallery) return legacyGallery;
  if (!isRemoteImageUrl(url) || !deliveryHost) return url;
  if (/[?&](?:x-amz-signature|signature|sig|oh)=/i.test(url)) return url;
  const host = String(deliveryHost).replace(/^https:\/\//i, '').replace(/\/$/, '').toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host) || !host.includes('.')) return url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'pub-73287d4af57d4e788f89d95e71d2ea70.r2.dev' || !parsed.pathname.startsWith('/users/')) return url;
    parsed.protocol = 'https:';
    parsed.hostname = host;
    parsed.port = '';
    return parsed.toString();
  } catch { return url; }
}

export function getR2AvatarOwnerId(uri, deliveryHost) {
  if (!isRemoteImageUrl(uri)) return null;
  try {
    const parsed = new URL(uri);
    const matchVersioned = VERSIONED_PATH_RE.exec(parsed.pathname);
    const effectivePath = matchVersioned ? `/${matchVersioned[2]}` : parsed.pathname;
    const match = effectivePath.match(/^\/users\/([^/]+)\/avatar\.(?:jpe?g|png|webp)$/i);
    if (!match) return null;
    const hostname = parsed.hostname.toLowerCase();
    const configuredHost = String(deliveryHost || '').replace(/^https:\/\//i, '').replace(/\/$/, '').toLowerCase();
    const isStorageHost = hostname.endsWith('.r2.dev') || hostname.endsWith('.workers.dev')
      || hostname.endsWith('.r2.cloudflarestorage.com');
    if (!isStorageHost && (!configuredHost || hostname !== configuredHost)) return null;
    return decodeURIComponent(match[1]);
  } catch { return null; }
}

export function normalizeImageVersion(version) {
  if (version === null || version === undefined || version === '') return 0;
  if (typeof version?.toMillis === 'function') return version.toMillis();
  if (version instanceof Date) return version.getTime();
  if (typeof version === 'object' && Number.isFinite(version.seconds)) {
    return version.seconds * 1000 + Math.floor((version.nanoseconds || 0) / 1e6);
  }
  if (Number.isFinite(Number(version))) return Number(version);
  const parsed = Date.parse(String(version));
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function getRemoteImageRequestUrl(url) {
  if (!isRemoteImageUrl(url)) return null;
  // Keep the storage URL exact. Adding a cache key makes some profiles load
  // and others fail, depending on whether the link already had a query.
  return url;
}

// Bound the longest side while preserving aspect ratio and never upscale.
export function imageResizeActions(width, height, maxDimension) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return [];
  if (Math.max(width, height) <= maxDimension) return [];
  return [{ resize: width >= height ? { width: maxDimension } : { height: maxDimension } }];
}

export function isEncryptedMediaUrl(url) {
  if (typeof url !== 'string') return false;
  try { return /\.enc(?:$|[?&#])/i.test(decodeURIComponent(url)); }
  catch { return /\.enc(?:$|[?&#])/i.test(url); }
}

// Plaintext cached from an encrypted object belongs to the key that opened it.
// Canonicalize signed CampusMate URLs so re-signing after expiry still hits the
// already-decrypted local file on disk.
export function getMediaCacheKey(url, mediaType, conversationKey) {
  if (!url) return null;
  const normalizedUrl = isCampusMateCdnUrl(url) ? canonicalizeMediaUrl(url) : url;
  if (!isEncryptedMediaUrl(normalizedUrl)) return `${mediaType}:${normalizedUrl}`;
  if (!(conversationKey instanceof Uint8Array) || conversationKey.length !== 32) return null;
  const keyIdentity = Array.from(conversationKey, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${mediaType}:${normalizedUrl}:${keyIdentity}`;
}
