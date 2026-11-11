const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
export const MEETUP_PEOPLE_MIN = 2;
export const MEETUP_PEOPLE_MAX = 20;
export const MEETUP_DURATION_OPTIONS = [30, 60, 90, 120, 180];
export const MEETUP_LEAD_MS = 60 * 1000;
export const MEETUP_CANCEL_LEAD_MS = 24 * 60 * 60 * 1000;

const pad = (value) => String(value).padStart(2, '0');

export function bangkokMillis(date, time) {
  return Date.parse(`${date}T${time}:00+07:00`);
}

export function bangkokDateString(ms) {
  return new Date(ms + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

export function toMinutes(time) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function fromMinutes(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function startTimeOptions(date, now = Date.now(), from = 6 * 60, to = 22 * 60, step = 30) {
  const options = [];
  for (let minutes = from; minutes <= to; minutes += step) {
    const time = fromMinutes(minutes);
    if (bangkokMillis(date, time) > now + MEETUP_LEAD_MS) options.push(time);
  }
  return options;
}

export function endTimeFor(start, duration) {
  const minutes = toMinutes(start) + duration;
  return minutes < 24 * 60 ? fromMinutes(minutes) : null;
}

export function upcomingDays(count = 7, now = Date.now()) {
  return Array.from({ length: count }, (_, index) => {
    const value = bangkokDateString(now + index * 24 * 60 * 60 * 1000);
    return { value, label: index === 0 ? 'วันนี้' : index === 1 ? 'พรุ่งนี้' : value.slice(5) };
  });
}

export function validateMeetupSchedule({ date, startTime, endTime }, now = Date.now()) {
  const start = bangkokMillis(date, startTime);
  const end = bangkokMillis(date, endTime);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { ok: false, message: 'วันหรือเวลาไม่ถูกต้อง' };
  if (end <= start) return { ok: false, message: 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม' };
  if (start <= now + MEETUP_LEAD_MS) return { ok: false, message: 'เวลานัดหมายต้องอยู่ในอนาคต' };
  return { ok: true };
}

export function formatScheduleText({ date, startTime, endTime }) {
  return `${date} · ${startTime}–${endTime}`;
}

export function isMeetupExpired(meetup, now = Date.now()) {
  const schedule = meetup?.schedule;
  if (!schedule?.date || !schedule.endTime) return false;
  const end = bangkokMillis(schedule.date, schedule.endTime);
  return Number.isFinite(end) && now > end;
}

export function canCancelMeetup(meetup, now = Date.now()) {
  if (!meetup) return { allowed: false, reason: 'ไม่พบข้อมูลนัดหมาย' };
  if (isMeetupExpired(meetup, now)) return { allowed: false, reason: 'ไม่สามารถยกเลิกได้ เนื่องจากนัดหมายนี้เลยกำหนดเวลาแล้ว' };
  const start = meetup.schedule?.date && meetup.schedule.startTime
    ? bangkokMillis(meetup.schedule.date, meetup.schedule.startTime)
    : NaN;
  if (!Number.isFinite(start)) return { allowed: true };
  if (now >= start - MEETUP_CANCEL_LEAD_MS) {
    return { allowed: false, reason: 'ไม่สามารถยกเลิกนัดหมายได้ เนื่องจากไม่อนุญาตให้ยกเลิกก่อนวันนัดจริง 1 วัน' };
  }
  return { allowed: true };
}