import test from 'node:test';
import assert from 'node:assert/strict';
import { getDiscoveryInfoForPhoto, getDiscoveryInfoSlots, getProfilePhotos, mergeDiscoveryPhoto } from './discoveryPresentation.js';

test('each filled interest card gets its own slot that pages with the photos', () => {
  const slots = getDiscoveryInfoSlots({ interestCards: { eating: ['หมูกระทะ'], movies: ['ดราม่า'] } });
  assert.deepEqual(slots.map(slot => slot.key), ['interest-card-eating', 'interest-card-movies']);
  assert.equal(getDiscoveryInfoForPhoto(slots, 0, 2).slots[0].key, 'interest-card-eating');
  assert.equal(getDiscoveryInfoForPhoto(slots, 1, 2).slots[0].key, 'interest-card-movies');
  assert.deepEqual(getDiscoveryInfoSlots({ interestCards: {} }), []);
});

test('a later discovery payload keeps the photo it omitted', () => {
  const previous = {
    id: 'a',
    avatarUri: 'https://cdn.example/a.jpg?token=1',
    gallery: ['https://cdn.example/a-2.jpg'],
    avatarRevision: 4,
  };
  const next = { id: 'a', name: 'ใหม่', avatarUri: '', gallery: [] };
  const merged = mergeDiscoveryPhoto(previous, next);
  assert.equal(merged.avatarUri, previous.avatarUri);
  assert.deepEqual(merged.gallery, previous.gallery);
  assert.equal(merged.avatarRevision, 4);
  assert.equal(merged.name, 'ใหม่');
});

test('profile photo presentation removes avatar and gallery URL duplicates', () => {
  const photos = getProfilePhotos({
    avatarUri: 'https://cdn.example/avatar.jpg?v=2',
    gallery: [
      'https://cdn.example/avatar.jpg?v=1',
      'https://cdn.example/gallery.jpg',
      'https://cdn.example/gallery.jpg#preview',
    ],
  });
  assert.deepEqual(photos, [
    'https://cdn.example/avatar.jpg?v=2',
    'https://cdn.example/gallery.jpg',
  ]);
});

test('activity chips show a stable subset per candidate instead of every activity', () => {
  const candidate = { id: 'u1', activities: ['running', 'badminton', 'cycling', 'swimming', 'yoga', 'chess'] };
  const first = getDiscoveryInfoSlots(candidate).filter(slot => slot.key.startsWith('activities'));
  const again = getDiscoveryInfoSlots(candidate).filter(slot => slot.key.startsWith('activities'));
  const chips = first.flatMap(slot => slot.chips);
  assert.equal(chips.length, 3);
  assert.deepEqual(first, again);
});
