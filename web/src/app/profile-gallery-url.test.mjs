import test from 'node:test';
import assert from 'node:assert/strict';
import { profileGalleryCdnUrl } from './profile-gallery-url.mjs';

const LEGACY = 'https://firebasestorage.googleapis.com/v0/b/campusmate-7f1ab.firebasestorage.app/o/profile_gallery%2F8g2LjksuDtPJhVR8yMwpsEyMM8E2%2F804e1d13-7f31-4ea0-a136-c951840360f4.jpg?alt=media';
const CDN = 'https://images.getcampusmate.app/profile_gallery/8g2LjksuDtPJhVR8yMwpsEyMM8E2/804e1d13-7f31-4ea0-a136-c951840360f4.jpg';

test('maps a tokenless legacy gallery Storage URL to the profile CDN object', () => {
  assert.equal(profileGalleryCdnUrl(LEGACY), CDN);
});

test('leaves tokenized Storage URLs, other objects and non-Storage hosts unchanged', () => {
  assert.equal(profileGalleryCdnUrl(`${LEGACY}&token=abc`), null);
  assert.equal(profileGalleryCdnUrl(LEGACY.replace('profile_gallery%2F', 'users%2F')), null);
  assert.equal(profileGalleryCdnUrl('https://firebasestorage.googleapis.com/v0/b/x/o/profile_gallery%2Fu%2Fa.jpg%2F..?alt=media'), null);
  assert.equal(profileGalleryCdnUrl('https://evil.example/v0/b/x/o/profile_gallery%2Fu%2Fa.jpg?alt=media'), null);
  assert.equal(profileGalleryCdnUrl('http://firebasestorage.googleapis.com/v0/b/x/o/profile_gallery%2Fu%2Fa.jpg?alt=media'), null);
  assert.equal(profileGalleryCdnUrl(undefined), null);
});