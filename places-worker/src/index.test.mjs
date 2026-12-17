import assert from 'node:assert/strict';
import { test } from 'node:test';
import { servePlacePhoto } from './index.js';
import { signCdnUrl } from './cdn-signer.js';

const SECRET = 'place-photos-test-signing-key-32-chars-min';
const ORIGIN = 'https://photos.example.com';
const KEY = `places/spot-reservoir-heart/${'a'.repeat(64)}.webp`;

function createEnv({ includeImages = true } = {}) {
  let reads = 0;
  let transforms = 0;
  const cached = new Map();
  const pending = [];
  const cache = {
    match: async (req) => cached.get(req.url)?.clone() || null,
    put: async (req, response) => {
      const buf = await response.arrayBuffer();
      cached.set(req.url, new Response(buf, { status: response.status, headers: response.headers }));
    },
  };
  const env = {
    MEDIA_SIGNING_KEY: SECRET,
    ENFORCE_SIGNED_URLS: 'true',
    PLACE_PHOTOS: {
      get: async () => {
        reads += 1;
        return { body: new Response(new Uint8Array([1, 2])).body, size: 2, httpEtag: '"hash"' };
      },
    },
    ...(includeImages ? {
      IMAGES: {
        input() {
          let width = null;
          const handle = {
            transform(opts) { width = opts.width || null; return handle; },
            async output(opts) {
              transforms += 1;
              return {
                response: () => new Response(new TextEncoder().encode(`place:${opts.format}:${width}`), {
                  status: 200,
                  headers: { 'Content-Type': opts.format },
                }),
              };
            },
          };
          return handle;
        },
      },
    } : {}),
  };
  const ctx = { waitUntil: (promise) => pending.push(promise) };
  return { env, cache, ctx, pending, getReads: () => reads, getTransforms: () => transforms };
}

test('signed place photo caches once, HEAD and conditional GET reuse that object across different tokens', async () => {
  const { env, cache, ctx, pending, getReads } = createEnv();
  const urlA = await signCdnUrl({ origin: ORIGIN, tier: 't3.place', objectKey: KEY, secret: SECRET, ttlSeconds: 3600 });
  const urlB = await signCdnUrl({ origin: ORIGIN, tier: 't3.place', objectKey: KEY, secret: SECRET, ttlSeconds: 7200 });

  const response = await servePlacePhoto(new Request(urlA), env, ctx, cache);
  await Promise.all(pending);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-CampusMate-Cache'), 'MISS');

  const head = await servePlacePhoto(new Request(urlB, { method: 'HEAD' }), env, ctx, cache);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('X-CampusMate-Cache'), 'HIT');

  const unchanged = await servePlacePhoto(new Request(urlB, { headers: { 'If-None-Match': '"hash"' } }), env, ctx, cache);
  assert.equal(unchanged.status, 304);
  assert.equal(getReads(), 1);
});

test('place photo supports on-the-fly AVIF/WebP/JPG resizing via signed stp and rejects unsigned/expired/tampered URLs', async () => {
  const { env, cache, ctx, pending, getReads, getTransforms } = createEnv();

  // Unsigned -> 403
  assert.equal((await servePlacePhoto(new Request(`${ORIGIN}/${KEY}`), env, ctx, cache)).status, 403);

  // Expired -> 403
  const expired = await signCdnUrl({ origin: ORIGIN, tier: 't3.place', objectKey: KEY, stp: 'dst-avif_w480_q75', secret: SECRET, now: Date.now() - 120_000, ttlSeconds: 60 });
  assert.equal((await servePlacePhoto(new Request(expired), env, ctx, cache)).status, 403);

  // Valid signed AVIF resize
  const signedAvif = await signCdnUrl({ origin: ORIGIN, tier: 't3.place', objectKey: KEY, stp: 'dst-avif_w480_q75', secret: SECRET, ttlSeconds: 3600 });
  const res = await servePlacePhoto(new Request(signedAvif), env, ctx, cache);
  await Promise.all(pending);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'image/avif');
  assert.equal(await res.text(), 'place:image/avif:480');
  assert.equal(getReads(), 1);
  assert.equal(getTransforms(), 1);

  // Tampered width -> 403
  assert.equal((await servePlacePhoto(new Request(signedAvif.replace('w480', 'w1080')), env, ctx, cache)).status, 403);
});

test('worker never exposes uploads, chat objects, listings or cached missing objects', async () => {
  const cache = { match: async () => null, put: async () => { throw new Error('must not cache errors'); } };
  const env = { MEDIA_SIGNING_KEY: SECRET, ENFORCE_SIGNED_URLS: 'true', PLACE_PHOTOS: { get: async () => null } };
  const ctx = { waitUntil: () => { throw new Error('must not cache errors'); } };
  for (const path of ['/chat_media/private.enc', '/places/', '/places/spot-test/no-hash.webp']) {
    assert.equal((await servePlacePhoto(new Request(`${ORIGIN}${path}`), env, ctx, cache)).status, 404);
  }
  const signedMissing = await signCdnUrl({ origin: ORIGIN, tier: 't3.place', objectKey: KEY, secret: SECRET, ttlSeconds: 3600 });
  assert.equal((await servePlacePhoto(new Request(signedMissing, { method: 'PUT' }), env, ctx, cache)).status, 405);
  const missing = await servePlacePhoto(new Request(signedMissing), env, ctx, cache);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('Cache-Control'), 'no-store');
});

test('hybrid mode allows unsigned original place photos while still requiring signatures for stp transforms', async () => {
  const { env, cache, ctx } = createEnv();
  env.ENFORCE_SIGNED_URLS = 'false';
  const orig = await servePlacePhoto(new Request(`${ORIGIN}/${KEY}`), env, ctx, cache);
  assert.equal(orig.status, 200);
  const unsignedTransform = await servePlacePhoto(new Request(`${ORIGIN}/${KEY}?stp=dst-webp_w480_q78`), env, ctx, cache);
  assert.equal(unsignedTransform.status, 403);
  assert.equal((await unsignedTransform.json()).error, 'signature_required');
  const signedTransform = await signCdnUrl({ origin: ORIGIN, tier: 't3.place', objectKey: KEY, stp: 'dst-webp_w480_q78', secret: SECRET, ttlSeconds: 3600 });
  const ok = await servePlacePhoto(new Request(signedTransform), env, ctx, cache);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Content-Type'), 'image/webp');
});
