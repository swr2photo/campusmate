import test from 'node:test';
import assert from 'node:assert/strict';
import { canBypassPhotoVerification, galleryAfterPromotion, isCommittedProfilePhoto, sameProfilePhoto, uniqueProfileGallery } from './profilePhoto.js';

test('profile photo comparison ignores download tokens and encoding', () => {
  const stored = 'https://firebasestorage.googleapis.com/v0/b/app/o/profile_gallery%2Fuser%2Fphoto.jpg?alt=media&token=abc';
  const candidate = 'https://firebasestorage.googleapis.com/v0/b/app/o/profile_gallery/user/photo.jpg?alt=media&token=other';
  assert.equal(sameProfilePhoto(stored, candidate), true);
  assert.equal(sameProfilePhoto(stored, 'https://firebasestorage.googleapis.com/v0/b/app/o/profile_gallery/user/other.jpg'), false);
  assert.equal(sameProfilePhoto('', candidate), false);
});

test('a committed photo requires the server verification flag and the same object', () => {
  const uri = 'https://cdn.example.test/profile_gallery/user/photo.jpg';
  assert.equal(isCommittedProfilePhoto({ isFaceVerified: true, avatarUri: `${uri}?token=1` }, uri), true);
  assert.equal(isCommittedProfilePhoto({ isFaceVerified: false, avatarUri: uri }, uri), false);
  assert.equal(isCommittedProfilePhoto({ isFaceVerified: true, avatarUri: 'https://cdn.example.test/old.jpg' }, uri), false);
});

test('removes avatar and token variants duplicated in the gallery', () => {
  assert.deepEqual(
    uniqueProfileGallery(
      'https://images.example/users/u/avatar.jpg?revision=2',
      [
        'https://images.example/users/u/avatar.jpg?revision=1',
        'https://images.example/users/u/gallery.jpg?token=1',
        'https://images.example/users/u/gallery.jpg?token=2',
      ],
    ),
    ['https://images.example/users/u/gallery.jpg?token=1'],
  );
});

test('promoting a gallery photo swaps it with the main photo', () => {
  const avatar = 'https://m.test/a.jpg?v=1';
  const gallery = ['https://m.test/b.jpg', 'https://m.test/c.jpg', 'https://m.test/d.jpg'];
  assert.deepEqual(
    galleryAfterPromotion(avatar, gallery, 'https://m.test/c.jpg', 8),
    ['https://m.test/b.jpg', avatar, 'https://m.test/d.jpg'],
  );
  assert.deepEqual(
    galleryAfterPromotion(avatar, gallery, 'file:///new.jpg', 8),
    [avatar, ...gallery],
  );
  // No main photo yet: the candidate just leaves the gallery.
  assert.deepEqual(galleryAfterPromotion(null, gallery, gallery[0], 8), gallery.slice(1));
});

test('a full gallery never loses an unrelated photo', () => {
  const avatar = 'https://m.test/a.jpg';
  const full = Array.from({ length: 8 }, (_, index) => `https://m.test/${index}.jpg`);
  const swapped = galleryAfterPromotion(avatar, full, full[7], 8);
  assert.equal(swapped.length, 8);
  assert.equal(swapped[7], avatar);
  assert.deepEqual(galleryAfterPromotion(avatar, full, 'file:///new.jpg', 8), full);
});

test('a first main photo still requires face verification for normal users', () => {
  const user = { role: 'user' };
  assert.equal(canBypassPhotoVerification({ avatarUri: '' }, user, 'https://m.test/new.jpg'), false);
  assert.equal(canBypassPhotoVerification({}, user, 'https://m.test/new.jpg'), false);
  assert.equal(canBypassPhotoVerification({ role: 'admin', avatarUri: '' }, user, 'https://m.test/new.jpg'), true);
});
