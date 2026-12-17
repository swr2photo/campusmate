import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  Loader2,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Minus,
  Moon,
  Plus,
  Send,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Users,
} from 'lucide-react';
import { Mascot } from '@/components/mascot';
import { categoryMeta } from '../../../src/components/activities/categories.js';
import { campusHoldsSpot } from '../../../src/utils/campusRadius.js';
import { isSelectableCampusPlace, placeSelectionScope } from '../../../src/utils/placeSelection.mjs';
import { validatePartySchedule } from '../../../src/utils/partySchedule.js';
import {
  DAY_PERIODS,
  DURATION_OPTIONS,
  PEOPLE_MAX,
  PEOPLE_MIN,
  defaultPlan,
  durationLabel,
  endTimeFor,
  nearestStart,
  noteSuggestions,
  periodOf,
  periodStart,
  startTimeOptions,
  upcomingDays,
} from '../../../src/utils/meetupPlanner.mjs';
import { AppointmentPlacePickerModal } from './AppointmentPlacePickerModal';
import { errorMessage, rpc } from './api';
import { categoryLucideIcon, type CampusInfo, type PartySpotOption } from './partyHelpers';
import { PartyPhoto } from './PartyPhoto';

type PlannerDay = {
  value: string;
  weekday: string;
  day: number;
  month: string;
  relative: string;
  label: string;
};

type DayPeriodItem = {
  id: string;
  label: string;
  start: string;
  from: number;
  to: number;
  icon: string;
};

type MeetupComposerModalProps = {
  open: boolean;
  spots: PartySpotOption[];
  campus: CampusInfo | null;
  initialSpot?: PartySpotOption | null;
  onClose: () => void;
  onCreated?: () => void | Promise<void>;
};

const NOTE_MAX = 140;
const SUCCESS_HOLD_MS = 1300;

function periodLucideIcon(id: string) {
  if (id === 'morning') return Sunrise;
  if (id === 'afternoon') return Sun;
  if (id === 'evening') return Sunset;
  return Moon;
}

function isPlaceAllowedForComposer(campus: CampusInfo | null, spot: PartySpotOption | null): boolean {
  if (!spot) return false;
  if (campus?.radiusMeters) {
    return Boolean(isSelectableCampusPlace(campus, spot, placeSelectionScope(spot)));
  }
  return Boolean(spot.id);
}

/**
 * 100% parity port of mobile `src/components/meetup/MeetupComposer.js` ("นัดหมายใหม่" / เปิดตี้ใหม่ popup).
 */
export function MeetupComposerModal({
  open,
  spots,
  campus,
  initialSpot = null,
  onClose,
  onCreated,
}: MeetupComposerModalProps) {
  const [spot, setSpot] = useState<PartySpotOption | null>(null);
  const [days, setDays] = useState<PlannerDay[]>(() => upcomingDays() as PlannerDay[]);
  const [date, setDate] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [duration, setDuration] = useState<number>(120);
  const [people, setPeople] = useState<number>(PEOPLE_MIN);
  const [note, setNote] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [phase, setPhase] = useState<'editing' | 'submitting' | 'done'>('editing');
  const [error, setError] = useState('');
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const now = Date.now();
    const nextDays = upcomingDays(7, now) as PlannerDay[];
    const plan = defaultPlan(now, nextDays);
    setDays(nextDays);
    setSpot(isPlaceAllowedForComposer(campus, initialSpot) ? initialSpot : null);
    setDate(plan.date);
    setStart(plan.start);
    setDuration(plan.duration);
    setPeople(PEOPLE_MIN);
    setNote('');
    setPickerOpen(false);
    setPhase('editing');
    setError('');
  }, [open, initialSpot?.id, campus?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pickerOpen && phase === 'editing') {
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, pickerOpen, phase, onClose]);

  const startOptions = useMemo<string[]>(() => {
    void phase;
    return date ? (startTimeOptions(date) as string[]) : [];
  }, [date, phase]);

  const openDays = useMemo(
    () => new Set(days.filter((d) => (startTimeOptions(d.value) as string[]).length > 0).map((d) => d.value)),
    [days],
  );

  useEffect(() => {
    if (!date) return;
    const next = nearestStart(startOptions, start || '09:00') as string | null;
    if (next !== start) setStart(next);
  }, [date, start, startOptions]);

  const end = start ? (endTimeFor(start, duration) as string | null) : null;

  const validation = useMemo(() => {
    if (!spot) return { ok: false, message: '' };
    if (!isPlaceAllowedForComposer(campus, spot)) {
      return { ok: false, message: 'สถานที่ไม่อยู่ในขอบเขตวิทยาเขตที่เลือก กรุณาเลือกใหม่' };
    }
    if (!start) return { ok: false, message: 'วันนี้ไม่มีเวลาว่างแล้ว เลือกวันอื่นนะ' };
    if (!end) return { ok: false, message: 'นัดหมายต้องจบภายในวันเดียวกัน ลองลดระยะเวลาลง' };
    return validatePartySchedule({ date, startTime: start, endTime: end }) as { ok: boolean; message?: string };
  }, [date, end, spot, start, campus]);

  const busy = phase === 'submitting' || phase === 'done';
  const day = days.find((item) => item.value === date);

  const quickSpots = useMemo(() => {
    if (campus?.radiusMeters) {
      return spots.filter((item) => campusHoldsSpot(campus, item)).slice(0, 10);
    }
    return spots.slice(0, 10);
  }, [spots, campus]);

  const close = () => {
    if (!busy) onClose();
  };

  const handleSubmit = async () => {
    if (!validation.ok || busy || !spot || !date || !start || !end) return;
    setError('');
    setPhase('submitting');
    try {
      const location =
        spot.location?.kind === 'google' && spot.location.placeId
          ? { kind: 'google', placeId: spot.location.placeId }
          : spot.location?.kind === 'pin'
            ? {
                kind: 'pin',
                latitude: Number(spot.latitude),
                longitude: Number(spot.longitude),
                name: spot.name,
              }
            : { kind: 'campus', spotId: spot.id };

      await rpc('createParty', {
        location,
        schedule: {
          date,
          startTime: start,
          endTime: end,
          message: note.trim(),
        },
        maxPeople: people,
      });
      setPhase('done');
      await onCreated?.();
      closeTimerRef.current = window.setTimeout(() => {
        onClose();
      }, SUCCESS_HOLD_MS);
    } catch (reason) {
      setError(errorMessage(reason) || 'สร้างนัดหมายไม่สำเร็จ ลองใหม่อีกครั้ง');
      setPhase('editing');
    }
  };

  if (!open) return null;

  const guide =
    phase === 'done'
      ? { mood: 'wow' as const, text: 'สร้างนัดแล้ว! เพื่อน ๆ จะเห็นตี้ของคุณ' }
      : phase === 'submitting'
        ? { mood: 'calm' as const, text: 'กำลังสร้างนัดหมาย…' }
        : error
          ? { mood: 'calm' as const, text: error }
          : !spot
            ? { mood: 'calm' as const, text: 'อยากเจอกันที่ไหนดี? เลือกสถานที่ก่อนนะ' }
            : !validation.ok
              ? { mood: 'calm' as const, text: validation.message || '' }
              : {
                  mood: 'happy' as const,
                  text: `${spot.name} เลย! ${day?.label || ''} ${start}–${end} น.`,
                };

  const spotCategoryMeta = spot ? (categoryMeta(spot.category) as { id?: string; color?: string; label?: string }) : null;
  const noteSuggestionList = noteSuggestions(spotCategoryMeta?.id) as string[];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="meetup-composer-title"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="cm-fade-up flex max-h-[94dvh] w-full max-w-[540px] flex-col overflow-hidden rounded-t-[28px] bg-background shadow-2xl sm:max-h-[90dvh] sm:rounded-[28px]">
        {/* Mobile-identical Header */}
        <header className="flex min-h-[56px] shrink-0 items-center justify-between border-b border-border/60 bg-background px-3">
          <button
            type="button"
            disabled={busy}
            onClick={close}
            aria-label="ปิดหน้าสร้างนัดหมาย"
            className="flex min-h-[44px] min-w-[64px] items-center justify-center rounded-full px-2 text-[16px] font-semibold text-primary transition hover:bg-secondary/60 disabled:opacity-45"
          >
            ยกเลิก
          </button>
          <h2 id="meetup-composer-title" className="text-[17px] font-extrabold text-foreground">
            นัดหมายใหม่
          </h2>
          <div className="min-w-[64px]" />
        </header>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pb-8 pt-4 scrollbar-subtle">
          {/* MascotGuide */}
          <div aria-live="polite" className="flex items-center gap-2.5">
            <div className="shrink-0 transition-transform duration-300">
              <Mascot mood={guide.mood} size={66} />
            </div>
            <div className="relative flex min-h-[60px] flex-1 items-center rounded-[18px] border border-border bg-card px-4 py-2.5 shadow-xs">
              <span
                aria-hidden
                className="pointer-events-none absolute -left-[9px] top-[22px] h-0 w-0 border-y-[7px] border-r-[9px] border-y-transparent border-r-border"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute -left-[8px] top-[22px] h-0 w-0 border-y-[7px] border-r-[9px] border-y-transparent border-r-card"
              />
              <p
                key={guide.text}
                className={`cm-fade-up text-[15px] font-bold leading-[22px] ${
                  error ? 'text-destructive' : 'text-foreground'
                }`}
              >
                {guide.text}
              </p>
            </div>
          </div>

          {/* Section 1: เจอกันที่ไหน */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <MapPin size={16} className="shrink-0 text-primary" />
              <h3 className="flex-1 text-[17px] font-extrabold text-foreground">เจอกันที่ไหน</h3>
            </div>

            {!spot ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setPickerOpen(true)}
                className="flex min-h-[76px] w-full items-center gap-3.5 rounded-[22px] border-[1.5px] border-dashed border-primary bg-secondary p-4 text-left transition hover:bg-secondary/80 active:scale-[0.99] disabled:opacity-50"
              >
                <span className="grid size-[46px] shrink-0 place-items-center rounded-full bg-card text-primary shadow-xs">
                  <MapIcon size={21} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-extrabold leading-[22px] text-foreground">
                    เลือกบนแผนที่
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">
                    ค้นหา แตะหมุดสถานที่ หรือปักหมุดเองภายใน 3 กม.
                  </span>
                </span>
                <ChevronRight size={16} className="shrink-0 text-primary" />
              </button>
            ) : (
              <div className="flex items-center gap-3 rounded-[22px] border border-border bg-card p-2.5 shadow-2xs">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <PartyPhoto
                    compact
                    photoUrl={spot.placePhoto?.thumbnailUrl || spot.placePhoto?.url}
                    spotName={spot.name}
                    category={spot.category}
                    className="size-16 shrink-0 rounded-[16px]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[16px] font-extrabold leading-[22px] text-foreground">
                      {spot.name}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
                      {(() => {
                        const CatIcon = categoryLucideIcon(spot.category);
                        return (
                          <CatIcon
                            size={12}
                            style={{ color: spotCategoryMeta?.color || 'var(--primary)' }}
                            className="shrink-0"
                          />
                        );
                      })()}
                      <span className="truncate">
                        {spot.categoryLabel || spotCategoryMeta?.label || 'จุดที่ปักหมุด'}
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPickerOpen(true)}
                  className="min-h-[42px] shrink-0 rounded-full bg-secondary px-4 text-[14px] font-extrabold text-primary transition hover:bg-secondary/80 active:scale-95"
                >
                  เปลี่ยน
                </button>
              </div>
            )}

            {quickSpots.length > 0 ? (
              <div className="-mx-5 flex gap-2 overflow-x-auto px-5 py-0.5 scrollbar-none">
                {quickSpots.map((item) => {
                  const active = spot?.id === item.id;
                  const meta = categoryMeta(item.category) as { color?: string };
                  const Icon = categoryLucideIcon(item.category);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setSpot(item);
                        setError('');
                      }}
                      className={`flex min-h-[44px] max-w-[240px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-[14px] font-bold transition active:scale-95 ${
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-foreground hover:bg-muted'
                      }`}
                    >
                      <Icon
                        size={14}
                        className="shrink-0"
                        style={{ color: active ? 'currentColor' : meta.color || 'var(--muted-foreground)' }}
                      />
                      <span className="truncate">{item.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>

          {/* Section 2: วันไหนดี */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Calendar size={16} className="shrink-0 text-primary" />
              <h3 className="flex-1 text-[17px] font-extrabold text-foreground">วันไหนดี</h3>
            </div>

            <div className="-mx-5 flex gap-2 overflow-x-auto px-5 py-0.5 scrollbar-none">
              {days.map((item) => {
                const selected = item.value === date;
                const disabledDay = busy || !openDays.has(item.value);
                return (
                  <button
                    key={item.value}
                    type="button"
                    disabled={disabledDay}
                    onClick={() => {
                      setDate(item.value);
                      setError('');
                    }}
                    className={`flex min-h-[82px] w-[68px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-[18px] border py-2 transition active:scale-95 disabled:opacity-40 ${
                      selected
                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                        : 'border-border bg-card text-foreground hover:border-primary/40'
                    }`}
                  >
                    <span
                      className={`text-[12px] font-bold ${
                        selected ? 'text-primary-foreground/90' : 'text-muted-foreground'
                      }`}
                    >
                      {item.weekday}
                    </span>
                    <span className="text-[24px] font-extrabold leading-[30px] tabular-nums">
                      {item.day}
                    </span>
                    <span
                      className={`truncate text-[11px] font-extrabold ${
                        selected ? 'text-primary-foreground' : 'text-primary'
                      }`}
                    >
                      {item.relative || item.month}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 3: กี่โมง */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Clock size={16} className="shrink-0 text-primary" />
              <h3 className="flex-1 text-[17px] font-extrabold text-foreground">กี่โมง</h3>
              {start && end ? (
                <span className="text-[13px] font-bold text-muted-foreground tabular-nums">
                  {start}–{end} น.
                </span>
              ) : null}
            </div>

            {/* Day period shortcuts */}
            <div className="grid grid-cols-4 gap-2">
              {(DAY_PERIODS as DayPeriodItem[]).map((period) => {
                const target = periodStart(startOptions, period) as string | null;
                const active = Boolean(start) && (periodOf(start) as DayPeriodItem | null)?.id === period.id;
                const Icon = periodLucideIcon(period.id);
                return (
                  <button
                    key={period.id}
                    type="button"
                    disabled={busy || !target}
                    onClick={() => {
                      if (target) setStart(target);
                      setError('');
                    }}
                    className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-full border px-2 text-[13.5px] font-bold transition active:scale-95 disabled:opacity-40 ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted'
                    }`}
                  >
                    <Icon size={14} className={active ? 'text-primary-foreground' : 'text-muted-foreground'} />
                    {period.label}
                  </button>
                );
              })}
            </div>

            <p className="pt-1 text-[13px] font-bold text-muted-foreground">เวลาเริ่ม</p>
            <div className="-mx-5 flex gap-2 overflow-x-auto px-5 py-0.5 scrollbar-none">
              {startOptions.map((time) => {
                const active = time === start;
                return (
                  <button
                    key={time}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setStart(time);
                      setError('');
                    }}
                    className={`min-h-[42px] shrink-0 rounded-full border px-4 text-[14px] font-bold tabular-nums transition active:scale-95 ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted'
                    }`}
                  >
                    {time}
                  </button>
                );
              })}
            </div>

            <p className="pt-1 text-[13px] font-bold text-muted-foreground">นานเท่าไร</p>
            <div className="flex flex-wrap gap-2">
              {(DURATION_OPTIONS as number[]).map((minutes) => {
                const active = minutes === duration;
                const disabledDur = busy || !start || !endTimeFor(start, minutes);
                return (
                  <button
                    key={minutes}
                    type="button"
                    disabled={disabledDur}
                    onClick={() => {
                      setDuration(minutes);
                      setError('');
                    }}
                    className={`min-h-[42px] rounded-full border px-3.5 text-[14px] font-bold transition active:scale-95 disabled:opacity-40 ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted'
                    }`}
                  >
                    {durationLabel(minutes)}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 4: ไปกันกี่คน */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <Users size={16} className="shrink-0 text-primary" />
              <h3 className="flex-1 text-[17px] font-extrabold text-foreground">ไปกันกี่คน</h3>
            </div>

            <div className="flex items-center rounded-[22px] border border-border bg-card p-2">
              <button
                type="button"
                aria-label="ลดจำนวนคน"
                disabled={busy || people <= PEOPLE_MIN}
                onClick={() => setPeople((prev) => Math.max(PEOPLE_MIN, prev - 1))}
                className="grid size-12 shrink-0 place-items-center rounded-full bg-muted text-foreground transition hover:bg-muted/80 active:scale-95 disabled:opacity-40"
              >
                <Minus size={18} />
              </button>
              <div className="flex-1 text-center">
                <span className="block text-[28px] font-extrabold leading-[34px] text-foreground tabular-nums">
                  {people}
                </span>
                <span className="block text-[12px] font-semibold text-muted-foreground">
                  คน รวมคุณด้วย
                </span>
              </div>
              <button
                type="button"
                aria-label="เพิ่มจำนวนคน"
                disabled={busy || people >= PEOPLE_MAX}
                onClick={() => setPeople((prev) => Math.min(PEOPLE_MAX, prev + 1))}
                className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-primary transition hover:bg-secondary/80 active:scale-95 disabled:opacity-40"
              >
                <Plus size={18} />
              </button>
            </div>
          </section>

          {/* Section 5: ฝากบอกเพื่อน */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              <MessageCircle size={16} className="shrink-0 text-primary" />
              <h3 className="flex-1 text-[17px] font-extrabold text-foreground">ฝากบอกเพื่อน</h3>
              <span className="text-[13px] font-bold text-muted-foreground tabular-nums">
                {note.length}/{NOTE_MAX}
              </span>
            </div>

            <textarea
              aria-label="ข้อความถึงเพื่อน"
              disabled={busy}
              maxLength={NOTE_MAX}
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="เช่น หาเพื่อนไปอ่านหนังสือด้วยกัน"
              className="min-h-[88px] w-full resize-none rounded-[18px] border border-border bg-card p-3.5 text-[15px] leading-[22px] text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary"
            />

            <div className="flex flex-wrap gap-2">
              {noteSuggestionList.map((suggestion) => {
                const active = note === suggestion;
                return (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={busy}
                    onClick={() => setNote(suggestion)}
                    className={`flex min-h-[40px] items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-bold transition active:scale-95 ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-card text-foreground hover:bg-muted'
                    }`}
                  >
                    <Sparkles
                      size={13}
                      className={active ? 'text-primary-foreground' : 'text-muted-foreground'}
                    />
                    {suggestion}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Sticky Footer */}
        <footer className="shrink-0 space-y-2.5 border-t border-border bg-card px-5 py-4">
          <div className="flex items-center gap-2">
            <CalendarClock
              size={18}
              className={`shrink-0 ${validation.ok ? 'text-primary' : 'text-muted-foreground'}`}
            />
            <p className="line-clamp-2 flex-1 text-[14px] font-bold text-foreground">
              {spot
                ? `${day?.label || ''} · ${start || '--:--'}–${end || '--:--'} น. · ${people} คน`
                : 'ยังไม่ได้เลือกสถานที่'}
            </p>
          </div>
          <button
            type="button"
            disabled={!validation.ok || busy}
            onClick={() => void handleSubmit()}
            className={`flex h-[52px] w-full items-center justify-center gap-2 rounded-full text-[16px] font-extrabold text-primary-foreground shadow-sm transition active:scale-[0.99] disabled:opacity-45 ${
              phase === 'done' ? 'bg-green' : 'bg-primary hover:bg-primary/90'
            }`}
          >
            {phase === 'submitting' ? (
              <Loader2 size={20} className="animate-spin" />
            ) : (
              <>
                {phase === 'done' ? <CheckCircle2 size={18} /> : <Send size={17} />}
                <span>{phase === 'done' ? 'สร้างนัดแล้ว' : 'สร้างนัดหมาย'}</span>
              </>
            )}
          </button>
        </footer>
      </div>

      <AppointmentPlacePickerModal
        open={pickerOpen}
        spots={spots}
        campus={campus}
        initialSpot={spot}
        onSelect={(picked) => {
          setSpot(picked);
          setPickerOpen(false);
          setError('');
        }}
        onClose={() => setPickerOpen(false)}
      />
    </div>,
    document.body,
  );
}
