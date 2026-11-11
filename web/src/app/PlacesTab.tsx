import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, ExternalLink, MapPin, Search, Star } from 'lucide-react';
import { errorMessage, rpc } from './api';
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
import { SPOT_CATEGORIES, categoryMeta, countByCategory } from '../../../src/components/activities/categories.js';
import { externalMapUrl, getSpotCoordinates } from '../../../src/utils/mapCoordinates.js';
import { filterActivitySpots } from '../../../src/utils/spotSearch.mjs';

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
  latitude?: number | string;
  longitude?: number | string;
};

type Campus = { id?: string; name?: string; latitude?: number; longitude?: number };

type SpotsResult = { spots?: Spot[]; campus?: Campus | null };

export function PlacesTab() {
  const [spots, setSpots] = useState<Spot[]>([]);
  const [campus, setCampus] = useState<Campus | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
  const visibleSpots: Spot[] = useMemo(
    () => filterActivitySpots(spots, { query, category }),
    [spots, query, category],
  );
  const selectedSpot = visibleSpots.find((spot) => spot.id === selectedId) ?? visibleSpots[0] ?? null;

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

  if (status === 'loading') {
    return <div className="p-6 text-center text-xs text-muted-foreground">กำลังโหลดสถานที่…</div>;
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

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 pb-28 md:p-6 md:pb-10 lg:px-8 lg:py-6">
      <section className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">สถานที่จริงใน{campus.name || 'วิทยาเขตของคุณ'}</h2>
            <p className="text-[11px] text-muted-foreground">{visibleSpots.length} แห่ง · แตะหมุดบนแผนที่เพื่อดูรายละเอียด</p>
          </div>
          <label className="flex items-center gap-2 rounded-full border border-border bg-background px-3.5 py-2 sm:w-72">
            <Search size={15} className="text-muted-foreground" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ค้นหาสถานที่หรือกิจกรรม"
              aria-label="ค้นหาสถานที่หรือกิจกรรม"
              className="w-full bg-transparent text-sm outline-none"
            />
          </label>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-subtle" role="group" aria-label="หมวดหมู่สถานที่">
          {SPOT_CATEGORIES.map((item) => {
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(item.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground'
                }`}
              >
                {item.label}
                <span className={active ? 'opacity-80' : 'opacity-60'}>{counts[item.id] ?? 0}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="space-y-3">
          {visibleSpots.length === 0 ? (
            <div className="rounded-3xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              {query.trim() ? `ไม่พบสถานที่ที่ตรงกับ "${query.trim()}"` : 'ยังไม่มีสถานที่ในหมวดนี้'}
            </div>
          ) : (
            visibleSpots.map((spot) => {
              const meta = categoryMeta(spot.category);
              const active = selectedSpot?.id === spot.id;
              return (
                <button
                  key={spot.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedId(spot.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl border bg-card p-3.5 text-left shadow-2xs transition active:scale-[0.99] ${
                    active ? 'border-primary ring-1 ring-primary/30' : 'border-border hover:border-primary/40'
                  }`}
                >
                  <span
                    className="grid size-11 shrink-0 place-items-center rounded-xl text-lg"
                    style={{ backgroundColor: `${meta.color}1F` }}
                  >
                    {spot.emoji || <MapPin size={18} style={{ color: meta.color }} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-foreground">{spot.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{spot.categoryLabel || 'สถานที่'}</span>
                  </span>
                  {spot.rating && (
                    <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400">
                      <Star size={12} className="fill-current" />
                      {spot.rating}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </section>

        <section className="space-y-4 xl:sticky xl:top-6">
          <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-xs">
            <InteractiveSlippyMap
              centerLat={campus.latitude}
              centerLng={campus.longitude}
              height={380}
              markers={markers}
              selectedId={selectedSpot?.id ?? null}
              onSelectMarker={(marker) => setSelectedId(marker.id)}
            />
          </div>

          {selectedSpot && (
            <div className="space-y-3 rounded-3xl border border-border bg-card p-5 shadow-xs">
              <div className="flex items-start gap-3">
                <span
                  className="grid size-12 shrink-0 place-items-center rounded-2xl text-xl"
                  style={{ backgroundColor: `${categoryMeta(selectedSpot.category).color}1F` }}
                >
                  {selectedSpot.emoji || <MapPin size={20} style={{ color: categoryMeta(selectedSpot.category).color }} />}
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-foreground">{selectedSpot.name}</h3>
                  <p className="text-xs text-muted-foreground">{selectedSpot.categoryLabel || 'สถานที่'}</p>
                </div>
              </div>
              {selectedSpot.description && <p className="text-sm leading-relaxed text-foreground">{selectedSpot.description}</p>}
              <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                {selectedSpot.busyTime && <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">{selectedSpot.busyTime}</span>}
                {selectedSpot.usageCount30d ? (
                  <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">
                    {selectedSpot.usageCount30d.toLocaleString('th-TH')} นัดหมาย/ตี้ · 30 วัน
                  </span>
                ) : null}
              </div>
              <MeetupPlanner key={selectedSpot.id} spot={selectedSpot} />
              <a
                href={externalMapUrl(selectedSpot)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition active:scale-95"
              >
                <ExternalLink size={13} />
                เปิดใน Google Maps
              </a>
            </div>
          )}
        </section>
      </div>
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
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-4 py-2 text-xs font-bold text-primary transition active:scale-95"
      >
        <CalendarClock size={13} />
        {phase === 'saved' ? 'ตั้งนัดใหม่ที่จุดนี้' : 'ตั้งนัดที่จุดนี้'}
      </button>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-background/60 p-4">
      <p className="text-xs font-bold text-foreground">ตั้งนัดที่ {spot.name}</p>
      <label className="block text-[11px] text-muted-foreground">
        วัน
        <select value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm">
          {days.map((day) => (
            <option key={day.value} value={day.value}>{day.label} ({day.value})</option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-[11px] text-muted-foreground">
          เวลาเริ่ม
          <select value={effectiveStart} onChange={(e) => setStart(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm">
            {startOptions.map((time) => (
              <option key={time} value={time}>{time}</option>
            ))}
          </select>
        </label>
        <label className="block text-[11px] text-muted-foreground">
          ระยะเวลา
          <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm">
            {MEETUP_DURATION_OPTIONS.map((minutes) => (
              <option key={minutes} value={minutes}>{minutes / 60 >= 1 ? `${minutes / 60} ชม.` : `${minutes} นาที`}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-[11px] text-muted-foreground">
        จำนวนคน (รวมเจ้าของ) {people} คน
        <input type="range" min={MEETUP_PEOPLE_MIN} max={MEETUP_PEOPLE_MAX} value={people} onChange={(e) => setPeople(Number(e.target.value))} className="mt-1 w-full" />
      </label>
      <label className="block text-[11px] text-muted-foreground">
        ข้อความถึงเพื่อน (ไม่บังคับ)
        <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm" />
      </label>
      {!validation.ok && <p className="text-xs text-muted-foreground">{validation.message}</p>}
      {message && <p className="text-xs text-destructive">{message}</p>}
      {phase === 'saved' && <p className="text-xs text-primary">บันทึกนัดแล้ว เพื่อนจะเห็นนัดนี้ในโปรไฟล์ของคุณ</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => void submit()} disabled={!validation.ok || phase === 'saving'} className="flex-1 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40">
          {phase === 'saving' ? 'กำลังบันทึก…' : 'สร้างนัดหมาย'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-border px-4 py-2 text-xs font-bold text-muted-foreground">
          ยกเลิก
        </button>
      </div>
    </div>
  );
}