import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canSubmitComposer,
  canEditMessage,
  compareConversationsForInbox,
  EDIT_WINDOW_MS,
  extractImageFilesFromClipboard,
  filterInboxConversations,
  formatAudioDuration,
  formatClockTime,
  formatDayDividerLabel,
  getConversationSettings,
  isConversationUnread,
  shouldShowDayDivider,
  shouldShowSenderAvatar,
} from './chat-ui-rules.mjs';

test('getConversationSettings defaults showPinnedMeetup to true unless false', () => {
  const room = { id: 'c1', participantSettings: { u1: { isPinned: true, isMuted: false } } };
  const s1 = getConversationSettings(room, 'u1');
  assert.equal(s1.isPinned, true);
  assert.equal(s1.showPinnedMeetup, true);

  const hiddenBanner = getConversationSettings(
    { id: 'c2', participantSettings: { u1: { showPinnedMeetup: false } } },
    'u1',
  );
  assert.equal(hiddenBanner.showPinnedMeetup, false);
});

test('extractImageFilesFromClipboard picks image files and dedupes items fallback', () => {
  const png = { kind: 'file', type: 'image/png', size: 10, name: 'image.png' };
  const text = { kind: 'string', type: 'text/plain' };
  const pdf = { kind: 'file', type: 'application/pdf', size: 5, name: 'a.pdf' };

  assert.deepEqual(extractImageFilesFromClipboard(null), []);
  assert.deepEqual(
    extractImageFilesFromClipboard({ files: [], items: [{ kind: 'file', getAsFile: () => png }] }),
    [png],
  );
  // Same file surfaced via both `files` and `items` is returned once.
  assert.deepEqual(
    extractImageFilesFromClipboard({ files: [png, pdf], items: [{ kind: 'file', getAsFile: () => png }, text] }),
    [png],
  );
  const jpeg = { kind: 'file', type: 'image/jpeg', size: 20, name: 'photo.jpg' };
  assert.deepEqual(extractImageFilesFromClipboard({ files: [png, jpeg] }), [png, jpeg]);
});

test('filterInboxConversations sorts pinned first and filters unread + search query', () => {
  const rooms = [
    {
      id: 'r1',
      active: true,
      lastMessageAt: 5000,
      lastMessage: 'ไปกินข้าวกัน',
      participants: ['u1', 'u2'],
      participantProfiles: { u2: { nickname: 'มินท์' } },
      unreadCounts: { u1: 0 },
    },
    {
      id: 'r2',
      active: true,
      lastMessageAt: 1000,
      lastMessage: 'นัดติวเย็นนี้',
      participants: ['u1', 'u3'],
      participantProfiles: { u3: { nickname: 'ต้น' } },
      participantSettings: { u1: { isPinned: true, markedUnread: true } },
      unreadCounts: { u1: 0 },
    },
    {
      id: 'r3',
      active: true,
      lastMessageAt: 8000,
      lastMessage: 'hidden room',
      participants: ['u1', 'u4'],
      participantProfiles: { u4: { nickname: 'นิว' } },
      participantSettings: { u1: { isHidden: true } },
      unreadCounts: { u1: 3 },
    },
  ];

  const all = filterInboxConversations(rooms, 'u1', 'all', '');
  assert.deepEqual(all.map((r) => r.id), ['r2', 'r1']);

  const unreadOnly = filterInboxConversations(rooms, 'u1', 'unread', '');
  assert.deepEqual(unreadOnly.map((r) => r.id), ['r2']);
  assert.equal(isConversationUnread(rooms[1], 'u1'), true);

  const byQuery = filterInboxConversations(rooms, 'u1', 'all', 'มินท์');
  assert.deepEqual(byQuery.map((r) => r.id), ['r1']);
  assert.ok(compareConversationsForInbox(rooms[1], rooms[0], 'u1') < 0);
});

test('canEditMessage enforces ownership, plaintext only, and 5-minute window', () => {
  const now = 1_700_000_000_000;
  const mineFresh = { id: 'm1', senderId: 'u1', text: 'สวัสดี', createdAt: now - 60_000 };
  assert.equal(canEditMessage(mineFresh, 'u1', now), true);

  const mineOld = { id: 'm2', senderId: 'u1', text: 'เก่าแล้ว', createdAt: now - EDIT_WINDOW_MS - 1 };
  assert.equal(canEditMessage(mineOld, 'u1', now), false);

  const mineMedia = { id: 'm3', senderId: 'u1', text: '[รูปภาพ]', mediaType: 'image', createdAt: now - 10_000 };
  assert.equal(canEditMessage(mineMedia, 'u1', now), false);

  const theirs = { id: 'm4', senderId: 'u2', text: 'หวัดดี', createdAt: now - 10_000 };
  assert.equal(canEditMessage(theirs, 'u1', now), false);
});

test('canSubmitComposer allows image-only sends and blocks while sending or locked', () => {
  assert.equal(canSubmitComposer({ draft: '', stagedImageCount: 1 }), true);
  assert.equal(canSubmitComposer({ draft: '  ', stagedImageCount: 0 }), false);
  assert.equal(canSubmitComposer({ draft: 'สวัสดี', stagedImageCount: 0 }), true);
  assert.equal(canSubmitComposer({ draft: 'x', stagedImageCount: 2, sending: true }), false);
  assert.equal(canSubmitComposer({ draft: '', stagedImageCount: 1, canSend: false }), false);
});

test('shouldShowSenderAvatar shows avatar only on last consecutive incoming message', () => {
  const base = 1_700_000_000_000;
  const msgs = [
    { id: '1', senderId: 'peer', createdAt: base },
    { id: '2', senderId: 'peer', createdAt: base + 30_000 },
    { id: '3', senderId: 'me', createdAt: base + 40_000 },
    { id: '4', senderId: 'peer', createdAt: base + 50_000 },
  ];
  assert.equal(shouldShowSenderAvatar(msgs, 0, 'me'), false);
  assert.equal(shouldShowSenderAvatar(msgs, 1, 'me'), true);
  assert.equal(shouldShowSenderAvatar(msgs, 2, 'me'), false);
  assert.equal(shouldShowSenderAvatar(msgs, 3, 'me'), true);
});

test('formatting and day dividers use Asia/Bangkok wall clock cleanly', () => {
  assert.equal(formatAudioDuration(0), '0:00');
  assert.equal(formatAudioDuration(65), '1:05');

  const day1 = Date.parse('2026-11-14T10:30:00+07:00');
  const day1Later = Date.parse('2026-11-14T23:55:00+07:00');
  const day2 = Date.parse('2026-11-15T00:05:00+07:00');
  assert.equal(formatClockTime(day1), '10:30');
  assert.equal(shouldShowDayDivider([{ createdAt: day1 }, { createdAt: day1Later }], 1), false);
  assert.equal(shouldShowDayDivider([{ createdAt: day1Later }, { createdAt: day2 }], 1), true);
  assert.equal(formatDayDividerLabel(day1, day1Later), 'วันนี้');
  assert.equal(formatDayDividerLabel(day1, day2), 'เมื่อวาน');
});
