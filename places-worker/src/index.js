import {
  parseCdnPathname,
  parseStp,
  resolveOutputMime,
  verifyCdnSignature,
} from './cdn-signer.js';

const VALID_KEY = /^places\/spot-[a-z0-9-]{1,70}\/[a-f0-9]{64}(?:-320)?\.webp$/;
const EDGE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const MAX_CLIENT_SECONDS = 31536000;

function jsonError(status, error, message) {
  return new Response(JSON.stringify({ error, message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function buildEdgeCacheKey(url, objectKey, resolvedMime, parsedStp) {
  const cacheUrl = new URL(`https://${url.host}/_cm_cache/${objectKey}`);
  if (parsedStp && !parsedStp.original) {
    cacheUrl.searchParams.set('fmt', resolvedMime || 'image/webp');
    if (parsedStp.width) cacheUrl.searchParams.set('w', String(parsedStp.width));
    if (parsedStp.height) cacheUrl.searchParams.set('h', String(parsedStp.height));
    if (parsedStp.fit && parsedStp.fit !== 'scale-down') cacheUrl.searchParams.set('fit', parsedStp.fit);
    if (parsedStp.quality) cacheUrl.searchParams.set('q', String(parsedStp.quality));
    if (parsedStp.dpr) cacheUrl.searchParams.set('dpr', String(parsedStp.dpr));
  } else {
    cacheUrl.searchParams.set('fmt', 'orig');
  }
  return new Request(cacheUrl.href, { method: 'GET' });
}

export async function servePlacePhoto(request, env, ctx, cache = globalThis.caches?.default) {
  const url = new URL(request.url);
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } });
  }

  const { objectKey } = parseCdnPathname(url.pathname);
  if (!VALID_KEY.test(objectKey)) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  const enforceSigned = env.ENFORCE_SIGNED_URLS !== 'false';
  const signingSecret = env.MEDIA_SIGNING_KEY || env.R2_UPLOAD_SIGNING_KEY || '';
  const hasSigParams = url.searchParams.has('oe') || url.searchParams.has('oh');
  const stpParam = url.searchParams.get('stp') || '';
  const requestsTransform = Boolean(stpParam) && stpParam !== 'orig';
  let remainingSeconds;

  if (enforceSigned || hasSigParams || requestsTransform) {
    if (!signingSecret.trim()) {
      console.error(JSON.stringify({ message: 'missing_signing_key', worker: 'campusmate-place-photos' }));
      return jsonError(503, 'signing_key_not_configured', 'Media signing service is not configured.');
    }
    const verified = await verifyCdnSignature(url, signingSecret);
    if (!verified.valid) {
      return jsonError(
        403,
        verified.reason,
        verified.reason === 'url_expired'
          ? 'This signed place photo URL has expired.'
          : 'Invalid or missing place photo URL signature.'
      );
    }
    remainingSeconds = verified.remainingSeconds;
  }

  const parsedStp = parseStp(stpParam);
  if (parsedStp.error) {
    return jsonError(400, 'invalid_transform', parsedStp.error);
  }

  const resolvedMime = resolveOutputMime(parsedStp, request.headers.get('Accept') || '');
  const varyAccept = !parsedStp.original && parsedStp.format === 'auto';
  const transformLabel = parsedStp.original ? 'orig' : `${parsedStp.canonical}:${resolvedMime}`;
  const colo = request.cf?.colo || 'EDGE';

  const cacheKey = buildEdgeCacheKey(url, objectKey, resolvedMime, parsedStp);
  let response = cache ? await cache.match(cacheKey) : null;
  const cacheStatus = response ? 'HIT' : 'MISS';
  let effectiveTransformLabel = transformLabel;

  if (!response) {
    const object = await env.PLACE_PHOTOS.get(objectKey);
    if (!object || !('body' in object)) {
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }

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
        const headers = new Headers(imgRes.headers);
        headers.set('Cache-Control', EDGE_CACHE_CONTROL);
        headers.set('Access-Control-Allow-Origin', '*');
        headers.set('X-Content-Type-Options', 'nosniff');
        if (object.httpEtag) {
          headers.set('ETag', `"${object.httpEtag.replace(/"/g, '')}-${parsedStp.canonical}-${resolvedMime}"`);
        }
        response = new Response(imgRes.body, { status: 200, headers });
      } catch (err) {
        console.error(JSON.stringify({
          message: 'place_photo_transform_failed',
          error: err instanceof Error ? err.message : String(err),
          transform: parsedStp.canonical,
        }));
        const fallbackObj = await env.PLACE_PHOTOS.get(objectKey);
        if (!fallbackObj || !('body' in fallbackObj)) {
          return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
        }
        effectiveTransformLabel = 'fallback-orig';
        const headers = new Headers({
          'Content-Type': 'image/webp',
          'Cache-Control': EDGE_CACHE_CONTROL,
          'Access-Control-Allow-Origin': '*',
          'X-Content-Type-Options': 'nosniff',
          ETag: fallbackObj.httpEtag,
          'Content-Length': String(fallbackObj.size),
        });
        response = new Response(fallbackObj.body, { status: 200, headers });
      }
    } else {
      const headers = new Headers({
        'Content-Type': 'image/webp',
        'Cache-Control': EDGE_CACHE_CONTROL,
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
        ETag: object.httpEtag,
        'Content-Length': String(object.size),
      });
      response = new Response(object.body, { headers });
      if (!parsedStp.original && !env.IMAGES) {
        effectiveTransformLabel = 'passthrough-no-binding';
      }
    }

    if (cache && request.method === 'GET' && response.status === 200 && effectiveTransformLabel !== 'fallback-orig') {
      ctx.waitUntil(
        cache.put(cacheKey, response.clone()).catch((err) => {
          console.error(JSON.stringify({
            message: 'place_cache_write_failed',
            error: err instanceof Error ? err.message : String(err),
          }));
        })
      );
    }
  }

  const headers = new Headers(response.headers);
  if (Number.isFinite(remainingSeconds)) {
    headers.set('Cache-Control', `private, max-age=${Math.max(0, Math.min(remainingSeconds, MAX_CLIENT_SECONDS))}`);
  }
  headers.set('X-CampusMate-Cache', cacheStatus);
  headers.set('X-CampusMate-Transform', effectiveTransformLabel);
  headers.set('X-CampusMate-Edge', colo);
  if (varyAccept) headers.set('Vary', 'Accept');

  if (request.headers.get('If-None-Match')?.split(',').map((value) => value.trim()).includes(response.headers.get('ETag'))) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(request.method === 'HEAD' ? null : response.body, { headers });
}

export default { fetch: servePlacePhoto };
