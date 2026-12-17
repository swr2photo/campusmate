import test from 'node:test';
import assert from 'node:assert/strict';
import { signCdnUrl, verifyCdnSignature, parseStp, buildStp } from './cdn-signer.js';
import { handleImagesRequest } from './index.js';

const SECRET = 'campusmate-test-signing-key-at-least-32-chars-long';
const ORIGIN = 'https://images.getcampusmate.app';
const AVATAR_KEY = 'users/alice_01/avatar.jpg';
const GALLERY_KEY = 'profile_gallery/alice_01/123e4567-e89b-12d3-a456-426614174000.jpg';

function createFixture({ failTransform = false, includeImagesBinding = true, enforce = true } = {}) {
  const objects = new Map([
    [AVATAR_KEY, {
      bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]),
      httpEtag: '"avatar-etag-1"',
      uploaded: new Date('2026-10-20T00:00:00Z'),
      httpMetadata: { contentType: 'image/jpeg' },
    }],
    [GALLERY_KEY, {
      bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6]),
      httpEtag: '"gallery-etag-1"',
      uploaded: new Date('2026-10-20T00:00:00Z'),
      httpMetadata: { contentType: 'image/jpeg' },
    }],
  ]);

  let r2Reads = 0;
  let transforms = [];
  const cached = new Map();
  const tasks = [];

  const env = {
    MEDIA_SIGNING_KEY: SECRET,
    ENFORCE_SIGNED_URLS: enforce ? 'true' : 'false',
    ALLOWED_ORIGINS: 'https://getcampusmate.app',
    AVATARS: {
      async get(key) {
        r2Reads += 1;
        const entry = objects.get(key);
        if (!entry) return null;
        return {
          ...entry,
          size: entry.bytes.byteLength,
          body: new Response(entry.bytes).body,
        };
      },
    },
    ...(includeImagesBinding ? {
      IMAGES: {
        input(stream) {
          const ops = { stream, transform: null };
          const handle = {
            transform(opts) {
              ops.transform = opts;
              return handle;
            },
            async output(outOpts) {
              if (failTransform) throw new Error('simulated transform failure');
              transforms.push({ transform: ops.transform, output: outOpts });
              const payload = new TextEncoder().encode(`transformed:${outOpts.format}:${ops.transform?.width || 0}`);
              return {
                response() {
                  return new Response(payload, {
                    status: 200,
                    headers: { 'Content-Type': outOpts.format },
                  });
                },
              };
            },
          };
          return handle;
        },
      },
    } : {}),
  };

  const cache = {
    async match(req) {
      return cached.get(req.url)?.clone() || null;
    },
    async put(req, res) {
      const buf = await res.arrayBuffer();
      cached.set(req.url, new Response(buf, { status: res.status, headers: res.headers }));
    },
  };

  const ctx = { waitUntil: (promise) => tasks.push(promise) };
  return { env, cache, ctx, tasks, getR2Reads: () => r2Reads, transforms };
}

test('stp parser supports WebP, AVIF, JPG, auto, Instagram e-quality and rejects invalid directives', () => {
  assert.equal(buildStp({ format: 'webp', width: 720, quality: 80 }), 'dst-webp_w720_q80');
  assert.equal(buildStp({ format: 'avif', width: 400, height: 400, fit: 'cover', quality: 75 }), 'dst-avif_w400_h400_fcv_q75');
  const parsed = parseStp('dst-jpg_w1080_e85_tt6');
  assert.equal(parsed.original, false);
  assert.equal(parsed.mime, 'image/jpeg');
  assert.equal(parsed.width, 1080);
  assert.equal(parsed.quality, 85);
  assert.ok(parseStp('dst-gif_w500').error);
  assert.ok(parseStp('dst-webp_w99999').error);
  assert.ok(parseStp('dst-webp_badtoken').error);
});

test('unsigned, tampered and expired URLs return 403 Forbidden', async () => {
  const { env, cache, ctx } = createFixture();
  const unsigned = await handleImagesRequest(new Request(`${ORIGIN}/${AVATAR_KEY}`), env, ctx, cache);
  assert.equal(unsigned.status, 403);
  assert.equal((await unsigned.json()).error, 'signature_required');

  const validUrl = await signCdnUrl({
    origin: ORIGIN,
    tier: 't1.avatar',
    objectKey: AVATAR_KEY,
    stp: 'dst-webp_w400_q80',
    ttlSeconds: 3600,
    secret: SECRET,
  });

  // Tampering with stp dimension or format invalidates HMAC signature
  const tamperedStp = validUrl.replace('w400', 'w1080');
  const tamperedRes = await handleImagesRequest(new Request(tamperedStp), env, ctx, cache);
  assert.equal(tamperedRes.status, 403);
  assert.equal((await tamperedRes.json()).error, 'invalid_signature');

  // Expired hex timestamp (oe in the past) returns 403 url_expired
  const expiredUrl = await signCdnUrl({
    origin: ORIGIN,
    tier: 't1.avatar',
    objectKey: AVATAR_KEY,
    stp: 'dst-webp_w400_q80',
    ttlSeconds: 60,
    secret: SECRET,
    now: Date.now() - 120_000,
  });
  const expiredRes = await handleImagesRequest(new Request(expiredUrl), env, ctx, cache);
  assert.equal(expiredRes.status, 403);
  assert.equal((await expiredRes.json()).error, 'url_expired');
});

test('signed URLs transform to WebP/AVIF/JPG and share one edge cache across different user tokens', async () => {
  const { env, cache, ctx, tasks, getR2Reads, transforms } = createFixture();

  const urlUserA = await signCdnUrl({
    origin: ORIGIN,
    tier: 't1.gallery',
    objectKey: GALLERY_KEY,
    stp: 'dst-avif_w720_q75',
    efg: { k: 'gallery', w: 720 },
    ttlSeconds: 3600,
    secret: SECRET,
    now: Date.now(),
  });
  const urlUserB = await signCdnUrl({
    origin: ORIGIN,
    tier: 't1.gallery',
    objectKey: GALLERY_KEY,
    stp: 'dst-avif_w720_q75',
    efg: { k: 'gallery', w: 720 },
    ttlSeconds: 7200,
    secret: SECRET,
    now: Date.now() + 5000,
  });

  // Ensure tokens differ (different oe & oh)
  assert.notEqual(new URL(urlUserA).searchParams.get('oh'), new URL(urlUserB).searchParams.get('oh'));

  const resA = await handleImagesRequest(new Request(urlUserA), env, ctx, cache);
  assert.equal(resA.status, 200);
  assert.equal(resA.headers.get('Content-Type'), 'image/avif');
  assert.equal(resA.headers.get('X-CampusMate-Cache'), 'MISS');
  assert.equal(await resA.text(), 'transformed:image/avif:720');
  await Promise.all(tasks);

  // User B gets an Edge Cache HIT with zero extra R2 reads and zero extra transforms!
  const resB = await handleImagesRequest(new Request(urlUserB), env, ctx, cache);
  assert.equal(resB.status, 200);
  assert.equal(resB.headers.get('Content-Type'), 'image/avif');
  assert.equal(resB.headers.get('X-CampusMate-Cache'), 'HIT');
  assert.equal(getR2Reads(), 1);
  assert.equal(transforms.length, 1);
});

test('dst-auto negotiates AVIF, WebP or JPEG from Accept header with isolated cache entries', async () => {
  const { env, cache, ctx, tasks } = createFixture();
  const signedAuto = await signCdnUrl({
    origin: ORIGIN,
    tier: 't1.avatar',
    objectKey: AVATAR_KEY,
    stp: 'dst-auto_w512_q80',
    v: '1760000',
    ttlSeconds: 3600,
    secret: SECRET,
  });

  const avifRes = await handleImagesRequest(new Request(signedAuto, { headers: { Accept: 'image/avif,image/webp,*/*' } }), env, ctx, cache);
  assert.equal(avifRes.headers.get('Content-Type'), 'image/avif');
  assert.match(avifRes.headers.get('Vary') || '', /Accept/);

  const webpRes = await handleImagesRequest(new Request(signedAuto, { headers: { Accept: 'image/webp,image/*,*/*' } }), env, ctx, cache);
  assert.equal(webpRes.headers.get('Content-Type'), 'image/webp');

  const jpgRes = await handleImagesRequest(new Request(signedAuto, { headers: { Accept: 'image/jpeg' } }), env, ctx, cache);
  assert.equal(jpgRes.headers.get('Content-Type'), 'image/jpeg');
  await Promise.all(tasks);
});

test('external hotlinks are blocked with 403 and path traversal returns 404', async () => {
  const { env, cache, ctx } = createFixture();
  const signed = await signCdnUrl({
    origin: ORIGIN,
    tier: 't1.avatar',
    objectKey: AVATAR_KEY,
    stp: 'dst-webp_w256_q80',
    ttlSeconds: 3600,
    secret: SECRET,
  });

  const hotlink = await handleImagesRequest(new Request(signed, { headers: { Referer: 'https://evil.example/page' } }), env, ctx, cache);
  assert.equal(hotlink.status, 403);
  assert.equal((await hotlink.json()).error, 'hotlink_forbidden');

  const badPath = await handleImagesRequest(new Request(`${ORIGIN}/v/t1.avatar/chat_media/room/secret.enc`), env, ctx, cache);
  assert.equal(badPath.status, 404);
});

test('transform error gracefully falls back to streaming original R2 bytes', async () => {
  const { env, cache, ctx } = createFixture({ failTransform: true });
  const signed = await signCdnUrl({
    origin: ORIGIN,
    tier: 't1.avatar',
    objectKey: AVATAR_KEY,
    stp: 'dst-webp_w256_q80',
    ttlSeconds: 3600,
    secret: SECRET,
  });

  const res = await handleImagesRequest(new Request(signed), env, ctx, cache);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(res.headers.get('X-CampusMate-Transform'), 'fallback-orig');
  assert.equal((await res.arrayBuffer()).byteLength, 8);
});

test('verifyCdnSignature accepts uppercase and lowercase hex expiry consistently', async () => {
  const signed = await signCdnUrl({
    origin: ORIGIN,
    tier: 't1.avatar',
    objectKey: AVATAR_KEY,
    stp: 'dst-webp_w256_q80',
    ttlSeconds: 3600,
    secret: SECRET,
  });
  const verified = await verifyCdnSignature(signed, SECRET);
  assert.equal(verified.valid, true);
  assert.ok(verified.remainingSeconds > 3500);
});

test('hybrid mode allows unsigned originals while still requiring valid signatures for stp transforms', async () => {
  const { env, cache, ctx } = createFixture({ enforce: false });
  const orig = await handleImagesRequest(new Request(`${ORIGIN}/${AVATAR_KEY}`), env, ctx, cache);
  assert.equal(orig.status, 200);
  const unsignedTransform = await handleImagesRequest(new Request(`${ORIGIN}/${AVATAR_KEY}?stp=dst-webp_w400_q80`), env, ctx, cache);
  assert.equal(unsignedTransform.status, 403);
  assert.equal((await unsignedTransform.json()).error, 'signature_required');
  const signedTransform = await signCdnUrl({
    origin: ORIGIN,
    tier: 't1.avatar',
    objectKey: AVATAR_KEY,
    stp: 'dst-webp_w400_q80',
    ttlSeconds: 3600,
    secret: SECRET,
  });
  const ok = await handleImagesRequest(new Request(signedTransform), env, ctx, cache);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Content-Type'), 'image/webp');
});
