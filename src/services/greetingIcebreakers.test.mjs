import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIcebreakers, talkingPoint } from './greetingIcebreakers.mjs';

test('empty profile yields only the default opener', () => {
  assert.deepEqual(buildIcebreakers({}), ['สวัสดี! ทักทายหน่อยนะ 👋']);
  assert.equal(talkingPoint({}), null);
});

test('chips are built from faculty, track and card items and capped at four', () => {
  const profile = {
    faculty: 'วิศวกรรมศาสตร์',
    favoriteTracks: [{ id: 't1', name: 'Lovely' }],
    interestCards: {
      eating: ['ชาบู'],
      watching: [{ id: 'a1', title: 'Attack on Titan' }],
      team: ['ลิเวอร์พูล'],
    },
  };
  const chips = buildIcebreakers(profile);
  assert.equal(chips.length, 4);
  assert.ok(chips[0].includes('วิศวกรรมศาสตร์'));
  assert.ok(chips.some((chip) => chip.includes('Lovely')));
  assert.ok(chips.some((chip) => chip.includes('Attack on Titan')));
});

test('talking point prefers the first interest card over track and faculty', () => {
  const profile = { faculty: 'นิติศาสตร์', favoriteTracks: [{ name: 'Song' }], interestCards: { games: ['ROV'] } };
  assert.deepEqual(talkingPoint(profile), { source: 'games', label: 'ROV' });
});

test('talking point falls back to track, then faculty', () => {
  assert.deepEqual(talkingPoint({ faculty: 'นิติศาสตร์', favoriteTracks: [{ name: 'Song' }] }), { source: 'track', label: 'Song' });
  assert.deepEqual(talkingPoint({ faculty: 'นิติศาสตร์' }), { source: 'faculty', label: 'นิติศาสตร์' });
});

test('ignores malformed track and card entries', () => {
  const profile = { favoriteTracks: [null, { name: '  ' }], interestCards: { artist: [null, '', { title: '' }] } };
  assert.deepEqual(buildIcebreakers(profile), ['สวัสดี! ทักทายหน่อยนะ 👋']);
});