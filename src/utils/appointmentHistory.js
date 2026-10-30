import { canCancelMeetup, isMeetupExpired } from './meetupTime';

// Appointment rows for the history screen and the Activities tab, built from
// the raw appointments in AppContext. Dates are local calendar keys (YYYY-MM-DD).

export const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
export const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];
export const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export function dateKeyFromDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function dateFromKey(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === 'function') {
    try {
      const date = value.toDate();
      return Number.isNaN(date.getTime()) ? null : date;
    } catch {
      return null;
    }
  }
  const seconds = typeof value?.seconds === 'number' ? value.seconds : value?._seconds;
  if (typeof seconds === 'number') {
    const date = new Date(seconds * 1000 + (value.nanoseconds || value._nanoseconds || 0) / 1e6);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === 'number' || typeof value === 'string') {
    const date = new Date(typeof value === 'number' && value < 1e11 ? value * 1000 : value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

export function todayKey() {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return dateKeyFromDate(today);
}

export function appointmentDateKey(appointment) {
  const schedule = appointment?.meetup?.schedule || appointment?.schedule || {};
  const scheduleDate = String(schedule.date || '').trim();
  if (dateFromKey(scheduleDate)) return scheduleDate;
  return dateKeyFromDate(toDate(appointment?.scheduledFor || schedule.scheduledFor));
}

export function monthTitle(date) {
  return `${THAI_MONTHS[date.getMonth()]} ${date.getFullYear() + 543}`;
}

export function monthCells(monthDate) {
  const firstDay = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
  const daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: firstDay.getDay() }, () => null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(monthDate.getFullYear(), monthDate.getMonth(), day, 12, 0, 0, 0));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/** upcoming | pending | past | cancelled, the filter an appointment belongs to. */
export function appointmentPhase(appointment, nowKey = todayKey()) {
  if (appointment.status === 'cancelled') return 'cancelled';
  if (appointment.dateKey < nowKey || appointment.isExpired) return 'past';
  return appointment.status === 'pending' ? 'pending' : 'upcoming';
}

function isUpcoming(appointment, nowKey) {
  const phase = appointmentPhase(appointment, nowKey);
  return phase === 'upcoming' || phase === 'pending';
}

export function compareAppointments(first, second, nowKey) {
  const firstUpcoming = isUpcoming(first, nowKey);
  const secondUpcoming = isUpcoming(second, nowKey);
  if (firstUpcoming !== secondUpcoming) return firstUpcoming ? -1 : 1;
  const firstTime = (dateFromKey(first.dateKey)?.getTime() || 0) + startMinutes(first) * 60000;
  const secondTime = (dateFromKey(second.dateKey)?.getTime() || 0) + startMinutes(second) * 60000;
  return firstUpcoming ? firstTime - secondTime : secondTime - firstTime;
}

function startMinutes(appointment) {
  const match = /^(\d{1,2}):(\d{2})/.exec(appointment.schedule?.startTime || '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

/** Display rows, upcoming first, then the most recent past ones. */
export function buildAppointmentRows(appointments, { currentUserId, peopleById, nowKey = todayKey() }) {
  return appointments
    .map((appointment) => {
      const meetup = appointment.meetup || {};
      const schedule = meetup.schedule || appointment.schedule || {};
      const isHost = appointment.hostId === currentUserId;
      const otherUserId = isHost ? appointment.guestId : appointment.hostId;
      const status = appointment.status || 'active';
      const cancelCheck = canCancelMeetup(meetup || appointment);
      const row = {
        ...appointment,
        dateKey: appointmentDateKey(appointment),
        meetup,
        schedule,
        otherUserId,
        person: peopleById.get(otherUserId) || {},
        status,
        isHost,
        scheduledAt: toDate(appointment.scheduledFor || schedule.scheduledFor),
        isExpired: isMeetupExpired(meetup || appointment),
        canCancel: status === 'active' && cancelCheck.allowed,
        cancelReason: cancelCheck.reason,
      };
      return { ...row, phase: appointmentPhase(row, nowKey) };
    })
    .filter((appointment) => appointment.dateKey)
    .sort((first, second) => compareAppointments(first, second, nowKey));
}

/** The soonest appointment that has not happened yet, or null. */
export function nextAppointment(rows) {
  return rows.find((row) => row.phase === 'upcoming' || row.phase === 'pending') || null;
}

export function timeRangeLabel(schedule = {}) {
  const { startTime, endTime } = schedule;
  if (!startTime && !endTime) return '';
  return `${startTime || ''}${startTime && endTime ? '–' : ''}${endTime || ''} น.`;
}

export function shortDateLabel(dateKey, nowKey = todayKey()) {
  const date = dateFromKey(dateKey);
  if (!date) return '';
  const tomorrow = new Date(dateFromKey(nowKey)); tomorrow.setDate(tomorrow.getDate() + 1);
  if (dateKey === nowKey) return 'วันนี้';
  if (dateKey === dateKeyFromDate(tomorrow)) return 'พรุ่งนี้';
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${THAI_MONTHS_SHORT[date.getMonth()]}`;
}
