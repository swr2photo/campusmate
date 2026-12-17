import {
  parseCdnPathname,
  parseStp,
  resolveOutputMime,
  verifyCdnSignature,
} from './cdn-signer.js';

const AVATAR_KEY_RE = /^users\/[A-Za-z0-9_-]{1,128}\/avatar\.(?:jpe?g|png|webp)$/i;
const GALLERY_KEY_RE = /^profile_gallery\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128}\.(?:jpe?g|png|webp)$/i;

const ALLOWED_REFERER_PATTERNS = [
  /^https?:\/\/(?:[a-z0-9-]+\.)*getcampusmate\.app(?::\d+)?$/i,
  /^https?:\/\/(?:[a-z0-9-]+\.)*web\.app(?::\d+)?$/i,
  /^https?:\/\/(?:[a-z0-9-]+\.)*firebaseapp\.com(?::\d+)?$/i,
  /^https?:\/\/localhost(?::\d+)?$/i,
  /^https?:\/\/127\.0\.0\.1(?::\d+)?$/i,
];

const IMMUTABLE_CACHE_SECONDS = 31536000;
const VERSIONED_AVATAR_CACHE_SECONDS = 86400;
const UNVERSIONED_AVATAR_CACHE_SECONDS = 3600;

function jsonError(status, error, message, extraHeaders = {}) {
  return new Response(JSON.stringify({ error, message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function isAllowedReferer(referer) {
  if (!referer) return true;
  try {
    const origin = new URL(referer).origin.toLowerCase();
    return ALLOWED_REFERER_PATTERNS.some((pattern) => pattern.test(origin));
  } catch {
    return false;
  }
}

function isValidProfileObjectKey(objectKey) {
  if (!objectKey || objectKey.includes('..') || objectKey.includes('//')) return false;
  return AVATAR_KEY_RE.test(objectKey) || GALLERY_KEY_RE.test(objectKey);
}

function resolveCacheTtls(objectKey, version, ccb) {
  const isImmutableGallery = GALLERY_KEY_RE.test(objectKey);
  if (ccb === '1-1') {
    return {
      edgeControl: 'public, max-age=300',
      maxClientSeconds: 300,
    };
  }
  if (isImmutableGallery) {
    return {
      edgeControl: `public, max-age=${IMMUTABLE_CACHE_SECONDS}, immutable`,
      maxClientSeconds: IMMUTABLE_CACHE_SECONDS,
    };
  }
  const seconds = version ? VERSIONED_AVATAR_CACHE_SECONDS : UNVERSIONED_AVATAR_CACHE_SECONDS;
  return {
    edgeControl: `public, max-age=${seconds}`,
    maxClientSeconds: seconds,
  };
}

function buildEdgeCacheKey(url, objectKey, resolvedMime, parsedStp, version) {
  const cacheUrl = new URL(`https://${url.host}/_cm_cache/${objectKey}`);
  if (parsedStp && !parsedStp.original) {
    cacheUrl.searchParams.set('fmt', resolvedMime || 'orig');
    if (parsedStp.width) cacheUrl.searchParams.set('w', String(parsedStp.width));
    if (parsedStp.height) cacheUrl.searchParams.set('h', String(parsedStp.height));
    if (parsedStp.fit && parsedStp.fit !== 'scale-down') cacheUrl.searchParams.set('fit', parsedStp.fit);
    if (parsedStp.quality) cacheUrl.searchParams.set('q', String(parsedStp.quality));
    if (parsedStp.dpr) cacheUrl.searchParams.set('dpr', String(parsedStp.dpr));
  } else {
    cacheUrl.searchParams.set('fmt', 'orig');
  }
  if (version) cacheUrl.searchParams.set('v', version);
  return new Request(cacheUrl.toString(), { method: 'GET' });
}

function applyClientHeaders(baseHeaders, { cacheStatus, transformLabel, colo, remainingSeconds, maxClientSeconds, varyAccept, origin }) {
  const headers = new Headers(baseHeaders);
  const clientMaxAge = Number.isFinite(remainingSeconds)
    ? Math.max(0, Math.min(remainingSeconds, maxClientSeconds))
    : maxClientSeconds;
  headers.set('Cache-Control', `private, max-age=${clientMaxAge}`);
  headers.set('X-CampusMate-Cache', cacheStatus);
  headers.set('X-CampusMate-Transform', transformLabel);
  headers.set('X-CampusMate-Edge', colo);
  headers.set('X-Content-Type-Options', 'nosniff');
  const varyParts = [];
  if (varyAccept) varyParts.push('Accept');
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Expose-Headers', 'ETag, Content-Length, X-CampusMate-Cache, X-CampusMate-Transform, X-CampusMate-Edge');
    varyParts.push('Origin');
  }
  if (varyParts.length) headers.set('Vary', varyParts.join(', '));
  return headers;
}

function getAllowedCorsOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return { allowed: true, origin: null };
  const allowed = new Set(String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean));
  if (allowed.has(origin) || ALLOWED_REFERER_PATTERNS.some((p) => p.test(origin))) {
    return { allowed: true, origin };
  }
  return { allowed: false, origin };
}

export async function handleImagesRequest(request, env, ctx, cache = globalThis.caches?.default) {
  const url = new URL(request.url);
  const colo = request.cf?.colo || 'EDGE';

  const cors = getAllowedCorsOrigin(request, env);
  if (!cors.allowed) {
    return jsonError(403, 'origin_forbidden', 'Origin is not allowed');
  }

  if (request.method === 'OPTIONS') {
    const headers = {
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Accept, If-None-Match',
      'Access-Control-Max-Age': '3600',
      'Cache-Control': 'no-store',
    };
    if (cors.origin) {
      headers['Access-Control-Allow-Origin'] = cors.origin;
      headers.Vary = 'Origin';
    }
    return new Response(null, { status: 204, headers });
  }

  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, {
      status: 405,
      headers: { Allow: 'GET, HEAD, OPTIONS', 'Cache-Control': 'no-store' },
    });
  }

  // Optional direct browser navigation block
  if (env.BLOCK_DIRECT_NAVIGATION === 'true') {
    const fetchDest = request.headers.get('Sec-Fetch-Dest');
    const fetchMode = request.headers.get('Sec-Fetch-Mode');
    if (fetchDest === 'document' || fetchMode === 'navigate') {
      return jsonError(403, 'access_denied', 'Direct browser navigation to CampusMate media is restricted.');
    }
  }

  // External website hotlink protection
  const referer = request.headers.get('Referer');
  if (referer && !isAllowedReferer(referer)) {
    return jsonError(403, 'hotlink_forbidden', 'Hotlinking CampusMate media from external websites is forbidden.');
  }

  const { objectKey } = parseCdnPathname(url.pathname);
  if (!isValidProfileObjectKey(objectKey)) {
    return jsonError(404, 'not_found', 'Media object not found.');
  }

  const enforceSigned = env.ENFORCE_SIGNED_URLS !== 'false';
  const signingSecret = env.MEDIA_SIGNING_KEY || env.R2_UPLOAD_SIGNING_KEY || '';
  const hasSigParams = url.searchParams.has('oe') || url.searchParams.has('oh');
  const stpParam = url.searchParams.get('stp') || '';
  const requestsTransform = Boolean(stpParam) && stpParam !== 'orig';

  let remainingSeconds;
  if (enforceSigned || hasSigParams || requestsTransform) {
    if (!signingSecret.trim()) {
      console.error(JSON.stringify({ message: 'missing_signing_key', worker: 'campusmate-images-guard' }));
      return jsonError(503, 'signing_key_not_configured', 'Media signing service is not configured.');
    }
    const verified = await verifyCdnSignature(url, signingSecret);
    if (!verified.valid) {
      return jsonError(
        403,
        verified.reason,
        verified.reason === 'url_expired'
          ? 'This signed media URL has expired.'
          : 'Invalid or missing media URL signature.'
      );
    }
    remainingSeconds = verified.remainingSeconds;
  }

  const parsedStp = parseStp(stpParam);
  if (parsedStp.error) {
    return jsonError(400, 'invalid_transform', parsedStp.error);
  }

  const resolvedMime = resolveOutputMime(parsedStp, request.headers.get('Accept') || '');
  const version = url.searchParams.get('v') || '';
  const ccb = url.searchParams.get('ccb') || '1-0';
  const { edgeControl, maxClientSeconds } = resolveCacheTtls(objectKey, version, ccb);
  const varyAccept = !parsedStp.original && parsedStp.format === 'auto';
  const transformLabel = parsedStp.original ? 'orig' : `${parsedStp.canonical}:${resolvedMime}`;

  // Strip oe/oh before Edge Cache lookup so all valid clients share one cached transformed copy.
  const cacheKey = buildEdgeCacheKey(url, objectKey, resolvedMime, parsedStp, version);
  const cached = cache ? await cache.match(cacheKey) : null;
  if (cached) {
    const etag = cached.headers.get('ETag');
    const ifNoneMatch = request.headers.get('If-None-Match');
    const clientHeaders = applyClientHeaders(cached.headers, {
      cacheStatus: 'HIT',
      transformLabel,
      colo,
      remainingSeconds,
      maxClientSeconds,
      varyAccept,
      origin: cors.origin,
    });
    if (etag && ifNoneMatch && ifNoneMatch.split(',').map((t) => t.trim()).includes(etag)) {
      return new Response(null, { status: 304, headers: clientHeaders });
    }
    return new Response(request.method === 'HEAD' ? null : cached.body, {
      status: cached.status,
      headers: clientHeaders,
    });
  }

  if (!env.AVATARS) {
    console.error(JSON.stringify({ message: 'missing_r2_binding', worker: 'campusmate-images-guard' }));
    return jsonError(503, 'storage_unavailable', 'Image storage binding is unavailable.');
  }

  const object = await env.AVATARS.get(objectKey);
  if (!object || !('body' in object)) {
    return jsonError(404, 'not_found', 'Media object not found.');
  }

  const sourceContentType = object.httpMetadata?.contentType || 'image/jpeg';
  let outputResponse = null;
  let effectiveTransformLabel = transformLabel;

  if (!parsedStp.original && env.IMAGES) {
    try {
      let pipeline = env.IMAGES.input(object.body);
      const transformOpts = {};
      if (parsedStp.width) transformOpts.width = parsedStp.width;
      if (parsedStp.height) transformOpts.height = parsedStp.height;
      if (parsedStp.fit) transformOpts.fit = parsedStp.fit;
      if (parsedStp.dpr) transformOpts.dpr = parsedStp.dpr;
      if (Object.keys(transformOpts).length > 0) {
        pipeline = pipeline.transform(transformOpts);
      }
      const rendered = await pipeline.output({
        format: resolvedMime || 'image/webp',
        quality: parsedStp.quality || 80,
      });
      const imgRes = rendered.response();
      const edgeHeaders = new Headers(imgRes.headers);
      edgeHeaders.set('Cache-Control', edgeControl);
      if (object.httpEtag) {
        edgeHeaders.set('ETag', `"${object.httpEtag.replace(/"/g, '')}-${parsedStp.canonical}-${resolvedMime}"`);
      }
      if (object.uploaded) edgeHeaders.set('Last-Modified', object.uploaded.toUTCString());
      edgeHeaders.set('X-Content-Type-Options', 'nosniff');
      outputResponse = new Response(imgRes.body, { status: 200, headers: edgeHeaders });
    } catch (err) {
      console.error(JSON.stringify({
        message: 'image_transform_failed_fallback_to_original',
        error: err instanceof Error ? err.message : String(err),
        transform: parsedStp.canonical,
      }));
      // Re-open R2 stream cleanly without buffering bytes in memory.
      const fallbackObj = await env.AVATARS.get(objectKey);
      if (!fallbackObj || !('body' in fallbackObj)) {
        return jsonError(404, 'not_found', 'Media object not found.');
      }
      effectiveTransformLabel = 'fallback-orig';
      const fallbackHeaders = new Headers({
        'Content-Type': fallbackObj.httpMetadata?.contentType || sourceContentType,
        'Cache-Control': edgeControl,
        ETag: fallbackObj.httpEtag,
        'Last-Modified': fallbackObj.uploaded.toUTCString(),
        'Content-Length': String(fallbackObj.size),
        'X-Content-Type-Options': 'nosniff',
      });
      outputResponse = new Response(fallbackObj.body, { status: 200, headers: fallbackHeaders });
    }
  } else {
    const edgeHeaders = new Headers({
      'Content-Type': sourceContentType,
      'Cache-Control': edgeControl,
      ETag: object.httpEtag,
      'Last-Modified': object.uploaded.toUTCString(),
      'Content-Length': String(object.size),
      'X-Content-Type-Options': 'nosniff',
    });
    outputResponse = new Response(object.body, { status: 200, headers: edgeHeaders });
    if (!parsedStp.original && !env.IMAGES) {
      effectiveTransformLabel = 'passthrough-no-binding';
    }
  }

  if (cache && request.method === 'GET' && outputResponse.status === 200 && effectiveTransformLabel !== 'fallback-orig') {
    const cacheCopy = outputResponse.clone();
    ctx.waitUntil(
      cache.put(cacheKey, cacheCopy).catch((err) => {
        console.error(JSON.stringify({
          message: 'edge_cache_write_failed',
          error: err instanceof Error ? err.message : String(err),
        }));
      })
    );
  }

  const finalHeaders = applyClientHeaders(outputResponse.headers, {
    cacheStatus: 'MISS',
    transformLabel: effectiveTransformLabel,
    colo,
    remainingSeconds,
    maxClientSeconds,
    varyAccept,
    origin: cors.origin,
  });

  const etag = finalHeaders.get('ETag');
  const ifNoneMatch = request.headers.get('If-None-Match');
  if (etag && ifNoneMatch && ifNoneMatch.split(',').map((t) => t.trim()).includes(etag)) {
    return new Response(null, { status: 304, headers: finalHeaders });
  }

  return new Response(request.method === 'HEAD' ? null : outputResponse.body, {
    status: outputResponse.status,
    headers: finalHeaders,
  });
}

export default {
  fetch(request, env, ctx) {
    return handleImagesRequest(request, env, ctx);
  },
};
