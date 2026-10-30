// Day, time and duration choices for a new meetup. Like the server (see
// utils/partySchedule.js), every date and time is Asia/Bangkok wall-clock time.

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// A start time must still be this far ahead when the request reaches the server.
const LEAD_MS = 5 * 60 * 1000;
const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export const DURATION_OPTIONS = [30, 60, 90, 120, 180];
export const DEFAULT_DURATION = 120;
export const PEOPLE_MIN = 2;
export const PEOPLE_MAX = 20;
// Parts of the day a start time can fall in, with the usual time to suggest.
export const DAY_PERIODS = [
  { id: 'morning', label: 'เช้า', start: '09:00', from: 6 * 60, to: 12 * 60, icon: 'sunrise.fill' },
  { id: 'afternoon', label: 'บ่าย', start: '13:00', from: 12 * 60, to: 16 * 60 + 30, icon: 'sun.max.fill' },
  { id: 'evening', label: 'เย็น', start: '17:00', from: 16 * 60 + 30, to: 19 * 60 + 30, icon: 'sunset.fill' },
  { id: 'night', label: 'ค่ำ', start: '19:30', from: 19 * 60 + 30, to: 23 * 60, icon: 'moon.stars.fill' },
];

const pad = (value) => String(value).padStart(2, '0');

export function toMinutes(time) {
  const match = /^(\d{2}):(\d{2})$/.exec(time || '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

export function fromMinutes(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

const bangkokDate = (ms) => new Date(ms + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
const startMillis = (date, time) => Date.parse(`${date}T${time}:00+07:00`);

/** The next `count` Bangkok days, today first. */
export function upcomingDays(count = 7, now = Date.now()) {
  return Array.from({ length: count }, (_, index) => {
    const value = bangkokDate(now + index * DAY_MS);
    const noon = new Date(Date.parse(`${value}T12:00:00+07:00`) + BANGKOK_OFFSET_MS);
    const weekday = WEEKDAYS[noon.getUTCDay()];
    const relative = index === 0 ? 'วันนี้' : index === 1 ? 'พรุ่งนี้' : '';
    const month = MONTHS[noon.getUTCMonth()];
    return {
      value,
      weekday,
      day: noon.getUTCDate(),
      month,
      relative,
      label: relative || `${weekday} ${noon.getUTCDate()} ${month}`,
    };
  });
}

/** Start times on `date`, every `step` minutes, that are still ahead of `now`. */
export function startTimeOptions(date, now = Date.now(), { from = 6 * 60, to = 22 * 60, step = 30 } = {}) {
  const options = [];
  for (let minutes = from; minutes <= to; minutes += step) {
    const time = fromMinutes(minutes);
    if (startMillis(date, time) > now + LEAD_MS) options.push(time);
  }
  return options;
}

/** HH:mm after `duration` minutes, or null when that runs past midnight. */
export function endTimeFor(start, duration) {
  const minutes = toMinutes(start) + duration;
  return Number.isFinite(minutes) && minutes < 24 * 60 ? fromMinutes(minutes) : null;
}

export function durationLabel(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} ชม.` : '', rest ? `${rest} นาที` : ''].filter(Boolean).join(' ');
}

/** The part of the day a start time falls in. */
export function periodOf(time) {
  const minutes = toMinutes(time);
  return DAY_PERIODS.find((period) => minutes >= period.from && minutes < period.to) || null;
}

/** The offered start closest to a period's usual time, or null when none falls in it. */
export function periodStart(options, period) {
  const inside = options.filter((time) => periodOf(time)?.id === period.id);
  return inside.length ? nearestStart(inside, period.start) : null;
}

/** `wanted` when it is offered, else the first later option, else the last one. */
export function nearestStart(options, wanted) {
  if (!options.length) return null;
  if (options.includes(wanted)) return wanted;
  const target = toMinutes(wanted);
  return options.find((time) => toMinutes(time) >= target) || options[options.length - 1];
}

/**
 * A first plan that is always in the future: today at the next full hour that
 * is at least half an hour away, or the next day with free times at 09:00.
 */
export function defaultPlan(now = Date.now(), days = upcomingDays(7, now)) {
  for (const [index, day] of days.entries()) {
    const options = startTimeOptions(day.value, now);
    if (!options.length) continue;
    if (index === 0) {
      const soon = options.filter((time) => startMillis(day.value, time) >= now + 30 * 60 * 1000);
      const start = soon.find((time) => time.endsWith(':00')) || soon[0];
      if (start && endTimeFor(start, DEFAULT_DURATION)) return { date: day.value, start, duration: DEFAULT_DURATION };
      continue;
    }
    return { date: day.value, start: nearestStart(options, '09:00'), duration: DEFAULT_DURATION };
  }
  return { date: days[0]?.value || bangkokDate(now), start: null, duration: DEFAULT_DURATION };
}

const NOTE_SUGGESTIONS = {
  sport: ['หาเพื่อนออกกำลังกายด้วยกัน', 'มาเล่นกีฬาด้วยกันไหม'],
  club_and_union: ['มาทำกิจกรรมด้วยกันนะ', 'หาเพื่อนเข้าชมรม'],
  coworking_and_study: ['หาเพื่อนติวหนังสือ', 'นั่งทำงานด้วยกันเงียบ ๆ'],
  recreation_and_park: ['ไปเดินเล่นพักผ่อนกัน', 'นั่งคุยชิล ๆ ด้วยกัน'],
  auditorium_and_hall: ['ไปงานนี้ด้วยกันไหม', 'หาเพื่อนไปฟังสัมมนา'],
  canteen_and_market: ['หาเพื่อนกินข้าวด้วยกัน', 'ไปหาของอร่อยกัน'],
};

export function noteSuggestions(category) {
  return NOTE_SUGGESTIONS[category] || ['หาเพื่อนไปด้วยกัน', 'ใครว่างมาเจอกันนะ'];
}
