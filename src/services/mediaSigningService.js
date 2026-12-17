// Client-side batching & caching helper for Instagram-style Signed CDN URLs (`cm-cdn-v1`).
// Automatically batches concurrent requests within 25 ms into one `signMediaUrls` call,
// caches valid signed URLs in memory until 120 s before `oe` expires, and refreshes on 403.
import { getCallable } from './callableClient';
import {
  canonicalizeMediaUrl,
  isCampusMateCdnUrl,
  isSignedMediaUrlExpired,
  parseSignedUrlExpiry,
} from '../utils/imagePolicy';

const signedUrlCache = new Map(); // cacheKey -> { url, expiresAt }
const MAX_CACHE_ENTRIES = 600;
const REFRESH_SKEW_SECONDS = 120;
const BATCH_WINDOW_MS = 25;
const MAX_BATCH_SIZE = 50;

const pendingBatches = new Map(); // specKey -> { spec, timer, entries: Map<canonicalUrl, Array<{resolve, reject}>> }

function buildSpecKey(options = {}) {
  const { preset = '', format = '', width = '', height = '', fit = '', quality = '', dpr = '' } = options || {};
  return `${preset}|${format}|${width}|${height}|${fit}|${quality}|${dpr}`;
}

function cleanSpecPayload(options = {}) {
  const payload = {};
  if (options?.preset) payload.preset = options.preset;
  if (options?.format) payload.format = options.format;
  if (options?.width) payload.width = options.width;
  if (options?.height) payload.height = options.height;
  if (options?.fit) payload.fit = options.fit;
  if (options?.quality) payload.quality = options.quality;
  if (options?.dpr) payload.dpr = options.dpr;
  if (options?.ttlSeconds) payload.ttlSeconds = options.ttlSeconds;
  return payload;
}

function readCached(cacheKey, now = Date.now()) {
  const entry = signedUrlCache.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Math.floor(now / 1000) + REFRESH_SKEW_SECONDS) {
    signedUrlCache.delete(cacheKey);
    return null;
  }
  // LRU touch
  signedUrlCache.delete(cacheKey);
  signedUrlCache.set(cacheKey, entry);
  return entry.url;
}

function writeCached(cacheKey, url) {
  const exp = parseSignedUrlExpiry(url);
  if (!exp) return;
  signedUrlCache.delete(cacheKey);
  signedUrlCache.set(cacheKey, { url, expiresAt: exp });
  while (signedUrlCache.size > MAX_CACHE_ENTRIES) {
    const oldest = signedUrlCache.keys().next().value;
    if (oldest) signedUrlCache.delete(oldest);
  }
}

export function clearSignedMediaUrlCache() {
  signedUrlCache.clear();
  for (const batch of pendingBatches.values()) {
    clearTimeout(batch.timer);
    for (const waiters of batch.entries.values()) {
      waiters.forEach(({ resolve }) => resolve(null));
    }
  }
  pendingBatches.clear();
}

async function flushBatch(specKey) {
  const batch = pendingBatches.get(specKey);
  if (!batch) return;
  pendingBatches.delete(specKey);

  const canonicalUrls = [...batch.entries.keys()];
  const payload = cleanSpecPayload(batch.spec);
  const signer = getCallable('signMediaUrls', { timeout: 15000 });

  for (let i = 0; i < canonicalUrls.length; i += MAX_BATCH_SIZE) {
    const slice = canonicalUrls.slice(i, i + MAX_BATCH_SIZE);
    try {
      const response = await signer({ urls: slice, ...payload });
      const resultMap = response?.data?.urls || {};
      for (const canonical of slice) {
        const signed = typeof resultMap[canonical] === 'string' ? resultMap[canonical] : null;
        if (signed) writeCached(`${specKey}::${canonical}`, signed);
        const waiters = batch.entries.get(canonical) || [];
        waiters.forEach(({ resolve }) => resolve(signed));
      }
    } catch {
      for (const canonical of slice) {
        const waiters = batch.entries.get(canonical) || [];
        waiters.forEach(({ resolve }) => resolve(null));
      }
    }
  }
}

function enqueueSign(canonicalUrl, options = {}) {
  const specKey = buildSpecKey(options);
  return new Promise((resolve) => {
    let batch = pendingBatches.get(specKey);
    if (!batch) {
      batch = {
        spec: options,
        entries: new Map(),
        timer: setTimeout(() => { void flushBatch(specKey); }, BATCH_WINDOW_MS),
      };
      pendingBatches.set(specKey, batch);
    }
    const list = batch.entries.get(canonicalUrl) || [];
    list.push({ resolve });
    batch.entries.set(canonicalUrl, list);
    if (batch.entries.size >= MAX_BATCH_SIZE) {
      clearTimeout(batch.timer);
      void flushBatch(specKey);
    }
  });
}

function hasMatchingTransform(url, options) {
  if (!options || !Object.keys(cleanSpecPayload(options)).length) return true;
  if (options.format || options.width || options.height || options.preset) {
    // Let cache / signer issue the exact requested preset/transform.
    return false;
  }
  return true;
}

/**
 * Ensures a CampusMate CDN URL has a valid, unexpired `oe` + `oh` signature.
 * Non-CampusMate URLs (local files, Firebase Storage, Google/Spotify art) pass through untouched.
 */
export async function ensureSignedMediaUrl(url, options = {}) {
  if (!url || typeof url !== 'string' || !isCampusMateCdnUrl(url)) return url;

  const specKey = buildSpecKey(options);
  const canonical = canonicalizeMediaUrl(url);
  const cacheKey = `${specKey}::${canonical}`;

  const cached = readCached(cacheKey);
  if (cached) return cached;

  if (!isSignedMediaUrlExpired(url, REFRESH_SKEW_SECONDS) && hasMatchingTransform(url, options)) {
    writeCached(cacheKey, url);
    return url;
  }

  const fresh = await enqueueSign(canonical, options);
  return fresh || url;
}

/**
 * Forces a fresh signature for a URL (e.g. after HTTP 403 or load error).
 */
export async function refreshSignedMediaUrl(url, options = {}) {
  if (!url || typeof url !== 'string' || !isCampusMateCdnUrl(url)) return url;
  const specKey = buildSpecKey(options);
  const canonical = canonicalizeMediaUrl(url);
  signedUrlCache.delete(`${specKey}::${canonical}`);
  const fresh = await enqueueSign(canonical, options);
  return fresh || url;
}
