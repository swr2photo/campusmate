import { useCallback, useEffect, useRef, useState, useMemo, type PointerEvent } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  Music,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { errorMessage, getEducationCatalog, rpc, type Principal } from './api';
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
  interestCards?: Record<string, unknown[]>;
  favoriteTracks?: { name?: string }[];
};

type DiscoveryPage = { profiles: Candidate[]; hasMore: boolean; nextCursor: string | null };
type ActionResult = { status?: string; conversationId?: string | null; hasMore?: boolean; profile?: Candidate | null };

const SWIPE_THRESHOLD = 90;

function getCandidatePhotos(candidate: Candidate): string[] {
  const list: string[] = [];
  if (candidate.avatarUri) list.push(candidate.avatarUri);
  if (candidate.photoURL) list.push(candidate.photoURL);
  if (Array.isArray(candidate.gallery)) {
    for (const uri of candidate.gallery) {
      if (uri && !list.includes(uri)) list.push(uri);
    }
  }
  return list.map(profileImageUrl).filter((u): u is string => Boolean(u));
}

export function DiscoveryDeck({
  user,
  onOpenLikes: _onOpenLikes,
  onOpenChat,
  onActionComplete,
}: {
  user: Principal;
  onOpenLikes?: () => void;
  onOpenChat?: () => void;
  onActionComplete?: () => void;
}) {
  const [queue, setQueue] = useState<Candidate[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<Candidate | null>(null);
  const [greeting, setGreeting] = useState<{ candidate: Candidate; text: string } | null>(null);
  const [matchNotice, setMatchNotice] = useState('');
  const [history, setHistory] = useState<Candidate[]>([]);
  const [drag, setDrag] = useState(0);
  const [selectedActivity, setSelectedActivity] = useState<string>('all');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [filters, setFilters] = useState<DiscoveryFilterState>(EMPTY_DISCOVERY_FILTERS);
  const [catalog, setCatalog] = useState<EducationCatalogRow[]>([]);
  const [canAdvanced, setCanAdvanced] = useState(false);
  const dragStart = useRef<number | null>(null);
  const didDrag = useRef(false);
  const busy = useRef(false);

  const loadMore = useCallback(async (fromCursor: string | null) => {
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
  }, [user.uid, filters]);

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

  useEffect(() => {
    let active = true;
    void getEducationCatalog()
      .then((rows) => {
        if (active) setCatalog(rows);
      })
      .catch(() => undefined);
    void rpc<{ plus?: boolean }>('getMembershipState', {})
      .then((state) => {
        if (active) setCanAdvanced(state.plus === true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const ownInstitutionId = useMemo(() => {
    const domain = user.email.split('@')[1]?.toLowerCase() ?? '';
    return (
      catalog.find((row) =>
        row.domains.some((d) => {
          const suffix = d.toLowerCase();
          return domain === suffix || domain.endsWith(`.${suffix}`);
        }),
      )?.id ?? null
    );
  }, [catalog, user.email]);

  useEffect(() => {
    if (queue.length <= 3 && hasMore && !loading && cursor) void loadMore(cursor);
  }, [queue.length, hasMore, loading, cursor, loadMore]);

  const filteredQueue = useMemo(() => {
    if (selectedActivity === 'all') return queue;
    return queue.filter((c) => {
      if (c.activity && c.activity.toLowerCase().includes(selectedActivity.toLowerCase())) return true;
      if (c.bio && c.bio.toLowerCase().includes(selectedActivity.toLowerCase())) return true;
      if (c.interestCards) {
        return Object.values(c.interestCards).some((items) =>
          items.some((item) => {
            const str = typeof item === 'string' ? item : (item as { title?: string })?.title || '';
            return str.toLowerCase().includes(selectedActivity.toLowerCase());
          }),
        );
      }
      return false;
    });
  }, [queue, selectedActivity]);

  const top = filteredQueue[0] || (selectedActivity !== 'all' ? null : queue[0]);

  useEffect(() => {
    setPhotoIndex(0);
  }, [top?.id, top?.avatarUri]);

  const topPhotos = useMemo(() => (top ? getCandidatePhotos(top) : []), [top]);

  const act = useCallback(
    async (kind: 'like' | 'skip', message = '') => {
      if (!top || busy.current) return;
      busy.current = true;
      const target = top;
      setQueue((current) => current.filter((c) => c.id !== target.id));
      setHistory((current) => [...current.slice(-19), target]);
      try {
        const result = await rpc<ActionResult>('recordDiscoveryAction', {
          targetUserId: target.id,
          kind,
          likeMessage: message,
          actionId: crypto.randomUUID(),
        });
        if (result.status === 'accepted') {
          setMatchNotice(`🎉 จับคู่กับ ${displayName(target)} แล้ว! ไปคุยกันที่หน้าแชตได้เลย`);
        }
        onActionComplete?.();
      } catch (failure) {
        setQueue((current) => [target, ...current]);
        setHistory((current) => current.slice(0, -1));
        setError(errorMessage(failure));
      } finally {
        busy.current = false;
        setGreeting(null);
        setDrag(0);
      }
    },
    [top, onActionComplete],
  );

  const rewind = useCallback(async () => {
    if (busy.current || history.length === 0) return;
    busy.current = true;
    try {
      let result: ActionResult;
      do {
        result = await rpc<ActionResult>('rewindDiscoveryAction', { actionId: crypto.randomUUID() });
      } while (result.hasMore && !result.profile);
      if (result.profile) {
        const restored = result.profile;
        setQueue((current) => [restored, ...current]);
        setHistory((current) => current.slice(0, -1));
      }
      onActionComplete?.();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      busy.current = false;
    }
  }, [history.length, onActionComplete]);

  // Desktop keyboard shortcuts when no dialog or text input is active
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (detail || greeting || !top) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        void act('skip');
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        void act('like');
      } else if (event.key === 'z' || event.key === 'Z') {
        if (history.length > 0) {
          event.preventDefault();
          void rewind();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detail, greeting, top, act, rewind, history.length]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    didDrag.current = false;
    if ((event.target as HTMLElement | null)?.closest('button')) return;
    dragStart.current = event.clientX;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (dragStart.current === null) return;
    const delta = event.clientX - dragStart.current;
    if (Math.abs(delta) >= 6) didDrag.current = true;
    setDrag(delta);
  }

  function onPointerUp() {
    if (dragStart.current === null) return;
    const offset = drag;
    dragStart.current = null;
    if (Math.abs(offset) < 6) {
      setDrag(0);
      return;
    }
    if (offset > SWIPE_THRESHOLD) void act('like');
    else if (offset < -SWIPE_THRESHOLD) void act('skip');
    else setDrag(0);
  }

  const topInterestEntries = useMemo(
    () =>
      Object.entries(top?.interestCards || {}).filter(
        ([, items]) => Array.isArray(items) && items.length > 0,
      ),
    [top?.interestCards],
  );

  const topIcebreakers = useMemo(() => (top ? buildIcebreakers(top) : []), [top]);

  return (
    <section
      className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4 md:max-w-6xl md:p-6 lg:px-8 lg:py-6"
      aria-label="ค้นหาเพื่อน"
    >
      {/* Top Activity Filter Bar & Keyboard Hints */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none -mx-1 px-1">
          <MatchingFiltersPanel
            value={filters}
            onApply={applyFilters}
            catalog={catalog}
            ownInstitutionId={ownInstitutionId}
            canAdvanced={canAdvanced}
          />
          {QUICK_ACTIVITIES.map((actItem) => {
            const active = selectedActivity === actItem.id;
            return (
              <button
                key={actItem.id}
                type="button"
                onClick={() => setSelectedActivity(actItem.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                  active
                    ? 'bg-primary text-white shadow-sm'
                    : 'bg-card border border-border/80 text-muted-foreground hover:text-foreground hover:border-border'
                }`}
              >
                {actItem.label}
              </button>
            );
          })}
        </div>

        <p className="hidden lg:flex shrink-0 items-center gap-2 text-[11px] font-medium text-muted-foreground">
          <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px]">←</span>
          <span>ข้าม</span>
          <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px]">→</span>
          <span>ถูกใจ</span>
          <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px]">Z</span>
          <span>ย้อนกลับ</span>
        </p>
      </div>

      {matchNotice && (
        <p
          role="status"
          className="rounded-2xl border border-primary/20 bg-primary/10 px-4 py-3 text-center text-sm font-bold text-primary"
        >
          {matchNotice}
          {onOpenChat && (
            <button type="button" onClick={onOpenChat} className="ml-2 font-bold underline">
              ไปห้องแชต
            </button>
          )}
          <button type="button" onClick={() => setMatchNotice('')} className="ml-2 font-normal underline">
            ปิด
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {top ? (
        <div className="grid flex-1 grid-cols-1 items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[390px_minmax(0,1fr)] xl:gap-8">
          {/* Left Column: Interactive Swipe Card + Action Controls */}
          <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-4 lg:sticky lg:top-24 lg:max-w-none">
            <div
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              style={{ transform: `translateX(${drag}px) rotate(${drag / 28}deg)`, touchAction: 'pan-y' }}
              className="group relative flex w-full cursor-grab flex-col overflow-hidden rounded-[28px] border border-border/60 bg-card shadow-xl transition-transform duration-200 active:cursor-grabbing select-none"
            >
              <CardPhoto
                candidate={top}
                photoIndex={photoIndex}
                onChangePhotoIndex={(next) => {
                  if (!didDrag.current) setPhotoIndex(next);
                }}
                onSinglePhotoClick={() => {
                  if (!didDrag.current) setDetail(top);
                }}
              />

              {/* Live Swipe Stamp Overlay */}
              {drag > 45 && (
                <div className="pointer-events-none absolute left-5 top-6 z-20 -rotate-12 rounded-xl border-2 border-green bg-green/90 px-3.5 py-1 text-sm font-black text-white shadow-lg">
                  ถูกใจ
                </div>
              )}
              {drag < -45 && (
                <div className="pointer-events-none absolute right-5 top-6 z-20 rotate-12 rounded-xl border-2 border-coral bg-coral/90 px-3.5 py-1 text-sm font-black text-white shadow-lg">
                  ข้าม
                </div>
              )}

              {/* Bottom Card Info Gradient (Clickable to open full modal) */}
              <button
                type="button"
                aria-label={`ดูโปรไฟล์ของ ${displayName(top)}`}
                onClick={() => {
                  if (!didDrag.current) setDetail(top);
                }}
                className="absolute inset-x-0 bottom-0 z-10 cursor-pointer bg-gradient-to-t from-black/95 via-black/50 to-transparent p-5 pt-20 text-left text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
              >
                <div className="flex items-center gap-2">
                  <h2 className="text-2xl font-black drop-shadow-sm">
                    {displayName(top)}
                    {top.age ? <span className="ml-2 text-lg font-normal opacity-90">{top.age}</span> : null}
                  </h2>
                  {top.isFaceVerified && (
                    <div className="rounded-full bg-primary p-0.5 text-white shadow">
                      <ShieldCheck size={14} />
                    </div>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {top.faculty && (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs"
                      style={{ backgroundColor: facultyColor(top.faculty) }}
                    >
                      {top.faculty}
                    </span>
                  )}
                  {top.year && <span className="text-xs font-semibold text-white/90">{top.year}</span>}
                  {top.university && <span className="text-xs text-white/75">· {top.university}</span>}
                </div>

                {top.bio && (
                  <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-white/90 lg:hidden">
                    {top.bio}
                  </p>
                )}

                {top.interestCards && Object.keys(top.interestCards).length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 lg:hidden">
                    {Object.entries(top.interestCards)
                      .flatMap(([, items]) => items)
                      .slice(0, 3)
                      .map((item, idx) => {
                        const label = typeof item === 'string' ? item : (item as { title?: string })?.title || '';
                        if (!label) return null;
                        return (
                          <span
                            key={idx}
                            className="rounded-full bg-white/20 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-semibold text-white"
                          >
                            {label}
                          </span>
                        );
                      })}
                  </div>
                )}
              </button>
            </div>

            {/* Action Buttons Row */}
            <div className="flex w-full max-w-sm items-center justify-center gap-3.5 pt-1">
              <button
                type="button"
                aria-label="ย้อนกลับ"
                title="ย้อนกลับ (Z)"
                disabled={history.length === 0 || busy.current}
                onClick={() => void rewind()}
                className="grid size-12 place-items-center rounded-full border border-border bg-card text-amber-500 shadow-md transition active:scale-90 hover:bg-amber-500/10 disabled:opacity-35"
              >
                <RotateCcw size={20} />
              </button>

              <button
                type="button"
                aria-label="ข้าม"
                title="ข้าม (←)"
                disabled={busy.current}
                onClick={() => void act('skip')}
                className="grid size-14 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-md transition active:scale-90 hover:border-red-300 hover:text-red-500 disabled:opacity-35"
              >
                <X size={26} />
              </button>

              <button
                type="button"
                aria-label="ส่งข้อความทักทาย"
                title="ส่งข้อความทักทาย"
                disabled={busy.current}
                onClick={() => setGreeting({ candidate: top, text: '' })}
                className="grid size-12 place-items-center rounded-full border border-border bg-card text-primary shadow-md transition active:scale-90 hover:bg-primary/10 disabled:opacity-35"
              >
                <Send size={20} />
              </button>

              <button
                type="button"
                aria-label="ถูกใจ"
                title="ถูกใจ (→)"
                disabled={busy.current}
                onClick={() => void act('like')}
                className="grid size-14 place-items-center rounded-full bg-primary text-white shadow-lg shadow-primary/25 transition active:scale-90 hover:bg-primary/90 disabled:opacity-35"
              >
                <Heart size={26} className="fill-current" />
              </button>
            </div>
          </div>

          {/* Right Column: Live Desktop Candidate Inspector (lg+) */}
          <aside
            aria-label="รายละเอียดโปรไฟล์ที่กำลังดู"
            className="hidden lg:flex flex-col gap-5 rounded-3xl border border-border bg-card p-6 shadow-xs"
          >
            {/* Header Overview */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-5">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-2xl font-black tracking-tight text-foreground">
                    {displayName(top)}
                    {top.age ? (
                      <span className="ml-2 text-xl font-normal text-muted-foreground">{top.age}</span>
                    ) : null}
                  </h2>
                  {top.isFaceVerified && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                      <ShieldCheck size={14} />
                      ยืนยันใบหน้าแล้ว
                    </span>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {top.faculty && (
                    <span
                      className="rounded-full px-3 py-0.5 text-xs font-bold text-white shadow-xs"
                      style={{ backgroundColor: facultyColor(top.faculty) }}
                    >
                      {top.faculty}
                    </span>
                  )}
                  {top.year && (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
                      {top.year}
                    </span>
                  )}
                  {top.university && (
                    <span className="text-xs font-medium text-muted-foreground">{top.university}</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setGreeting({ candidate: top, text: '' })}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-95"
              >
                <Send size={14} />
                ส่งข้อความทักทาย
              </button>
            </div>

            {/* Interactive Photo Strip when candidate has multiple photos */}
            {topPhotos.length > 1 && (
              <div>
                <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  รูปภาพทั้งหมด ({topPhotos.length})
                </h3>
                <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-none">
                  {topPhotos.map((src, idx) => {
                    const active = idx === photoIndex;
                    return (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setPhotoIndex(idx)}
                        aria-label={`ดูรูปที่ ${idx + 1}`}
                        className={`relative size-16 shrink-0 overflow-hidden rounded-2xl border-2 transition ${
                          active
                            ? 'border-primary ring-2 ring-primary/20'
                            : 'border-border/70 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={src}
                          alt=""
                          className="size-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Bio */}
            <div className="rounded-2xl border border-border/80 bg-background/60 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">เกี่ยวกับฉัน</h3>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground">
                {top.bio?.trim() || 'ยังไม่ได้เขียนคำแนะนำตัว ลองทักทายเพื่อทำความรู้จักกันได้เลย'}
              </p>
            </div>

            {/* Interest Cards Grid */}
            {topInterestEntries.length > 0 && (
              <div>
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  ความสนใจและไลฟ์สไตล์
                </h3>
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                  {topInterestEntries.map(([key, items]) => {
                    const card = getInterestCard(key);
                    const labels = items
                      .map((item) => (typeof item === 'string' ? item : (item as { title?: string })?.title || ''))
                      .filter(Boolean);
                    return (
                      <div key={key} className="rounded-2xl border border-border/80 bg-background/50 p-3.5">
                        <h4 className="text-xs font-bold text-foreground">{card?.title || key}</h4>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {labels.map((label) => (
                            <span
                              key={label}
                              className="rounded-full border border-border/70 bg-card px-2.5 py-1 text-xs font-medium text-foreground"
                            >
                              {label}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Favorite Tracks */}
            {Array.isArray(top.favoriteTracks) && top.favoriteTracks.length > 0 && (
              <div className="rounded-2xl border border-border/80 bg-background/50 p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <Music size={13} className="text-primary" />
                  เพลงโปรด
                </h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {top.favoriteTracks
                    .map((track) => track?.name)
                    .filter((name): name is string => Boolean(name))
                    .map((name, i) => (
                      <span
                        key={`${name}-${i}`}
                        className="rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-foreground"
                      >
                        {name}
                      </span>
                    ))}
                </div>
              </div>
            )}

            {/* Quick Icebreaker Starters */}
            {topIcebreakers.length > 0 && (
              <div className="border-t border-border/70 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  ชวนคุยเปิดบทสนทนา
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {topIcebreakers.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setGreeting({ candidate: top, text: chip })}
                      className="rounded-full border border-primary/25 bg-primary/5 px-3.5 py-1.5 text-left text-xs font-semibold text-primary transition hover:bg-primary/12 active:scale-95"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      ) : (
        <EmptyState
          loading={loading}
          hasMore={hasMore}
          onRetry={() => void loadMore(cursor)}
          hasFilter={selectedActivity !== 'all'}
          onResetFilter={() => setSelectedActivity('all')}
        />
      )}

      {detail && (
        <ProfileSheet
          candidate={detail}
          onClose={() => setDetail(null)}
          onGreet={() => {
            setGreeting({ candidate: detail, text: '' });
            setDetail(null);
          }}
          onLike={() => {
            setDetail(null);
            void act('like');
          }}
        />
      )}

      {greeting && (
        <GreetingSheet
          candidate={greeting.candidate}
          initialText={greeting.text}
          onCancel={() => setGreeting(null)}
          onSend={(text) => void act('like', text)}
        />
      )}
    </section>
  );
}

function displayName(candidate: Candidate) {
  return candidate.nickname || candidate.name || 'นักศึกษา';
}

function CardPhoto({
  candidate,
  photoIndex,
  onChangePhotoIndex,
  onSinglePhotoClick,
}: {
  candidate: Candidate;
  photoIndex: number;
  onChangePhotoIndex: (next: number) => void;
  onSinglePhotoClick?: () => void;
}) {
  const photos = useMemo(() => getCandidatePhotos(candidate), [candidate]);
  const safeIndex = photos.length > 0 ? Math.min(photoIndex, photos.length - 1) : 0;
  const currentSrc = photos[safeIndex];

  function goPrev(e?: React.MouseEvent) {
    e?.stopPropagation();
    if (photos.length <= 1) return;
    onChangePhotoIndex(safeIndex > 0 ? safeIndex - 1 : photos.length - 1);
  }

  function goNext(e?: React.MouseEvent) {
    e?.stopPropagation();
    if (photos.length <= 1) return;
    onChangePhotoIndex(safeIndex + 1 < photos.length ? safeIndex + 1 : 0);
  }

  function handlePhotoTap(e: React.MouseEvent<HTMLDivElement>) {
    if (photos.length <= 1) {
      onSinglePhotoClick?.();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    if (clickX < rect.width / 2) {
      goPrev(e);
    } else {
      goNext(e);
    }
  }

  return (
    <div
      className="relative aspect-[3/4] max-h-[520px] w-full overflow-hidden bg-muted"
      onClick={handlePhotoTap}
    >
      {photos.length > 1 && (
        <div className="pointer-events-none absolute inset-x-4 top-3 z-20 flex gap-1">
          {photos.map((_, idx) => (
            <div
              key={idx}
              className={`h-1 flex-1 rounded-full transition-all ${
                idx === safeIndex ? 'bg-white shadow' : 'bg-white/40'
              }`}
            />
          ))}
        </div>
      )}

      {photos.length > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="รูปก่อนหน้า"
            className="hidden lg:grid absolute left-2.5 top-1/2 z-20 size-8 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100 hover:bg-black/60"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="รูปถัดไป"
            className="hidden lg:grid absolute right-2.5 top-1/2 z-20 size-8 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white opacity-0 backdrop-blur-sm transition group-hover:opacity-100 hover:bg-black/60"
          >
            <ChevronRight size={18} />
          </button>
        </>
      )}

      {currentSrc ? (
        <img
          src={currentSrc}
          alt=""
          draggable={false}
          onError={() => {
            if (safeIndex + 1 < photos.length) onChangePhotoIndex(safeIndex + 1);
          }}
          className="size-full object-cover"
        />
      ) : (
        <div className="flex size-full items-center justify-center bg-muted text-6xl font-black text-muted-foreground">
          {displayName(candidate).slice(0, 1)}
        </div>
      )}
    </div>
  );
}

function EmptyState({
  loading,
  hasMore,
  onRetry,
  hasFilter,
  onResetFilter,
}: {
  loading: boolean;
  hasMore: boolean;
  onRetry: () => void;
  hasFilter?: boolean;
  onResetFilter?: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-border bg-card/40 py-20 text-center">
      <div className="mb-1 flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Sparkles size={28} />
      </div>
      <p className="text-base font-bold text-foreground">
        {loading
          ? 'กำลังค้นหาเพื่อนให้คุณ…'
          : hasFilter
          ? 'ไม่พบเพื่อนในหมวดหมู่นี้'
          : 'ยังไม่มีโปรไฟล์ใหม่ตอนนี้'}
      </p>
      {!loading && (
        <p className="max-w-xs text-xs text-muted-foreground">
          {hasFilter
            ? 'ลองเปลี่ยนหมวดหมู่หรือเลือก "ทั้งหมด" เพื่อดูโปรไฟล์อื่นๆ'
            : hasMore
            ? 'ลองกดโหลดใหม่อีกครั้ง'
            : 'ลองกลับมาค้นหาเพื่อนใหม่ในภายหลัง'}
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
    </div>
  );
}

function ProfileSheet({
  candidate,
  onClose,
  onGreet,
  onLike,
}: {
  candidate: Candidate;
  onClose: () => void;
  onGreet: () => void;
  onLike: () => void;
}) {
  const cards = Object.entries(candidate.interestCards || {}).filter(
    ([, items]) => Array.isArray(items) && items.length,
  );
  const additionalPhotos = (Array.isArray(candidate.gallery) ? candidate.gallery : [])
    .map(profileImageUrl)
    .filter((u): u is string => Boolean(u) && u !== profileImageUrl(candidate.avatarUri));
  const [modalPhotoIdx, setModalPhotoIdx] = useState(0);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50 backdrop-blur-sm sm:items-center sm:justify-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="โปรไฟล์"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-dvh w-full flex-col overflow-hidden bg-background sm:h-auto sm:max-h-[88dvh] sm:max-w-2xl sm:rounded-3xl sm:border sm:border-border sm:shadow-2xl">
        <div className="flex items-center justify-between border-b border-border bg-card px-5 pb-3 pt-[calc(env(safe-area-inset-top)+12px)] sm:py-4">
          <h2 className="text-base font-bold text-foreground">{displayName(candidate)}</h2>
          <SafetyMenu target={{ userId: candidate.id, name: displayName(candidate), canUnmatch: false, onDone: () => onClose() }} />
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="grid size-9 place-items-center rounded-full bg-muted text-foreground hover:bg-muted/80"
          >
            <ChevronDown size={20} className="sm:hidden" />
            <X size={18} className="hidden sm:block" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 scrollbar-subtle">
          <div className="mx-auto w-full max-w-md sm:max-w-none">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-[240px_1fr] sm:items-start">
              <div>
                <div className="overflow-hidden rounded-3xl border border-border/80 shadow-sm">
                  <CardPhoto
                    candidate={candidate}
                    photoIndex={modalPhotoIdx}
                    onChangePhotoIndex={setModalPhotoIdx}
                  />
                </div>
                {additionalPhotos.length > 0 && (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {additionalPhotos.map((photo, idx) => (
                      <img
                        key={idx}
                        src={photo}
                        alt=""
                        className="aspect-square w-full rounded-2xl border border-border/60 bg-muted object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <h1 className="text-2xl font-black text-foreground">
                    {displayName(candidate)}
                    {candidate.age ? (
                      <span className="ml-2 text-xl font-normal text-muted-foreground">{candidate.age}</span>
                    ) : null}
                  </h1>
                  {candidate.isFaceVerified && (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                      <ShieldCheck size={14} />
                      ยืนยันใบหน้าแล้ว
                    </span>
                  )}
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {candidate.faculty && (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-xs font-bold text-white shadow-xs"
                      style={{ backgroundColor: facultyColor(candidate.faculty) }}
                    >
                      {candidate.faculty}
                    </span>
                  )}
                  {candidate.year && <span className="text-xs font-semibold text-foreground/80">{candidate.year}</span>}
                  {candidate.university && <span className="text-xs text-muted-foreground">· {candidate.university}</span>}
                </div>

                {candidate.bio && (
                  <div className="mt-4 rounded-2xl border border-border bg-card p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">เกี่ยวกับฉัน</h3>
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground">{candidate.bio}</p>
                  </div>
                )}

                {cards.map(([key, items]) => {
                  const card = getInterestCard(key);
                  const labels = items
                    .map((item) => (typeof item === 'string' ? item : (item as { title?: string })?.title || ''))
                    .filter(Boolean);
                  return (
                    <div key={key} className="mt-3 rounded-2xl border border-border bg-card p-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {card?.title || key}
                      </h3>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {labels.map((label) => (
                          <span
                            key={label}
                            className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-foreground"
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="shrink-0 border-t border-border bg-card/95 p-4 pb-[calc(env(safe-area-inset-bottom)+14px)] sm:pb-4">
          <div className="mx-auto flex max-w-md gap-3 sm:justify-end sm:max-w-none">
            <button
              type="button"
              onClick={onLike}
              className="flex-1 rounded-full border border-primary px-6 py-3 text-sm font-bold text-primary transition active:scale-98 sm:flex-none"
            >
              ถูกใจ
            </button>
            <button
              type="button"
              onClick={onGreet}
              className="flex-1 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-md transition active:scale-98 sm:flex-none"
            >
              ส่งข้อความทักทาย
            </button>
          </div>
        </div>
      </div>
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
  const chips = buildIcebreakers(candidate);
  const message = normalizeGreeting(text);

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
      <div className="w-full max-w-md rounded-t-3xl border border-border/80 bg-card p-5 pb-[calc(env(safe-area-inset-bottom)+20px)] shadow-2xl sm:rounded-3xl sm:p-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-foreground">ทักทาย {displayName(candidate)}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              เลือกหัวข้อชวนคุย หรือพิมพ์ข้อความทักทายของคุณเอง
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="ปิด"
            className="hidden sm:grid size-8 place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setText(chip)}
              className="rounded-full bg-muted px-3 py-1 text-left text-xs font-medium text-foreground transition hover:bg-muted/80 active:scale-95"
            >
              {chip}
            </button>
          ))}
        </div>

        <textarea
          value={text}
          maxLength={GREETING_MAX_LENGTH * 2}
          onChange={(event) => setText(event.target.value)}
          placeholder="พิมพ์ข้อความทักทาย…"
          rows={3}
          autoFocus
          className="mt-3 w-full resize-none rounded-2xl border border-border bg-background p-3 text-sm outline-none focus:border-primary"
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
            className="flex-1 rounded-full bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground shadow-sm disabled:opacity-50 active:scale-95"
          >
            ส่งและถูกใจ
          </button>
        </div>
      </div>
    </div>
  );
}
