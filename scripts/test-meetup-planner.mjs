import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultPlan,
  durationLabel,
  endTimeFor,
  nearestStart,
  startTimeOptions,
  upcomingDays,
} from '../src/utils/meetupPlanner.mjs';

// 2026-10-30 23:30 Bangkok is still the 30th there but already the 30th 16:30 UTC.
const lateEvening = Date.parse('2026-10-30T23:30:00+07:00');
const morning = Date.parse('2026-10-30T08:10:00+07:00');

test('days are Bangkok days, starting today', () => {
  const days = upcomingDays(3, Date.parse('2026-10-30T00:20:00+07:00'));
  assert.deepEqual(days.map((day) => day.value), ['2026-10-30', '2026-10-31', '2026-11-01']);
  assert.equal(days[0].label, 'วันนี้');
  assert.equal(days[1].label, 'พรุ่งนี้');
  assert.equal(days[2].label, 'อา. 1 พ.ย.');
});

test('only start times still ahead are offered', () => {
  const today = startTimeOptions('2026-10-30', morning);
  assert.equal(today[0], '08:30');
  assert.equal(today.at(-1), '22:00');
  assert.deepEqual(startTimeOptions('2026-10-30', lateEvening), []);
  assert.equal(startTimeOptions('2026-10-31', lateEvening)[0], '06:00');
});

test('a meetup ends the same day', () => {
  assert.equal(endTimeFor('16:00', 120), '18:00');
  assert.equal(endTimeFor('22:00', 90), '23:30');
  assert.equal(endTimeFor('22:00', 180), null);
});

test('the first plan is always in the future', () => {
  assert.deepEqual(defaultPlan(morning), { date: '2026-10-30', start: '09:00', duration: 120 });
  assert.deepEqual(defaultPlan(lateEvening), { date: '2026-10-31', start: '09:00', duration: 120 });
});

test('a start time that is no longer offered moves to the next one', () => {
  assert.equal(nearestStart(['09:00', '09:30', '10:00'], '09:30'), '09:30');
  assert.equal(nearestStart(['13:00', '13:30'], '09:00'), '13:00');
  assert.equal(nearestStart(['06:00', '06:30'], '19:30'), '06:30');
  assert.equal(nearestStart([], '09:00'), null);
});

test('durations read naturally', () => {
  assert.equal(durationLabel(30), '30 นาที');
  assert.equal(durationLabel(90), '1 ชม. 30 นาที');
  assert.equal(durationLabel(120), '2 ชม.');
});

test('day-part shortcuts pick a start inside that part of the day', async () => {
  const { DAY_PERIODS, periodOf, periodStart } = await import('../src/utils/meetupPlanner.mjs');
  const [morningPart, afternoon, evening, night] = DAY_PERIODS;
  const options = ['10:30', '11:00', '13:30', '17:00', '20:00'];
  assert.equal(periodStart(options, morningPart), '10:30');
  assert.equal(periodStart(options, afternoon), '13:30');
  assert.equal(periodStart(options, evening), '17:00');
  assert.equal(periodStart(options, night), '20:00');
  assert.equal(periodStart(['13:30'], morningPart), null);
  assert.equal(periodOf('16:30').id, 'evening');
});
