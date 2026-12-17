import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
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
  LocateFixed,
  MapPin,
  MessageCircle,
  Music,
  RotateCcw,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { errorMessage, getEducationCatalog, isPlusRequired, requestPlus, rpc, subscribePlusChanges, type Principal } from './api';
import {
  buildIcebreakers,
  facultyColor,
  getInterestCard,
  GREETING_MAX_LENGTH,
  normalizeGreeting,
  profileImageUrl,
  QUICK_ACTIVITIES,
} from './shared';
import { SafetyMenu } from './SafetyMenu';
import {
  EMPTY_DISCOVERY_FILTERS,
  MatchingFiltersPanel,
  toServerFilters,
  type DiscoveryFilterState,
  type EducationCatalogRow,
} from './MatchingFiltersPanel';
import { TrackPlayButton } from './TrackPlayButton';
import { stopTrack, type PlayableTrack } from './trackPreview';
import { presenceView, useProfilePresence, type PresenceView } from './presence';
import type { LocationPermission } from './location';
import { formatPersonDistance } from '../../../src/utils/distance.js';

export type Candidate = {
  id: string;
  name?: string;
  nickname?: string;
  bio?: string;
  age?: number;
  faculty?: string;
  year?: string;
  university?: string;
  avatarUri?: string;
  photoURL?: string;
  gallery?: string[];
  isFaceVerified?: boolean;
  activity?: string;
  activities?: string[];
  meetup?: { name?: string } | null;
  interestCards?: Record<string, unknown[]>;
  favoriteTracks?: PlayableTrack[];
  /** Kilometres, set by the server only when both people share location. */
  distance?: number;
};

type ActionKind = 'like' | 'skip' | 'super_like';
type ExitDirection = 'left' | 'right' | 'up';
type DiscoveryPage = { profiles: Candidate[]; hasMore: boolean; nextCursor: string | null };
type ActionResult = { status?: string; conversationId?: string | null; hasMore?: boolean; profile?: Candidate | null };

const SWIPE_X = 110;
const SWIPE_UP = 130;
const EXIT_MS = 260;
const HINTS_STORAGE_KEY = 'campusmate_deck_hints_hidden';

export function getCandidatePhotos(candidate: Candidate): string[] {
  const list: string[] = [];
  if (candidate.avatarUri) list.push(candidate.avatarUri);
  if (candidate.photoURL) list.push(candidate.photoURL);
  if (Array.isArray(candidate.gallery)) {
    for (const uri of candidate.gallery) {
      if (uri && !list.includes(uri)) list.push(uri);
    }
  }
  const resolved = list.map(profileImageUrl).filter((u): u is string => Boolean(u));
  return Array.from(new Set(resolved));
}

export function displayName(candidate: Candidate) {
  return candidate.nickname || candidate.name || 'นักศึกษา';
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

/** Status pill: only what the profile already says (meetup spot or activity). */
function statusFor(candidate: Candidate): string | null {
  if (candidate.meetup?.name) return `นัดที่ ${candidate.meetup.name}`;
  const raw = [...(Array.isArray(candidate.activities) ? candidate.activities : []), candidate.activity]
    .filter(Boolean)
    .join(',')
    .toLowerCase();
  if (!raw) return null;
  const match = QUICK_ACTIVITIES.find((item) => item.id !== 'all' && raw.includes(item.id));
  return match ? `หาเพื่อน${match.label}` : null;
}

type InfoChip = { text: string; color?: string };
type InfoSlot =
  | { key: string; kind: 'about'; text: string }
  | { key: string; kind: 'chips'; title?: string; chips: InfoChip[] }
  | { key: string; kind: 'music'; text: string; track: PlayableTrack };

/** "< 1 กม." / "2.5 กม." like the app; empty when either person keeps location private. */
function distanceLabel(candidate: Candidate): string {
  return typeof candidate.distance === 'number' ? (formatPersonDistance(candidate.distance) as string) : '';
}

// Same idea as the mobile card: each photo pages through one group of info.
function buildInfoSlots(candidate: Candidate): InfoSlot[] {
  const slots: InfoSlot[] = [];
  const bio = candidate.bio?.trim();
  if (bio) slots.push({ key: 'about', kind: 'about', text: bio });
  const study: InfoChip[] = [];
  if (candidate.faculty) study.push({ text: facultyLabel(candidate.faculty), color: facultyColor(candidate.faculty) });
  const distance = distanceLabel(candidate);
  if (distance) study.push({ text: `ห่าง ${distance}` });
  if (candidate.year) study.push({ text: candidate.year });
  if (candidate.university) study.push({ text: candidate.university });
  if (study.length) slots.push({ key: 'study', kind: 'chips', chips: study });
  for (const [key, items] of interestEntries(candidate)) {
    const labels = items.map(itemLabel).filter(Boolean).slice(0, 4);
    slots.push({
      key: `card-${key}`,
      kind: 'chips',
      title: getInterestCard(key)?.title || key,
      chips: labels.map((text) => ({ text })),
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

function readHintsHidden() {
  try {
    return localStorage.getItem(HINTS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export type DeckLocation = {
  permission: LocationPermission | null;
  enabled: boolean;
  busy: boolean;
  error: string;
  onEnable: () => void;
};

const LOCATION_BANNER_KEY = 'campusmate_location_banner_hidden';

function readLocationBannerHidden() {
  try {
    return localStorage.getItem(LOCATION_BANNER_KEY) === 'true';
  } catch {
    return false;
  }
}

export function DiscoveryDeck({
  user,
  myAvatar,
  onOpenChat,
  onActionComplete,
  active = true,
  refreshKey = 0,
  location,
}: {
  user: Principal;
  myAvatar?: string;
  onOpenChat?: (conversationId?: string | null) => void;
  onActionComplete?: () => void;
  /** False while the deck stays mounted behind another page: keeps the queue, ignores shortcuts. */
  active?: boolean;
  /** Bumped when something the server ranks by changes (e.g. your location). */
  refreshKey?: number;
  location?: DeckLocation;
}) {
  const [queue, setQueue] = useState<Candidate[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [greeting, setGreeting] = useState<{ candidate: Candidate; text: string } | null>(null);
  const [match, setMatch] = useState<{ candidate: Candidate; conversationId: string | null } | null>(null);
  const [history, setHistory] = useState<Candidate[]>([]);
  const [selectedActivity, setSelectedActivity] = useState<string>('all');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [exit, setExit] = useState<{ id: string; dir: ExitDirection } | null>(null);
  const [filters, setFilters] = useState<DiscoveryFilterState>(EMPTY_DISCOVERY_FILTERS);
  const [catalog, setCatalog] = useState<EducationCatalogRow[]>([]);
  const [canAdvanced, setCanAdvanced] = useState(false);
  const [plusFeatures, setPlusFeatures] = useState<Record<string, boolean>>({});
  const [serverCanRewind, setServerCanRewind] = useState(false);
  const [hintsHidden, setHintsHidden] = useState(readHintsHidden);
  const [busyFlag, setBusyFlag] = useState(false);
  const busy = useRef(false);
  const deckRef = useRef<HTMLDivElement>(null);
  const noticeTimer = useRef<number | undefined>(undefined);

  const canSuperLike =
    typeof plusFeatures.superLike === 'boolean'
      ? plusFeatures.superLike
      : canAdvanced || user.role === 'admin';

  const applyMembershipState = useCallback(
    (state: { plus?: boolean; features?: Record<string, boolean> } | null | undefined) => {
      const nextFeatures =
        state?.features && typeof state.features === 'object' ? state.features : {};
      setPlusFeatures(nextFeatures);
      setCanAdvanced(
        typeof nextFeatures.advancedFilters === 'boolean'
          ? nextFeatures.advancedFilters
          : state?.plus === true,
      );
    },
    [],
  );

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

  useEffect(
    () =>
      subscribePlusChanges(() => {
        void rpc<{ plus?: boolean; features?: Record<string, boolean> }>('getMembershipState', {})
          .then((state) => applyMembershipState(state))
          .catch(() => undefined);
      }),
    [applyMembershipState],
  );

  const loadMore = useCallback(
    async (fromCursor: string | null) => {
      setLoading(true);
      setError('');
      try {
        const page = await rpc<DiscoveryPage>('getDiscoveryPage', { filters: toServerFilters(filters), cursor: fromCursor });
        const fresh = (page.profiles || []).filter((profile) => profile?.id !== user.uid);
        setQueue((current) => {
          const seen = new Set(current.map((profile) => profile.id));
          return [...current, ...fresh.filter((profile) => !seen.has(profile.id))];
        });
        setCursor(page.nextCursor ?? null);
        setHasMore(Boolean(page.hasMore));
      } catch (failure) {
        setError(errorMessage(failure));
      } finally {
        setLoading(false);
      }
    },
    [user.uid, filters],
  );

  useEffect(() => {
    void loadMore(null);
  }, [loadMore]);

  const applyFilters = useCallback((next: DiscoveryFilterState) => {
    setQueue([]);
    setHistory([]);
    setCursor(null);
    setHasMore(true);
    setFilters(next);
  }, []);

  // A new saved location changes distances, so the deck reloads (same filters).
  useEffect(() => {
    if (!refreshKey) return;
    setQueue([]);
    setCursor(null);
    setHasMore(true);
    setFilters((current) => ({ ...current }));
  }, [refreshKey]);

  const [locationBannerHidden, setLocationBannerHidden] = useState(readLocationBannerHidden);
  const locationReady = Boolean(location?.enabled && location.permission === 'granted');
  const showLocationBanner =
    Boolean(location) &&
    !locationBannerHidden &&
    location?.permission !== null &&
    location?.permission !== 'unsupported' &&
    !locationReady;

  useEffect(() => {
    let active = true;
    void getEducationCatalog()
      .then((rows) => {
        if (active) setCatalog(rows);
      })
      .catch(() => undefined);
    void rpc<{ canRewind?: boolean; skippedProfiles?: Candidate[] }>('getMyDecisionState', {})
      .then((state) => {
        if (!active) return;
        setServerCanRewind(state.canRewind === true);
        const skipped = [...(state.skippedProfiles ?? [])].reverse();
        if (skipped.length > 0) {
          setHistory((current) => {
            const known = new Set(current.map((c) => c.id));
            return [...skipped.filter((c) => !known.has(c.id)), ...current].slice(-20);
          });
        }
      })
      .catch(() => undefined);
    void rpc<{ plus?: boolean; features?: Record<string, boolean> }>('getMembershipState', {})
      .then((state) => {
        if (active) applyMembershipState(state);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [applyMembershipState]);

  useEffect(() => {
    if (queue.length <= 3 && hasMore && !loading && cursor) void loadMore(cursor);
  }, [queue.length, hasMore, loading, cursor, loadMore]);

  const filteredQueue = useMemo(() => {
    if (selectedActivity === 'all') return queue;
    const needle = selectedActivity.toLowerCase();
    return queue.filter((c) => {
      if (c.activity && c.activity.toLowerCase().includes(needle)) return true;
      if (c.activities?.some((a) => a.toLowerCase().includes(needle))) return true;
      if (c.bio && c.bio.toLowerCase().includes(needle)) return true;
      return Object.values(c.interestCards || {}).some(
        (items) => Array.isArray(items) && items.some((item) => itemLabel(item).toLowerCase().includes(needle)),
      );
    });
  }, [queue, selectedActivity]);

  const top = filteredQueue[0] ?? null;
  // Online status for the next few cards (privacy-filtered by the server).
  const presence = useProfilePresence(useMemo(() => filteredQueue.slice(0, 12).map((c) => c.id), [filteredQueue]));
  const topStatus = top ? presenceView(presence.records[top.id], presence.offset) : undefined;
  const next = filteredQueue[1] ?? null;
  const topPhotos = useMemo(() => (top ? getCandidatePhotos(top) : []), [top]);

  useEffect(() => {
    stopTrack();
    setPhotoIndex(0);
    setExpanded(false);
  }, [top?.id]);

  const changePhotoIndex = useCallback<typeof setPhotoIndex>((next) => {
    stopTrack();
    setPhotoIndex(next);
  }, []);

  const changeExpanded = useCallback((next: boolean) => {
    stopTrack();
    setExpanded(next);
  }, []);

  const commit = useCallback(
    async (target: Candidate, kind: ActionKind, message: string) => {
      setQueue((current) => current.filter((c) => c.id !== target.id));
      setHistory((current) => [...current.filter((c) => c.id !== target.id).slice(-19), target]);
      setGreeting(null);
      try {
        const result = await rpc<ActionResult>('recordDiscoveryAction', {
          targetUserId: target.id,
          kind,
          likeMessage: message,
          actionId: crypto.randomUUID(),
        });
        if (result.status === 'accepted') {
          setMatch({ candidate: target, conversationId: result.conversationId ?? null });
        } else if (kind === 'super_like') {
          flashNotice(`ส่ง Super Like ให้ ${displayName(target)} แล้ว`);
        } else if (kind === 'like' && message) {
          flashNotice(`ส่งข้อความทักทาย ${displayName(target)} แล้ว`);
        }
        onActionComplete?.();
      } catch (failure) {
        setQueue((current) => [target, ...current.filter((c) => c.id !== target.id)]);
        setHistory((current) => current.filter((c) => c.id !== target.id));
        setError(errorMessage(failure));
      } finally {
        setBusy(false);
      }
    },
    [onActionComplete, flashNotice],
  );

  /** Animates the top card off the deck, then records the action. Returns false when refused. */
  const decide = useCallback(
    (kind: ActionKind, message = ''): boolean => {
      const target = top;
      if (!target || busy.current) return false;
      if (kind === 'super_like' && !canSuperLike) {
        requestPlus('superLike');
        return false;
      }
      setBusy(true);
      setError('');
      setExpanded(false);
      setGreeting(null);
      setExit({ id: target.id, dir: kind === 'skip' ? 'left' : kind === 'like' ? 'right' : 'up' });
      window.setTimeout(() => {
        setExit(null);
        void commit(target, kind, message);
      }, EXIT_MS);
      return true;
    },
    [top, canSuperLike, commit, flashNotice],
  );

  const rewind = useCallback(async () => {
    if (busy.current || (history.length === 0 && !serverCanRewind)) return;
    setBusy(true);
    try {
      let result: ActionResult;
      do {
        result = await rpc<ActionResult>('rewindDiscoveryAction', { actionId: crypto.randomUUID() });
      } while (result.hasMore && !result.profile);
      if (result.profile) {
        const restored = result.profile;
        setSelectedActivity('all');
        setQueue((current) => [restored, ...current.filter((c) => c.id !== restored.id)]);
        setHistory((current) => current.filter((c) => c.id !== restored.id));
      }
      void rpc<{ canRewind?: boolean }>('getMyDecisionState', {})
        .then((state) => setServerCanRewind(state.canRewind === true))
        .catch(() => undefined);
      onActionComplete?.();
    } catch (failure) {
      if (!isPlusRequired(failure)) setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }, [history.length, serverCanRewind, onActionComplete]);

  const removeAfterSafetyAction = useCallback(
    (target: Candidate, action: 'blocked' | 'unmatched' | 'reported') => {
      setQueue((current) => current.filter((c) => c.id !== target.id));
      flashNotice(action === 'blocked' ? `บล็อก ${displayName(target)} แล้ว` : `ส่งรายงาน ${displayName(target)} แล้ว`);
    },
    [flashNotice],
  );

  // Desktop keyboard shortcuts (same keys as popular swipe apps on the web)
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!active || greeting || match || !top) return;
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
          decide('like');
          break;
        case 'ArrowUp':
          event.preventDefault();
          changeExpanded(true);
          break;
        case 'ArrowDown':
          event.preventDefault();
          changeExpanded(false);
          break;
        case ' ':
          if (onControl) return;
          event.preventDefault();
          if (topPhotos.length > 1) changePhotoIndex((i) => (i + 1) % topPhotos.length);
          break;
        case 'Enter':
          if (onControl) return;
          event.preventDefault();
          setGreeting({ candidate: top, text: '' });
          break;
        case 'z':
        case 'Z':
          if (history.length > 0) {
            event.preventDefault();
            void rewind();
          }
          break;
        default:
          break;
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, greeting, match, top, topPhotos.length, decide, rewind, history.length]);

  const toggleHints = () => {
    setHintsHidden((prev) => {
      const nextValue = !prev;
      try {
        localStorage.setItem(HINTS_STORAGE_KEY, String(nextValue));
      } catch {}
      return nextValue;
    });
  };

  return (
    <section
      hidden={!active}
      className={`cm-deck ${showLocationBanner ? 'cm-deck--banner' : ''} relative flex w-full flex-1 flex-col items-center gap-3 px-3 pt-2 md:justify-center md:gap-4 md:px-6 md:py-5`}
      aria-label="ค้นหาเพื่อน"
    >
      {/* Soft brand glow behind the deck */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-[38%] size-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-3xl dark:bg-primary/15" />
      </div>

      {/* Filters */}
      <div className="relative z-10 flex w-full max-w-[420px] items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none md:w-fit md:max-w-full">
        <MatchingFiltersPanel
          value={filters}
          onApply={applyFilters}
          catalog={catalog}
          canAdvanced={canAdvanced}
          locationReady={locationReady}
        />
        {QUICK_ACTIVITIES.map((actItem) => {
          const active = selectedActivity === actItem.id;
          return (
            <button
              key={actItem.id}
              type="button"
              onClick={() => setSelectedActivity(actItem.id)}
              aria-pressed={active}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                active
                  ? 'bg-foreground text-background shadow-sm'
                  : 'border border-border/80 bg-card/90 text-muted-foreground hover:border-border hover:text-foreground'
              }`}
            >
              {actItem.label}
            </button>
          );
        })}
      </div>

      {error && (
        <p
          role="alert"
          className="relative z-10 w-full max-w-[420px] rounded-2xl bg-destructive/10 px-4 py-2.5 text-center text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {showLocationBanner && location && (
        <div className="relative z-10 w-full max-w-[420px] rounded-[20px] bg-card p-3 shadow-[0_6px_20px_-12px_rgba(15,23,42,0.35)] ring-1 ring-border/60">
          <div className="flex items-start gap-3 sm:items-center">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-coral/15 text-coral">
              <LocateFixed size={19} />
            </span>
            <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
              <p className="text-[13px] leading-snug text-foreground sm:flex-1">
                {location.permission === 'denied' ? (
                  <>เบราว์เซอร์ปิดการใช้ตำแหน่งไว้ · เปิดได้ที่การตั้งค่าเว็บไซต์ แล้วลองอีกครั้ง</>
                ) : (
                  <>
                    <span className="font-bold">เปิดตำแหน่ง</span> เพื่อดูระยะห่างและเจอเพื่อนใกล้คุณ
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={location.onEnable}
                disabled={location.busy}
                className="mt-2 shrink-0 rounded-full bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-sm shadow-primary/30 disabled:opacity-60 sm:mt-0"
              >
                {location.busy ? 'กำลังระบุ…' : location.permission === 'denied' ? 'ลองอีกครั้ง' : 'เปิดตำแหน่ง'}
              </button>
            </div>
            <button
              type="button"
              aria-label="ซ่อน"
              onClick={() => {
                setLocationBannerHidden(true);
                try {
                  localStorage.setItem(LOCATION_BANNER_KEY, 'true');
                } catch {}
              }}
              className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted"
            >
              <X size={15} />
            </button>
          </div>
          {location.error && <p className="mt-2 pl-[52px] text-xs text-destructive">{location.error}</p>}
        </div>
      )}

      {notice && (
        <p
          role="status"
          className="cm-fade-up absolute left-1/2 top-14 z-40 max-w-[90%] -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-center text-xs font-bold text-background shadow-lg md:top-16"
        >
          {notice}
        </p>
      )}

      {top ? (
        <div className="relative z-10 flex w-full max-w-[420px] flex-1 flex-col items-center gap-3 md:max-w-none md:flex-none md:gap-4">
          <div ref={deckRef} className="cm-deck-card relative min-h-[340px] w-full flex-1 md:min-h-[380px]">
            {next && <PeekCard key={next.id} candidate={next} />}
            {expanded ? (
              <ExpandedCard
                key={`${top.id}-expanded`}
                candidate={top}
                photos={topPhotos}
                photoIndex={photoIndex}
                onPhotoIndex={changePhotoIndex}
                onCollapse={() => changeExpanded(false)}
                onGreet={(text) => setGreeting({ candidate: top, text })}
                onSafetyDone={(action) => removeAfterSafetyAction(top, action)}
                presence={topStatus}
              />
            ) : (
              <SwipeCard
                key={top.id}
                candidate={top}
                photos={topPhotos}
                photoIndex={photoIndex}
                onPhotoIndex={changePhotoIndex}
                onExpand={() => changeExpanded(true)}
                onDecide={decide}
                exitDir={exit?.id === top.id ? exit.dir : null}
                deckRef={deckRef}
                presence={topStatus}
              />
            )}
          </div>

          <ActionBar
            canRewind={history.length > 0 || serverCanRewind}
            disabled={busyFlag}
            superLocked={!canSuperLike}
            onRewind={() => void rewind()}
            onSkip={() => decide('skip')}
            onGreet={() => setGreeting({ candidate: top, text: '' })}
            onSuperLike={() => decide('super_like')}
            onLike={() => decide('like')}
          />

          <KeyboardHints hidden={hintsHidden} onToggle={toggleHints} />
        </div>
      ) : (
        <EmptyState
          avatar={myAvatar}
          loading={loading}
          hasMore={hasMore}
          onRetry={() => void loadMore(cursor)}
          hasFilter={selectedActivity !== 'all'}
          onResetFilter={() => setSelectedActivity('all')}
          canRewind={history.length > 0 || serverCanRewind}
          rewindBusy={busyFlag}
          onRewind={() => void rewind()}
        />
      )}

      {greeting && (
        <GreetingSheet
          candidate={greeting.candidate}
          initialText={greeting.text}
          onCancel={() => setGreeting(null)}
          onSend={(text) => {
            if (!decide('like', text)) setGreeting(null);
          }}
        />
      )}

      {match && (
        <MatchOverlay
          candidate={match.candidate}
          myAvatar={myAvatar}
          onClose={() => setMatch(null)}
          onOpenChat={
            onOpenChat
              ? () => {
                  const id = match.conversationId;
                  setMatch(null);
                  onOpenChat(id);
                }
              : undefined
          }
        />
      )}
    </section>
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
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      onError={onError}
      className="absolute inset-0 size-full object-cover"
    />
  );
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

export function PeekCard({ candidate }: { candidate: Candidate }) {
  const photo = useMemo(() => getCandidatePhotos(candidate)[0], [candidate]);
  return (
    <div
      aria-hidden
      className="cm-peek absolute inset-0 overflow-hidden rounded-[26px] bg-muted shadow-lg"
    >
      <PhotoImage src={photo} name={displayName(candidate)} />
      <div className="absolute inset-0 bg-black/25" />
    </div>
  );
}

function SwipeCard({
  candidate,
  photos,
  photoIndex,
  onPhotoIndex,
  onExpand,
  onDecide,
  exitDir,
  deckRef,
  presence,
}: {
  candidate: Candidate;
  photos: string[];
  photoIndex: number;
  onPhotoIndex: (next: number | ((prev: number) => number)) => void;
  onExpand: () => void;
  onDecide: (kind: ActionKind) => boolean;
  exitDir: ExitDirection | null;
  deckRef: RefObject<HTMLDivElement | null>;
  presence?: PresenceView;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; id: number; onInfo: boolean } | null>(null);
  const offset = useRef({ x: 0, y: 0 });
  const moved = useRef(false);
  const name = displayName(candidate);
  const safeIndex = photos.length ? Math.min(photoIndex, photos.length - 1) : 0;
  const slots = useMemo(() => buildInfoSlots(candidate), [candidate]);
  const visibleSlots = slotsForPhoto(slots, safeIndex, photos.length);
  const status = statusFor(candidate);

  const apply = useCallback(
    (x: number, y: number, animate: boolean) => {
      const el = cardRef.current;
      if (!el) return;
      const clamp = (v: number) => Math.max(0, Math.min(1, v));
      el.style.transition = animate ? 'transform 320ms cubic-bezier(.2,.9,.25,1.1)' : 'none';
      el.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${x / 18}deg)`;
      el.style.setProperty('--like', String(clamp(x / SWIPE_X)));
      el.style.setProperty('--nope', String(clamp(-x / SWIPE_X)));
      el.style.setProperty('--super', String(Math.abs(x) < SWIPE_X ? clamp(-y / SWIPE_UP) : 0));
      deckRef.current?.style.setProperty('--peek', String(clamp(Math.max(Math.abs(x) / SWIPE_X, -y / SWIPE_UP))));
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
    const { x, y } = offset.current;
    const far = Math.max(window.innerWidth, 900);
    el.style.transition = `transform ${EXIT_MS}ms cubic-bezier(.4,0,.9,.6)`;
    if (exitDir === 'right') {
      el.style.transform = `translate3d(${far}px, ${y + 40}px, 0) rotate(28deg)`;
      el.style.setProperty('--like', '1');
    } else if (exitDir === 'left') {
      el.style.transform = `translate3d(${-far}px, ${y + 40}px, 0) rotate(-28deg)`;
      el.style.setProperty('--nope', '1');
    } else {
      el.style.transform = `translate3d(${x}px, ${-Math.max(window.innerHeight, 900)}px, 0)`;
      el.style.setProperty('--super', '1');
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
    const y = rawY > 0 ? rawY * 0.35 : rawY;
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
    const { x, y } = offset.current;
    let accepted = false;
    if (x > SWIPE_X) accepted = onDecide('like');
    else if (x < -SWIPE_X) accepted = onDecide('skip');
    else if (y < -SWIPE_UP) accepted = onDecide('super_like');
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
      aria-label={`${name}${candidate.age ? ` อายุ ${candidate.age}` : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      className="group absolute inset-0 z-10 cursor-grab touch-none select-none overflow-hidden rounded-[26px] bg-muted shadow-[0_22px_50px_-18px_rgba(15,23,42,0.55)] will-change-transform active:cursor-grabbing dark:shadow-[0_22px_50px_-18px_rgba(0,0,0,0.85)]"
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

      {status && (
        <div className="pointer-events-none absolute left-3 top-6 z-20 inline-flex max-w-[70%] items-center gap-1.5 rounded-full border border-white/20 bg-black/45 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
          <span className="size-1.5 shrink-0 rounded-full bg-[#45D1A1]" />
          <span className="truncate">{status}</span>
        </div>
      )}

      {/* Swipe stamps */}
      <div
        aria-hidden
        style={{ opacity: 'var(--like, 0)' }}
        className="pointer-events-none absolute left-6 top-14 z-30 -rotate-[16deg] rounded-xl border-[5px] border-[#45D1A1] px-3 py-0.5 text-4xl font-black tracking-wide text-[#45D1A1] drop-shadow"
      >
        ถูกใจ
      </div>
      <div
        aria-hidden
        style={{ opacity: 'var(--nope, 0)' }}
        className="pointer-events-none absolute right-6 top-14 z-30 rotate-[16deg] rounded-xl border-[5px] border-[#FF5A5F] px-3 py-0.5 text-4xl font-black tracking-wide text-[#FF5A5F] drop-shadow"
      >
        ข้าม
      </div>
      <div
        aria-hidden
        style={{ opacity: 'var(--super, 0)' }}
        className="pointer-events-none absolute inset-x-0 bottom-[42%] z-30 mx-auto w-fit -rotate-[8deg] rounded-xl border-[5px] border-[#3B9BFF] px-3 py-0.5 text-3xl font-black leading-tight tracking-wide text-[#3B9BFF] drop-shadow"
      >
        SUPER LIKE
      </div>

      {/* Bottom info */}
      <div
        data-card-info
        className="absolute inset-x-0 bottom-0 z-20 cursor-pointer bg-gradient-to-t from-black/90 via-black/45 to-transparent px-5 pb-5 pt-28 text-white"
      >
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {presence?.isOnline && (
                <span className="size-3 shrink-0 rounded-full bg-[#45D1A1] shadow-[0_0_0_3px_rgba(69,209,161,0.35)]" role="img" aria-label="ออนไลน์" title="ออนไลน์" />
              )}
              <h2 className="truncate text-[28px] font-extrabold leading-tight tracking-tight drop-shadow-sm">
                {name}
                {candidate.age ? <span className="ml-2 font-normal">{candidate.age}</span> : null}
              </h2>
              {candidate.isFaceVerified && (
                <BadgeCheck
                  size={24}
                  aria-label="ยืนยันใบหน้าแล้ว"
                  className="shrink-0 fill-[#38BDF8] text-white"
                />
              )}
            </div>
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

        <div key={safeIndex} className="cm-fade-up mt-2 min-h-[44px] space-y-2">
          {visibleSlots.length === 0 && (
            <p className="text-sm text-white/80">แตะเพื่อดูโปรไฟล์และสิ่งที่สนใจ</p>
          )}
          {visibleSlots.map((slot) => (
            <InfoSlotView key={slot.key} slot={slot} />
          ))}
        </div>
      </div>
    </div>
  );
}

function InfoSlotView({ slot }: { slot: InfoSlot }) {
  if (slot.kind === 'about') {
    return <p className="line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-white/90">{slot.text}</p>;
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

function ExpandedCard({
  candidate,
  photos,
  photoIndex,
  onPhotoIndex,
  onCollapse,
  onGreet,
  onSafetyDone,
  presence,
}: {
  candidate: Candidate;
  photos: string[];
  photoIndex: number;
  onPhotoIndex: (next: number | ((prev: number) => number)) => void;
  onCollapse: () => void;
  onGreet: (text: string) => void;
  onSafetyDone: (action: 'blocked' | 'unmatched' | 'reported') => void;
  presence?: PresenceView;
}) {
  const name = displayName(candidate);
  const distance = distanceLabel(candidate);
  const safeIndex = photos.length ? Math.min(photoIndex, photos.length - 1) : 0;
  const cards = interestEntries(candidate);
  const icebreakers = useMemo(() => buildIcebreakers(candidate), [candidate]);
  const tracks = (candidate.favoriteTracks || []).filter((t) => Boolean(t?.name));
  const status = statusFor(candidate);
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
          <div className="flex items-start justify-between gap-2 pr-14">
            <div className="min-w-0">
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
                {distance && (
                  <p className="flex items-center gap-2">
                    <LocateFixed size={16} className="shrink-0 text-primary" />
                    <span className="truncate">ห่างจากคุณ {distance}</span>
                  </p>
                )}
                {presence?.isOnline && (
                  <p className="flex items-center gap-2 font-semibold text-green">
                    <span className="ml-1 size-2 shrink-0 rounded-full bg-[#45D1A1]" />
                    <span className="truncate">{presence.label}</span>
                  </p>
                )}
                {status && (
                  <p className="flex items-center gap-2">
                    <span className="ml-1 size-2 shrink-0 rounded-full bg-amber" />
                    <span className="truncate">{status}</span>
                  </p>
                )}
              </div>
            </div>
          </div>

          <ProfileSection title="เกี่ยวกับฉัน">
            <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
              {candidate.bio?.trim() || 'ยังไม่ได้เขียนแนะนำตัว ลองทักทายเพื่อทำความรู้จักกันได้เลย'}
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

          {icebreakers.length > 0 && (
            <ProfileSection title="ชวนคุยเปิดบทสนทนา">
              <div className="flex flex-wrap gap-2">
                {icebreakers.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => onGreet(chip)}
                    className="rounded-full border border-primary/25 bg-primary/5 px-3.5 py-1.5 text-left text-xs font-semibold text-primary transition hover:bg-primary/12 active:scale-95"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </ProfileSection>
          )}

          <div className="flex items-center justify-between rounded-2xl border border-border bg-background/60 px-4 py-2.5">
            <div>
              <p className="text-xs font-bold text-foreground">ความปลอดภัย</p>
              <p className="text-[11px] text-muted-foreground">บล็อกหรือรายงาน {name}</p>
            </div>
            <SafetyMenu
              target={{ userId: candidate.id, name, canUnmatch: false, onDone: onSafetyDone }}
            />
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

function ActionBar({
  canRewind,
  disabled,
  superLocked,
  onRewind,
  onSkip,
  onGreet,
  onSuperLike,
  onLike,
}: {
  canRewind: boolean;
  disabled: boolean;
  superLocked: boolean;
  onRewind: () => void;
  onSkip: () => void;
  onGreet: () => void;
  onSuperLike: () => void;
  onLike: () => void;
}) {
  const [burst, setBurst] = useState<{ kind: 'like' | 'super'; n: number } | null>(null);
  const circle =
    'relative grid shrink-0 place-items-center rounded-full border shadow-[0_6px_18px_-8px_rgba(15,23,42,0.35)] transition duration-150 hover:scale-[1.06] active:scale-90 disabled:pointer-events-none disabled:opacity-40';

  return (
    <div className="cm-deck-bar flex w-full items-center gap-2">
      <button
        type="button"
        aria-label="ย้อนกลับไปยังคนก่อนหน้า"
        title="ย้อนกลับ (Z)"
        disabled={disabled || !canRewind}
        onClick={onRewind}
        className={`${circle} size-10 border-border bg-card text-amber hover:bg-amber/10`}
      >
        <RotateCcw size={18} strokeWidth={2.4} />
      </button>

      <button
        type="button"
        aria-label="ข้ามคนนี้"
        title="ข้าม (←)"
        disabled={disabled}
        onClick={onSkip}
        className={`${circle} size-[52px] border-red-500/25 bg-[#FFF1F2] text-red-500 hover:bg-red-50 dark:border-red-500/35 dark:bg-red-500/15`}
      >
        <X size={26} strokeWidth={3} />
      </button>

      <button
        type="button"
        aria-label="ส่งข้อความทักทาย"
        title="ส่งข้อความทักทาย (Enter)"
        disabled={disabled}
        onClick={onGreet}
        className="flex h-12 min-w-0 flex-1 items-center gap-1.5 rounded-full border border-border bg-slate-100/95 px-3.5 text-left text-sm font-semibold text-muted-foreground shadow-[0_6px_18px_-10px_rgba(15,23,42,0.3)] transition hover:border-primary/40 hover:text-foreground active:scale-[0.98] disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.08]"
      >
        <MessageCircle size={17} className="hidden shrink-0 text-primary min-[400px]:block" />
        <span className="truncate">ส่งข้อความ...</span>
      </button>

      <button
        type="button"
        aria-label="ส่ง Super Like"
        title={superLocked ? 'Super Like (สมาชิก Plus)' : 'Super Like'}
        disabled={disabled}
        onClick={() => {
          if (!superLocked) setBurst({ kind: 'super', n: Date.now() });
          onSuperLike();
        }}
        className={`${circle} size-[52px] border-[#93C5FD] bg-[#EFF6FF] text-blue-500 hover:bg-blue-50 dark:border-blue-500/45 dark:bg-blue-500/15`}
      >
        <Star size={24} className="fill-current" />
        {superLocked && (
          <span className="absolute -right-0.5 -top-0.5 rounded-full bg-amber px-1.5 text-[9px] font-black leading-4 text-white shadow">
            PLUS
          </span>
        )}
        {burst?.kind === 'super' && <Burst key={burst.n} color="#3B82F6" />}
      </button>

      <button
        type="button"
        aria-label="ถูกใจ"
        title="ถูกใจ (→)"
        disabled={disabled}
        onClick={() => {
          setBurst({ kind: 'like', n: Date.now() });
          onLike();
        }}
        className={`${circle} size-[52px] border-[#FECDD3] bg-[#FFF1F2] text-red-500 hover:bg-red-50 dark:border-red-500/45 dark:bg-red-500/[0.18]`}
      >
        <Heart size={26} className="fill-current" />
        {burst?.kind === 'like' && <Burst key={burst.n} color="#FF5A7A" />}
      </button>
    </div>
  );
}

function Burst({ color }: { color: string }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {Array.from({ length: 6 }, (_, i) => (
        <span
          key={i}
          className="cm-burst absolute left-1/2 top-1/2 size-2 rounded-full"
          style={{ backgroundColor: color, ['--a' as string]: `${i * 60}deg` }}
        />
      ))}
    </span>
  );
}

function KeyboardHints({ hidden, onToggle }: { hidden: boolean; onToggle: () => void }) {
  const hints: [string, string][] = [
    ['←', 'ข้าม'],
    ['→', 'ถูกใจ'],
    ['↑', 'เปิดโปรไฟล์'],
    ['↓', 'ปิดโปรไฟล์'],
    ['Space', 'รูปถัดไป'],
    ['Enter', 'ทักทาย'],
    ['Z', 'ย้อนกลับ'],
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
// EMPTY / MATCH / GREETING
// -------------------------------------------------------------

function EmptyState({
  avatar,
  loading,
  hasMore,
  onRetry,
  hasFilter,
  onResetFilter,
  canRewind,
  rewindBusy,
  onRewind,
}: {
  avatar?: string;
  loading: boolean;
  hasMore: boolean;
  onRetry: () => void;
  hasFilter?: boolean;
  onResetFilter?: () => void;
  canRewind: boolean;
  rewindBusy: boolean;
  onRewind: () => void;
}) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  return (
    <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-4 py-16 text-center">
      <div className="relative grid size-56 place-items-center">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            aria-hidden
            className="cm-radar absolute inset-0 rounded-full border border-primary/30 bg-primary/10"
            style={{ animationDelay: `${i * 0.9}s` }}
          />
        ))}
        <div className="relative size-24 overflow-hidden rounded-full border-4 border-card bg-muted shadow-xl">
          {avatar && !avatarFailed ? (
            <img src={avatar} alt="" className="size-full object-cover" onError={() => setAvatarFailed(true)} />
          ) : (
            <div className="grid size-full place-items-center bg-primary/10 text-primary">
              <Sparkles size={32} />
            </div>
          )}
        </div>
      </div>
      <p className="text-base font-bold text-foreground">
        {loading ? 'กำลังค้นหาเพื่อนให้คุณ…' : hasFilter ? 'ไม่พบเพื่อนในหมวดหมู่นี้' : 'ยังไม่มีโปรไฟล์ใหม่ตอนนี้'}
      </p>
      {!loading && (
        <p className="max-w-xs text-xs text-muted-foreground">
          {hasFilter
            ? 'ลองเปลี่ยนหมวดหมู่หรือเลือก "ทั้งหมด" เพื่อดูโปรไฟล์อื่นๆ'
            : hasMore
              ? 'ลองกดโหลดใหม่อีกครั้ง'
              : 'ลองปรับตัวกรอง หรือกลับมาค้นหาเพื่อนใหม่ในภายหลัง'}
        </p>
      )}
      {!loading && hasFilter && (
        <button
          type="button"
          onClick={onResetFilter}
          className="rounded-full bg-primary px-5 py-2 text-xs font-bold text-white shadow-sm"
        >
          ดูทั้งหมด
        </button>
      )}
      {!loading && !hasFilter && hasMore && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-full border border-border bg-card px-5 py-2 text-xs font-bold shadow-xs active:scale-95"
        >
          โหลดอีกครั้ง
        </button>
      )}
      {!loading && canRewind && (
        <button
          type="button"
          onClick={onRewind}
          disabled={rewindBusy}
          className="inline-flex items-center gap-2 rounded-full border border-amber/40 bg-card px-5 py-2 text-xs font-bold text-amber shadow-xs hover:bg-amber/10 active:scale-95 disabled:opacity-40"
        >
          <RotateCcw size={14} strokeWidth={2.4} />
          ย้อนกลับโปรไฟล์ก่อนหน้า (Rewind)
        </button>
      )}
    </div>
  );
}

function MatchOverlay({
  candidate,
  myAvatar,
  onClose,
  onOpenChat,
}: {
  candidate: Candidate;
  myAvatar?: string;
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
            หาเพื่อนต่อ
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

function GreetingSheet({
  candidate,
  initialText = '',
  onCancel,
  onSend,
}: {
  candidate: Candidate;
  initialText?: string;
  onCancel: () => void;
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState(initialText);
  const chips = useMemo(() => buildIcebreakers(candidate), [candidate]);
  const message = normalizeGreeting(text);
  const photo = useMemo(() => getCandidatePhotos(candidate)[0], [candidate]);
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setText(initialText);
  }, [initialText, candidate.id]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ส่งข้อความทักทาย"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="cm-fade-up w-full max-w-md rounded-t-3xl border border-border/80 bg-card p-5 pb-[calc(env(safe-area-inset-bottom)+20px)] shadow-2xl sm:rounded-3xl sm:p-6">
        <div className="flex items-start gap-3">
          <div className="size-12 shrink-0 overflow-hidden rounded-full bg-muted">
            {photo && !photoFailed ? (
              <img src={photo} alt="" className="size-full object-cover" onError={() => setPhotoFailed(true)} />
            ) : (
              <div className="grid size-full place-items-center font-black text-muted-foreground">
                {displayName(candidate).slice(0, 1)}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-foreground">ทักทาย {displayName(candidate)}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              ข้อความจะถูกส่งพร้อมการถูกใจ — เลือกหัวข้อหรือพิมพ์เอง
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="ปิด"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>

        {chips.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setText(chip)}
                className="rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-left text-xs font-semibold text-primary transition hover:bg-primary/12 active:scale-95"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        <textarea
          value={text}
          maxLength={GREETING_MAX_LENGTH * 2}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && message) {
              event.preventDefault();
              onSend(message);
            }
          }}
          placeholder="พิมพ์ข้อความทักทาย…"
          rows={3}
          autoFocus
          className="mt-3 w-full resize-none rounded-2xl border border-border bg-background p-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
        <p className="mt-1 text-right text-[11px] text-muted-foreground">
          {message.length}/{GREETING_MAX_LENGTH}
        </p>

        <div className="mt-3 flex gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-full border border-border px-4 py-2.5 text-xs font-bold active:scale-95"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={!message}
            onClick={() => onSend(message)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground shadow-sm disabled:opacity-50 active:scale-95"
          >
            <Heart size={14} className="fill-current" />
            ส่งและถูกใจ
          </button>
        </div>
      </div>
    </div>
  );
}
