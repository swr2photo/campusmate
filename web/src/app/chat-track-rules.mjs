/**
 * Pure message serialization and presentation helpers shared by the web 1:1 chat track flow.
 * Matches the mobile E2EE payload schema in `src/services/chatEncryptionService.js`.
 */

/** Return true when a chat message represents a shared music track. */
export function isTrackMessage(message) {
  return Boolean(message && message.mediaType === 'track');
}

/** Build the E2EE plaintext envelope for sharing a Spotify/music track in chat. */
export function buildTrackMessagePayload(track, fallbackListenUrl = '') {
  if (!track || typeof track !== 'object') return null;

  const rawId = String(track.id ?? '').trim().slice(0, 64);
  const rawName = String(track.name ?? '').trim();
  const rawExternal = typeof track.externalUrl === 'string' ? track.externalUrl.trim() : '';
  if (!rawId && !rawName && !rawExternal) return null;

  const trackName = (rawName || 'Spotify').slice(0, 200);
  const artists = String(track.artists || '').trim().slice(0, 200);
  const albumArt = typeof track.albumArt === 'string' ? track.albumArt.trim().slice(0, 2000) : '';
  const previewUrl =
    typeof track.previewUrl === 'string' ? track.previewUrl.trim().slice(0, 2000) : '';
  const defaultTrackUrl = rawId ? `https://open.spotify.com/track/${rawId}` : '';
  const externalUrl = String(rawExternal || fallbackListenUrl || defaultTrackUrl || '').slice(0, 500);

  const payload = {
    text: `🎵 ${trackName}`.slice(0, 1000),
    mediaType: 'track',
    trackName,
    artists,
    albumArt,
    externalUrl,
  };
  if (rawId) payload.trackId = rawId;
  if (previewUrl) payload.previewUrl = previewUrl;
  return payload;
}

/** Convert an encrypted/decrypted chat track message into a `PlayableTrack` input. */
export function toPlayableTrackFromMessage(message) {
  const fallbackTitle = String(message?.text || '').replace(/^🎵\s*/, '').trim();
  return {
    id: message?.trackId,
    name: message?.trackName || fallbackTitle || 'Spotify',
    artists: message?.artists,
    albumArt: message?.albumArt,
    previewUrl: message?.previewUrl,
    externalUrl: message?.externalUrl,
  };
}

/** Short label for reply quotes and optimistic inbox snippets. */
export function trackPreviewLabel(message) {
  return message?.trackName ? `🎵 ${message.trackName}` : 'เพลง';
}

/** Inbox conversation snippet matching mobile `inboxPresentation.js`. */
export function trackRoomPreviewText(message) {
  return `เพลง · ${message?.trackName || 'เพลงที่แชร์'}`;
}

/** Format the summary line inside a reply quote pill or composer banner. */
export function formatQuotedPreview(reply) {
  if (!reply) return 'ข้อความ';
  if (reply.mediaType === 'track') {
    return reply.trackName ? `🎵 ${reply.trackName}` : reply.text || '🎵 เพลง';
  }
  return reply.text || 'ข้อความ';
}
