import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canCancelMeetup,
  endTimeFor,
  isMeetupExpired,
  startTimeOptions,
  validateMeetupSchedule,
} from './meetup-rules.mjs';

const NOW = Date.parse('2026-11-10T10:00:00+07:00');

test('rejects a meetup that ends before it starts or is in the past', () => {
  assert.equal(validateMeetupSchedule({ date: '2026-11-11', startTime: '12:00', endTime: '11:00' }, NOW).ok, false);
  assert.equal(validateMeetupSchedule({ date: '2026-11-10', startTime: '09:00', endTime: '10:30' }, NOW).ok, false);
  assert.equal(validateMeetupSchedule({ date: '2026-11-11', startTime: '12:00', endTime: '13:00' }, NOW).ok, true);
});

test('offers only start times that are still in the future today', () => {
  const today = startTimeOptions('2026-11-10', NOW);
  assert.equal(today[0], '10:30');
  assert.ok(!today.includes('09:30'));
  assert.equal(startTimeOptions('2026-11-11', NOW)[0], '06:00');
});

test('ends the meetup on the same day or returns null past midnight', () => {
  assert.equal(endTimeFor('10:00', 120), '12:00');
  assert.equal(endTimeFor('23:00', 120), null);
});

test('blocks cancellation within 24 hours of the scheduled start', () => {
  const meetup = { schedule: { date: '2026-11-11', startTime: '12:00', endTime: '13:00' } };
  assert.equal(canCancelMeetup(meetup, NOW).allowed, true);
  const nearStart = Date.parse('2026-11-10T13:00:00+07:00');
  assert.equal(canCancelMeetup(meetup, nearStart).allowed, false);
});

test('treats a meetup as expired after its end time', () => {
  const meetup = { schedule: { date: '2026-11-10', startTime: '08:00', endTime: '09:00' } };
  assert.equal(isMeetupExpired(meetup, NOW), true);
  assert.equal(isMeetupExpired({ schedule: { date: '2026-11-11', endTime: '09:00' } }, NOW), false);
});