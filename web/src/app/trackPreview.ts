import { useSyncExternalStore } from 'react';
import { rpc } from './api';
import { buildTrackMessagePayload as buildTrackPayload } from './chat-track-rules.mjs';
import type { MessageContent } from './crypto';
import { isReliablePreviewUrl, pickItunesPreview, spotifyListenUrl } from '../../../src/utils/trackPlayback.js';

export type PlayableTrack = {
  id?: string;
  name?: string;
  artists?: string;
  previewUrl?: string | null;
  externalUrl?: string;
  durationMs?: number;
  albumArt?: string;
};

type Phase = 'idle' | 'loading' | 'playing' | 'unavailable' | 'error';
type PlayerState = { key: string | null; phase: Phase; progress: number };

const CACHE_PREFIX = 'campusmate_web_preview:';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// A song the store does not carry stays missing for a while, so repeated taps
// don't wait on the same empty searches (same rule as the phone app).
const MISS_TTL_MS = 30 * 60 * 1000;

const memory = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

export function trackKey(track: PlayableTrack): string {
  const norm = (value?: string) => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  return track.id ? `id:${track.id}` : `${norm(track.name)}__${norm(track.artists)}`;
}

function primaryArtist(artists?: string) {
  return String(artists || '').split(/,|\s+feat\.?\s+|\s+ft\.?\s+/i)[0].trim();
}

function readCache(key: string): string | null | undefined {
  if (memory.has(key)) return memory.get(key);
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return undefined;
    const entry = JSON.parse(raw) as { url: string | null; at: number };
    const ttl = entry.url ? CACHE_TTL_MS : MISS_TTL_MS;
    if (Date.now() - entry.at > ttl) return undefined;
    memory.set(key, entry.url);
    return entry.url;
  } catch {
    return undefined;
  }
}

function writeCache(key: string, url: string | null) {
  memory.set(key, url);
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ url, at: Date.now() }));
  } catch {}
}

type ItunesTrack = { name?: string; artists?: string; previewUrl?: string; durationMs?: number };

async function searchStore(term: string): Promise<ItunesTrack[]> {
  const result = await rpc<{ tracks?: ItunesTrack[] }>('searchSpotifyTracks', { q: term.slice(0, 100), source: 'itunes', limit: 10 });
  return Array.isArray(result.tracks) ? result.tracks : [];
}

/**
 * A playable 30-second preview for a saved song. Spotify rarely ships previews
 * now, so like the phone app this looks the song up in Apple's catalogue (via
 * our API) and only falls back to a Spotify preview when Apple has none.
 */
export async function resolvePreview(track: PlayableTrack): Promise<string | null> {
  if (isReliablePreviewUrl(track.previewUrl)) return String(track.previewUrl);
  const key = trackKey(track);
  const cached = readCache(key);
  if (cached !== undefined) return cached ?? (track.previewUrl || null);
  const running = inflight.get(key);
  if (running) return running;
  const job = (async () => {
    const title = String(track.name || '').trim();
    if (!title) return track.previewUrl || null;
    const asItunes = (items: ItunesTrack[]) =>
      items.map((item) => ({ trackName: item.name, artistName: item.artists, previewUrl: item.previewUrl, trackTimeMillis: item.durationMs }));
    const artist = primaryArtist(track.artists);
    let hit = pickItunesPreview(track, asItunes(await searchStore(`${title} ${artist}`.trim()))) as { previewUrl: string } | null;
    if (!hit && artist) hit = pickItunesPreview(track, asItunes(await searchStore(title))) as { previewUrl: string } | null;
    const url = hit?.previewUrl || null;
    writeCache(key, url);
    return url ?? (track.previewUrl || null);
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

// One shared <audio> element, so starting a song stops whatever else plays.
let audio: HTMLAudioElement | null = null;
let state: PlayerState = { key: null, phase: 'idle', progress: 0 };
const listeners = new Set<() => void>();

function setState(next: Partial<PlayerState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function ensureAudio(): HTMLAudioElement {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'none';
  audio.addEventListener('timeupdate', () => {
    if (!audio || !audio.duration) return;
    setState({ progress: Math.min(1, audio.currentTime / audio.duration) });
  });
  audio.addEventListener('playing', () => setState({ phase: 'playing' }));
  audio.addEventListener('ended', () => setState({ key: null, phase: 'idle', progress: 0 }));
  audio.addEventListener('error', () => {
    if (state.key) setState({ phase: 'error', progress: 0 });
  });
  return audio;
}

export function stopTrack() {
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  setState({ key: null, phase: 'idle', progress: 0 });
}

export type TrackPlaybackSnapshot = PlayerState;

export function getTrackListenUrl(track: PlayableTrack): string {
  return (spotifyListenUrl(track) as string | undefined) || '';
}

export function buildTrackMessagePayload(track: PlayableTrack): MessageContent | null {
  return buildTrackPayload(track, getTrackListenUrl(track));
}

async function startTrackPlayback(track: PlayableTrack, key: string) {
  stopTrack();
  setState({ key, phase: 'loading', progress: 0 });
  let url: string | null = null;
  try {
    url = await resolvePreview(track);
  } catch {
    if (state.key === key) setState({ phase: 'error' });
    return;
  }
  if (state.key !== key) return; // another song was tapped meanwhile
  if (!url) {
    setState({ phase: 'unavailable' });
    return;
  }
  const player = ensureAudio();
  player.src = url;
  try {
    await player.play();
  } catch {
    if (state.key === key) setState({ phase: 'error' });
  }
}

export async function playTrack(track: PlayableTrack) {
  const key = trackKey(track);
  if (state.key === key && (state.phase === 'playing' || state.phase === 'loading')) {
    return;
  }
  await startTrackPlayback(track, key);
}

export async function toggleTrack(track: PlayableTrack) {
  const key = trackKey(track);
  if (state.key === key && (state.phase === 'playing' || state.phase === 'loading')) {
    stopTrack();
    return;
  }
  await startTrackPlayback(track, key);
}

if (typeof document !== 'undefined') {
  // Like the app: leaving the page stops the music.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && state.phase !== 'idle') stopTrack();
  });
}

export function useTrackPlaybackState(): TrackPlaybackSnapshot {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state,
  );
}

export function useTrackPlayer(track: PlayableTrack) {
  const snapshot = useTrackPlaybackState();
  const mine = snapshot.key === trackKey(track);
  return {
    phase: mine ? snapshot.phase : ('idle' as Phase),
    progress: mine ? snapshot.progress : 0,
    toggle: () => void toggleTrack(track),
    listenUrl: getTrackListenUrl(track),
  };
}
