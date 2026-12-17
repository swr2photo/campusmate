import test from 'node:test';
import assert from 'node:assert/strict';
import {
  signCdnUrl as nodeSignCdnUrl,
  signMediaUrl,
  stripSignedCdnUrl,
  buildStpFromSpec,
} from './mediaSigner.js';
import { verifyCdnSignature as verifyImageSig } from '../images-guard-worker/src/cdn-signer.js';
import { verifyCdnSignature as verifyChatSig } from '../r2-worker/src/cdn-signer.js';
import { verifyCdnSignature as verifyPlaceSig } from '../places-worker/src/cdn-signer.js';

const SECRET = 'campusmate-cross-lang-test-secret-0123456789';

test('Node signer matches images-worker, r2-worker and places-worker Web Crypto verifiers byte-for-byte', async () => {
  const now = 1_766_000_000_000;

  const avatar = signMediaUrl('https://images.getcampusmate.app/users/alice/avatar.jpg?v=42', {
    secret: SECRET,
    spec: { format: 'avif', width: 400, quality: 75 },
    ttlSeconds: 3600,
    now,
  });
  assert.ok(avatar.url.includes('/v/t1.avatar/users/alice/avatar.jpg'));
  assert.ok(avatar.url.includes('stp=dst-avif_w400_q75'));
  assert.equal((await verifyImageSig(avatar.url, SECRET, now + 10_000)).valid, true);
  assert.equal((await verifyImageSig(avatar.url, SECRET, now + 3_700_000)).reason, 'url_expired');

  const chat = signMediaUrl('https://media.getcampusmate.app/chat_media/room_1/1700_abc.enc', {
    secret: SECRET,
    spec: { format: 'webp', width: 500 }, // Must be ignored for encrypted chat media
    ttlSeconds: 3600,
    now,
  });
  assert.ok(chat.url.includes('/v/t2.chat/chat_media/room_1/1700_abc.enc'));
  assert.equal(chat.url.includes('stp='), false);
  assert.equal((await verifyChatSig(chat.url, SECRET, now + 10_000)).valid, true);

  const place = signMediaUrl(`https://photos.getcampusmate.app/places/spot-cafe/${'b'.repeat(64)}.webp`, {
    secret: SECRET,
    spec: { preset: 'place_thumb' },
    ttlSeconds: 3600,
    now,
  });
  assert.ok(place.url.includes('/v/t3.place/places/spot-cafe/'));
  assert.ok(place.url.includes('stp=dst-webp_w480_q78'));
  assert.equal((await verifyPlaceSig(place.url, SECRET, now + 10_000)).valid, true);
});

test('stripSignedCdnUrl restores canonical storage URL while preserving avatar revision ?v=', () => {
  const { url } = nodeSignCdnUrl({
    origin: 'https://images.getcampusmate.app',
    tier: 't1.avatar',
    objectKey: 'users/alice/avatar.jpg',
    stp: 'dst-webp_w512_q82',
    v: '1760000',
    ttlSeconds: 3600,
    secret: SECRET,
  });
  assert.equal(stripSignedCdnUrl(url), 'https://images.getcampusmate.app/users/alice/avatar.jpg?v=1760000');
  assert.equal(
    stripSignedCdnUrl('https://media.getcampusmate.app/v/t2.chat/chat_media/r1/1_a.enc?ccb=1-0&oe=6942A100&oh=' + 'a'.repeat(64)),
    'https://media.getcampusmate.app/chat_media/r1/1_a.enc'
  );
});

test('buildStpFromSpec validates presets and bounds', () => {
  assert.equal(buildStpFromSpec({ preset: 'avatar_sm' }), 'dst-webp_w256_h256_fcv_q80');
  assert.equal(buildStpFromSpec({ format: 'jpeg', width: 1080, quality: 85 }), 'dst-jpg_w1080_q85');
  assert.equal(buildStpFromSpec({ format: 'auto', width: 720, dpr: 2 }), 'dst-auto_w720_dpr2');
  assert.throws(() => buildStpFromSpec({ format: 'gif' }));
  assert.throws(() => buildStpFromSpec({ width: 9999 }));
});
