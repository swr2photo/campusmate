import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { InteractiveSlippyMap, type SlippyMapMarker } from '../components/InteractiveSlippyMap';
import { PLACE_CATEGORIES, canonicalPlaceCategory, categoryMeta } from '../../../src/components/activities/categories.js';
import { campusHoldsSpot, distanceMeters, isNearCampus, isWithinCampus } from '../../../src/utils/campusRadius.js';
import { getSpotCoordinates } from '../../../src/utils/mapCoordinates.js';
import { getSpotCampusLabel } from '../../../src/utils/placeDetails.js';
import { isSelectableCampusPlace, placeSelectionScope } from '../../../src/utils/placeSelection.mjs';
import { rpc, errorMessage } from './api';
import { categoryLucideIcon, type CampusInfo, type PartySpotOption } from './partyHelpers';
import { PartyPhoto } from './PartyPhoto';

type RemotePrediction = {
  placeId: string;
  name: string;
};

type ResolvedRemotePlace = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  campusId?: string;
  campusName?: string;
  scope?: string;
  offCampus?: boolean;
};

type AppointmentPlacePickerModalProps = {
  open: boolean;
  spots: PartySpotOption[];
  campus: CampusInfo | null;
  initialSpot: PartySpotOption | null;
  onSelect: (spot: PartySpotOption) => void;
  onClose: () => void;
};

const FILTERS = [{ id: 'all', label: 'ทั้งหมด' }, ...PLACE_CATEGORIES];

function pointOf(spot: PartySpotOption | CampusInfo | null | undefined): { latitude: number; longitude: number } | null {
  if (!spot) return null;
  return getSpotCoordinates(spot) as { latitude: number; longitude: number } | null;
}

function formatDistanceLabel(point: { latitude: number; longitude: number } | null, campus: CampusInfo | null): string {
  const meters = distanceMeters(campus, point);
  if (!Number.isFinite(meters)) return 'สถานที่ของวิทยาเขตนี้';
  return meters < 1000
    ? `${Math.round(meters / 10) * 10} ม. จากกลางวิทยาเขต`
    : `${(meters / 1000).toFixed(1)} กม. จากกลางวิทยาเขต`;
}

function canUseSpot(campus: CampusInfo | null, spot: PartySpotOption | null, scope: 'campus' | 'offCampus'): boolean {
  if (!spot) return false;
  if (campus?.radiusMeters) {
    return Boolean(isSelectableCampusPlace(campus, spot, scope));
  }
  return scope === 'offCampus'
    ? spot.location?.kind === 'google'
    : Boolean(spot.id && spot.location?.scope !== 'offCampus');
}

function holdsSpot(campus: CampusInfo | null, spot: PartySpotOption): boolean {
  if (!campus) return true;
  if (campus.radiusMeters) {
    return Boolean(campusHoldsSpot(campus, spot));
  }
  return !spot.campusId || !campus.id || spot.campusId === campus.id;
}

/**
 * 100% parity port of `src/components/AppointmentPlacePicker.js` for web:
 * interactive map with pin drop + campus spots + Google Places search (in-campus / 10km off-campus).
 */
export function AppointmentPlacePickerModal({
  open,
  spots,
  campus,
  initialSpot,
  onSelect,
  onClose,
}: AppointmentPlacePickerModalProps) {
  const [scope, setScope] = useState<'campus' | 'offCampus'>('campus');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [remote, setRemote] = useState<RemotePrediction[]>([]);
  const [selection, setSelection] = useState<PartySpotOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const requestVersion = useRef(0);
  const scopeKeyRef = useRef('');

  const scopeKey = `${campus?.id || ''}:${scope}`;
  scopeKeyRef.current = scopeKey;

  useEffect(() => {
    if (!open) return;
    requestVersion.current += 1;
    const nextScope = (placeSelectionScope(initialSpot) as 'campus' | 'offCampus') || 'campus';
    setScope(nextScope);
    setSelection(canUseSpot(campus, initialSpot, nextScope) ? initialSpot : null);
    setQuery('');
    setCategory('all');
    setRemote([]);
    setError('');
    setBusy(false);
    setSearching(false);
    setSheetExpanded(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      requestVersion.current += 1;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, initialSpot?.id, campus?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setRemote([]);
    setSearching(false);
    if (!open || !campus || query.trim().length < 2) return;
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await rpc<{ places?: RemotePrediction[] }>('searchCampusPlaces', {
          query: query.trim(),
          scope,
        });
        if (active) {
          setRemote(res?.places || []);
          setError('');
        }
      } catch {
        if (active) {
          setRemote([]);
          setError('ค้นหาสถานที่ไม่ได้ กรุณาลองอีกครั้ง หรือเลือกจากรายการวิทยาเขต');
        }
      } finally {
        if (active) setSearching(false);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, open, campus?.id, scope]); // eslint-disable-line react-hooks/exhaustive-deps

  const campusPlaces = useMemo(
    () => (scope === 'campus' ? spots.filter((spot) => holdsSpot(campus, spot)) : []),
    [spots, campus, scope],
  );

  const localSpots = useMemo(() => {
    const q = query.trim().toLowerCase();
    return campusPlaces.filter(
      (spot) =>
        (category === 'all' || canonicalPlaceCategory(spot.category) === category) &&
        (!q || String(spot.name || '').toLowerCase().includes(q)),
    );
  }, [campusPlaces, category, query]);

  const campusPoint = pointOf(campus);
  const selectedPoint = pointOf(selection);
  const selectionAllowed = canUseSpot(campus, selection, scope);
  const isPin = selection?.location?.kind === 'pin';

  const mapMarkers = useMemo<SlippyMapMarker[]>(() => {
    const list: SlippyMapMarker[] = localSpots.flatMap((spot) => {
      const point = pointOf(spot);
      return point
        ? [
            {
              id: spot.id,
              name: spot.name,
              latitude: point.latitude,
              longitude: point.longitude,
              emoji: spot.emoji,
              category: spot.category,
              categoryLabel: spot.categoryLabel,
            },
          ]
        : [];
    });
    if (selection && selectedPoint && !list.some((m) => m.id === selection.id) && !isPin) {
      list.push({
        id: selection.id,
        name: selection.name,
        latitude: selectedPoint.latitude,
        longitude: selectedPoint.longitude,
        categoryLabel: selection.categoryLabel,
      });
    }
    return list;
  }, [localSpots, selection, selectedPoint, isPin]);

  const choose = (spot: PartySpotOption) => {
    if (!canUseSpot(campus, spot, scope)) return;
    setSelection(spot);
    setError('');
  };

  const handleSelectMarker = (marker: SlippyMapMarker) => {
    const found = localSpots.find((s) => s.id === marker.id);
    if (found) choose(found);
  };

  const handleMapClick = (latitude: number, longitude: number) => {
    if (!campus) return;
    if (scope === 'offCampus') {
      setError('โหมดนอกมหาวิทยาลัยให้ค้นหาและเลือกสถานที่สาธารณะจากรายการ');
      return;
    }
    if (campus.radiusMeters && !isWithinCampus(campus, { latitude, longitude })) {
      setError('จุดที่ปักต้องอยู่ภายในขอบเขตวิทยาเขตของคุณ');
      return;
    }
    choose({
      id: `pin-${latitude.toFixed(6)}-${longitude.toFixed(6)}`,
      name: 'จุดที่ปักหมุด',
      latitude,
      longitude,
      campusId: campus.id,
      campusName: campus.name,
      location: {
        kind: 'pin',
        latitude,
        longitude,
        name: 'จุดที่ปักหมุด',
        scope: 'campus',
        campusId: campus.id,
      },
    });
  };

  const selectRemote = async (item: RemotePrediction) => {
    if (!campus || busy) return;
    const expectedKey = scopeKey;
    const version = ++requestVersion.current;
    setBusy(true);
    setError('');
    try {
      const result = await rpc<ResolvedRemotePlace>('resolveCampusPlace', {
        placeId: item.placeId,
        scope,
      });
      if (version !== requestVersion.current || expectedKey !== scopeKeyRef.current) return;
      if (campus.radiusMeters) {
        const inside =
          scope === 'offCampus' ? isNearCampus(campus, result) : isWithinCampus(campus, result);
        if (!inside) throw new Error('สถานที่อยู่นอกขอบเขตที่เลือก');
      }
      choose({
        id: `google-${item.placeId}`,
        name: result.name,
        latitude: result.latitude,
        longitude: result.longitude,
        campusId: campus.id,
        campusName: campus.name,
        location: {
          kind: 'google',
          placeId: item.placeId,
          scope,
          offCampus: scope === 'offCampus',
          campusId: campus.id,
        },
      });
    } catch (reason) {
      if (version === requestVersion.current) {
        setError(errorMessage(reason) || 'เลือกสถานที่ไม่ได้');
      }
    } finally {
      if (version === requestVersion.current) setBusy(false);
    }
  };

  const switchScope = (next: 'campus' | 'offCampus') => {
    requestVersion.current += 1;
    setScope(next);
    setSelection(null);
    setRemote([]);
    setQuery('');
    setError('');
    setBusy(false);
    setSearching(false);
  };

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="เลือกสถานที่นัดหมาย"
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="cm-fade-up relative flex h-[92dvh] w-full max-w-[540px] flex-col overflow-hidden rounded-t-[28px] bg-background shadow-2xl sm:h-[88dvh] sm:rounded-[28px]">
        {/* Top Interactive Map Area */}
        <div
          className="relative shrink-0 overflow-hidden bg-muted transition-[height] duration-300"
          style={{ height: sheetExpanded ? 116 : 248 }}
        >
          {campusPoint ? (
            <InteractiveSlippyMap
              centerLat={selectedPoint?.latitude ?? campusPoint.latitude}
              centerLng={selectedPoint?.longitude ?? campusPoint.longitude}
              initialZoom={16}
              height={sheetExpanded ? 116 : 248}
              markers={mapMarkers}
              selectedId={selection?.id ?? null}
              activePin={
                isPin && selectedPoint
                  ? { lat: selectedPoint.latitude, lng: selectedPoint.longitude, label: 'จุดที่ปักหมุด' }
                  : null
              }
              onSelectMarker={handleSelectMarker}
              onMapClick={handleMapClick}
            />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 bg-muted p-6 text-center text-xs text-muted-foreground">
              <MapPin size={24} className="text-muted-foreground" />
              แผนที่ยังไม่พร้อม เลือกสถานที่จากรายการด้านล่างได้
            </div>
          )}

          {/* Top Bar Over Map */}
          <div className="pointer-events-none absolute inset-x-3 top-3 z-[65] flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าเลือกสถานที่"
              className="pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full bg-card text-foreground shadow-lg ring-1 ring-border/50 transition hover:bg-muted active:scale-95"
            >
              <ChevronDown size={20} />
            </button>
            <div className="pointer-events-auto flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-card px-3.5 shadow-lg ring-1 ring-border/50">
              <Search size={17} className="shrink-0 text-muted-foreground" />
              <input
                value={query}
                onFocus={() => setSheetExpanded(true)}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={
                  scope === 'offCampus'
                    ? 'ค้นหาสถานที่สาธารณะใกล้วิทยาเขต'
                    : 'ค้นหาสถานที่ในวิทยาเขตของคุณ'
                }
                aria-label="ค้นหาสถานที่"
                className="min-w-0 flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted-foreground"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="ล้างคำค้นหา"
                  className="grid size-6 shrink-0 place-items-center rounded-full bg-muted-foreground/25 text-card transition hover:bg-muted-foreground/40"
                >
                  <X size={13} strokeWidth={2.75} />
                </button>
              ) : null}
            </div>
          </div>

          {!sheetExpanded && campusPoint ? (
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-[65] -translate-x-1/2 whitespace-nowrap rounded-full bg-card/95 px-3 py-1.5 text-[11.5px] font-bold text-foreground shadow-md backdrop-blur-sm">
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={13} className="text-primary" />
                {scope === 'offCampus'
                  ? 'เลือกสถานที่สาธารณะจากผลค้นหา'
                  : 'แตะหมุดเพื่อเลือก หรือปักหมุดภายในวิทยาเขต'}
              </span>
            </div>
          ) : null}
        </div>

        {/* Lower Sheet Panel */}
        <div className="-mt-4 z-[70] flex min-h-0 flex-1 flex-col rounded-t-[24px] bg-background shadow-[0_-4px_18px_rgba(0,0,0,0.12)]">
          {/* Drag handle + Scope Switcher */}
          <div className="shrink-0 px-4 pt-2">
            <button
              type="button"
              onClick={() => setSheetExpanded((prev) => !prev)}
              aria-label={sheetExpanded ? 'ย่อรายการสถานที่' : 'ขยายรายการสถานที่'}
              className="mx-auto flex h-6 w-24 items-center justify-center"
            >
              <span className="h-1.5 w-10 rounded-full bg-border" />
            </button>

            <div className="grid grid-cols-2 gap-2 pb-2 pt-1">
              {[
                { id: 'campus' as const, label: 'ในวิทยาเขต' },
                { id: 'offCampus' as const, label: 'นอกมหาวิทยาลัย' },
              ].map((item) => {
                const active = scope === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!campus}
                    onClick={() => switchScope(item.id)}
                    className={`min-h-[42px] rounded-full px-3 text-[13.5px] font-bold transition ${
                      active
                        ? 'bg-secondary text-primary ring-1 ring-primary/30'
                        : 'bg-card text-foreground ring-1 ring-border hover:bg-muted'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <p className="pb-2 text-[12px] leading-relaxed text-muted-foreground">
              {campus
                ? `${campus.name || 'วิทยาเขต'} · ${
                    scope === 'offCampus'
                      ? 'สถานที่สาธารณะ ภายใน 10 กม. นัดต่างมหาวิทยาลัยได้โดยไม่เปลี่ยนวิทยาเขต'
                      : 'แสดงเฉพาะสถานที่ในวิทยาเขตของคุณ'
                  }`
                : 'ยังไม่มีข้อมูลวิทยาเขต กรุณาตรวจสอบวิทยาเขตในตั้งค่า'}
            </p>
          </div>

          {/* Horizontal Category Filter Row */}
          <div className="flex shrink-0 gap-2 overflow-x-auto px-4 pb-2.5 scrollbar-none">
            {FILTERS.map((item) => {
              const active = category === item.id;
              const meta = categoryMeta(item.id) as { color?: string };
              const Icon = categoryLucideIcon(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={`flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-bold transition active:scale-95 ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-foreground hover:bg-muted'
                  }`}
                >
                  <Icon
                    size={14}
                    style={{ color: active ? 'currentColor' : meta.color || 'var(--muted-foreground)' }}
                  />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Results List */}
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-6 scrollbar-subtle">
            {error ? (
              <div className="rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-[13px] font-semibold text-destructive">
                {error}
              </div>
            ) : null}

            {searching ? (
              <div className="flex items-center gap-2 py-2.5 text-[13px] text-muted-foreground">
                <Loader2 size={16} className="animate-spin text-primary" />
                กำลังค้นหาสถานที่…
              </div>
            ) : null}

            {localSpots.length > 0 ? (
              <p className="pt-1 text-[12px] font-extrabold text-muted-foreground">
                สถานที่ใน{campus?.name || 'วิทยาเขต'} · {localSpots.length} แห่ง
              </p>
            ) : null}

            {localSpots.map((spot) => {
              const meta = categoryMeta(spot.category) as { color?: string; label?: string };
              const Icon = categoryLucideIcon(spot.category);
              const campusLabel = getSpotCampusLabel(spot, campus);
              const selected = selection?.id === spot.id;
              const thumb = spot.placePhoto?.thumbnailUrl || spot.placePhoto?.url;
              return (
                <button
                  key={spot.id}
                  type="button"
                  onClick={() => choose(spot)}
                  className={`flex min-h-[64px] w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition ${
                    selected
                      ? 'border-primary bg-secondary/75'
                      : 'border-border bg-card hover:border-primary/40'
                  }`}
                >
                  <PartyPhoto
                    compact
                    photoUrl={thumb}
                    spotName={spot.name}
                    category={spot.category}
                    className="size-12 shrink-0 rounded-xl"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] font-bold text-foreground">{spot.name}</p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-muted-foreground">
                      <Icon size={12} style={{ color: meta.color }} className="shrink-0" />
                      <span className="truncate">
                        {campusLabel ? `${campusLabel} · ` : ''}
                        {spot.categoryLabel || meta.label || 'สถานที่'} ·{' '}
                        {formatDistanceLabel(pointOf(spot), campus)}
                      </span>
                    </p>
                  </div>
                  {selected ? (
                    <CheckCircle2 size={22} className="shrink-0 text-primary" />
                  ) : (
                    <Circle size={22} className="shrink-0 text-border" />
                  )}
                </button>
              );
            })}

            {!searching && localSpots.length === 0 && remote.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-muted-foreground">
                {!campus
                  ? 'เลือกวิทยาเขตของคุณในตั้งค่าก่อนค้นหาสถานที่'
                  : scope === 'offCampus' && !query.trim()
                    ? 'พิมพ์ชื่อคาเฟ่ ร้านอาหาร ห้องสมุด หรือสวนสาธารณะที่ต้องการนัด'
                    : query.trim()
                      ? 'ไม่พบสถานที่ในขอบเขตนี้ ลองใช้ชื่ออื่น'
                      : 'ยังไม่มีสถานที่ในหมวดนี้ของวิทยาเขตคุณ'}
              </p>
            ) : null}

            {remote.length > 0 ? (
              <>
                <p className="pt-2 text-[12px] font-extrabold text-muted-foreground">
                  ผลค้นหาจาก Google Maps
                </p>
                {remote.map((place) => (
                  <button
                    key={place.placeId}
                    type="button"
                    disabled={busy}
                    onClick={() => void selectRemote(place)}
                    className="flex min-h-[60px] w-full items-center gap-3 rounded-2xl border border-border bg-card p-2.5 text-left transition hover:border-primary/40"
                  >
                    <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
                      <Search size={18} />
                    </div>
                    <p className="line-clamp-2 min-w-0 flex-1 text-[14px] font-bold text-foreground">
                      {place.name}
                    </p>
                    <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </>
            ) : null}
          </div>

          {/* Sticky Bottom Selection Confirm Bar */}
          {selection ? (
            <div className="shrink-0 space-y-2.5 border-t border-border bg-card px-4 py-3.5 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
              <div className="flex items-center gap-3">
                {isPin ? (
                  <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
                    <MapPin size={20} />
                  </div>
                ) : (
                  <PartyPhoto
                    compact
                    photoUrl={selection.placePhoto?.thumbnailUrl || selection.placePhoto?.url}
                    spotName={selection.name}
                    category={selection.category}
                    className="size-12 shrink-0 rounded-xl"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14.5px] font-bold text-foreground">{selection.name}</p>
                  <p className="truncate text-[12px] text-muted-foreground">
                    {formatDistanceLabel(selectedPoint, campus)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={!selectionAllowed || busy}
                onClick={() => {
                  if (selectionAllowed) onSelect(selection);
                }}
                className="flex h-[50px] w-full items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-extrabold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-[0.99] disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <>
                    <CheckCircle2 size={18} />
                    ใช้สถานที่นี้
                  </>
                )}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
