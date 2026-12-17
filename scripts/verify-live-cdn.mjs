#!/usr/bin/env node
// Live end-to-end verification of CampusMate Instagram-style Signed Media CDN (`cm-cdn-v1`).
// Reads MEDIA_SIGNING_KEY from stdin (never argv) and NEVER prints keys or raw `oh=` signatures.

import assert from 'node:assert/strict';
import { signCdnUrl } from '../images-guard-worker/src/cdn-signer.js';

const SAMPLES = {
  images: {
    origin: 'https://images.getcampusmate.app',
    tier: 't1.prof',
    key: 'profile_gallery/01c580e1-b21c-48be-8464-e4f689b9b164/3f8e95ab-3f5f-4b95-96f8-92ddbf8789fe.jpg',
    expectedOrigBytes: 72575,
  },
  photos: {
    origin: 'https://photos.getcampusmate.app',
    tier: 't1.place',
    key: 'places/spot-beach-volleyball-petanque/022da4aabd6f83ba068211b480a974e373f19dcc19187e9b2b4a40041f316150.webp',
    expectedOrigBytes: 51802,
  },
  media: {
    origin: 'https://media.getcampusmate.app',
    tier: 't1.chat',
    key: 'chat_media/c-1lCx2EHNEZUJOYyK1PZ1LpEzS8o2-BvfFzhXE99VeGfmtDVv0VcDmhp63/1788953888252_bf8ae59d-4926-46c5-a696-e380228acf88.enc',
    expectedOrigBytes: 215260,
  },
};

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8').trim();
}

async function probe(label, url, init = {}) {
  const res = await fetch(url, init);
  const body = new Uint8Array(await res.arrayBuffer());
  const contentType = res.headers.get('content-type') || '';
  let json = null;
  if (contentType.includes('application/json')) {
    try {
      json = JSON.parse(new TextDecoder().decode(body));
    } catch {
      json = null;
    }
  }
  const summary = {
    label,
    status: res.status,
    contentType,
    bytes: body.byteLength,
    edge: res.headers.get('x-campusmate-edge'),
    cache: res.headers.get('x-campusmate-cache'),
    transform: res.headers.get('x-campusmate-transform'),
    cacheControl: res.headers.get('cache-control'),
    error: json?.error || null,
  };
  console.log(JSON.stringify(summary));
  return summary;
}

async function main() {
  const secret = await readStdin();
  if (secret.length < 16) {
    console.error('Expected MEDIA_SIGNING_KEY on stdin (>= 16 chars).');
    process.exit(2);
  }

  const now = Date.now();
  const baseHeaders = { 'User-Agent': 'CampusMate-Verify/1.0' };

  // 1. images.getcampusmate.app (Profile gallery + on-the-fly env.IMAGES transforms)
  {
    const { origin, tier, key, expectedOrigBytes } = SAMPLES.images;
    const unsigned = await probe('images.unsigned', `${origin}/${key}`, { headers: baseHeaders });
    assert.equal(unsigned.status, 403);
    assert.equal(unsigned.error, 'signature_required');

    const expiredUrl = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      stp: 'dst-webp_w400_q80',
      ttlSeconds: 60,
      secret,
      now: now - 3600_000,
    });
    const expired = await probe('images.expired', expiredUrl, { headers: baseHeaders });
    assert.equal(expired.status, 403);
    assert.equal(expired.error, 'url_expired');

    const webp1Url = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      stp: 'dst-webp_w400_q80',
      efg: { c: 'profile', w: 400 },
      ttlSeconds: 1800,
      secret,
      now,
    });
    const tamperedUrl = webp1Url.replace('dst-webp_w400_q80', 'dst-webp_w1200_q80');
    const tampered = await probe('images.tampered_stp', tamperedUrl, { headers: baseHeaders });
    assert.equal(tampered.status, 403);
    assert.equal(tampered.error, 'invalid_signature');

    const origUrl = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      stp: 'orig',
      ttlSeconds: 1800,
      secret,
      now,
    });
    const orig = await probe('images.signed_orig', origUrl, { headers: baseHeaders });
    assert.equal(orig.status, 200);
    assert.match(orig.contentType, /^image\/jpeg/i);
    assert.equal(orig.bytes, expectedOrigBytes);

    const webp1 = await probe('images.signed_webp_w400_1', webp1Url, { headers: baseHeaders });
    assert.equal(webp1.status, 200);
    assert.match(webp1.contentType, /^image\/webp/i);
    assert.ok(webp1.bytes > 0 && webp1.bytes < expectedOrigBytes, `expected webp < ${expectedOrigBytes}, got ${webp1.bytes}`);

    const webp2Url = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      stp: 'dst-webp_w400_q80',
      efg: { c: 'profile', w: 400 },
      ttlSeconds: 2400,
      secret,
      now,
    });
    const webp2 = await probe('images.signed_webp_w400_2_shared_cache', webp2Url, { headers: baseHeaders });
    assert.equal(webp2.status, 200);
    assert.match(webp2.contentType, /^image\/webp/i);
    assert.equal(webp2.cache, 'HIT', `expected shared edge cache HIT on second token, got ${webp2.cache}`);

    const avifUrl = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      stp: 'dst-avif_w400_q75',
      ttlSeconds: 1800,
      secret,
      now,
    });
    const avif = await probe('images.signed_avif_w400', avifUrl, { headers: baseHeaders });
    assert.equal(avif.status, 200);
    assert.match(avif.contentType, /^image\/avif/i);
    assert.ok(avif.bytes > 0 && avif.bytes < expectedOrigBytes, `expected avif < ${expectedOrigBytes}, got ${avif.bytes}`);

    const jpgUrl = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      stp: 'dst-jpg_w320_e75',
      ttlSeconds: 1800,
      secret,
      now,
    });
    const jpg = await probe('images.signed_jpg_w320', jpgUrl, { headers: baseHeaders });
    assert.equal(jpg.status, 200);
    assert.match(jpg.contentType, /^image\/jpeg/i);
    assert.ok(jpg.bytes > 0 && jpg.bytes < expectedOrigBytes, `expected resized jpg < ${expectedOrigBytes}, got ${jpg.bytes}`);
  }

  // 2. photos.getcampusmate.app (Place photos + on-the-fly env.IMAGES transforms)
  {
    const { origin, tier, key, expectedOrigBytes } = SAMPLES.photos;
    const unsigned = await probe('photos.unsigned', `${origin}/${key}`, { headers: baseHeaders });
    assert.equal(unsigned.status, 403);
    assert.equal(unsigned.error, 'signature_required');

    const webp1Url = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      stp: 'dst-webp_w480_q78',
      ttlSeconds: 1800,
      secret,
      now,
    });
    const tampered = await probe('photos.tampered', webp1Url.replace('w480', 'w960'), { headers: baseHeaders });
    assert.equal(tampered.status, 403);
    assert.equal(tampered.error, 'invalid_signature');

    const webp1 = await probe('photos.signed_webp_w480_1', webp1Url, { headers: baseHeaders });
    assert.equal(webp1.status, 200);
    assert.match(webp1.contentType, /^image\/webp/i);
    assert.ok(webp1.bytes > 0);

    const webp2Url = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      stp: 'dst-webp_w480_q78',
      ttlSeconds: 2400,
      secret,
      now,
    });
    const webp2 = await probe('photos.signed_webp_w480_2_shared_cache', webp2Url, { headers: baseHeaders });
    assert.equal(webp2.status, 200);
    assert.equal(webp2.cache, 'HIT', `expected shared edge cache HIT on photos, got ${webp2.cache}`);

    const avifUrl = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      stp: 'dst-avif_w480_q75',
      ttlSeconds: 1800,
      secret,
      now,
    });
    const avif = await probe('photos.signed_avif_w480', avifUrl, { headers: baseHeaders });
    assert.equal(avif.status, 200);
    assert.match(avif.contentType, /^image\/avif/i);
    assert.ok(avif.bytes > 0 && avif.bytes <= expectedOrigBytes);
  }

  // 3. media.getcampusmate.app (E2EE chat ciphertext — signed ONLY, NO image transforms)
  {
    const { origin, tier, key, expectedOrigBytes } = SAMPLES.media;
    const unsigned = await probe('media.unsigned', `${origin}/${key}`, { headers: baseHeaders });
    assert.equal(unsigned.status, 403);
    assert.equal(unsigned.error, 'signature_required');

    const badTransform = await probe('media.reject_stp', `${origin}/${key}?stp=dst-webp_w400`, { headers: baseHeaders });
    assert.equal(badTransform.status, 400);
    assert.equal(badTransform.error, 'transform_not_allowed');

    const enc1Url = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      ttlSeconds: 1800,
      secret,
      now,
    });
    const enc1 = await probe('media.signed_enc_1', enc1Url, { headers: baseHeaders });
    assert.equal(enc1.status, 200);
    assert.equal(enc1.contentType, 'application/octet-stream');
    assert.equal(enc1.bytes, expectedOrigBytes);

    const enc2Url = await signCdnUrl({
      origin,
      tier,
      objectKey: key,
      ttlSeconds: 2400,
      secret,
      now,
    });
    const enc2 = await probe('media.signed_enc_2_shared_cache', enc2Url, { headers: baseHeaders });
    assert.equal(enc2.status, 200);
    assert.equal(enc2.contentType, 'application/octet-stream');
    assert.equal(enc2.bytes, expectedOrigBytes);
    assert.equal(enc2.cache, 'HIT', `expected shared edge cache HIT on chat media, got ${enc2.cache}`);
  }

  console.log('ALL_LIVE_CDN_CHECKS_PASSED');
}

main().catch((err) => {
  console.error('LIVE_CDN_CHECK_FAILED:', err?.message || err);
  process.exit(1);
});
