import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyProfileGalleryCdnUrl, rewriteProfileImageUrl } from './imagePolicy.js';

const LEGACY = 'https://firebasestorage.googleapis.com/v0/b/campusmate-7f1ab.firebasestorage.app/o/profile_gallery%2Fu1%2Fba225618-892e-4643-ae79-90c153258ceb.jpg?alt=media';
const CDN = 'https://images.getcampusmate.app/profile_gallery/u1/ba225618-892e-4643-ae79-90c153258ceb.jpg';

test('a tokenless legacy gallery link is served from the profile CDN', () => {
  assert.equal(legacyProfileGalleryCdnUrl(LEGACY), CDN);
  assert.equal(rewriteProfileImageUrl(LEGACY, 'images.getcampusmate.app'), CDN);
});

test('tokenized Storage links keep their original URL', () => {
  const tokenized = `${LEGACY}&token=abc`;
  assert.equal(legacyProfileGalleryCdnUrl(tokenized), null);
  assert.equal(rewriteProfileImageUrl(tokenized, 'images.getcampusmate.app'), tokenized);
});