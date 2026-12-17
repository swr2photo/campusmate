import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Heart,
  Keyboard,
  Lock,
  MapPin,
  MessageCircle,
  Music,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import { ApiError, errorMessage, requestPlus, rpc } from './api';
import { facultyColor, getInterestCard } from './shared';
import { SafetyMenu } from './SafetyMenu';
import { TrackPlayButton } from './TrackPlayButton';
import type { PlayableTrack } from './trackPreview';
import { displayName, getCandidatePhotos, PeekCard, type Candidate } from './DiscoveryDeck';

export type IncomingLike = {
  decisionId: string;
  isSuperLike?: boolean;
  likeMessage?: string | null;
  createdAt?: number;
  profile?: Candidate;
};

type LikeSummary = {
  pendingCount?: number;
  pendingLikes?: IncomingLike[];
  identitiesAvailable?: boolean;
  hasMore?: boolean;
  nextCursor?: string | null;
};

type RespondResult = { status?: string; conversationId?: string | null };
type Decision = 'accept' | 'skip';
type ExitDirection = 'left' | 'right';

const SWIPE_X = 110;
const EXIT_MS = 260;
// Shared with the discovery deck so one toggle hides the shortcut row on both pages.
const HINTS_STORAGE_KEY = 'campusmate_deck_hints_hidden';
// Room for the title bar, the header row, the action bar and the hints.
const DECK_STYLE = { '--cm-card-h': 'clamp(360px, calc(var(--cm-app-h) - 276px), 640px)' } as CSSProperties;

function readHintsHidden() {
  try {
    return localStorage.getItem(HINTS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function timeAgo(ms?: number) {
  if (!ms) return '';
  const minutes = Math.floor((Date.now() - ms) / 60_000);
  if (minutes < 1) return 'เมื่อสักครู่';
  if (minutes < 60) return `${minutes} นาทีที่แล้ว`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ชม.ที่แล้ว`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} วันที่แล้ว`;
  return new Date(ms).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
}

function itemLabel(item: unknown): string {
  return typeof item === 'string' ? item : (item as { title?: string })?.title || '';
}

function interestEntries(candidate: Candidate) {
  return Object.entries(candidate.interestCards || {}).filter(
    ([, items]) => Array.isArray(items) && items.some((item) => itemLabel(item)),
  );
}

function facultyLabel(faculty: string) {
  return faculty.startsWith('คณะ') ? faculty : `คณะ${faculty}`;
}

type InfoChip = { text: string; color?: string };
type InfoSlot =
  | { key: string; kind: 'about'; text: string }
  | { key: string; kind: 'chips'; title?: string; chips: InfoChip[] }
  | { key: string; kind: 'music'; text: string; track: PlayableTrack };

// Same paging as the discovery card: each photo shows one group of info.
function buildInfoSlots(candidate: Candidate): InfoSlot[] {
  const slots: InfoSlot[] = [];
  const study: InfoChip[] = [];
  if (candidate.faculty) study.push({ text: facultyLabel(candidate.faculty), color: facultyColor(candidate.faculty) });
  if (candidate.year) study.push({ text: candidate.year });
  if (candidate.university) study.push({ text: candidate.university });
  if (study.length) slots.push({ key: 'study', kind: 'chips', chips: study });
  const bio = candidate.bio?.trim();
  if (bio) slots.push({ key: 'about', kind: 'about', text: bio });
  for (const [key, items] of interestEntries(candidate)) {
    slots.push({
      key: `card-${key}`,
      kind: 'chips',
      title: getInterestCard(key)?.title || key,
      chips: items.map(itemLabel).filter(Boolean).slice(0, 4).map((text) => ({ text })),
    });
  }
  const track = candidate.favoriteTracks?.find((t) => t?.name);
  if (track?.name) {
    slots.push({ key: 'music', kind: 'music', text: track.artists ? `${track.name} · ${track.artists}` : track.name, track });
  }
  return slots;
}

function slotsForPhoto(slots: InfoSlot[], photoIndex: number, photoCount: number) {
  const groupCount = Math.max(1, Math.min(photoCount, slots.length));
  const group = Math.max(0, photoIndex) % groupCount;
  return slots.filter((_, index) => index % groupCount === group);
}

export function LikesTab({
  myAvatar,
  onNavigateToChat,
  onFindFriends,
  onLikesChanged,
}: {
  myAvatar?: string;
  onNavigateToChat?: (conversationId?: string | null) => void;
  onFindFriends?: () => void;
  onLikesChanged?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [queue, setQueue] = useState<IncomingLike[]>([]);
  const [count, setCount] = useState(0);
  const [locked, setLocked] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [exit, setExit] = useState<{ id: string; dir: ExitDirection } | null>(null);
  const [match, setMatch] = useState<{ candidate: Candidate; conversationId: string | null } | null>(null);
  const [hintsHidden, setHintsHidden] = useState(readHintsHidden);
  const [busyFlag, setBusyFlag] = useState(false);
  const busy = useRef(false);
  const deckRef = useRef<HTMLDivElement>(null);
  const noticeTimer = useRef<number | undefined>(undefined);

  const setBusy = (value: boolean) => {
    busy.current = value;
    setBusyFlag(value);
  };

  const flashNotice = useCallback((text: string) => {
    setNotice(text);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 3200);
  }, []);

  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  const load = useCallback(async (fromCursor: string | null) => {
    if (fromCursor) setLoadingMore(true);
    else setLoading(true);
    setError('');
    try {
      const res = await rpc<LikeSummary>('getIncomingLikeSummary', fromCursor ? { cursor: fromCursor } : {});
      const available = res.identitiesAvailable === true;
      const fresh = available ? (res.pendingLikes || []).filter((like) => like.profile?.id) : [];
      setLocked(!available);
      setCount(res.pendingCount ?? fresh.length);
      setQueue((current) => {
        if (!available) return [];
        if (!fromCursor) return fresh;
        const seen = new Set(current.map((like) => like.profile?.id));
        return [...current, ...fresh.filter((like) => !seen.has(like.profile?.id))];
      });
      setCursor(available ? (res.nextCursor ?? null) : null);
      setHasMore(available && Boolean(res.hasMore));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    void load(null);
  }, [load]);

  useEffect(() => {
    if (queue.length <= 2 && hasMore && cursor && !loading && !loadingMore) void load(cursor);
  }, [queue.length, hasMore, cursor, loading, loadingMore, load]);

  const top = queue[0] ?? null;
  const next = queue[1] ?? null;
  const topProfile = top?.profile ?? null;
  const topPhotos = useMemo(() => (topProfile ? getCandidatePhotos(topProfile) : []), [topProfile]);

  useEffect(() => {
    setPhotoIndex(0);
    setExpanded(false);
  }, [topProfile?.id]);

  const dropLike = useCallback((targetId: string) => {
    setQueue((current) => current.filter((like) => like.profile?.id !== targetId));
    setCount((n) => Math.max(0, n - 1));
  }, []);

  const commit = useCallback(
    async (item: IncomingLike, kind: Decision) => {
      const target = item.profile!;
      dropLike(target.id);
      try {
        // The Rust RespondRequest uses deny_unknown_fields and expects
        // `response: 'accept' | 'reject'` (same contract as the mobile app).
        const result = await rpc<RespondResult>('respondToIncomingLike', {
          targetUserId: target.id,
          response: kind === 'accept' ? 'accept' : 'reject',
        });
        if (kind === 'accept') setMatch({ candidate: target, conversationId: result?.conversationId ?? null });
        onLikesChanged?.();
      } catch (failure) {
        if (failure instanceof ApiError && failure.code === 'not-found') {
          // The sender withdrew the like or it was already answered elsewhere.
          flashNotice(`คำขอจาก ${displayName(target)} เปลี่ยนแปลงแล้ว`);
          onLikesChanged?.();
        } else {
          setQueue((current) => [item, ...current.filter((like) => like.profile?.id !== target.id)]);
          setCount((n) => n + 1);
          setError(errorMessage(failure));
        }
      } finally {
        setBusy(false);
      }
    },
    [dropLike, flashNotice, onLikesChanged],
  );

  /** Animates the top card off the deck, then answers the like. Returns false when refused. */
  const decide = useCallback(
    (kind: Decision): boolean => {
      const item = top;
      if (!item?.profile || busy.current) return false;
      setBusy(true);
      setError('');
      setExpanded(false);
      setExit({ id: item.profile.id, dir: kind === 'accept' ? 'right' : 'left' });
      window.setTimeout(() => {
        setExit(null);
        void commit(item, kind);
      }, EXIT_MS);
      return true;
    },
    [top, commit],
  );

  const removeAfterSafetyAction = useCallback(
    (target: Candidate, action: 'blocked' | 'unmatched' | 'reported') => {
      dropLike(target.id);
      flashNotice(action === 'blocked' ? `บล็อก ${displayName(target)} แล้ว` : `ส่งรายงาน ${displayName(target)} แล้ว`);
      onLikesChanged?.();
    },
    [dropLike, flashNotice, onLikesChanged],
  );

  // Same keys as the discovery deck.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (match || !top) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const onControl = Boolean(target?.closest('button, a, [role="menu"]'));
      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          decide('skip');
          break;
        case 'ArrowRight':
          event.preventDefault();
          decide('accept');
          break;
        case 'ArrowUp':
          event.preventDefault();
          setExpanded(true);
          break;
        case 'ArrowDown':
          event.preventDefault();
          setExpanded(false);
          break;
        case ' ':
          if (onControl) return;
          event.preventDefault();
          if (topPhotos.length > 1) setPhotoIndex((i) => (i + 1) % topPhotos.length);
          break;
        default:
          break;
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [match, top, topPhotos.length, decide]);

  const toggleHints = () => {
    setHintsHidden((prev) => {
      const nextValue = !prev;
      try {
        localStorage.setItem(HINTS_STORAGE_KEY, String(nextValue));
      } catch {}
      return nextValue;
    });
  };

  const refresh = () => {
    if (busy.current) return;
    setExpanded(false);
    void load(null);
  };

  return (
    <section
      style={DECK_STYLE}
      className="cm-deck relative flex w-full flex-1 flex-col items-center gap-3 overflow-x-clip px-3 pt-2 md:justify-center md:gap-4 md:px-6 md:py-5"
      aria-label="คนที่ถูกใจคุณ"
    >
      {/* Soft brand glow behind the deck */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-[40%] size-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-coral/10 blur-3xl dark:bg-coral/15" />
      </div>

      {notice && (
        <p
          role="status"
          className="cm-fade-up absolute left-1/2 top-14 z-40 max-w-[90%] -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-center text-xs font-bold text-background shadow-lg md:top-16"
        >
          {notice}
        </p>
      )}

      {loading && queue.length === 0 ? (
        <LikesLoading />
      ) : top && topProfile ? (
        <div className="relative z-10 flex w-full max-w-[420px] flex-1 flex-col items-center gap-3 md:max-w-none md:flex-none md:gap-4">
          <DeckHeader
            count={Math.max(count, queue.length)}
            queue={queue}
            loading={loading}
            disabled={busyFlag}
            onRefresh={refresh}
          />

          {error && <ErrorLine text={error} />}

          <div ref={deckRef} className="cm-deck-card relative min-h-[340px] w-full flex-1 md:min-h-[380px]">
            {next?.profile && <PeekCard key={next.profile.id} candidate={next.profile} />}
            {expanded ? (
              <LikeExpandedCard
                key={`${topProfile.id}-expanded`}
                like={top}
                candidate={topProfile}
                photos={topPhotos}
                photoIndex={photoIndex}
                onPhotoIndex={setPhotoIndex}
                onCollapse={() => setExpanded(false)}
                onSafetyDone={(action) => removeAfterSafetyAction(topProfile, action)}
              />
            ) : (
              <LikeSwipeCard
                key={topProfile.id}
                like={top}
                candidate={topProfile}
                photos={topPhotos}
                photoIndex={photoIndex}
                onPhotoIndex={setPhotoIndex}
                onExpand={() => setExpanded(true)}
                onDecide={decide}
                exitDir={exit?.id === topProfile.id ? exit.dir : null}
                deckRef={deckRef}
              />
            )}
          </div>

          <LikeActionBar
            name={displayName(topProfile)}
            disabled={busyFlag}
            onSkip={() => decide('skip')}
            onAccept={() => decide('accept')}
          />

          <KeyboardHints hidden={hintsHidden} onToggle={toggleHints} />
        </div>
      ) : locked && count > 0 ? (
        <LockedState
          count={count}
          loading={loading}
          error={error}
          onRefresh={refresh}
          onFindFriends={onFindFriends}
        />
      ) : (
        <EmptyState
          avatar={myAvatar}
          loading={loading}
          error={error}
          onRefresh={refresh}
          onFindFriends={onFindFriends}
        />
      )}

      {match && (
        <LikeMatchOverlay
          candidate={match.candidate}
          myAvatar={myAvatar}
          hasNext={queue.length > 0}
          onClose={() => setMatch(null)}
          onOpenChat={
            onNavigateToChat
              ? () => {
                  const id = match.conversationId;
                  setMatch(null);
                  onNavigateToChat(id);
                }
              : undefined
          }
        />
      )}
    </section>
  );
}

// -------------------------------------------------------------
// HEADER
// -------------------------------------------------------------

function DeckHeader({
  count,
  queue,
  loading,
  disabled,
  onRefresh,
}: {
  count: number;
  queue: IncomingLike[];
  loading: boolean;
  disabled: boolean;
  onRefresh: () => void;
}) {
  const faces = queue.slice(0, 3);
  return (
    <div className="cm-deck-bar flex w-full items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex shrink-0 -space-x-2.5">
          {faces.map((like, i) => (
            <MiniFace key={like.profile?.id || i} candidate={like.profile!} />
          ))}
        </div>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-extrabold leading-tight text-foreground">
            <Heart size={14} className="shrink-0 fill-coral text-coral" />
            <span className="truncate">{count} คนถูกใจคุณ</span>
          </p>
          <p className="truncate text-[11px] text-muted-foreground">ปัดขวาเพื่อแมตช์ · ปัดซ้ายเพื่อข้าม</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRefresh}
        disabled={loading || disabled}
        aria-label="รีเฟรชรายการถูกใจ"
        title="รีเฟรช"
        className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-2xs transition hover:text-foreground active:scale-95 disabled:opacity-50"
      >
        <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
      </button>
    </div>
  );
}

function MiniFace({ candidate }: { candidate: Candidate }) {
  const photo = useMemo(() => getCandidatePhotos(candidate)[0], [candidate]);
  const [failed, setFailed] = useState(false);
  return (
    <span className="grid size-9 place-items-center overflow-hidden rounded-full border-2 border-background bg-muted text-xs font-black text-muted-foreground shadow-xs">
      {photo && !failed ? (
        <img src={photo} alt="" className="size-full object-cover" onError={() => setFailed(true)} />
      ) : (
        displayName(candidate).slice(0, 1)
      )}
    </span>
  );
}

function ErrorLine({ text }: { text: string }) {
  return (
    <p role="alert" className="cm-deck-bar w-full rounded-2xl bg-destructive/10 px-4 py-2.5 text-center text-sm text-destructive">
      {text}
    </p>
  );
}

// -------------------------------------------------------------
// CARDS
// -------------------------------------------------------------

function PhotoProgress({ count, index }: { count: number; index: number }) {
  if (count <= 1) return null;
  return (
    <div className="pointer-events-none absolute inset-x-3 top-2.5 z-20 flex gap-1">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className={`h-[3px] flex-1 rounded-full transition-colors ${i === index ? 'bg-white' : 'bg-white/35'}`}
        />
      ))}
    </div>
  );
}

function PhotoImage({ src, name, onError }: { src?: string; name: string; onError?: () => void }) {
  if (!src) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary/30 via-muted to-coral/25 text-7xl font-black text-white/80">
        {name.slice(0, 1)}
      </div>
    );
  }
  return <img src={src} alt="" draggable={false} onError={onError} className="absolute inset-0 size-full object-cover" />;
}

function PhotoArrows({ count, onPrev, onNext }: { count: number; onPrev: () => void; onNext: () => void }) {
  if (count <= 1) return null;
  const base =
    'absolute top-1/2 z-20 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100 hover:bg-black/55 md:grid';
  return (
    <>
      <button
        type="button"
        aria-label="รูปก่อนหน้า"
        onClick={(e) => {
          e.stopPropagation();
          onPrev();
        }}
        className={`${base} left-3`}
      >
        <ChevronLeft size={20} />
      </button>
      <button
        type="button"
        aria-label="รูปถัดไป"
        onClick={(e) => {
          e.stopPropagation();
          onNext();
        }}
        className={`${base} right-3`}
      >
        <ChevronRight size={20} />
      </button>
    </>
  );
}

/** "Liked you" / "Super Like" pill with how long ago it arrived. */
function LikeBadge({ like }: { like: IncomingLike }) {
  const when = timeAgo(like.createdAt);
  return (
    <div
      className={`pointer-events-none absolute left-3 top-6 z-20 inline-flex max-w-[75%] items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold text-white shadow-md backdrop-blur-md ${
        like.isSuperLike ? 'bg-[#3B82F6]/90' : 'bg-black/45 ring-1 ring-white/20'
      }`}
    >
      {like.isSuperLike ? (
        <Star size={12} className="shrink-0 fill-current" />
      ) : (
        <Heart size={12} className="shrink-0 fill-[#FF6B81] text-[#FF6B81]" />
      )}
      <span className="truncate">
        {like.isSuperLike ? 'Super Like คุณ' : 'ถูกใจคุณ'}
        {when ? <span className="font-medium opacity-80"> · {when}</span> : null}
      </span>
    </div>
  );
}

/** Their greeting, drawn as a chat bubble on the photo. */
function GreetingBubble({ text }: { text: string }) {
  return (
    <div className="mt-2.5 flex max-w-full items-start gap-2 rounded-2xl rounded-tl-md bg-white/95 px-3 py-2 text-gray-900 shadow-lg">
      <MessageCircle size={15} className="mt-0.5 shrink-0 text-primary" />
      <p className="line-clamp-2 text-sm font-medium leading-snug">{text}</p>
    </div>
  );
}

function LikeSwipeCard({
  like,
  candidate,
  photos,
  photoIndex,
  onPhotoIndex,
  onExpand,
  onDecide,
  exitDir,
  deckRef,
}: {
  like: IncomingLike;
  candidate: Candidate;
  photos: string[];
  photoIndex: number;
  onPhotoIndex: (next: number | ((prev: number) => number)) => void;
  onExpand: () => void;
  onDecide: (kind: Decision) => boolean;
  exitDir: ExitDirection | null;
  deckRef: RefObject<HTMLDivElement | null>;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; id: number; onInfo: boolean } | null>(null);
  const offset = useRef({ x: 0, y: 0 });
  const moved = useRef(false);
  const name = displayName(candidate);
  const safeIndex = photos.length ? Math.min(photoIndex, photos.length - 1) : 0;
  const slots = useMemo(() => buildInfoSlots(candidate), [candidate]);
  const visibleSlots = slotsForPhoto(slots, safeIndex, photos.length);
  const greeting = like.likeMessage?.trim();

  const apply = useCallback(
    (x: number, y: number, animate: boolean) => {
      const el = cardRef.current;
      if (!el) return;
      const clamp = (v: number) => Math.max(0, Math.min(1, v));
      el.style.transition = animate ? 'transform 320ms cubic-bezier(.2,.9,.25,1.1)' : 'none';
      el.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${x / 18}deg)`;
      el.style.setProperty('--like', String(clamp(x / SWIPE_X)));
      el.style.setProperty('--nope', String(clamp(-x / SWIPE_X)));
      deckRef.current?.style.setProperty('--peek', String(clamp(Math.abs(x) / SWIPE_X)));
    },
    [deckRef],
  );

  // A fresh top card starts flat and the next card shrinks back behind it.
  useLayoutEffect(() => {
    deckRef.current?.style.setProperty('--peek', '0');
  }, [deckRef]);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || !exitDir) return;
    const { y } = offset.current;
    const far = Math.max(window.innerWidth, 900);
    el.style.transition = `transform ${EXIT_MS}ms cubic-bezier(.4,0,.9,.6)`;
    if (exitDir === 'right') {
      el.style.transform = `translate3d(${far}px, ${y + 40}px, 0) rotate(28deg)`;
      el.style.setProperty('--like', '1');
    } else {
      el.style.transform = `translate3d(${-far}px, ${y + 40}px, 0) rotate(-28deg)`;
      el.style.setProperty('--nope', '1');
    }
    deckRef.current?.style.setProperty('--peek', '1');
  }, [exitDir, deckRef]);

  const prevPhoto = () => onPhotoIndex((i) => (photos.length > 1 ? (i - 1 + photos.length) % photos.length : 0));
  const nextPhoto = () => onPhotoIndex((i) => (photos.length > 1 ? (i + 1) % photos.length : 0));

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (exitDir || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input, textarea')) return;
    start.current = {
      x: event.clientX,
      y: event.clientY,
      id: event.pointerId,
      onInfo: Boolean(target.closest('[data-card-info]')),
    };
    moved.current = false;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The pointer may already be gone (e.g. a synthetic event); dragging still works without capture.
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const s = start.current;
    if (!s || s.id !== event.pointerId) return;
    const x = event.clientX - s.x;
    const rawY = event.clientY - s.y;
    if (!moved.current && Math.hypot(x, rawY) < 6) return;
    moved.current = true;
    const y = rawY * 0.3;
    offset.current = { x, y };
    apply(x, y, false);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const s = start.current;
    if (!s || s.id !== event.pointerId) return;
    start.current = null;
    if (!moved.current) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (s.onInfo || photos.length <= 1) onExpand();
      else if (event.clientX - rect.left < rect.width / 2) prevPhoto();
      else nextPhoto();
      return;
    }
    const { x } = offset.current;
    let accepted = false;
    if (x > SWIPE_X) accepted = onDecide('accept');
    else if (x < -SWIPE_X) accepted = onDecide('skip');
    if (!accepted) {
      offset.current = { x: 0, y: 0 };
      apply(0, 0, true);
    }
  }

  function onPointerCancel() {
    start.current = null;
    offset.current = { x: 0, y: 0 };
    apply(0, 0, true);
  }

  return (
    <div
      ref={cardRef}
      role="group"
      aria-roledescription="การ์ดโปรไฟล์"
      aria-label={`${name}${candidate.age ? ` อายุ ${candidate.age}` : ''} ${like.isSuperLike ? 'ส่ง Super Like ให้คุณ' : 'ถูกใจคุณ'}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      className={`group absolute inset-0 z-10 cursor-grab touch-none select-none overflow-hidden rounded-[26px] bg-muted shadow-[0_22px_50px_-18px_rgba(15,23,42,0.55)] will-change-transform active:cursor-grabbing dark:shadow-[0_22px_50px_-18px_rgba(0,0,0,0.85)] ${
        like.isSuperLike ? 'ring-[3px] ring-[#3B82F6]' : ''
      }`}
    >
      <PhotoImage
        key={photos[safeIndex] || 'none'}
        src={photos[safeIndex]}
        name={name}
        onError={() => {
          if (safeIndex + 1 < photos.length) onPhotoIndex(safeIndex + 1);
        }}
      />
      <PhotoProgress count={photos.length} index={safeIndex} />
      <PhotoArrows count={photos.length} onPrev={prevPhoto} onNext={nextPhoto} />
      <LikeBadge like={like} />

      {/* Swipe stamps */}
      <div
        aria-hidden
        style={{ opacity: 'var(--like, 0)' }}
        className="pointer-events-none absolute left-6 top-14 z-30 -rotate-[16deg] rounded-xl border-[5px] border-[#45D1A1] px-3 py-0.5 text-4xl font-black tracking-wide text-[#45D1A1] drop-shadow"
      >
        แมตช์
      </div>
      <div
        aria-hidden
        style={{ opacity: 'var(--nope, 0)' }}
        className="pointer-events-none absolute right-6 top-14 z-30 rotate-[16deg] rounded-xl border-[5px] border-[#FF5A5F] px-3 py-0.5 text-4xl font-black tracking-wide text-[#FF5A5F] drop-shadow"
      >
        ข้าม
      </div>

      {/* Bottom info */}
      <div
        data-card-info
        className="absolute inset-x-0 bottom-0 z-20 cursor-pointer bg-gradient-to-t from-black/90 via-black/45 to-transparent px-5 pb-5 pt-28 text-white"
      >
        <div className="flex items-end justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-[28px] font-extrabold leading-tight tracking-tight drop-shadow-sm">
              {name}
              {candidate.age ? <span className="ml-2 font-normal">{candidate.age}</span> : null}
            </h2>
            {candidate.isFaceVerified && (
              <BadgeCheck size={24} aria-label="ยืนยันใบหน้าแล้ว" className="shrink-0 fill-[#38BDF8] text-white" />
            )}
          </div>
          <button
            type="button"
            onClick={onExpand}
            aria-label={`เปิดโปรไฟล์ของ ${name}`}
            title="เปิดโปรไฟล์ (↑)"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-gray-900 shadow-lg transition hover:scale-105 active:scale-95"
          >
            <ArrowUp size={20} strokeWidth={2.6} />
          </button>
        </div>

        {greeting && <GreetingBubble text={greeting} />}

        <div key={safeIndex} className="cm-fade-up mt-2 min-h-[28px] space-y-2">
          {visibleSlots.length === 0 && !greeting && (
            <p className="text-sm text-white/80">แตะเพื่อดูโปรไฟล์และสิ่งที่สนใจ</p>
          )}
          {visibleSlots.map((slot) => (
            <InfoSlotView key={slot.key} slot={slot} clampAbout={greeting ? 2 : 3} />
          ))}
        </div>
      </div>
    </div>
  );
}

function InfoSlotView({ slot, clampAbout }: { slot: InfoSlot; clampAbout: 2 | 3 }) {
  if (slot.kind === 'about') {
    return (
      <p
        className={`${clampAbout === 2 ? 'line-clamp-2' : 'line-clamp-3'} whitespace-pre-line text-sm leading-relaxed text-white/90`}
      >
        {slot.text}
      </p>
    );
  }
  if (slot.kind === 'music') {
    return (
      <p className="inline-flex max-w-full items-center gap-2 rounded-full bg-white/15 py-1 pl-1 pr-3 text-xs font-semibold text-white backdrop-blur-md">
        <TrackPlayButton track={slot.track} size={26} tone="glass" />
        <Music size={13} className="shrink-0" />
        <span className="truncate">{slot.text}</span>
      </p>
    );
  }
  return (
    <div>
      {slot.title && <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-white/70">{slot.title}</p>}
      <div className="flex flex-wrap gap-1.5">
        {slot.chips.map((chip) => (
          <span
            key={chip.text}
            style={chip.color ? { backgroundColor: chip.color } : undefined}
            className={`max-w-full truncate rounded-full px-2.5 py-1 text-xs font-semibold text-white ${
              chip.color ? 'shadow-xs' : 'border border-white/15 bg-white/15 backdrop-blur-md'
            }`}
          >
            {chip.text}
          </span>
        ))}
      </div>
    </div>
  );
}

function LikeExpandedCard({
  like,
  candidate,
  photos,
  photoIndex,
  onPhotoIndex,
  onCollapse,
  onSafetyDone,
}: {
  like: IncomingLike;
  candidate: Candidate;
  photos: string[];
  photoIndex: number;
  onPhotoIndex: (next: number | ((prev: number) => number)) => void;
  onCollapse: () => void;
  onSafetyDone: (action: 'blocked' | 'unmatched' | 'reported') => void;
}) {
  const name = displayName(candidate);
  const safeIndex = photos.length ? Math.min(photoIndex, photos.length - 1) : 0;
  const cards = interestEntries(candidate);
  const tracks = (candidate.favoriteTracks || []).filter((t) => Boolean(t?.name));
  const greeting = like.likeMessage?.trim();
  const when = timeAgo(like.createdAt);
  const prevPhoto = () => onPhotoIndex((i) => (photos.length > 1 ? (i - 1 + photos.length) % photos.length : 0));
  const nextPhoto = () => onPhotoIndex((i) => (photos.length > 1 ? (i + 1) % photos.length : 0));

  return (
    <div
      role="region"
      aria-label={`โปรไฟล์ของ ${name}`}
      className="cm-expand absolute inset-0 z-10 overflow-hidden rounded-[26px] bg-card shadow-[0_22px_50px_-18px_rgba(15,23,42,0.45)] ring-1 ring-border/60"
    >
      <div className="h-full overflow-y-auto overscroll-contain scrollbar-subtle">
        <div
          className="group relative h-[64%] min-h-[300px] cursor-pointer bg-muted"
          onClick={(e) => {
            if (photos.length <= 1) return;
            const rect = e.currentTarget.getBoundingClientRect();
            if (e.clientX - rect.left < rect.width / 2) prevPhoto();
            else nextPhoto();
          }}
        >
          <div className="absolute inset-0 overflow-hidden">
            <PhotoImage key={photos[safeIndex] || 'none'} src={photos[safeIndex]} name={name} />
          </div>
          <PhotoProgress count={photos.length} index={safeIndex} />
          <PhotoArrows count={photos.length} onPrev={prevPhoto} onNext={nextPhoto} />
          <LikeBadge like={like} />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCollapse();
            }}
            aria-label="ปิดโปรไฟล์"
            title="ปิดโปรไฟล์ (↓)"
            className="absolute -bottom-6 right-5 z-20 grid size-12 place-items-center rounded-full bg-primary text-white shadow-lg shadow-primary/30 transition hover:scale-105 active:scale-95"
          >
            <ArrowDown size={22} strokeWidth={2.6} />
          </button>
        </div>

        <div className="space-y-5 px-5 pb-8 pt-5">
          <div className="min-w-0 pr-14">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[26px] font-extrabold leading-tight tracking-tight text-foreground">
                {name}
                {candidate.age ? <span className="ml-2 font-normal text-muted-foreground">{candidate.age}</span> : null}
              </h2>
              {candidate.isFaceVerified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-sky-600 dark:text-sky-400">
                  <BadgeCheck size={14} className="fill-sky-500 text-white dark:text-card" />
                  ยืนยันใบหน้าแล้ว
                </span>
              )}
            </div>
            <div className="mt-2 space-y-1.5 text-sm text-muted-foreground">
              {candidate.faculty && (
                <p className="flex items-center gap-2">
                  <GraduationCap size={16} className="shrink-0" style={{ color: facultyColor(candidate.faculty) }} />
                  <span className="truncate">
                    {facultyLabel(candidate.faculty)}
                    {candidate.year ? ` · ${candidate.year}` : ''}
                  </span>
                </p>
              )}
              {candidate.university && (
                <p className="flex items-center gap-2">
                  <MapPin size={16} className="shrink-0 text-coral" />
                  <span className="truncate">{candidate.university}</span>
                </p>
              )}
            </div>
          </div>

          <div
            className={`rounded-2xl border p-3.5 ${
              like.isSuperLike ? 'border-blue-500/25 bg-blue-500/[0.06]' : 'border-coral/25 bg-coral/[0.06]'
            }`}
          >
            <p
              className={`flex items-center gap-1.5 text-[11px] font-bold ${
                like.isSuperLike ? 'text-blue-600 dark:text-blue-400' : 'text-coral'
              }`}
            >
              {like.isSuperLike ? <Star size={13} className="fill-current" /> : <Heart size={13} className="fill-current" />}
              {like.isSuperLike ? 'ส่ง Super Like ให้คุณ' : 'ถูกใจคุณ'}
              {when ? <span className="font-medium text-muted-foreground">· {when}</span> : null}
            </p>
            <p className="mt-1.5 text-sm font-medium text-foreground">
              {greeting ? <>&ldquo;{greeting}&rdquo;</> : 'ยังไม่ได้ฝากข้อความไว้ — กดแมตช์เพื่อเริ่มคุยกันได้เลย'}
            </p>
          </div>

          <ProfileSection title="เกี่ยวกับฉัน">
            <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
              {candidate.bio?.trim() || 'ยังไม่ได้เขียนแนะนำตัว'}
            </p>
          </ProfileSection>

          {cards.map(([key, items]) => (
            <ProfileSection key={key} title={getInterestCard(key)?.title || key}>
              <div className="flex flex-wrap gap-1.5">
                {items
                  .map(itemLabel)
                  .filter(Boolean)
                  .map((label) => (
                    <span
                      key={label}
                      className="rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold text-foreground"
                    >
                      {label}
                    </span>
                  ))}
              </div>
            </ProfileSection>
          ))}

          {tracks.length > 0 && (
            <ProfileSection title="เพลงโปรด">
              <ul className="space-y-1.5">
                {tracks.map((track, i) => (
                  <li key={`${track.id || track.name}-${i}`} className="flex items-center gap-2.5 text-sm text-foreground">
                    {track.albumArt ? (
                      <img src={track.albumArt} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-green-soft text-green">
                        <Music size={15} />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{track.name}</span>
                      {track.artists && <span className="block truncate text-xs text-muted-foreground">{track.artists}</span>}
                    </span>
                    <TrackPlayButton track={track} size={32} />
                  </li>
                ))}
              </ul>
            </ProfileSection>
          )}

          <div className="flex items-center justify-between rounded-2xl border border-border bg-background/60 px-4 py-2.5">
            <div>
              <p className="text-xs font-bold text-foreground">ความปลอดภัย</p>
              <p className="text-[11px] text-muted-foreground">บล็อกหรือรายงาน {name}</p>
            </div>
            <SafetyMenu target={{ userId: candidate.id, name, canUnmatch: false, onDone: onSafetyDone }} />
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-border/70 pt-4">
      <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

// -------------------------------------------------------------
// ACTIONS
// -------------------------------------------------------------

function LikeActionBar({
  name,
  disabled,
  onSkip,
  onAccept,
}: {
  name: string;
  disabled: boolean;
  onSkip: () => void;
  onAccept: () => void;
}) {
  const [burst, setBurst] = useState(0);
  return (
    <div className="cm-deck-bar flex w-full items-center gap-3">
      <button
        type="button"
        aria-label={`ข้าม ${name}`}
        title="ข้าม (←)"
        disabled={disabled}
        onClick={onSkip}
        className="grid size-[52px] shrink-0 place-items-center rounded-full border border-red-500/25 bg-[#FFF1F2] text-red-500 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.35)] transition duration-150 hover:scale-[1.06] hover:bg-red-50 active:scale-90 disabled:pointer-events-none disabled:opacity-40 dark:border-red-500/35 dark:bg-red-500/15"
      >
        <X size={26} strokeWidth={3} />
      </button>

      <button
        type="button"
        aria-label={`แมตช์กับ ${name}`}
        title="แมตช์ (→)"
        disabled={disabled}
        onClick={() => {
          setBurst(Date.now());
          onAccept();
        }}
        className="relative flex h-[52px] min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-primary to-[#4F8FEA] px-5 text-[15px] font-extrabold text-white shadow-[0_10px_24px_-10px_var(--primary)] transition duration-150 hover:brightness-110 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40"
      >
        <Heart size={20} className="shrink-0 fill-current" />
        <span className="truncate">ถูกใจกลับ · แมตช์เลย</span>
        {burst > 0 && <Burst key={burst} />}
      </button>
    </div>
  );
}

function Burst() {
  return (
    <span aria-hidden className="pointer-events-none absolute left-8 top-1/2">
      {Array.from({ length: 6 }, (_, i) => (
        <span
          key={i}
          className="cm-burst absolute left-0 top-0 size-2 rounded-full bg-white"
          style={{ ['--a' as string]: `${i * 60}deg` }}
        />
      ))}
    </span>
  );
}

function KeyboardHints({ hidden, onToggle }: { hidden: boolean; onToggle: () => void }) {
  const hints: [string, string][] = [
    ['←', 'ข้าม'],
    ['→', 'แมตช์'],
    ['↑', 'เปิดโปรไฟล์'],
    ['↓', 'ปิดโปรไฟล์'],
    ['Space', 'รูปถัดไป'],
  ];
  return (
    <div className="hidden max-w-[720px] flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] font-semibold text-muted-foreground md:flex">
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 uppercase tracking-wider transition hover:bg-muted hover:text-foreground"
      >
        <Keyboard size={13} />
        {hidden ? 'แสดงคีย์ลัด' : 'ซ่อน'}
      </button>
      {!hidden &&
        hints.map(([key, label]) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <kbd className="min-w-6 rounded-md border border-border bg-card px-1.5 py-0.5 text-center font-sans text-[10px] font-bold text-foreground shadow-[0_1px_0_var(--border)]">
              {key}
            </kbd>
            {label}
          </span>
        ))}
    </div>
  );
}

// -------------------------------------------------------------
// LOADING / LOCKED / EMPTY / MATCH
// -------------------------------------------------------------

function LikesLoading() {
  return (
    <div className="relative z-10 flex w-full max-w-[420px] flex-1 flex-col items-center gap-3 md:max-w-none md:flex-none md:gap-4">
      <div className="cm-deck-bar flex w-full items-center gap-2.5">
        <span className="size-9 animate-pulse rounded-full bg-muted" />
        <span className="h-4 w-32 animate-pulse rounded-full bg-muted" />
      </div>
      <div className="cm-deck-card relative min-h-[340px] w-full flex-1 animate-pulse md:min-h-[380px] rounded-[26px] bg-muted" aria-busy="true">
        <span className="sr-only">กำลังโหลดรายการถูกใจ…</span>
      </div>
      <div className="cm-deck-bar flex w-full items-center gap-3">
        <span className="size-[52px] shrink-0 animate-pulse rounded-full bg-muted" />
        <span className="h-[52px] flex-1 animate-pulse rounded-full bg-muted" />
      </div>
    </div>
  );
}

// Free plans get a count only: the server sends no photo or name, so each
// hidden like is drawn as a made-up blurred portrait, never a real one.
const MAX_LOCKED_CARDS = 8;
const BLUR_PALETTES = [
  { bg: 'linear-gradient(160deg,#f6d5c3,#e9a28f 55%,#8a5a4f)', skin: '#e8b897', hair: '#2a1d18', shirt: '#2d3a5a' },
  { bg: 'linear-gradient(160deg,#cfe3f7,#8fb5df 60%,#3f5f8c)', skin: '#d9a582', hair: '#1c1512', shirt: '#f2f2f2' },
  { bg: 'linear-gradient(160deg,#e3f0d8,#a9cf9a 55%,#4f7a4a)', skin: '#c99272', hair: '#3a2a20', shirt: '#7a4b9c' },
  { bg: 'linear-gradient(160deg,#f7e6c4,#e9bf73 55%,#9a6a2e)', skin: '#efc6a6', hair: '#4a3020', shirt: '#c2453d' },
  { bg: 'linear-gradient(160deg,#ead9f5,#bfa1e0 55%,#5d4a8a)', skin: '#dcae8c', hair: '#160f0c', shirt: '#1f1f24' },
  { bg: 'linear-gradient(160deg,#d6f1ef,#86c9c3 55%,#2f6f6a)', skin: '#b98566', hair: '#2b1b14', shirt: '#e8d9b0' },
];
const BLUR_SHIFTS = [0, -10, 8, -4, 12, -8];

function BlurredLikeCard({ index, extra }: { index: number; extra: number }) {
  const palette = BLUR_PALETTES[index % BLUR_PALETTES.length];
  const shift = `translateX(calc(-50% + ${BLUR_SHIFTS[index % BLUR_SHIFTS.length]}px))`;
  return (
    <div
      className="cm-fade-up relative aspect-[3/4] w-[calc((100%-24px)/3)] overflow-hidden rounded-[18px] sm:rounded-[20px] bg-muted shadow-[0_14px_30px_-16px_rgba(15,23,42,0.55)] ring-1 ring-black/5 sm:w-40 md:w-44 dark:ring-white/10"
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
    >
      {/* Blurred portrait: background, hair, face, shoulders */}
      <div className="absolute -inset-6 blur-[14px]" style={{ background: palette.bg }}>
        <div
          className="absolute left-1/2 top-[22%] h-[30%] w-[38%] rounded-[45%]"
          style={{ background: palette.hair, transform: shift }}
        />
        <div
          className="absolute left-1/2 top-[29%] h-[25%] w-[29%] rounded-[45%]"
          style={{ background: palette.skin, transform: shift }}
        />
        <div
          className="absolute left-1/2 top-[56%] h-[60%] w-[78%] rounded-t-[45%]"
          style={{ background: palette.shirt, transform: shift }}
        />
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" />

      <span className="absolute left-2.5 top-2.5 grid size-7 place-items-center rounded-full bg-white/90 text-coral shadow-sm">
        <Heart size={13} className="fill-current" />
      </span>
      <div className="absolute inset-x-3 bottom-3 space-y-1.5 blur-[2px]">
        <div className="h-3 w-3/4 rounded-full bg-white/85" />
        <div className="h-2.5 w-1/2 rounded-full bg-white/55" />
      </div>

      {extra > 0 ? (
        <div className="absolute inset-0 grid place-items-center bg-black/35 text-2xl font-black text-white backdrop-blur-sm">
          +{extra}
        </div>
      ) : (
        <span className="absolute left-1/2 top-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/25 text-white ring-1 ring-white/40 backdrop-blur-md">
          <Lock size={16} strokeWidth={2.5} />
        </span>
      )}
    </div>
  );
}

function LockedState({
  count,
  loading,
  error,
  onRefresh,
  onFindFriends,
}: {
  count: number;
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onFindFriends?: () => void;
}) {
  const shown = Math.min(count, MAX_LOCKED_CARDS);
  // The last tile stands in for everyone who does not fit.
  const extra = count > MAX_LOCKED_CARDS ? count - (MAX_LOCKED_CARDS - 1) : 0;
  return (
    <div className="relative z-10 flex w-full max-w-[760px] flex-1 flex-col items-center justify-center gap-5 py-8 text-center">
      <div>
        <p className="flex items-center justify-center gap-2 text-lg font-extrabold text-foreground">
          <Heart size={18} className="fill-coral text-coral" />
          {count} คนถูกใจคุณแล้ว
        </p>
        <p className="mt-1 text-xs text-muted-foreground">การ์ดถูกซ่อนไว้จนกว่าจะเป็นสมาชิก Plus</p>
      </div>

      <div
        role="img"
        aria-label={`การ์ดของ ${count} คนที่ถูกใจคุณ ถูกเบลอไว้`}
        className="flex w-full flex-wrap justify-center gap-3"
      >
        {Array.from({ length: shown }, (_, i) => (
          <BlurredLikeCard key={i} index={i} extra={i === shown - 1 ? extra : 0} />
        ))}
      </div>

      <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
        สมาชิก CampusMate Plus ดูได้ว่าเป็นใครและแมตช์กลับได้ทันที
        หรือปัดถูกใจในหน้าหาเพื่อนต่อ ถ้าตรงกันจะแมตช์ให้อัตโนมัติ
      </p>
      {error && <p className="max-w-xs text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => requestPlus('incomingLikeProfiles')}
          className="rounded-full bg-amber px-5 py-2 text-xs font-bold text-white shadow-sm active:scale-95"
        >
          ดูสิทธิ์ CampusMate Plus
        </button>
        {onFindFriends && (
          <button
            type="button"
            onClick={onFindFriends}
            className="rounded-full bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-95"
          >
            ไปหน้าหาเพื่อน
          </button>
        )}
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-5 py-2 text-xs font-bold shadow-xs transition hover:bg-muted active:scale-95 disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          รีเฟรช
        </button>
      </div>
    </div>
  );
}

function EmptyState({
  avatar,
  loading,
  error,
  onRefresh,
  onFindFriends,
}: {
  avatar?: string;
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onFindFriends?: () => void;
}) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  return (
    <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-4 py-16 text-center">
      <div className="relative grid size-56 place-items-center">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            aria-hidden
            className="cm-radar absolute inset-0 rounded-full border border-coral/30 bg-coral/10"
            style={{ animationDelay: `${i * 0.9}s` }}
          />
        ))}
        <div className="relative size-24 overflow-hidden rounded-full border-4 border-card bg-muted shadow-xl">
          {avatar && !avatarFailed ? (
            <img src={avatar} alt="" className="size-full object-cover" onError={() => setAvatarFailed(true)} />
          ) : (
            <div className="grid size-full place-items-center bg-coral/10 text-coral">
              <Heart size={32} className="fill-current" />
            </div>
          )}
        </div>
        <span className="absolute bottom-12 right-14 grid size-9 place-items-center rounded-full bg-card text-coral shadow-lg">
          <Heart size={17} className="fill-current" />
        </span>
      </div>
      <p className="text-base font-bold text-foreground">ยังไม่มีใครส่งถูกใจมาใหม่</p>
      <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
        อัปเดตรูปและการ์ดความสนใจให้น่าทักขึ้น แล้วไปปัดหาเพื่อนต่อ ใครถูกใจคุณจะขึ้นที่นี่
      </p>
      {error && <p className="max-w-xs text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {onFindFriends && (
          <button
            type="button"
            onClick={onFindFriends}
            className="rounded-full bg-primary px-5 py-2 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-95"
          >
            ไปหน้าหาเพื่อน
          </button>
        )}
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-5 py-2 text-xs font-bold shadow-xs transition hover:bg-muted active:scale-95 disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          รีเฟรช
        </button>
      </div>
    </div>
  );
}

function LikeMatchOverlay({
  candidate,
  myAvatar,
  hasNext,
  onClose,
  onOpenChat,
}: {
  candidate: Candidate;
  myAvatar?: string;
  hasNext: boolean;
  onClose: () => void;
  onOpenChat?: () => void;
}) {
  const theirPhoto = useMemo(() => getCandidatePhotos(candidate)[0], [candidate]);
  const name = displayName(candidate);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="แมตช์สำเร็จ"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1220]/80 p-6 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cm-pop flex w-full max-w-sm flex-col items-center text-center text-white">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-white/70">CampusMate</p>
        <h2 className="mt-2 bg-gradient-to-r from-[#7CB8FF] via-white to-[#FF9A8B] bg-clip-text text-5xl font-black italic leading-tight text-transparent">
          แมตช์แล้ว!
        </h2>
        <p className="mt-2 text-sm text-white/80">คุณและ {name} ถูกใจกันและกัน</p>

        <div className="relative mt-8 flex items-center justify-center">
          <MatchAvatar src={myAvatar} label="คุณ" className="-rotate-6 translate-x-3" />
          <MatchAvatar src={theirPhoto} label={name} className="rotate-6 -translate-x-3" />
          <span className="absolute left-1/2 top-1/2 grid size-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-red-500 shadow-xl">
            <Heart size={24} className="fill-current" />
          </span>
        </div>

        <div className="mt-10 flex w-full flex-col gap-2.5">
          {onOpenChat && (
            <button
              type="button"
              onClick={onOpenChat}
              autoFocus
              className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-white shadow-lg shadow-primary/40 transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40 active:scale-[0.98]"
            >
              <MessageCircle size={18} />
              ส่งข้อความหา {name}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/30 px-6 py-3 text-sm font-bold text-white transition hover:bg-white/10 active:scale-[0.98]"
          >
            {hasNext ? 'ดูคนถัดไป' : 'ปิด'}
          </button>
        </div>
      </div>
    </div>
  );
}

function MatchAvatar({ src, label, className = '' }: { src?: string; label: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={`h-44 w-32 overflow-hidden rounded-2xl border-4 border-white bg-white/10 shadow-2xl ${className}`}>
      {src && !failed ? (
        <img src={src} alt="" className="size-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <div className="grid size-full place-items-center text-4xl font-black text-white/80">{label.slice(0, 1)}</div>
      )}
    </div>
  );
}
