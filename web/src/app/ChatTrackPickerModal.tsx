import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Loader2, Music, RefreshCw, Search, Send, Sparkles, X } from 'lucide-react';
import { rpc } from './api';
import { TrackPlayButton } from './TrackPlayButton';
import {
  playTrack,
  stopTrack,
  trackKey,
  useTrackPlaybackState,
  useTrackPlayer,
  type PlayableTrack,
} from './trackPreview';

const BROWSE_TTL_MS = 12 * 60 * 1000;
const PAGE_SIZE = 10;

type BrowseResponse = {
  recommended?: PlayableTrack[];
  trending?: PlayableTrack[];
  source?: string | null;
};

type SearchResponse = {
  tracks?: PlayableTrack[];
  hasMore?: boolean;
  nextOffset?: number;
  source?: string | null;
};

type BrowseCacheEntry = {
  recommended: PlayableTrack[];
  trending: PlayableTrack[];
  fetchedAt: number;
};

let browseCache: BrowseCacheEntry | null = null;

// Charts survive reloads, so reopening the picker shows songs at once while a
// fresh copy loads in the background.
const BROWSE_STORAGE_KEY = 'campusmate_music_browse_v1';
const BROWSE_STORED_MAX_AGE_MS = 24 * 60 * 60 * 1000;
// Past this, popular songs from search fill in while the charts keep loading.
const BROWSE_SLOW_MS = 3500;
const BROWSE_TIMEOUT_MS = 15000;

function readStoredBrowse(): BrowseCacheEntry | null {
  try {
    const raw = localStorage.getItem(BROWSE_STORAGE_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as BrowseCacheEntry;
    if (!Array.isArray(entry.recommended) || !Array.isArray(entry.trending)) return null;
    if (Date.now() - Number(entry.fetchedAt) > BROWSE_STORED_MAX_AGE_MS) return null;
    return entry;
  } catch {
    return null;
  }
}

function storeBrowse(entry: BrowseCacheEntry) {
  try {
    localStorage.setItem(BROWSE_STORAGE_KEY, JSON.stringify(entry));
  } catch {}
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('โหลดชาร์ตเพลงนานเกินไป ลองใหม่ หรือพิมพ์ชื่อเพลงเพื่อค้นหา')), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function dedupeTracks(existing: PlayableTrack[], incoming: PlayableTrack[]): PlayableTrack[] {
  const seen = new Set(existing.map((item) => trackKey(item)));
  const merged = [...existing];
  for (const item of incoming) {
    const key = trackKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

function nextTrackSource(source?: string | null): 'spotify' | 'itunes' | undefined {
  return source === 'spotify' || source === 'itunes' ? source : undefined;
}

export function TrackArtwork({
  albumArt,
  title,
  sizeClass = 'size-12 rounded-[12px]',
  iconSize = 18,
  fallbackClassName = 'bg-slate-700 text-white/80',
}: {
  albumArt?: string;
  title?: string;
  sizeClass?: string;
  iconSize?: number;
  fallbackClassName?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = typeof albumArt === 'string' ? albumArt.trim() : '';

  if (!src || failedSrc === src) {
    return (
      <div
        className={`grid shrink-0 place-items-center overflow-hidden ${sizeClass} ${fallbackClassName}`}
        aria-hidden="true"
      >
        <Music size={iconSize} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title ? `ปกเพลง ${title}` : 'ปกเพลง'}
      onError={() => setFailedSrc(src)}
      className={`shrink-0 object-cover ${sizeClass}`}
      loading="lazy"
    />
  );
}

function PickerTrackRow({
  track,
  selected,
  isPlaying,
  isLoading,
  disabled,
  onPress,
}: {
  track: PlayableTrack;
  selected: boolean;
  isPlaying: boolean;
  isLoading: boolean;
  disabled?: boolean;
  onPress: (track: PlayableTrack) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onPress(track)}
      className={`flex w-full items-center gap-3 rounded-[16px] px-2.5 py-2 text-left transition active:scale-[0.99] disabled:opacity-60 ${
        selected
          ? 'bg-primary/12 ring-1 ring-primary/45'
          : 'hover:bg-muted/70'
      }`}
    >
      <div className="relative shrink-0">
        <TrackArtwork
          albumArt={track.albumArt}
          title={track.name}
          sizeClass="size-12 rounded-[12px]"
          fallbackClassName="bg-slate-800 text-white/75"
        />
        {(isPlaying || isLoading) && (
          <span
            aria-hidden="true"
            className="absolute inset-0 grid place-items-center rounded-[12px] bg-black/45 text-white"
          >
            {isLoading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Music size={15} className="animate-pulse" />
            )}
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-[14.5px] font-bold leading-snug text-foreground">
          {track.name || 'ไม่ทราบชื่อเพลง'}
        </p>
        <p className="truncate text-[12.5px] font-medium text-muted-foreground">
          {track.artists || 'ไม่ทราบศิลปิน'}
        </p>
      </div>

      <span
        className={`shrink-0 rounded-full px-3 py-1.5 text-[12px] font-bold transition ${
          selected
            ? 'bg-primary text-primary-foreground shadow-xs'
            : 'bg-muted text-muted-foreground'
        }`}
      >
        {selected ? 'ส่งเพลงนี้' : 'เลือก'}
      </span>
    </button>
  );
}

function MiniPlayerBar({
  track,
  sending,
  onSend,
}: {
  track: PlayableTrack;
  sending?: boolean;
  onSend: (track: PlayableTrack) => void;
}) {
  const player = useTrackPlayer(track);

  const statusText = useMemo(() => {
    if (player.phase === 'loading') return 'กำลังโหลดเสียงตัวอย่าง...';
    if (player.phase === 'unavailable') return 'ไม่มีเสียงตัวอย่าง · กดส่งได้เลย';
    if (player.phase === 'error') return 'โหลดเสียงตัวอย่างไม่สำเร็จ';
    return track.artists || 'Spotify';
  }, [player.phase, track.artists]);

  const progressPercent = Math.round(Math.min(1, Math.max(0, player.progress)) * 100);

  return (
    <div className="relative shrink-0 overflow-hidden border-t border-white/10 bg-[#1F2533] px-3.5 py-2.5 text-white">
      {progressPercent > 0 && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2.5px] bg-white/10"
        >
          <div
            className="h-full bg-white/85 transition-[width] duration-150"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      )}

      <div className="flex items-center gap-2.5">
        <TrackArtwork
          albumArt={track.albumArt}
          title={track.name}
          sizeClass="size-11 rounded-[10px]"
          fallbackClassName="bg-slate-700 text-white/80"
        />

        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-bold leading-tight text-white">
            {track.name || 'ไม่ทราบชื่อเพลง'}
          </p>
          <p className="mt-0.5 truncate text-[11.5px] font-medium text-white/75">
            {statusText}
          </p>
        </div>

        <TrackPlayButton track={track} size={36} tone="glass" />

        <button
          type="button"
          disabled={sending}
          onClick={() => onSend(track)}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-[13px] font-bold text-[#1F2533] shadow-xs transition hover:bg-white/90 active:scale-[0.98] disabled:opacity-60"
        >
          {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          <span>ส่ง</span>
        </button>
      </div>
    </div>
  );
}

export function ChatTrackPickerModal({
  open,
  sending = false,
  onClose,
  onSelectTrack,
}: {
  open: boolean;
  sending?: boolean;
  onClose: () => void;
  onSelectTrack: (track: PlayableTrack) => void;
}) {
  const [query, setQuery] = useState('');
  const [selectedTrack, setSelectedTrack] = useState<PlayableTrack | null>(null);

  const [recommended, setRecommended] = useState<PlayableTrack[]>([]);
  const [trending, setTrending] = useState<PlayableTrack[]>([]);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [trendingHasMore, setTrendingHasMore] = useState(true);
  const [trendingLoadingMore, setTrendingLoadingMore] = useState(false);
  const [trendingSource, setTrendingSource] = useState<string | null>(null);
  const [browseSlow, setBrowseSlow] = useState(false);
  const [quickPicks, setQuickPicks] = useState<PlayableTrack[]>([]);

  const [searchTracks, setSearchTracks] = useState<PlayableTrack[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchNextOffset, setSearchNextOffset] = useState(0);
  const [searchSource, setSearchSource] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const playback = useTrackPlaybackState();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const searchReqIdRef = useRef(0);
  const wasOpenRef = useRef(false);

  const trimmedQuery = query.trim();
  const isSearching = trimmedQuery.length > 0;
  const selectedKey = selectedTrack ? trackKey(selectedTrack) : null;

  const handleClose = useCallback(() => {
    stopTrack();
    onClose();
  }, [onClose]);

  const handleConfirmSend = useCallback(
    (track: PlayableTrack) => {
      if (sending) return;
      stopTrack();
      onSelectTrack(track);
      onClose();
    },
    [onClose, onSelectTrack, sending],
  );

  const loadQuickPicks = useCallback(async () => {
    try {
      // Spotify ranks a year filter by popularity: a fair "popular now" list.
      const data = await rpc<SearchResponse>('searchSpotifyTracks', {
        q: `year:${new Date().getFullYear()}`,
        limit: PAGE_SIZE,
        offset: 0,
      });
      setQuickPicks(Array.isArray(data?.tracks) ? data.tracks : []);
    } catch {
      // Search below still works; the spinner text says so.
    }
  }, []);

  const loadBrowse = useCallback(async (force = false) => {
    const cached = browseCache ?? readStoredBrowse();
    if (cached) {
      browseCache = cached;
      setRecommended(cached.recommended);
      setTrending(cached.trending);
      setTrendingHasMore(cached.trending.length > 0);
      setTrendingSource(null);
      setBrowseError(null);
      if (!force && Date.now() - cached.fetchedAt < BROWSE_TTL_MS) return;
    }

    // With nothing to show yet, a spinner; otherwise refresh quietly.
    const blocking = !cached;
    if (blocking) setBrowseLoading(true);
    setBrowseError(null);
    setBrowseSlow(false);
    const slowTimer = blocking
      ? window.setTimeout(() => {
          setBrowseSlow(true);
          void loadQuickPicks();
        }, BROWSE_SLOW_MS)
      : undefined;
    try {
      const data = await withTimeout(rpc<BrowseResponse>('browseMusicTracks', { limit: 20 }), BROWSE_TIMEOUT_MS);
      const rec = Array.isArray(data?.recommended) ? data.recommended : [];
      const trd = Array.isArray(data?.trending) ? data.trending : [];
      if (rec.length || trd.length) {
        const entry = { recommended: rec, trending: trd, fetchedAt: Date.now() };
        browseCache = entry;
        storeBrowse(entry);
        setRecommended(rec);
        setTrending(trd);
        setTrendingHasMore(trd.length > 0);
        setTrendingSource(null);
      } else if (blocking) {
        void loadQuickPicks();
      }
    } catch (err) {
      if (blocking) {
        setBrowseError(err instanceof Error ? err.message : 'โหลดรายการเพลงไม่สำเร็จ');
        void loadQuickPicks();
      }
    } finally {
      window.clearTimeout(slowTimer);
      setBrowseLoading(false);
    }
  }, [loadQuickPicks]);

  const runSearch = useCallback(async (q: string) => {
    const reqId = ++searchReqIdRef.current;
    setSearchLoading(true);
    setSearchError(null);
    try {
      const data = await rpc<SearchResponse>('searchSpotifyTracks', {
        q,
        limit: PAGE_SIZE,
        offset: 0,
      });
      if (reqId !== searchReqIdRef.current) return;
      const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
      setSearchTracks(tracks);
      setSearchHasMore(Boolean(data?.hasMore));
      setSearchNextOffset(
        typeof data?.nextOffset === 'number' ? data.nextOffset : tracks.length,
      );
      setSearchSource(data?.source ?? null);
    } catch (err) {
      if (reqId !== searchReqIdRef.current) return;
      setSearchError(err instanceof Error ? err.message : 'ค้นหาเพลงไม่สำเร็จ');
      setSearchTracks([]);
      setSearchHasMore(false);
    } finally {
      if (reqId === searchReqIdRef.current) {
        setSearchLoading(false);
      }
    }
  }, []);

  const loadMoreSearch = useCallback(async () => {
    if (!trimmedQuery || searchLoadingMore || !searchHasMore) return;
    const reqId = searchReqIdRef.current;
    setSearchLoadingMore(true);
    try {
      const source = nextTrackSource(searchSource);
      const data = await rpc<SearchResponse>('searchSpotifyTracks', {
        q: trimmedQuery,
        limit: PAGE_SIZE,
        offset: searchNextOffset,
        ...(source ? { source } : {}),
      });
      if (reqId !== searchReqIdRef.current) return;
      const incoming = Array.isArray(data?.tracks) ? data.tracks : [];
      setSearchTracks((prev) => dedupeTracks(prev, incoming));
      setSearchHasMore(Boolean(data?.hasMore));
      setSearchNextOffset(
        typeof data?.nextOffset === 'number'
          ? data.nextOffset
          : searchNextOffset + incoming.length,
      );
      if (data?.source) setSearchSource(data.source);
    } catch {
      // Keep existing loaded results intact on transient pagination errors.
    } finally {
      if (reqId === searchReqIdRef.current) {
        setSearchLoadingMore(false);
      }
    }
  }, [searchHasMore, searchLoadingMore, searchNextOffset, searchSource, trimmedQuery]);

  const loadMoreTrending = useCallback(async () => {
    if (trendingLoadingMore || !trendingHasMore) return;
    setTrendingLoadingMore(true);
    try {
      const source = nextTrackSource(trendingSource);
      const data = await rpc<SearchResponse>('searchSpotifyTracks', {
        q: 'trending hit',
        limit: PAGE_SIZE,
        offset: trending.length,
        ...(source ? { source } : {}),
      });
      const incoming = Array.isArray(data?.tracks) ? data.tracks : [];
      if (incoming.length === 0) {
        setTrendingHasMore(false);
        return;
      }
      setTrending((prev) => dedupeTracks(prev, incoming));
      setTrendingHasMore(Boolean(data?.hasMore));
      if (data?.source) setTrendingSource(data.source);
    } catch {
      // Keep existing chart rows visible if pagination fails.
    } finally {
      setTrendingLoadingMore(false);
    }
  }, [trending.length, trendingHasMore, trendingLoadingMore, trendingSource]);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        stopTrack();
        wasOpenRef.current = false;
      }
      setQuery('');
      setSelectedTrack(null);
      setSearchTracks([]);
      setSearchError(null);
      setSearchHasMore(false);
      setSearchNextOffset(0);
      setSearchSource(null);
      searchReqIdRef.current += 1;
      return;
    }
    wasOpenRef.current = true;
    void loadBrowse(false);
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [loadBrowse, open]);

  useEffect(() => () => {
    if (wasOpenRef.current) {
      stopTrack();
      wasOpenRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (!trimmedQuery) {
      searchReqIdRef.current += 1;
      setSearchLoading(false);
      setSearchError(null);
      setSearchTracks([]);
      setSearchHasMore(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void runSearch(trimmedQuery);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [open, runSearch, trimmedQuery]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, open]);

  const handleRowPress = useCallback(
    (track: PlayableTrack) => {
      const key = trackKey(track);
      if (selectedKey && selectedKey === key) {
        handleConfirmSend(track);
        return;
      }
      setSelectedTrack(track);
      void playTrack(track);
    },
    [handleConfirmSend, selectedKey],
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ค้นหาเพลง"
      className="fixed inset-0 z-[1050] flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={handleClose}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[28px] border border-border bg-card shadow-2xl sm:rounded-[28px]"
      >
        {/* Drag handle on small screens */}
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-border" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-500">
              <Music size={18} />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-[16px] font-bold text-foreground">ค้นหาเพลง</h3>
              <p className="truncate text-[12px] text-muted-foreground">
                แตะเพื่อฟัง แล้วกดส่งเพื่อแชร์เพลง
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="ปิดหน้าต่างค้นหาเพลง"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground transition hover:bg-muted/80 hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>

        {/* Search field */}
        <div className="px-4 pb-3">
          <div className="flex items-center gap-2 rounded-[14px] border border-border bg-muted/60 px-3 py-2 focus-within:border-primary/60 focus-within:bg-background">
            <Search size={16} className="shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ชื่อเพลงหรือศิลปิน"
              aria-label="ค้นหาชื่อเพลงหรือศิลปิน"
              className="min-w-0 flex-1 bg-transparent text-[14.5px] text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="ล้างคำค้นหา"
                className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground transition hover:text-foreground"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable results / charts */}
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {isSearching ? (
            searchLoading ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 size={22} className="animate-spin text-primary" />
                <span>กำลังค้นหาเพลง...</span>
              </div>
            ) : searchError ? (
              <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
                <p className="text-sm text-muted-foreground">{searchError}</p>
                <button
                  type="button"
                  onClick={() => void runSearch(trimmedQuery)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition hover:opacity-90"
                >
                  <RefreshCw size={13} />
                  <span>ลองใหม่</span>
                </button>
              </div>
            ) : searchTracks.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-12 text-center">
                <Music size={24} className="text-muted-foreground/60" />
                <p className="text-sm font-semibold text-foreground">ไม่พบเพลงที่ค้นหา</p>
                <p className="text-xs text-muted-foreground">
                  ลองค้นหาด้วยชื่อเพลงหรือศิลปินอื่น
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {searchTracks.map((track) => {
                  const key = trackKey(track);
                  const active = playback.key === key;
                  return (
                    <PickerTrackRow
                      key={key}
                      track={track}
                      selected={selectedKey === key}
                      isPlaying={active && playback.phase === 'playing'}
                      isLoading={active && playback.phase === 'loading'}
                      disabled={sending}
                      onPress={handleRowPress}
                    />
                  );
                })}

                {searchHasMore && (
                  <div className="pt-2 pb-1 text-center">
                    <button
                      type="button"
                      disabled={searchLoadingMore}
                      onClick={() => void loadMoreSearch()}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/70 px-4 py-2 text-xs font-bold text-foreground transition hover:bg-muted disabled:opacity-60"
                    >
                      {searchLoadingMore && <Loader2 size={13} className="animate-spin" />}
                      <span>{searchLoadingMore ? 'กำลังโหลด...' : 'โหลดเพิ่มเติม'}</span>
                    </button>
                  </div>
                )}
              </div>
            )
          ) : browseLoading && recommended.length === 0 && trending.length === 0 && quickPicks.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center text-sm text-muted-foreground">
              <Loader2 size={22} className="animate-spin text-primary" />
              <span>{browseSlow ? 'ชาร์ตเพลงโหลดช้ากว่าปกติ…' : 'กำลังโหลดชาร์ตเพลง...'}</span>
              {browseSlow && <span className="text-xs">พิมพ์ชื่อเพลงหรือศิลปินด้านบนเพื่อค้นหาได้เลย</span>}
            </div>
          ) : browseError && recommended.length === 0 && trending.length === 0 && quickPicks.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
              <p className="text-sm text-muted-foreground">{browseError}</p>
              <button
                type="button"
                onClick={() => void loadBrowse(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition hover:opacity-90"
              >
                <RefreshCw size={13} />
                <span>ลองใหม่</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {recommended.length === 0 && trending.length === 0 && quickPicks.length > 0 && (
                <section>
                  <div className="mb-1.5 flex items-center justify-between gap-2 px-1.5">
                    <span className="flex items-center gap-1.5">
                      <Flame size={14} className="text-rose-500" />
                      <h4 className="text-[12.5px] font-bold text-muted-foreground">เพลงยอดนิยมตอนนี้</h4>
                    </span>
                    {browseLoading ? (
                      <span className="flex items-center gap-1 text-[11.5px] text-muted-foreground">
                        <Loader2 size={12} className="animate-spin" />
                        กำลังโหลดชาร์ต…
                      </span>
                    ) : browseError ? (
                      <button
                        type="button"
                        onClick={() => void loadBrowse(true)}
                        className="inline-flex items-center gap-1 text-[11.5px] font-bold text-primary hover:underline"
                      >
                        <RefreshCw size={12} />
                        โหลดชาร์ตใหม่
                      </button>
                    ) : null}
                  </div>
                  <div className="space-y-1">
                    {quickPicks.map((track) => {
                      const key = trackKey(track);
                      const active = playback.key === key;
                      return (
                        <PickerTrackRow
                          key={`quick:${key}`}
                          track={track}
                          selected={selectedKey === key}
                          isPlaying={active && playback.phase === 'playing'}
                          isLoading={active && playback.phase === 'loading'}
                          disabled={sending}
                          onPress={handleRowPress}
                        />
                      );
                    })}
                  </div>
                </section>
              )}

              {recommended.length > 0 && (
                <section>
                  <div className="mb-1.5 flex items-center gap-1.5 px-1.5">
                    <Sparkles size={14} className="text-amber-500" />
                    <h4 className="text-[12.5px] font-bold text-muted-foreground">แนะนำสำหรับคุณ</h4>
                  </div>
                  <div className="space-y-1">
                    {recommended.map((track) => {
                      const key = trackKey(track);
                      const active = playback.key === key;
                      return (
                        <PickerTrackRow
                          key={`rec:${key}`}
                          track={track}
                          selected={selectedKey === key}
                          isPlaying={active && playback.phase === 'playing'}
                          isLoading={active && playback.phase === 'loading'}
                          disabled={sending}
                          onPress={handleRowPress}
                        />
                      );
                    })}
                  </div>
                </section>
              )}

              {trending.length > 0 && (
                <section>
                  <div className="mb-1.5 flex items-center gap-1.5 px-1.5">
                    <Flame size={14} className="text-rose-500" />
                    <h4 className="text-[12.5px] font-bold text-muted-foreground">กำลังมาแรง</h4>
                  </div>
                  <div className="space-y-1">
                    {trending.map((track) => {
                      const key = trackKey(track);
                      const active = playback.key === key;
                      return (
                        <PickerTrackRow
                          key={`trd:${key}`}
                          track={track}
                          selected={selectedKey === key}
                          isPlaying={active && playback.phase === 'playing'}
                          isLoading={active && playback.phase === 'loading'}
                          disabled={sending}
                          onPress={handleRowPress}
                        />
                      );
                    })}
                  </div>

                  {trendingHasMore && (
                    <div className="pt-2 pb-1 text-center">
                      <button
                        type="button"
                        disabled={trendingLoadingMore}
                        onClick={() => void loadMoreTrending()}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/70 px-4 py-2 text-xs font-bold text-foreground transition hover:bg-muted disabled:opacity-60"
                      >
                        {trendingLoadingMore && <Loader2 size={13} className="animate-spin" />}
                        <span>{trendingLoadingMore ? 'กำลังโหลด...' : 'แสดงเพิ่มเติม'}</span>
                      </button>
                    </div>
                  )}
                </section>
              )}

              {!browseLoading && recommended.length === 0 && trending.length === 0 && quickPicks.length === 0 && (
                <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-12 text-center">
                  <Music size={24} className="text-muted-foreground/60" />
                  <p className="text-sm font-semibold text-foreground">พิมพ์ชื่อเพลงหรือศิลปินเพื่อค้นหา</p>
                </div>
              )}
            </div>
          )}
        </div>

        {selectedTrack && (
          <MiniPlayerBar track={selectedTrack} sending={sending} onSend={handleConfirmSend} />
        )}
      </div>
    </div>
  );
}
