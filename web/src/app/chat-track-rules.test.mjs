import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackMessagePayload,
  formatQuotedPreview,
  isTrackMessage,
  toPlayableTrackFromMessage,
  trackPreviewLabel,
  trackRoomPreviewText,
} from './chat-track-rules.mjs';
import { canEditMessage } from './chat-ui-rules.mjs';

test('buildTrackMessagePayload serializes mobile-compatible E2EE track fields with limits', () => {
  const payload = buildTrackMessagePayload(
    {
      id: '3n3Ppam7vgaVa1iaRUc9Lp',
      name: 'Mr. Brightside',
      artists: 'The Killers',
      albumArt: 'https://i.scdn.co/image/abc',
      previewUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
      externalUrl: '',
    },
    'https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp',
  );

  assert.deepEqual(payload, {
    text: '🎵 Mr. Brightside',
    mediaType: 'track',
    trackId: '3n3Ppam7vgaVa1iaRUc9Lp',
    trackName: 'Mr. Brightside',
    artists: 'The Killers',
    albumArt: 'https://i.scdn.co/image/abc',
    previewUrl: 'https://audio-ssl.itunes.apple.com/preview.m4a',
    externalUrl: 'https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp',
  });

  const oversized = buildTrackMessagePayload({
    id: 'x'.repeat(100),
    name: 'เพลง'.repeat(150),
    artists: 'ศิลปิน'.repeat(100),
    albumArt: 'https://cdn.example/' + 'a'.repeat(2100),
    previewUrl: '   ',
    externalUrl: 'https://open.spotify.com/track/' + 'z'.repeat(600),
  });
  assert.ok(oversized);
  assert.equal(oversized.trackId.length, 64);
  assert.equal(oversized.trackName.length, 200);
  assert.equal(oversized.artists.length, 200);
  assert.equal(oversized.albumArt.length, 2000);
  assert.equal(oversized.externalUrl.length, 500);
  assert.equal('previewUrl' in oversized, false);

  assert.equal(buildTrackMessagePayload({ id: '', name: '   ', externalUrl: '' }), null);
});

test('track message helpers preserve compatibility across web and mobile records', () => {
  const incomingMobileTrack = {
    id: 'm1',
    senderId: 'u2',
    createdAt: Date.now(),
    text: '🎵 Bad Guy',
    mediaType: 'track',
    trackId: '2Fxmhks0bxGSBdJ92vM42m',
    trackName: 'Bad Guy',
    artists: 'Billie Eilish',
    albumArt: 'https://i.scdn.co/image/cover',
    externalUrl: 'https://open.spotify.com/track/2Fxmhks0bxGSBdJ92vM42m',
  };

  assert.equal(isTrackMessage(incomingMobileTrack), true);
  assert.equal(isTrackMessage({ mediaType: 'image' }), false);
  assert.equal(canEditMessage(incomingMobileTrack, 'u2'), false);
  assert.equal(trackPreviewLabel(incomingMobileTrack), '🎵 Bad Guy');
  assert.equal(trackRoomPreviewText(incomingMobileTrack), 'เพลง · Bad Guy');
  assert.equal(trackRoomPreviewText({}), 'เพลง · เพลงที่แชร์');

  const playable = toPlayableTrackFromMessage(incomingMobileTrack);
  assert.deepEqual(playable, {
    id: '2Fxmhks0bxGSBdJ92vM42m',
    name: 'Bad Guy',
    artists: 'Billie Eilish',
    albumArt: 'https://i.scdn.co/image/cover',
    previewUrl: undefined,
    externalUrl: 'https://open.spotify.com/track/2Fxmhks0bxGSBdJ92vM42m',
  });

  // Fallback title when only legacy text + mediaType are present
  const fallbackPlayable = toPlayableTrackFromMessage({
    mediaType: 'track',
    text: '🎵 Unlisted Song',
  });
  assert.equal(fallbackPlayable.name, 'Unlisted Song');
});

test('formatQuotedPreview handles web trackName snapshots and mobile track replies', () => {
  assert.equal(
    formatQuotedPreview({ mediaType: 'track', trackName: 'Supernova', text: 'เพลง' }),
    '🎵 Supernova',
  );
  assert.equal(
    formatQuotedPreview({ mediaType: 'track', text: 'เพลง' }),
    'เพลง',
  );
  assert.equal(
    formatQuotedPreview({ mediaType: 'track', text: '' }),
    '🎵 เพลง',
  );
  assert.equal(formatQuotedPreview({ text: 'สวัสดี' }), 'สวัสดี');
});
