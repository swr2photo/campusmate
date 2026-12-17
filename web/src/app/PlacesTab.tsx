import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Skeleton } from '@/components/ui/skeleton';
import {
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Clock,
  Coffee,
  Dumbbell,
  ExternalLink,
  Flame,
  Landmark,
  LayoutGrid,
  Leaf,
  Map as MapIcon,
  MapPin,
  Search,
  Star,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { currentUser, errorMessage, rpc } from './api';
import { MeetupComposerModal } from './MeetupComposerModal';
import { PartyFinderBanner } from './PartyFinderBanner';
import { fetchHostedPartyRequests, PartyFinderModal, type PartyModalTab } from './PartyFinderModal';
import type { PartySpotOption } from './partyHelpers';
import {
  MEETUP_DURATION_OPTIONS,
  MEETUP_PEOPLE_MAX,
  MEETUP_PEOPLE_MIN,
  endTimeFor,
  saveMyMeetup,
  startTimeOptions,
  upcomingDays,
  validateMeetupSchedule,
} from './meetup';
import { InteractiveSlippyMap, type SlippyMapMarker } from '../components/InteractiveSlippyMap';
import { stopTrack } from './trackPreview';
import { SPOT_CATEGORIES, categoryMeta, countByCategory } from '../../../src/components/activities/categories.js';
import { externalMapUrl, getSpotCoordinates } from '../../../src/utils/mapCoordinates.js';
import { filterActivitySpots, highlightSegments } from '../../../src/utils/spotSearch.mjs';

type PlacePhoto = { url?: string; thumbnailUrl?: string; credit?: string };

type Spot = {
  id: string;
  name: string;
  description?: string;
  category?: string;
  categoryLabel?: string;
  emoji?: string;
  rating?: string;
  busyTime?: string;
  usageCount30d?: number;
  campusId?: string;
  campusName?: string;
  distance?: string;
  placePhoto?: PlacePhoto | null;
  latitude?: number | string;
  longitude?: number | string;
};

type Campus = {
  id?: string;
  name?: string;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  offCampusRadiusMeters?: number;
};

type SpotsResult = { spots?: Spot[]; campus?: Campus | null };

// Same rule as the app: the first few places become a photo carousel.
const FEATURED_MIN = 4;
const FEATURED_COUNT = 5;

// SF Symbols in the app → closest lucide icons on the web.
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  all: LayoutGrid,
  popular: Flame,
  sport: Dumbbell,
  sports: Dumbbell,
  gym: Dumbbell,
  running: Dumbbell,
  club_and_union: Users,
  coworking_and_study: BookOpen,
  study: BookOpen,
  recreation_and_park: Leaf,
  chill: Leaf,
  auditorium_and_hall: Landmark,
  canteen_and_market: Coffee,
  cafe: Coffee,
};

function categoryIcon(id?: string): LucideIcon {
  return (id && CATEGORY_ICONS[id]) || MapPin;
}

function spotPhoto(spot: Spot): string | undefined {
  return spot.placePhoto?.thumbnailUrl || spot.placePhoto?.url || undefined;
}

function spotHeroPhoto(spot: Spot): string | undefined {
  return spot.placePhoto?.url || spot.placePhoto?.thumbnailUrl || undefined;
}

type UserPosition = { latitude: number; longitude: number };

function distanceLabel(from: UserPosition | null, spot: Spot): string | undefined {
  const point = getSpotCoordinates(spot);
  if (!from || !point) return undefined;
  const rad = Math.PI / 180;
  const dLat = (point.latitude - from.latitude) * rad;
  const dLng = (point.longitude - from.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(from.latitude * rad) * Math.cos(point.latitude * rad) * Math.sin(dLng / 2) ** 2;
  const km = (6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h))));
  if (km < 1) return `ห่าง ${Math.round(km * 1000)} ม.`;
  return `ห่าง ${km.toFixed(1)} กม.`;
}

function LocationPrompt({
  busy,
  error,
  denied,
  onEnable,
}: {
  busy: boolean;
  error: string;
  denied: boolean;
  onEnable: () => void;
}) {
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="places-location-title" className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-6">
      <div className="w-full max-w-sm rounded-[28px] bg-card p-6 text-center shadow-2xl">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
          <MapPin size={26} />
        </span>
        <h2 id="places-location-title" className="mt-4 text-lg font-black text-foreground">
          เปิดตำแหน่งเพื่อดูระยะทาง
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          เราใช้ตำแหน่งของคุณเพื่อคำนวณว่าแต่ละสถานที่อยู่ห่างจากคุณเท่าไร ตำแหน่งจะไม่ถูกแสดงให้คนอื่นเห็น
        </p>
        {(error || denied) && (
          <p role="alert" className="mt-3 text-sm font-semibold text-destructive">
            {error || 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง เปิดได้ที่การตั้งค่าเว็บไซต์ของเบราว์เซอร์'}
          </p>
        )}
        <button
          type="button"
          onClick={onEnable}
          disabled={busy}
          className="mt-5 flex h-12 w-full items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
        >
          {busy ? 'กำลังระบุตำแหน่ง…' : 'เปิดตำแหน่ง'}
        </button>
      </div>
    </div>
  );
}

export function PlacesTab({
  userPosition = null,
  locationPermission = null,
  locationBusy = false,
  locationError = '',
  onEnableLocation,
}: {
  userPosition?: UserPosition | null;
  locationPermission?: 'unsupported' | 'prompt' | 'granted' | 'denied' | null;
  locationBusy?: boolean;
  locationError?: string;
  onEnableLocation?: () => void;
} = {}) {
  const [spots, setSpots] = useState<Spot[]>([]);
  const [partyModalTab, setPartyModalTab] = useState<PartyModalTab | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerSpot, setComposerSpot] = useState<PartySpotOption | null>(null);
  const [partyRefreshKey, setPartyRefreshKey] = useState(0);
  const [partyCounts, setPartyCounts] = useState<{ openCount: number | null; pendingHostedCount: number }>({
    openCount: null,
    pendingHostedCount: 0,
  });

  useEffect(() => {
    let active = true;
    const uid = currentUser()?.uid ?? '';
    Promise.all([
      rpc<{ parties?: { id: string; hostId?: string; status?: string }[] }>('listParties', { scope: 'open', limit: 30 }),
      rpc<{ parties?: { id: string; hostId?: string; status?: string }[] }>('listParties', { scope: 'mine', limit: 30 }),
    ])
      .then(async ([openRes, mineRes]) => {
        if (!active) return;
        const openCount = (openRes.parties || []).filter((p) => p.status === 'open').length;
        const pendingHosted = await fetchHostedPartyRequests(mineRes.parties || [], uid, 30);
        if (!active) return;
        setPartyCounts({ openCount, pendingHostedCount: pendingHosted.length });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [partyRefreshKey]);
  const [campus, setCampus] = useState<Campus | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [mobileMap, setMobileMap] = useState(false);

  useEffect(() => {
    let active = true;
    rpc<SpotsResult>('listSpots', {})
      .then((result) => {
        if (!active) return;
        setSpots(result.spots ?? []);
        setCampus(result.campus ?? null);
        setStatus('ready');
      })
      .catch((failure) => {
        if (!active) return;
        setMessage(errorMessage(failure));
        setStatus('error');
      });
    return () => {
      active = false;
    };
  }, []);

  const counts = useMemo(() => countByCategory(spots) as Record<string, number>, [spots]);
  const visibleSpots: Spot[] = useMemo(() => {
    const filtered = filterActivitySpots(spots, { query, category });
    return filtered.map((spot: Spot) => ({ ...spot, distance: distanceLabel(userPosition, spot) ?? spot.distance }));
  }, [spots, query, category, userPosition]);
  const searching = Boolean(query.trim());
  const featured =
    category !== 'popular' && !searching && visibleSpots.length >= FEATURED_MIN ? visibleSpots.slice(0, FEATURED_COUNT) : [];
  const listSpots = featured.length ? visibleSpots.slice(featured.length) : visibleSpots;
  const selectedSpot = visibleSpots.find((spot) => spot.id === selectedId) ?? visibleSpots[0] ?? null;
  const categoryLabel = SPOT_CATEGORIES.find((item) => item.id === category)?.label ?? 'ทั้งหมด';

  const markers = useMemo<SlippyMapMarker[]>(
    () =>
      visibleSpots.flatMap((spot) => {
        const point = getSpotCoordinates(spot);
        return point
          ? [{ id: spot.id, name: spot.name, latitude: point.latitude, longitude: point.longitude, emoji: spot.emoji, categoryLabel: spot.categoryLabel }]
          : [];
      }),
    [visibleSpots],
  );

  useEffect(() => () => stopTrack(), []);

  const openSpot = (spot: Spot) => {
    setSelectedId(spot.id);
    setSheetOpen(true);
  };

  const needsLocation = !userPosition && Boolean(onEnableLocation);

  if (status === 'loading') {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-3 p-4 md:p-6" aria-busy="true">
        <Skeleton className="h-11 rounded-full" />
        <div className="flex gap-2">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-10 w-24 animate-pulse rounded-full bg-muted" />
          ))}
        </div>
        <div className="h-60 animate-pulse rounded-[26px] bg-muted" />

      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="m-4 rounded-2xl bg-destructive/10 p-4 text-center text-xs font-semibold text-destructive" role="alert">
        {message}
      </div>
    );
  }
  if (!campus) {
    return (
      <div className="m-4 rounded-3xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
        ยังไม่มีข้อมูลวิทยาเขตของคุณ กรุณาตรวจสอบวิทยาเขตในการตั้งค่าบัญชีบนแอป CampusMate
      </div>
    );
  }

  const map = (height: number) => (
    <InteractiveSlippyMap
      centerLat={campus.latitude}
      centerLng={campus.longitude}
      height={height}
      markers={markers}
      selectedId={selectedSpot?.id ?? null}
      onSelectMarker={(marker) => setSelectedId(marker.id)}
    />
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-3 md:px-6 md:pb-10 md:pt-5 lg:px-8">
      {/* Search, as in the app */}
      <div className="z-10 -mx-1 mb-4 px-1 md:sticky md:top-16 md:-mt-2 md:bg-background/90 md:py-2 md:backdrop-blur">
        <label className="flex h-11 items-center gap-2.5 rounded-full bg-muted px-4 shadow-[inset_0_0_0_1px_var(--border)] transition focus-within:bg-card focus-within:shadow-[inset_0_0_0_2px_var(--primary)]">
          <Search size={17} className="shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ค้นหาสถานที่หรือกิจกรรม"
            aria-label="ค้นหาสถานที่หรือกิจกรรม"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="ล้างการค้นหา"
              className="grid size-6 place-items-center rounded-full bg-muted-foreground/25 text-background"
            >
              <X size={13} strokeWidth={3} />
            </button>
          )}
        </label>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px]">
        {/* Left: chips, carousel, list */}
        <div className="min-w-0 space-y-6">
          <PartyFinderBanner
            campusName={campus.name || undefined}
            openCount={partyCounts.openCount}
            pendingHostedCount={partyCounts.pendingHostedCount}
            onBrowse={() => setPartyModalTab('open')}
            onCreate={() => {
              setComposerSpot(null);
              setComposerOpen(true);
            }}
          />
          <PartyFinderModal
            open={partyModalTab !== null}
            initialTab={partyModalTab ?? 'open'}
            spots={spots}
            campus={campus}
            defaultSpotId={selectedId ?? undefined}
            refreshKey={partyRefreshKey}
            onClose={() => setPartyModalTab(null)}
            onOpenComposer={(spot) => {
              setComposerSpot(spot ?? null);
              setComposerOpen(true);
            }}
            onCountsChange={setPartyCounts}
          />
          <MeetupComposerModal
            open={composerOpen}
            spots={spots}
            campus={campus}
            initialSpot={composerSpot}
            onClose={() => setComposerOpen(false)}
            onCreated={() => {
              setPartyRefreshKey((k) => k + 1);
            }}
          />
          <section className="space-y-3">
            <SectionTitle
              title={searching ? `ผลการค้นหา "${query.trim()}"` : 'สถานที่'}
              subtitle={
                category === 'popular'
                  ? 'ยอดนัดหมายและตี้จริงใน 30 วัน ไม่รวมรายการที่ยกเลิก'
                  : `${searching ? `${categoryLabel} · ` : ''}สถานที่จริงใน${campus.name || 'วิทยาเขตของคุณ'}`
              }
              trailing={`${visibleSpots.length} แห่ง`}
            />
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none md:-mx-1 md:px-1" role="group" aria-label="หมวดหมู่สถานที่">
              {SPOT_CATEGORIES.map((item) => {
                const active = category === item.id;
                const Icon = categoryIcon(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategory(item.id)}
                    className={`flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition active:scale-95 ${
                      active
                        ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/30'
                        : 'bg-card text-foreground shadow-[0_1px_3px_rgba(29,41,66,0.08)] hover:bg-muted'
                    }`}
                  >
                    <Icon size={15} style={active ? undefined : { color: item.color }} />
                    {item.label}
                    <span className={`text-[13px] font-bold ${active ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>
                      {counts[item.id] ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Map shortcut on phones (the app opens the map from a button too) */}
          <div className="xl:hidden">
            <button
              type="button"
              onClick={() => setMobileMap((value) => !value)}
              aria-expanded={mobileMap}
              className="flex w-full items-center gap-3 rounded-[22px] bg-gradient-to-r from-[#2259A6] to-[#3986E8] px-4 py-3.5 text-left text-white shadow-md"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-coral">
                <MapPin size={19} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold">{campus.name || 'แผนที่วิทยาเขต'}</span>
                <span className="block truncate text-xs text-white/80">ดูพิกัดจริงและสถานที่รอบตัวบนแผนที่</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/25 bg-white/15 px-3 py-1.5 text-xs font-bold">
                <MapIcon size={13} />
                {mobileMap ? 'ซ่อน' : 'เปิดแผนที่'}
                <ChevronDown size={13} className={`transition ${mobileMap ? 'rotate-180' : ''}`} />
              </span>
            </button>
            {mobileMap && <div className="mt-3 overflow-hidden rounded-[22px] shadow-sm">{map(300)}</div>}
          </div>

          {visibleSpots.length === 0 ? (
            <EmptyPlaces
              searching={searching}
              query={query.trim()}
              onShowAll={() => {
                setQuery('');
                setCategory('all');
              }}
            />
          ) : (
            <>
              {featured.length > 0 && (
                <section className="space-y-3">
                  <SectionTitle title="สถานที่แนะนำ" trailing={`${featured.length} แห่ง`} />
                  <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 scrollbar-none md:-mx-1 md:px-1">
                    {featured.map((spot) => (
                      <FeaturedCard
                        key={spot.id}
                        spot={spot}
                        selected={selectedId === spot.id}
                        campusName={spot.campusName || campus.name}
                        onClick={() => openSpot(spot)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {listSpots.length > 0 && (
                <section className="space-y-3">
                  <SectionTitle
                    title={category === 'popular' ? 'ยอดนิยมใน 30 วัน' : featured.length ? 'สถานที่อื่น ๆ' : 'จุดนัดพบแนะนำ'}
                    trailing={`${listSpots.length} แห่ง${category === 'popular' ? ' · ตามยอดนัด' : ''}`}
                  />
                  <ul className="overflow-hidden rounded-[22px] bg-card shadow-[0_1px_3px_rgba(29,41,66,0.06)]">
                    {listSpots.map((spot, index) => (
                      <li key={spot.id}>
                        <PlaceRow
                          spot={spot}
                          query={query}
                          showUsage={category === 'popular'}
                          campusName={spot.campusName || campus.name}
                          selected={selectedId === spot.id}
                          separated={index < listSpots.length - 1}
                          onClick={() => openSpot(spot)}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>

        {/* Right (desktop): map + the place's detail, like the app's place sheet */}
        <aside className="hidden space-y-4 xl:sticky xl:top-[132px] xl:block">
          <div className="overflow-hidden rounded-[26px] bg-card shadow-[0_1px_3px_rgba(29,41,66,0.08)] ring-1 ring-border/60">
            {map(320)}
          </div>
          {selectedSpot && (
            <div className="overflow-hidden rounded-[26px] bg-card shadow-[0_1px_3px_rgba(29,41,66,0.08)] ring-1 ring-border/60">
              <PlaceDetail key={selectedSpot.id} spot={selectedSpot} campusName={selectedSpot.campusName || campus.name} />
            </div>
          )}
        </aside>
      </div>

      {needsLocation && (
        <LocationPrompt
          busy={locationBusy}
          error={locationError}
          denied={locationPermission === 'denied'}
          onEnable={onEnableLocation!}
        />
      )}
      {/* Phones: the place opens as a bottom sheet */}
      {sheetOpen && selectedSpot && (
        <PlaceSheet onClose={() => setSheetOpen(false)}>
          <PlaceDetail
            key={selectedSpot.id}
            spot={selectedSpot}
            campusName={selectedSpot.campusName || campus.name}
            onClose={() => setSheetOpen(false)}
          />
        </PlaceSheet>
      )}
    </div>
  );
}

function SectionTitle({ title, subtitle, trailing }: { title: string; subtitle?: string; trailing?: string }) {
  return (
    <div className="flex items-end justify-between gap-3 px-1">
      <div className="min-w-0">
        <h2 className="truncate text-[22px] font-extrabold leading-tight tracking-tight text-foreground">{title}</h2>
        {subtitle && <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{subtitle}</p>}
      </div>
      {trailing && <span className="shrink-0 pb-0.5 text-[13px] font-semibold text-muted-foreground">{trailing}</span>}
    </div>
  );
}

function PhotoOrIcon({ spot, className, iconSize = 22, hero = false }: { spot: Spot; className: string; iconSize?: number; hero?: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = hero ? spotHeroPhoto(spot) : spotPhoto(spot);
  const meta = categoryMeta(spot.category) as { color: string };
  const Icon = categoryIcon(spot.category);
  if (src && !failed) {
    return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className={`${className} object-cover`} />;
  }
  return (
    <div
      className={`${className} grid place-items-center`}
      style={{ background: `linear-gradient(135deg, ${meta.color}2E, ${meta.color}14)`, color: meta.color }}
    >
      {spot.emoji ? <span style={{ fontSize: iconSize }}>{spot.emoji}</span> : <Icon size={iconSize} />}
    </div>
  );
}

function FeaturedCard({
  spot,
  selected,
  campusName,
  onClick,
}: {
  spot: Spot;
  selected: boolean;
  campusName?: string;
  onClick: () => void;
}) {
  const meta = categoryMeta(spot.category) as { color: string; label?: string };
  const Icon = categoryIcon(spot.category);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`ดูรายละเอียด ${spot.name}`}
      className={`group relative aspect-[4/5] w-[210px] shrink-0 snap-start overflow-hidden rounded-[26px] text-left shadow-md transition hover:-translate-y-0.5 hover:shadow-lg sm:w-[230px] ${
        selected ? 'ring-[3px] ring-primary' : ''
      }`}
    >
      <PhotoOrIcon spot={spot} hero className="absolute inset-0 size-full transition duration-300 group-hover:scale-105" iconSize={46} />
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
      <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
        <span className="inline-flex max-w-[75%] items-center gap-1 truncate rounded-full bg-[rgba(8,12,20,0.72)] px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur">
          <Icon size={12} style={{ color: meta.color }} />
          <span className="truncate">{spot.categoryLabel || meta.label || 'สถานที่'}</span>
        </span>
        {spot.rating && (
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[rgba(8,12,20,0.72)] px-2 py-1 text-[11px] font-bold text-amber backdrop-blur">
            <Star size={11} className="fill-current" />
            {spot.rating}
          </span>
        )}
      </div>
      <div className="absolute inset-x-0 bottom-0 p-3.5">
        <p className="line-clamp-2 text-[19px] font-extrabold leading-tight text-white drop-shadow">{spot.name}</p>
        <p className="mt-1 truncate text-xs text-white/80">
          {campusName}
          {spot.distance ? ` · ${spot.distance}` : ''}
        </p>
      </div>
    </button>
  );
}

function PlaceRow({
  spot,
  query,
  showUsage,
  campusName,
  selected,
  separated,
  onClick,
}: {
  spot: Spot;
  query: string;
  showUsage: boolean;
  campusName?: string;
  selected: boolean;
  separated: boolean;
  onClick: () => void;
}) {
  const meta = categoryMeta(spot.category) as { color: string; label?: string };
  const Icon = showUsage ? Flame : categoryIcon(spot.category);
  const usage = Number(spot.usageCount30d) || 0;
  const lead = showUsage ? `${usage.toLocaleString('th-TH')} นัดหมาย/ตี้ · 30 วัน` : spot.categoryLabel || meta.label || 'สถานที่';
  const segments = highlightSegments(spot.name, query) as { text: string; match: boolean }[];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected ? 'true' : undefined}
      className={`relative flex min-h-[76px] w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-muted/60 ${
        selected ? 'xl:bg-secondary/70' : ''
      }`}
    >
      <PhotoOrIcon spot={spot} className="size-14 shrink-0 rounded-xl" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-base font-semibold leading-snug text-foreground">
          {segments.map((part, i) =>
            part.match ? (
              <mark key={i} className="bg-transparent font-extrabold text-secondary-foreground">
                {part.text}
              </mark>
            ) : (
              <span key={i}>{part.text}</span>
            ),
          )}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Icon size={12} className="shrink-0" style={{ color: meta.color }} />
          <span className="truncate">
            {campusName ? `${campusName} · ` : ''}
            {lead}
            {spot.distance ? ` · ${spot.distance}` : ''}
          </span>
        </span>
      </span>
      {spot.rating && !showUsage && (
        <span className="hidden shrink-0 items-center gap-0.5 text-xs font-bold text-amber sm:inline-flex">
          <Star size={12} className="fill-current" />
          {spot.rating}
        </span>
      )}
      <ChevronRight size={15} className="shrink-0 text-muted-foreground" />
      {separated && <span aria-hidden className="absolute bottom-0 left-[84px] right-0 h-px bg-border" />}
    </button>
  );
}

function PlaceDetail({ spot, campusName, onClose }: { spot: Spot; campusName?: string; onClose?: () => void }) {
  const meta = categoryMeta(spot.category) as { color: string; label?: string };
  const Icon = categoryIcon(spot.category);
  return (
    <div>
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
        <PhotoOrIcon spot={spot} hero className="absolute inset-0 size-full" iconSize={54} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-black/45 text-white backdrop-blur"
          >
            <X size={18} />
          </button>
        )}
        {spot.placePhoto?.credit && (
          <span className="absolute bottom-2 right-3 text-[10px] text-white/80">ภาพ: {spot.placePhoto.credit}</span>
        )}
      </div>
      <div className="space-y-4 p-5">
        <div>
          <h3 className="text-[22px] font-extrabold leading-tight text-foreground">{spot.name}</h3>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1" style={{ backgroundColor: `${meta.color}1F`, color: meta.color }}>
              <Icon size={12} />
              {spot.categoryLabel || meta.label || 'สถานที่'}
            </span>
            {campusName && (
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-secondary-foreground">
                <Landmark size={12} />
                {campusName}
              </span>
            )}
            {spot.rating && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber/15 px-2.5 py-1 text-amber">
                <Star size={12} className="fill-current" />
                {spot.rating}
              </span>
            )}
          </div>
        </div>

        {spot.description && <p className="text-sm leading-relaxed text-foreground">{spot.description}</p>}

        {(spot.busyTime || spot.usageCount30d) && (
          <div className="overflow-hidden rounded-2xl bg-background ring-1 ring-border/70">
            {spot.busyTime && (
              <InfoRow icon={<Clock size={15} className="text-coral" />} label="ช่วงคนเยอะ" value={spot.busyTime.replace(/^คนเยอะช่วง\s*/, '')} />
            )}
            {spot.usageCount30d ? (
              <InfoRow
                icon={<Flame size={15} className="text-coral" />}
                label="นัดหมาย/ตี้ใน 30 วัน"
                value={`${spot.usageCount30d.toLocaleString('th-TH')} ครั้ง`}
              />
            ) : null}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <MeetupPlanner spot={spot} />
          <a
            href={externalMapUrl(spot)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-card px-4 py-2.5 text-xs font-bold text-foreground ring-1 ring-border transition hover:bg-muted active:scale-95"
          >
            <ExternalLink size={13} />
            เปิดใน Google Maps
          </a>
        </div>
      </div>
    </div>
  );
}

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-2.5 text-sm last:border-b-0">
      <span className="flex items-center gap-2 text-muted-foreground">
        {icon}
        {label}
      </span>
      <span className="font-semibold text-foreground">{value}</span>
    </div>
  );
}

function PlaceSheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="รายละเอียดสถานที่"
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 sm:items-center sm:p-6 xl:hidden"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="cm-fade-up max-h-[90dvh] w-full overflow-y-auto rounded-t-[28px] bg-card pb-[env(safe-area-inset-bottom)] shadow-2xl scrollbar-subtle sm:max-w-lg sm:rounded-[28px]">
        <div className="sticky top-0 z-10 flex justify-center bg-transparent pt-2">
          <span className="h-1.5 w-10 rounded-full bg-white/80 shadow" />
        </div>
        <div className="-mt-3.5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

function EmptyPlaces({ searching, query, onShowAll }: { searching: boolean; query: string; onShowAll: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[26px] bg-card px-6 py-12 text-center shadow-[0_1px_3px_rgba(29,41,66,0.06)]">
      <span className="grid size-14 place-items-center rounded-full bg-secondary text-secondary-foreground">
        <Search size={24} />
      </span>
      <p className="text-base font-bold text-foreground">{searching ? `ไม่พบ "${query}"` : 'ยังไม่มีสถานที่ในหมวดนี้'}</p>
      <p className="max-w-xs text-sm text-muted-foreground">ลองใช้คำอื่น หรือดูสถานที่ทั้งหมดในวิทยาเขต</p>
      <button type="button" onClick={onShowAll} className="rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground">
        ดูทั้งหมด
      </button>
    </div>
  );
}

function MeetupPlanner({ spot }: { spot: Spot }) {
  const days = useMemo(() => upcomingDays(7), []);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(days[0].value);
  const [start, setStart] = useState('');
  const [duration, setDuration] = useState(120);
  const [people, setPeople] = useState(MEETUP_PEOPLE_MIN);
  const [note, setNote] = useState('');
  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const startOptions = useMemo(() => startTimeOptions(date), [date]);
  const effectiveStart = startOptions.includes(start) ? start : startOptions[0] ?? '';
  const end = effectiveStart ? endTimeFor(effectiveStart, duration) : null;
  const validation = end
    ? validateMeetupSchedule({ date, startTime: effectiveStart, endTime: end })
    : { ok: false as const, message: 'วันนี้ไม่มีเวลาว่างแล้ว เลือกวันอื่นนะ' };

  const submit = async () => {
    if (!validation.ok || !end || phase === 'saving') return;
    setPhase('saving');
    setMessage('');
    try {
      await saveMyMeetup(
        { id: spot.id, name: spot.name, category: spot.category, categoryLabel: spot.categoryLabel, emoji: spot.emoji, description: spot.description, busyTime: spot.busyTime, latitude: spot.latitude, longitude: spot.longitude },
        { date, startTime: effectiveStart, endTime: end, maxPeople: people, message: note.trim() },
      );
      setPhase('saved');
      setOpen(false);
    } catch (failure) {
      setMessage(errorMessage(failure));
      setPhase('error');
    }
  };

  if (!open) {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground shadow-sm shadow-primary/30 transition hover:bg-primary/90 active:scale-95"
        >
          <CalendarClock size={14} />
          {phase === 'saved' ? 'ตั้งนัดใหม่ที่จุดนี้' : 'ตั้งนัดที่จุดนี้'}
        </button>
        {phase === 'saved' && (
          <p className="w-full rounded-xl bg-green-soft px-3 py-2 text-xs font-semibold text-green">
            บันทึกนัดแล้ว เพื่อนจะเห็นนัดนี้ในโปรไฟล์ของคุณ
          </p>
        )}
      </>
    );
  }

  const field = 'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-primary';
  return (
    <div className="w-full space-y-3 rounded-2xl bg-background p-4 ring-1 ring-border/70">
      <p className="text-sm font-bold text-foreground">ตั้งนัดที่ {spot.name}</p>
      <label className="block text-xs text-muted-foreground">
        วัน
        <select value={date} onChange={(e) => setDate(e.target.value)} className={field}>
          {days.map((day) => (
            <option key={day.value} value={day.value}>{day.label} ({day.value})</option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-muted-foreground">
          เวลาเริ่ม
          <select value={effectiveStart} onChange={(e) => setStart(e.target.value)} className={field}>
            {startOptions.map((time) => (
              <option key={time} value={time}>{time}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-muted-foreground">
          ระยะเวลา
          <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className={field}>
            {MEETUP_DURATION_OPTIONS.map((minutes) => (
              <option key={minutes} value={minutes}>{minutes / 60 >= 1 ? `${minutes / 60} ชม.` : `${minutes} นาที`}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-xs text-muted-foreground">
        จำนวนคน (รวมเจ้าของ) <span className="font-bold text-foreground">{people} คน</span>
        <input type="range" min={MEETUP_PEOPLE_MIN} max={MEETUP_PEOPLE_MAX} value={people} onChange={(e) => setPeople(Number(e.target.value))} className="mt-1 w-full accent-[var(--primary)]" />
      </label>
      <label className="block text-xs text-muted-foreground">
        ข้อความถึงเพื่อน (ไม่บังคับ)
        <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className={field} />
      </label>
      {!validation.ok && <p className="text-xs text-muted-foreground">{validation.message}</p>}
      {message && <p className="text-xs text-destructive">{message}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => void submit()} disabled={!validation.ok || phase === 'saving'} className="flex-1 rounded-full bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground disabled:opacity-40">
          {phase === 'saving' ? 'กำลังบันทึก…' : 'สร้างนัดหมาย'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-full px-4 py-2.5 text-xs font-bold text-muted-foreground ring-1 ring-border">
          ยกเลิก
        </button>
      </div>
    </div>
  );
}
