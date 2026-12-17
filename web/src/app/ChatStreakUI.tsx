import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import {
  describePet,
  getCareHistory,
  getPetState,
  getStreakState,
  PET_STAGES,
  STREAK_PALETTES,
  shouldShowCareBar,
  type PetMood,
  type PetState,
  type StreakData,
  type StreakState,
} from './chatMobileUtils';
import { Ember, FireSpirit, FlameGlyph, ParticleBurst, usePresence } from './streakArt';

export { FlameGlyph } from './streakArt';

const WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const MOOD_LABEL: Record<PetMood, string> = {
  joy: 'อิ่มแปล้',
  waiting: 'รออีกคำ',
  hungry: 'หิว',
  weak: 'ใกล้มอด',
  sleep: 'หลับอยู่',
  idle: 'รอฟัก',
  warm: 'กำลังอุ่น',
};
const STARS: ReadonlyArray<[number, number, number]> = [
  [0.08, 0.16, 2],
  [0.2, 0.42, 1.5],
  [0.33, 0.1, 2.5],
  [0.62, 0.2, 1.5],
  [0.74, 0.08, 2],
  [0.88, 0.3, 2.5],
  [0.93, 0.12, 1.5],
  [0.48, 0.32, 1.5],
];
/** How long the strip celebrates a feed or an evolution (app: StreakCareBar CELEBRATE_MS). */
const CELEBRATE_MS = 5200;
const HEART = '#FF6B8B';

function weekdayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] || '';
}

/** Match mobile `ChatStreakBadge.js` geometry & tier palette. */
export function ChatStreakBadge({
  streak,
  compact = false,
  animated = false,
  onPress,
}: {
  streak?: StreakData | null;
  compact?: boolean;
  animated?: boolean;
  onPress?: () => void;
}) {
  const state = getStreakState(streak);
  if (!state.alive) return null;

  const palette = STREAK_PALETTES[state.tier] || STREAK_PALETTES.orange;
  const color = state.expiring ? '#EF4444' : palette.color;
  const legendary = state.tier === 'cyan_gold';
  const label = `ไฟต่อเนื่อง ${state.count} วัน${state.expiring ? ' ใกล้มอด ต้องคุยกันก่อนเที่ยงคืน' : ''}`;

  const content = (
    <>
      {state.expiring && (
        <span className={compact ? 'text-[9px] leading-[11px]' : 'text-[10px] leading-[12px]'} aria-hidden="true">
          ⏳
        </span>
      )}
      <FlameGlyph animated={animated} size={compact ? 13 : 15} tier={state.tier} />
      <span
        className={`tabular-nums ${legendary ? 'font-black' : 'font-extrabold'} ${
          compact ? 'text-[11.5px] leading-[14px]' : 'text-[12.5px] leading-[16px] tracking-[0.2px]'
        }`}
        style={{ color }}
      >
        {state.count}
      </span>
      {legendary && (
        <span aria-hidden="true" className="ml-px size-1 rounded-full" style={{ backgroundColor: palette.accentColor }} />
      )}
    </>
  );

  const sharedClass = `inline-flex shrink-0 select-none items-center gap-[2px] ${compact ? 'px-px' : 'px-[2px] py-px'}`;

  if (onPress) {
    return (
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onPress();
        }}
        title={`ไฟแชตต่อเนื่อง ${state.count} วัน (${palette.label})`}
        aria-label={`${label} กดเพื่อเปิดบ้านน้องไฟ`}
        className={`${sharedClass} transition hover:brightness-105 active:scale-95`}
      >
        {content}
      </button>
    );
  }

  return (
    <span title={`ไฟแชตต่อเนื่อง ${state.count} วัน (${palette.label})`} aria-label={label} className={sharedClass}>
      {content}
    </span>
  );
}

const CARE_TONE = {
  danger: {
    barBg: 'bg-rose-500/12 border-rose-500/30',
    btn: 'from-[#FF5A4E] to-[#E11D48]',
  },
  warm: {
    barBg: 'bg-orange-500/10 border-orange-500/25',
    btn: 'from-[#FFA53A] to-[#FF5A1F]',
  },
  muted: {
    barBg: 'bg-muted/80 border-border',
    btn: 'from-[#FFA53A] to-[#FF5A1F]',
  },
  happy: {
    barBg: 'bg-[#FFB800]/10 border-[#FFB800]/30 dark:bg-[#FFB800]/16',
    btn: 'from-[#FFA53A] to-[#FF5A1F]',
  },
} as const;

type Celebration = { key: number; title: string; line: string };

/**
 * Like the app: celebrates when the pet gets fed (mood turns to joy) or
 * evolves while the room is open. Returns the celebration to show, if any.
 */
function useCareCelebration(state: StreakState, pet: PetState): Celebration | null {
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const previous = useRef<{ mood: PetMood; stage: number; phase: StreakState['phase'] } | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = { mood: pet.mood, stage: pet.stage.index, phase: state.phase };
    if (!before) return;
    let next: Celebration | null = null;
    if (pet.stage.index > before.stage && state.phase === 'alive' && before.phase !== 'out') {
      next = { key: Date.now(), title: `วิวัฒนาการแล้ว! เป็น${pet.stage.name}`, line: pet.stage.blurb };
    } else if (pet.mood === 'joy' && before.mood !== 'joy') {
      next = { key: Date.now(), title: `${pet.stage.name}อิ่มแล้ว!`, line: `ไฟต่อเนื่อง ${state.count} วัน ขอบคุณที่ดูแลกันนะ` };
    }
    if (next) setCelebration(next);
  }, [pet.mood, pet.stage.index, pet.stage.name, pet.stage.blurb, state.phase, state.count]);

  useEffect(() => {
    if (!celebration) return undefined;
    const timer = window.setTimeout(() => setCelebration(null), CELEBRATE_MS);
    return () => window.clearTimeout(timer);
  }, [celebration]);

  return celebration;
}

/**
 * The pet's daily care strip above the composer (app: StreakCareBar.js).
 * Shows while today's care is not done (or a broken run can be restored),
 * plus a short celebration when the pet gets fed or evolves.
 */
export function StreakCareBar({
  streak,
  partnerName,
  isPlus,
  onAction,
  onOpenPet,
}: {
  streak?: StreakData | null;
  partnerName?: string;
  isPlus?: boolean;
  onAction: (kind: 'feed' | 'nudge' | 'restore') => Promise<void> | void;
  onOpenPet: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const state = getStreakState(streak, { isPlus });
  const pet = getPetState(state);
  const copy = describePet(state, pet, partnerName);
  const celebration = useCareCelebration(state, pet);
  const visible = Boolean(celebration) || (Boolean(copy.action) && shouldShowCareBar(state, pet));
  const { render, leaving } = usePresence(visible, 200);

  if (!render) return null;

  const tone = celebration ? CARE_TONE.happy : CARE_TONE[copy.tone] || CARE_TONE.warm;
  const title = celebration ? celebration.title : copy.title;
  const line = celebration ? celebration.line : copy.line;
  const burstKey = celebration?.key || 0;

  const run = async () => {
    if (!copy.action || busy) return;
    setBusy(true);
    try {
      await onAction(copy.action.kind);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`mx-4 mb-1.5 flex items-center gap-2.5 rounded-[18px] border px-2.5 py-[7px] shadow-xs backdrop-blur-xl ${tone.barBg} ${
        leaving ? 'cm-sink-out pointer-events-none' : 'cm-rise-in'
      }`}
    >
      <button
        type="button"
        onClick={onOpenPet}
        aria-label={`${title} ${line} เปิดบ้านน้องไฟ`}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-left transition active:opacity-80"
      >
        <span className="relative size-[34px] shrink-0">
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ marginTop: -2 }}>
            <FireSpirit bounceKey={burstKey} mood={celebration ? 'joy' : pet.mood} size={23} stage={pet.stage.key} tier={state.tier} />
          </span>
          <ParticleBurst burstKey={burstKey} color={HEART} distance={34} />
        </span>
        <span className="min-w-0 flex-1" aria-live="polite">
          <span
            className={`block truncate text-[13px] font-extrabold leading-tight ${
              copy.tone === 'danger' && !celebration ? 'text-[#EF4444]' : 'text-foreground'
            }`}
          >
            {title}
          </span>
          <span className="mt-px block truncate text-[12px] text-muted-foreground">{line}</span>
        </span>
      </button>

      {copy.action && !celebration && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run()}
          aria-label={copy.action.label}
          className={`inline-flex h-[34px] shrink-0 items-center gap-[5px] rounded-full bg-gradient-to-r px-[13px] text-[12.5px] font-extrabold text-white shadow-xs transition hover:brightness-105 active:opacity-85 disabled:opacity-60 ${tone.btn}`}
        >
          {busy ? (
            <span className="size-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          ) : (
            <FlameGlyph size={11} tier="forming" />
          )}
          <span>{copy.action.label}</span>
        </button>
      )}
    </div>
  );
}

/** Night-sky hearth with the pet sitting on the campfire logs (app: ChatPetSheet PetScene). */
function PetScene({
  state,
  pet,
  bounceKey,
  onPetPress,
  height = 214,
}: {
  state: StreakState;
  pet: PetState;
  bounceKey: number;
  onPetPress: () => void;
  height?: number;
}) {
  const palette = STREAK_PALETTES[pet.mood === 'sleep' ? 'out' : state.tier] || STREAK_PALETTES.orange;
  const burning = pet.mood !== 'sleep' && pet.stage.key !== 'egg';
  const petSize = 66;

  return (
    <div
      className="relative shrink-0 overflow-hidden"
      style={{ height, background: `linear-gradient(180deg, ${palette.sky[0]} 0%, ${palette.sky[1]} 100%)` }}
    >
      {STARS.map(([x, y, s], i) => (
        <span
          key={i}
          aria-hidden="true"
          className="absolute rounded-full"
          style={{ left: `${x * 100}%`, top: y * height, width: s, height: s, backgroundColor: 'rgba(255,255,255,0.75)' }}
        />
      ))}
      <span
        aria-hidden="true"
        className="absolute size-[22px] rounded-full"
        style={{ right: 26, top: 22, backgroundColor: '#FFF2C4', opacity: pet.mood === 'sleep' ? 0.9 : 0.5 }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[70px]"
        style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.35) 100%)' }}
      />

      <span aria-hidden="true" className="absolute" style={{ bottom: 18, left: 'calc(50% - 70px)', width: 140, height: 46 }}>
        <span
          className="absolute"
          style={{ left: -5, top: -40, width: 150, height: 90, borderRadius: 75, backgroundColor: palette.glow, opacity: burning ? 0.22 : 0.06 }}
        />
        <span
          className="absolute overflow-hidden"
          style={{
            left: 18,
            top: 18,
            width: 104,
            height: 15,
            borderRadius: 8,
            transform: 'rotate(-11deg)',
            background: 'linear-gradient(180deg, #9A6440, #5B3722)',
          }}
        />
        <span
          className="absolute overflow-hidden"
          style={{
            left: 18,
            top: 18,
            width: 104,
            height: 15,
            borderRadius: 8,
            transform: 'rotate(11deg)',
            background: 'linear-gradient(180deg, #8A5636, #4E2F1C)',
          }}
        />
        {[-58, -34, 34, 58].map((x, i) => (
          <span
            key={x}
            className="absolute"
            style={{ left: 70 + x - 9, top: 30 + (i % 2) * 3, width: 18, height: 11, borderRadius: 6, backgroundColor: '#6B6F78' }}
          />
        ))}
        {burning &&
          [0, 1, 2].map((i) => (
            <span
              key={i}
              className="absolute"
              style={{ left: 56 + i * 11, top: 16, width: 7, height: 5, borderRadius: 3, backgroundColor: i === 1 ? '#FFD36B' : palette.glow }}
            />
          ))}
      </span>

      {burning && Array.from({ length: 7 }, (_, i) => <Ember key={i} index={i} color={i % 2 ? palette.glow : '#FFE08A'} />)}

      <button
        type="button"
        onClick={onPetPress}
        aria-label={`${pet.stage.name} ${MOOD_LABEL[pet.mood]} แตะเพื่อเล่นกับน้องไฟ`}
        className="absolute left-1/2 z-10 -translate-x-1/2 rounded-3xl"
        style={{ bottom: 34 }}
      >
        <FireSpirit bounceKey={bounceKey} mood={pet.mood} size={petSize} stage={pet.stage.key} tier={state.tier} />
        <ParticleBurst burstKey={bounceKey} color={HEART} distance={58} />
      </button>

      <div className="absolute left-3.5 top-3.5 z-10 inline-flex items-center gap-1 rounded-full bg-black/[0.32] px-2.5 py-[5px] text-[13px] font-extrabold text-white">
        <FlameGlyph animated={burning} size={13} tier={state.tier} />
        <span>{state.phase === 'out' ? 'ไฟมอด' : `${state.count} วัน`}</span>
      </div>
    </div>
  );
}

export function ChatPetModal({
  open,
  onClose,
  streak,
  partnerName,
  isPlus,
  onAction,
}: {
  open: boolean;
  onClose: () => void;
  streak?: StreakData | null;
  partnerName?: string;
  isPlus?: boolean;
  onAction: (kind: 'feed' | 'nudge' | 'restore') => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [bounceKey, setBounceKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const state = getStreakState(streak, { isPlus });
  const pet = getPetState(state);
  const copy = describePet(state, pet, partnerName);
  const history = getCareHistory(state, 7);
  const palette = STREAK_PALETTES[pet.mood === 'sleep' ? 'out' : state.tier] || STREAK_PALETTES.orange;
  const accent = state.phase === 'out' ? '#8A919C' : palette.color;
  const nextStage = pet.stage.next;
  const fedLabel =
    state.phase === 'egg'
      ? state.meFed || state.peerFed
        ? 'อุ่น'
        : 'เย็น'
      : pet.fullness >= 1
      ? 'อิ่ม'
      : pet.fullness > 0
      ? 'ครึ่งท้อง'
      : 'หิว';

  const runAction = async () => {
    if (!copy.action || busy) return;
    setBusy(true);
    try {
      await onAction(copy.action.kind);
      if (copy.action.kind !== 'nudge') setBounceKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="บ้านน้องไฟ"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="cm-backdrop-in fixed inset-0 z-[1050] flex flex-col justify-end bg-black/55 backdrop-blur-sm sm:items-center sm:justify-center sm:p-5"
    >
      <div className="cm-sheet-up flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] border border-border bg-card shadow-2xl sm:rounded-[28px]">
        <div className="relative shrink-0">
          <PetScene state={state} pet={pet} bounceKey={bounceKey} onPetPress={() => setBounceKey((k) => k + 1)} />
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดบ้านน้องไฟ"
            className="absolute right-3.5 top-3.5 z-20 grid size-9 place-items-center rounded-full bg-black/35 text-white backdrop-blur-md transition hover:bg-black/50"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Sheet Content */}
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-5 scrollbar-subtle">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold tracking-wide" style={{ color: accent }}>
                น้องไฟของคุณกับ {partnerName || 'เพื่อน'}
              </p>
              <h2 className="mt-0.5 text-xl font-black text-foreground">{pet.stage.name}</h2>
            </div>
            <span
              className="shrink-0 rounded-full border px-3 py-1 text-xs font-extrabold"
              style={{
                backgroundColor: palette.bgColor,
                borderColor: palette.borderColor,
                color: accent,
              }}
            >
              {MOOD_LABEL[pet.mood]}
            </span>
          </div>
          <p className="-mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{pet.stage.blurb}</p>

          <div className="grid grid-cols-3 gap-2">
            {[
              ['ไฟต่อเนื่อง', `${state.count} วัน`],
              ['สถิติสูงสุด', `${state.longest} วัน`],
              ['ท้องวันนี้', fedLabel],
            ].map(([label, val]) => (
              <div key={label} className="rounded-2xl border border-border/70 bg-muted/40 px-3 py-2.5 text-center">
                <p className="text-base font-black text-foreground">{val}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>

          <div className="space-y-2.5 rounded-2xl border border-border bg-card p-3.5">
            <h3 className="text-[13px] font-extrabold text-foreground">การดูแลวันนี้</h3>
            {[
              { who: 'คุณ', done: state.meFed },
              { who: partnerName || 'เพื่อน', done: state.peerFed },
            ].map((item) => (
              <div key={item.who} className="flex items-center gap-2.5">
                <span
                  className={`grid size-5 shrink-0 place-items-center rounded-full ${
                    item.done ? 'bg-emerald-500 text-white' : 'bg-muted text-transparent'
                  }`}
                >
                  <Check size={12} strokeWidth={3} />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{item.who}</span>
                <span className={`text-xs font-bold ${item.done ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                  {item.done ? 'ป้อนไฟแล้ว' : 'ยังไม่ได้ป้อน'}
                </span>
              </div>
            ))}

            <div
              className={`rounded-xl px-3 py-2.5 ${
                copy.tone === 'danger' ? 'bg-rose-500/10' : 'bg-orange-500/10 dark:bg-white/5'
              }`}
            >
              <p className={`text-xs font-extrabold ${copy.tone === 'danger' ? 'text-rose-500' : 'text-foreground'}`}>
                {copy.title}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{copy.line}</p>
            </div>

            {copy.action && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction()}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#FFA53A] to-[#FF5A1F] text-sm font-extrabold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
              >
                {busy ? (
                  <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                ) : (
                  <FlameGlyph size={14} tier="forming" />
                )}
                <span>{copy.action.label}</span>
              </button>
            )}
          </div>

          {/* Evolution Track */}
          <div className="space-y-2.5 rounded-2xl border border-border bg-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-extrabold text-foreground">วิวัฒนาการ</h3>
              <span className="text-[11px] font-medium text-muted-foreground">
                {nextStage ? `อีก ${pet.stage.daysToNext} วัน → ${nextStage.name}` : 'ร่างสุดท้ายแล้ว'}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(6, pet.stage.progress * 100)}%`,
                  background: `linear-gradient(90deg, ${palette.flame.outer[1]}, ${palette.flame.outer[0]})`,
                }}
              />
            </div>
            <div className="grid grid-cols-6 gap-1 pt-0.5">
              {PET_STAGES.map((stage, i) => {
                const reached = i <= pet.stage.index && state.phase !== 'out';
                const current = i === pet.stage.index;
                return (
                  <div key={stage.key} className="flex flex-col items-center gap-1">
                    <span
                      className="grid size-7 place-items-center rounded-full border"
                      style={{
                        backgroundColor: reached ? palette.bgColor : 'transparent',
                        borderColor: current ? palette.color : 'var(--border)',
                      }}
                    >
                      {stage.key === 'egg' ? (
                        <span
                          className="h-3.5 w-[11px] rounded-full bg-[#F4C783]"
                          style={{ opacity: reached ? 1 : 0.35 }}
                        />
                      ) : (
                        <FlameGlyph size={12} tier={reached ? state.tier : 'out'} />
                      )}
                    </span>
                    <span className={`text-[10px] font-bold ${current ? 'text-foreground' : 'text-muted-foreground'}`}>
                      {stage.min === 0 ? 'เริ่ม' : stage.min}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 7 Days Care Calendar */}
          <div className="space-y-2.5 rounded-2xl border border-border bg-card p-3.5">
            <h3 className="text-[13px] font-extrabold text-foreground">7 วันที่ผ่านมา</h3>
            <div className="grid grid-cols-7 gap-1">
              {history.map((day) => (
                <div key={day.date} className="flex flex-col items-center gap-1">
                  <span
                    className="grid size-8 place-items-center rounded-full border"
                    style={{
                      borderColor:
                        day.status === 'lit'
                          ? palette.borderColor
                          : day.isToday
                          ? palette.color
                          : 'var(--border)',
                      backgroundColor: day.status === 'lit' ? palette.bgColor : 'transparent',
                    }}
                  >
                    {day.status === 'lit' ? (
                      <FlameGlyph size={13} tier={state.tier} />
                    ) : day.status === 'ash' ? (
                      <FlameGlyph size={13} tier="out" />
                    ) : day.status === 'half' ? (
                      <span className="size-2.5 rounded-full opacity-70" style={{ backgroundColor: palette.color }} />
                    ) : null}
                  </span>
                  <span className={`text-[10px] font-bold ${day.isToday ? 'text-foreground' : 'text-muted-foreground'}`}>
                    {day.isToday ? 'วันนี้' : weekdayLabel(day.date)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <p className="pb-1 text-center text-[11px] leading-relaxed text-muted-foreground">
            ส่งข้อความคุยกันทั้งคู่ภายในวันเดียวกัน (เวลาไทย) เพื่อเติมไฟให้น้องไฟเติบโตทุกวัน
          </p>
        </div>
      </div>
    </div>
  );
}
