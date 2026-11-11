/**
 * CampusMate Chat Streak (ระบบเติมไฟ 🔥) and the chat pet ("น้องไฟ") built on it.
 *
 * Days follow Asia/Bangkok (UTC+7, no daylight saving). A day counts once both
 * people in the chat have sent a message that day. The server only notices a
 * missed day the next time both people chat, so a stored `count` can be stale:
 * every screen reads the streak through `getStreakState`, which works out
 * whether the fire is still alive right now.
 */

export const STREAK_TIERS = {
  FORMING: 'forming',     // 1-2 วัน (กำลังก่อไฟ)
  ORANGE: 'orange',       // 3-9 วัน (ไฟสีส้ม)
  PINK: 'pink',           // 10-29 วัน (ไฟสีแดงอมชมพู)
  PURPLE: 'purple',       // 30-99 วัน (ไฟสีม่วงนีออน)
  CYAN_GOLD: 'cyan_gold', // 100+ วัน (ไฟฟ้าคราม / ทองประกาย)
};

// `flame` stops run from the tip (deep) to the base (bright) of each layer.
export const STREAK_PALETTES = {
  forming: {
    icon: 'flame',
    color: '#E8862E',
    bgColor: 'rgba(255, 159, 67, 0.14)',
    borderColor: 'rgba(255, 159, 67, 0.32)',
    label: 'กำลังก่อไฟ',
    flame: { outer: ['#F2643A', '#FFB257'], mid: ['#FF9F43', '#FFD98A'], core: ['#FFE7A6', '#FFFBEA'] },
    glow: '#FFB257',
    sky: ['#2B1B33', '#4A2A35'],
  },
  orange: {
    icon: 'flame.fill',
    color: '#FF6B00',
    bgColor: 'rgba(255, 107, 0, 0.14)',
    borderColor: 'rgba(255, 107, 0, 0.34)',
    label: 'ไฟลุกโชน',
    flame: { outer: ['#E8361C', '#FF8A00'], mid: ['#FF7A00', '#FFC93C'], core: ['#FFE066', '#FFFBE6'] },
    glow: '#FF8A00',
    sky: ['#2A1631', '#5A2A2A'],
  },
  pink: {
    icon: 'flame.fill',
    color: '#FF2A6D',
    bgColor: 'rgba(255, 42, 109, 0.14)',
    borderColor: 'rgba(255, 42, 109, 0.34)',
    label: 'ไฟร้อนแรง',
    flame: { outer: ['#C3124F', '#FF3D7F'], mid: ['#FF4F8B', '#FF9EBB'], core: ['#FFC2D6', '#FFF4F8'] },
    glow: '#FF4F8B',
    sky: ['#26122E', '#561C3F'],
  },
  purple: {
    icon: 'flame.fill',
    color: '#A855F7',
    bgColor: 'rgba(168, 85, 247, 0.15)',
    borderColor: 'rgba(168, 85, 247, 0.36)',
    label: 'ไฟนีออนพรีเมียม',
    flame: { outer: ['#5B21B6', '#A855F7'], mid: ['#9D5CFF', '#D6B4FF'], core: ['#EBDDFF', '#FFFFFF'] },
    glow: '#A855F7',
    sky: ['#140F2E', '#33205C'],
  },
  cyan_gold: {
    icon: 'flame.fill',
    color: '#00C2E0',
    accentColor: '#FFC83D',
    bgColor: 'rgba(0, 194, 224, 0.14)',
    borderColor: 'rgba(0, 194, 224, 0.4)',
    label: 'ไฟในตำนาน 100 วัน',
    flame: { outer: ['#0077B6', '#00D4F0'], mid: ['#36E7FF', '#B8F6FF'], core: ['#FFF1A8', '#FFFFFF'] },
    glow: '#36E7FF',
    sky: ['#071A2E', '#0E3A4F'],
  },
  out: {
    icon: 'flame',
    color: '#8A919C',
    bgColor: 'rgba(138, 145, 156, 0.14)',
    borderColor: 'rgba(138, 145, 156, 0.3)',
    label: 'ไฟมอด',
    flame: { outer: ['#5E6470', '#9AA1AC'], mid: ['#8A919C', '#C3C8CF'], core: ['#C9CDD3', '#EEF0F2'] },
    glow: '#9AA1AC',
    sky: ['#14171D', '#272B33'],
  },
};

const BANGKOK_OFFSET_MS = 7 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
export const RESTORE_WINDOW_HOURS = 48;
export const EXPIRING_FROM_HOUR = 20;

/** Bangkok calendar date as YYYY-MM-DD. A fixed offset is exact: Thailand has no DST. */
export function getBangkokDateString(date = new Date()) {
  return new Date(date.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/** Bangkok hour of day, 0-23. */
export function getBangkokHours(date = new Date()) {
  return new Date(date.getTime() + BANGKOK_OFFSET_MS).getUTCHours();
}

/** Minutes left before the Bangkok day ends. */
export function getMinutesUntilBangkokMidnight(date = new Date()) {
  const local = date.getTime() + BANGKOK_OFFSET_MS;
  return Math.max(0, Math.ceil((DAY_MS - (((local % DAY_MS) + DAY_MS) % DAY_MS)) / 60000));
}

/** Moves a YYYY-MM-DD date by whole days. */
export function shiftDateString(value, days) {
  const [year, month, day] = String(value).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS).toISOString().slice(0, 10);
}

function dateOnly(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : null;
}

function toMillis(value) {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value.toMillis === 'function') return value.toMillis();
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function wholeNumber(value) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/** Colour tier of the fire for a number of days. */
export function getStreakTier(count = 0) {
  if (count <= 2) return STREAK_TIERS.FORMING;
  if (count <= 9) return STREAK_TIERS.ORANGE;
  if (count <= 29) return STREAK_TIERS.PINK;
  if (count <= 99) return STREAK_TIERS.PURPLE;
  return STREAK_TIERS.CYAN_GOLD;
}

/** Hours left to restore a broken streak, or 0 when the window has closed. */
export function getRestoreHoursLeft(streak, now = new Date()) {
  const brokenAt = toMillis(streak?.brokenAt);
  if (!brokenAt) return 0;
  const left = RESTORE_WINDOW_HOURS - (now.getTime() - brokenAt) / 3600000;
  return left > 0 ? Math.ceil(left) : 0;
}

/**
 * Whether the broken run can be restored now: broken at least 3 days long,
 * within 48 hours, and restores left this month (Plus 5, everyone else 1).
 */
export function canRestoreStreak(streak, isPlusUser = false, now = new Date()) {
  if (!streak || wholeNumber(streak.brokenCount) < 3) return false;
  if (!getRestoreHoursLeft(streak, now)) return false;
  const maxRestores = isPlusUser ? 5 : 1;
  return wholeNumber(streak.restoresUsedThisMonth) < maxRestores;
}

/**
 * The live state of one chat's fire.
 *   phase 'egg'   no run yet (or it never got past day 0)
 *   phase 'alive' completed today or yesterday, so it is still burning
 *   phase 'out'   the last completed day is older than yesterday
 */
export function getStreakState(streak, { now = new Date(), isPlus = false } = {}) {
  const today = getBangkokDateString(now);
  const yesterday = shiftDateString(today, -1);
  const storedCount = wholeNumber(streak?.count ?? streak?.streakCount);
  const lastCompleted = dateOnly(streak?.lastCompletedDate);
  const meFed = dateOnly(streak?.myLastDate) === today;
  const peerFed = dateOnly(streak?.peerLastDate) === today;
  const fedToday = lastCompleted === today;
  const alive = storedCount > 0 && (fedToday || lastCompleted === yesterday);
  const phase = alive ? 'alive' : storedCount > 0 ? 'out' : 'egg';
  const count = alive ? storedCount : 0;
  const hour = getBangkokHours(now);
  const restorable = canRestoreStreak(streak, isPlus, now);
  return {
    phase,
    alive,
    count,
    storedCount,
    longest: Math.max(wholeNumber(streak?.longest), count),
    tier: phase === 'out' ? 'out' : getStreakTier(count),
    today,
    lastCompleted,
    fedToday,
    meFed: meFed || fedToday,
    peerFed: peerFed || fedToday,
    expiring: alive && !fedToday && hour >= EXPIRING_FROM_HOUR,
    minutesLeft: getMinutesUntilBangkokMidnight(now),
    nextDay: alive ? count + 1 : 1,
    restorable,
    brokenCount: wholeNumber(streak?.brokenCount),
    restoreHoursLeft: restorable ? getRestoreHoursLeft(streak, now) : 0,
    // A lapsed run of 3+ days can still be restored once both people chat again.
    recoverableLater: phase === 'out' && storedCount >= 3,
  };
}

/** Days shown on badges: 0 once the fire has gone out, even before the server notices. */
export function getEffectiveStreakCount(streak, now = new Date()) {
  return getStreakState(streak, { now }).count;
}

/** After 20:00 Bangkok time with today not yet completed by both people. */
export function isStreakExpiringSoon(streak, now = new Date()) {
  return getStreakState(streak, { now }).expiring;
}

/** Whether the current user already sent a message today. */
export function hasUserSentToday(streak, isUserA, now = new Date()) {
  if (!streak) return false;
  const lastMsgDate = isUserA ? streak.userALastDate : streak.userBLastDate;
  return dateOnly(lastMsgDate) === getBangkokDateString(now);
}

/* ----------------------------------------------------------------------------
 * The pet: a fire spirit that hatches from an egg and grows with the streak.
 * -------------------------------------------------------------------------- */

export const PET_STAGES = [
  { key: 'egg', min: 0, name: 'ไข่ไฟ', blurb: 'ไข่อุ่น ๆ ที่รอให้ทั้งคู่คุยกันเพื่อฟัก' },
  { key: 'spark', min: 1, name: 'ประกายจิ๋ว', blurb: 'เพิ่งฟักออกมา ตัวเล็กและขี้อ้อน' },
  { key: 'kid', min: 3, name: 'น้องไฟ', blurb: 'ไฟจุดติดแล้ว ร่าเริงและชอบกระโดด' },
  { key: 'fox', min: 10, name: 'ไฟหูจิ้งจอก', blurb: 'มีหูเปลวไฟคู่แรก ร้อนแรงขึ้นทุกวัน' },
  { key: 'wing', min: 30, name: 'ไฟปีกนีออน', blurb: 'กางปีกเปลวไฟสีนีออนได้แล้ว' },
  { key: 'legend', min: 100, name: 'เพลิงในตำนาน', blurb: 'สวมมงกุฎทอง ไฟที่ดูแลกันมาร้อยวัน' },
];

export function getPetStage(count = 0) {
  let index = 0;
  PET_STAGES.forEach((stage, i) => { if (count >= stage.min) index = i; });
  const stage = PET_STAGES[index];
  const next = PET_STAGES[index + 1] || null;
  const progress = next ? (count - stage.min) / (next.min - stage.min) : 1;
  return {
    ...stage,
    index,
    next,
    daysToNext: next ? next.min - count : 0,
    progress: Math.max(0, Math.min(1, progress)),
  };
}

/**
 * How the pet looks right now, from how it was cared for.
 *   joy      both fed it today
 *   waiting  one of the two fed it today
 *   hungry   alive, nobody has fed it yet today
 *   weak     after 20:00 and still not fed by both
 *   sleep    the fire went out
 *   idle / warm   still an egg (warm once one person chatted today)
 */
export function getPetState(state) {
  const sleeping = state.phase === 'out';
  const stage = getPetStage(sleeping ? state.storedCount : state.count);
  let mood;
  if (sleeping) mood = 'sleep';
  else if (state.phase === 'egg') mood = state.meFed || state.peerFed ? 'warm' : 'idle';
  else if (state.fedToday) mood = 'joy';
  else if (state.expiring) mood = 'weak';
  else if (state.meFed || state.peerFed) mood = 'waiting';
  else mood = 'hungry';
  const fullness = (state.meFed ? 0.5 : 0) + (state.peerFed ? 0.5 : 0);
  return { stage, mood, fullness, tier: state.tier };
}

/**
 * Whether the care strip above the composer should show. It stays out of the
 * way for chats that never started a fire, and for fires that went out more
 * than a week ago; the pet sheet still offers every action.
 */
export function shouldShowCareBar(state, pet) {
  if (state.restorable) return true;
  if (pet.mood === 'joy' || pet.mood === 'idle') return false;
  if (pet.mood === 'sleep') return Boolean(state.lastCompleted) && state.lastCompleted >= shiftDateString(state.today, -7);
  return true;
}

function formatTimeLeft(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours <= 0) return `${mins} นาที`;
  return mins ? `${hours} ชม. ${mins} นาที` : `${hours} ชม.`;
}

/**
 * Copy and the one action for the care bar and pet sheet.
 * action.kind: 'feed' (send a spark), 'nudge' (remind the partner),
 * 'restore' (bring back a broken run) or null when there is nothing to do.
 */
export function describePet(state, pet, partnerName = 'เพื่อน') {
  const name = pet.stage.name;
  const partner = partnerName || 'เพื่อน';
  const feed = (label) => ({ kind: 'feed', label });
  const nudge = { kind: 'nudge', label: 'สะกิดเพื่อน' };

  if (state.restorable) {
    return {
      title: 'ฟื้นความทรงจำน้องไฟ',
      line: `ไฟ ${state.brokenCount} วันดับไป กู้คืนได้อีก ${state.restoreHoursLeft} ชม.`,
      action: { kind: 'restore', label: 'กู้ไฟคืน' },
      tone: 'danger',
    };
  }
  switch (pet.mood) {
    case 'sleep':
      return {
        title: `${name}หลับไปแล้ว`,
        line: state.recoverableLater
          ? `คุยกันครบทั้งคู่เพื่อปลุก แล้วกู้ไฟ ${state.storedCount} วันคืนได้ใน 48 ชม.`
          : 'ขาดการดูแลไปหนึ่งวัน คุยกันครบทั้งคู่เพื่อจุดไฟใหม่',
        action: state.meFed ? nudge : feed('ปลุกน้องไฟ'),
        tone: 'muted',
      };
    case 'idle':
      return { title: 'ไข่ไฟรอฟัก', line: 'คุยกันทั้งคู่ภายในวันนี้เพื่อฟักไข่', action: feed('อุ่นไข่'), tone: 'warm' };
    case 'warm':
      return state.meFed
        ? { title: 'ไข่เริ่มอุ่นแล้ว', line: `รอ ${partner} ตอบกลับวันนี้เพื่อฟักไข่`, action: nudge, tone: 'warm' }
        : { title: 'ไข่เริ่มอุ่นแล้ว', line: `${partner} อุ่นไข่แล้ว ถึงตาคุณ!`, action: feed('อุ่นไข่'), tone: 'warm' };
    case 'joy':
      return {
        title: `${name}อิ่มแล้ว`,
        line: pet.stage.next
          ? `ไฟต่อเนื่อง ${state.count} วัน · อีก ${pet.stage.daysToNext} วันจะเป็น${pet.stage.next.name}`
          : `ไฟต่อเนื่อง ${state.count} วัน · พรุ่งนี้มาดูแลกันอีกนะ`,
        action: null,
        tone: 'happy',
      };
    case 'weak':
      return {
        title: 'ไฟใกล้มอดแล้ว!',
        line: `เหลือ ${formatTimeLeft(state.minutesLeft)} ก่อน${name}จะหลับ`,
        action: state.meFed ? nudge : feed('ป้อนไฟด่วน'),
        tone: 'danger',
      };
    case 'waiting':
      return state.meFed
        ? { title: `${name}รออีกคำ`, line: `รอ ${partner} ป้อนไฟเพื่อนับวันที่ ${state.nextDay}`, action: nudge, tone: 'warm' }
        : { title: `${partner} ป้อนแล้ว`, line: `ถึงตาคุณ! ป้อนไฟเพื่อนับวันที่ ${state.nextDay}`, action: feed('ป้อนไฟ'), tone: 'warm' };
    default:
      return {
        title: `${name}หิวแล้ว`,
        line: `คุยกันทั้งคู่วันนี้เพื่อนับวันที่ ${state.nextDay}`,
        action: feed('ป้อนไฟ'),
        tone: 'warm',
      };
  }
}

/**
 * The last `days` days, oldest first, for the care calendar.
 * status: 'lit' (both chatted), 'half' (today, one chatted), 'ash' (part of a
 * run that has since gone out), 'empty'.
 */
export function getCareHistory(state, days = 7) {
  const runEnd = state.lastCompleted;
  const runLength = state.phase === 'egg' ? 0 : state.storedCount;
  const runStart = runEnd && runLength ? shiftDateString(runEnd, -(runLength - 1)) : null;
  return Array.from({ length: days }, (_, i) => {
    const date = shiftDateString(state.today, i - (days - 1));
    const isToday = date === state.today;
    const inRun = Boolean(runStart) && date >= runStart && date <= runEnd;
    let status = 'empty';
    if (inRun) status = state.phase === 'out' ? 'ash' : 'lit';
    else if (isToday && (state.meFed || state.peerFed)) status = 'half';
    return { date, isToday, status };
  });
}

export const QUICK_SPARK_MESSAGES = [
  '🔥 มาป้อนไฟให้น้องไฟกันวันนี้!',
  '🔥 ทักทายเติมไฟประจำวัน!',
  '⚡ เติมไฟแล้วนะ วันนี้คุยอะไรกันดี',
  '🔥 ส่งไฟให้แล้ว น้องไฟอิ่มไปครึ่งท้อง!',
];

export const NUDGE_SPARK_MESSAGES = [
  '🔥 น้องไฟรอเธออยู่นะ มาป้อนไฟกัน!',
  '🥺 น้องไฟหิวแล้ว ทักกลับมาหน่อยน้า',
  '⏳ อย่าให้ไฟเรามอดนะ ตอบกลับหน่อย!',
];

export function pickSparkMessage(kind = 'feed') {
  const list = kind === 'nudge' ? NUDGE_SPARK_MESSAGES : QUICK_SPARK_MESSAGES;
  return list[Math.floor(Math.random() * list.length)];
}
