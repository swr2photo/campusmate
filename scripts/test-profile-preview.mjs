import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildProfilePreviewCandidate,
  hiddenProfileFields,
  profileDraftKey,
  profileEditorCompletion,
  profilePreviewNotes,
} from '../src/utils/profilePreview.js';

const saved = {
  id: 'owner',
  avatarUri: 'https://img.test/u/owner/main.jpg?token=a',
  avatarRevision: 4,
  isFaceVerified: true,
  nickname: 'Ploy',
  interestCards: { eating: ['ชาบู'] },
  privacy: {},
};
const draft = {
  name: 'Ploy S.', age: '21', gender: 'female', faculty: 'วิศวกรรมศาสตร์', year: 'ปี 2',
  bio: 'ชอบวิ่ง', activities: ['running'], activityDetails: { running: { pace: '6:00' } }, skill: 'ถ่ายรูป',
  avatarUri: 'https://img.test/u/owner/main.jpg?token=b', gallery: ['g1', '', 'g2'], favoriteTracks: [{ id: 't1' }],
};

test('the preview shows every public field and the server verification of the published photo', () => {
  const card = buildProfilePreviewCandidate(draft, saved);
  assert.equal(card.isFaceVerified, true);
  assert.equal(card.avatarRevision, 4);
  assert.equal(card.nickname, 'Ploy');
  assert.deepEqual(card.gallery, ['g1', 'g2']);
  assert.equal(card.age, '21');
  assert.equal(card.faculty, 'วิศวกรรมศาสตร์');
  assert.deepEqual(card.activities, ['running']);
  assert.deepEqual(card.interestCards, { eating: ['ชาบู'] });
});

test('privacy switches hide the same fields other students cannot see', () => {
  const card = buildProfilePreviewCandidate({ ...draft, privacy: { showAge: false, showGender: false, showFaculty: false, showActivity: false } }, saved);
  for (const key of ['age', 'gender', 'faculty', 'year', 'activities', 'activityDetails', 'skill']) {
    assert.equal(Object.hasOwn(card, key), false, key);
  }
  // Name, bio, photos, interests and music stay public.
  assert.equal(card.bio, 'ชอบวิ่ง');
  assert.deepEqual(card.interests, ['running']);
  assert.deepEqual(card.favoriteTracks, [{ id: 't1' }]);
  assert.deepEqual(hiddenProfileFields({ showAge: false, showActivity: false }), ['อายุ', 'กิจกรรม', 'สิ่งที่คุณสนใจ']);
  assert.deepEqual(hiddenProfileFields({ showInterests: false }), ['สิ่งที่คุณสนใจ']);
  assert.equal(buildProfilePreviewCandidate({ ...draft, privacy: { showInterests: false } }, saved).interestCards, undefined);
  assert.equal(buildProfilePreviewCandidate({ ...draft, privacy: { showActivity: false } }, saved).interestCards, undefined);
  assert.equal(buildProfilePreviewCandidate({ ...draft, privacy: { showActivity: false, showInterests: true } }, saved).interestCards, saved.interestCards);
});

test('a draft main photo or an unverified account never shows the verified badge', () => {
  assert.equal(buildProfilePreviewCandidate({ ...draft, avatarUri: 'file:///edited.jpg' }, saved).isFaceVerified, false);
  assert.equal(buildProfilePreviewCandidate({ ...draft, avatarUri: 'file:///edited.jpg' }, saved).avatarRevision, undefined);
  assert.equal(buildProfilePreviewCandidate(draft, { ...saved, isFaceVerified: false }).isFaceVerified, false);
  // A client-side flag in the draft is ignored.
  assert.equal(buildProfilePreviewCandidate({ ...draft, isFaceVerified: true }, { ...saved, isFaceVerified: undefined }).isFaceVerified, false);
});

test('preview notes explain Discover visibility, hidden details and unsaved edits', () => {
  assert.deepEqual(profilePreviewNotes(saved).map((note) => note.key), []);
  assert.deepEqual(profilePreviewNotes({ ...saved, isFaceVerified: false }).map((note) => note.key), ['verify']);
  assert.deepEqual(profilePreviewNotes({ ...saved, isFaceVerified: false, role: 'admin' }).map((note) => note.key), []);
  assert.deepEqual(profilePreviewNotes({ ...saved, isDiscoverable: false }, { dirty: true }).map((note) => note.key), ['hidden', 'draft']);
  assert.deepEqual(profilePreviewNotes({ ...saved, privacy: { showGender: false } }).map((note) => note.key), ['privacy']);
});

test('the unsaved-changes key ignores key order and surrounding spaces but sees real edits', () => {
  const base = { name: 'A', age: 20, interests: ['a'], activityDetails: { running: { pace: '6', days: ['จ'] } }, favoriteTracks: [{ id: 't' }] };
  assert.equal(profileDraftKey(base), profileDraftKey({ ...base, name: ' A ', age: '20', activityDetails: { running: { days: ['จ'], pace: '6' } } }));
  assert.notEqual(profileDraftKey(base), profileDraftKey({ ...base, name: 'B' }));
  assert.notEqual(profileDraftKey(base), profileDraftKey({ ...base, favoriteTracks: [] }));
  assert.notEqual(profileDraftKey(base), profileDraftKey({ ...base, gallery: ['x'] }));
});

test('editor completion counts the same eight details as the profile tab', () => {
  const full = profileEditorCompletion({ name: 'Ploy', photoCount: 3, faculty: 'f', year: 'y', age: '20', gender: 'g', interests: ['a'], bio: 'hi' });
  assert.deepEqual(full, { percent: 100, nextStep: '' });
  const partial = profileEditorCompletion({ name: 'Ploy', photoCount: 1, faculty: 'f', year: 'y', age: '20', gender: 'g', interests: [], bio: '' });
  assert.equal(partial.percent, 63);
  assert.match(partial.nextStep, /เพิ่มรูปอีก 2 รูป/);
});

test('the editor keeps its save contract and offers the preview as a real switch', () => {
  const source = readFileSync('src/screens/ProfileScreen.js', 'utf8');
  assert.match(source, /buildProfilePreviewCandidate\(/);
  assert.match(source, /profilePreviewNotes\(/);
  assert.match(source, /<PrimaryButton[\s\S]*?loading=\{saving\}[\s\S]*?onPress=\{\(\) => handleSave\(\)\}/);
  // Content cards stay opaque: no Liquid Glass on the music section.
  assert.doesNotMatch(source, /<LiquidGlassView\b/);
  const hub = readFileSync('src/screens/ProfileHubScreen.js', 'utf8');
  assert.match(hub, /router\.push\('\/profile\?tab=preview'\)/);
});
