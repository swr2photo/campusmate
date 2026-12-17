// Pure checks for the chat streak (ระบบเติมไฟ) and chat pet state. No network.
import assert from 'node:assert/strict';
import {
  describePet,
  getBangkokDateString,
  getCareHistory,
  getEffectiveStreakCount,
  getMinutesUntilBangkokMidnight,
  getPetStage,
  getPetState,
  getStreakState,
  isStreakExpiringSoon,
  shiftDateString,
  shouldShowCareBar,
} from '../src/utils/chatStreak.js';

const NOON = new Date('2026-11-06T05:00:00Z'); // 12:00 Bangkok
const NIGHT = new Date('2026-11-06T14:00:00Z'); // 21:00 Bangkok
const TODAY = '2026-11-06';
const YESTERDAY = '2026-11-05';
let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}
const view = (streak, opts = {}) => {
  const state = getStreakState(streak, { now: NOON, ...opts });
  const pet = getPetState(state);
  return { state, pet, copy: describePet(state, pet, 'มายด์') };
};

check('Bangkok dates and day rollover', () => {
  assert.equal(getBangkokDateString(new Date('2026-11-05T17:30:00Z')), '2026-11-06');
  assert.equal(getBangkokDateString(new Date('2026-11-05T16:59:00Z')), '2026-11-05');
  assert.equal(shiftDateString('2026-03-01', -1), '2026-02-28');
  assert.equal(getMinutesUntilBangkokMidnight(NOON), 720);
});

check('no streak is an idle egg and keeps the care bar hidden', () => {
  const { state, pet, copy } = view(null);
  assert.equal(state.phase, 'egg');
  assert.equal(pet.stage.key, 'egg');
  assert.equal(pet.mood, 'idle');
  assert.equal(copy.action.kind, 'feed');
  assert.equal(shouldShowCareBar(state, pet), false);
});

check('one person chatting today warms the egg', () => {
  const mine = view({ count: 0, myLastDate: TODAY });
  assert.equal(mine.pet.mood, 'warm');
  assert.equal(mine.copy.action.kind, 'nudge');
  assert.equal(shouldShowCareBar(mine.state, mine.pet), true);
  const theirs = view({ count: 0, peerLastDate: TODAY });
  assert.equal(theirs.copy.action.kind, 'feed');
});

check('alive streak not fed today is hungry and counts the next day', () => {
  const { state, pet, copy } = view({ count: 5, longest: 5, lastCompletedDate: YESTERDAY, myLastDate: YESTERDAY, peerLastDate: YESTERDAY });
  assert.equal(state.phase, 'alive');
  assert.equal(state.count, 5);
  assert.equal(state.tier, 'orange');
  assert.equal(pet.stage.key, 'kid');
  assert.equal(pet.mood, 'hungry');
  assert.equal(state.nextDay, 6);
  assert.match(copy.line, /วันที่ 6/);
  assert.equal(state.expiring, false);
});

check('after 20:00 an unfed pet is weak and the badge warns', () => {
  const streak = { count: 5, lastCompletedDate: YESTERDAY, myLastDate: TODAY, peerLastDate: YESTERDAY };
  const state = getStreakState(streak, { now: NIGHT });
  const pet = getPetState(state);
  assert.equal(state.expiring, true);
  assert.equal(pet.mood, 'weak');
  assert.equal(describePet(state, pet).action.kind, 'nudge');
  assert.equal(isStreakExpiringSoon(streak, NIGHT), true);
});

check('both fed today: joy, no warning, bar hidden', () => {
  const streak = { count: 6, lastCompletedDate: TODAY, myLastDate: TODAY, peerLastDate: TODAY };
  const { state, pet, copy } = view(streak);
  assert.equal(pet.mood, 'joy');
  assert.equal(pet.fullness, 1);
  assert.equal(copy.action, null);
  assert.equal(shouldShowCareBar(state, pet), false);
  assert.equal(isStreakExpiringSoon(streak, NIGHT), false);
});

check('a lapsed run shows as out instead of its stale count', () => {
  const streak = { count: 15, longest: 15, lastCompletedDate: '2026-11-02', myLastDate: '2026-11-02', peerLastDate: '2026-11-02' };
  const { state, pet, copy } = view(streak);
  assert.equal(state.phase, 'out');
  assert.equal(state.count, 0);
  assert.equal(getEffectiveStreakCount(streak, NOON), 0);
  assert.equal(pet.mood, 'sleep');
  assert.equal(pet.stage.key, 'fox', 'it sleeps as the stage it reached');
  assert.equal(state.recoverableLater, true);
  assert.equal(state.nextDay, 1);
  assert.equal(isStreakExpiringSoon(streak, NIGHT), false, 'old bug: dead fires showed ⏳ every night');
  assert.match(copy.line, /15 วัน/);
  assert.equal(shouldShowCareBar(state, pet), true);
});

check('a run out for over a week stops showing the care bar', () => {
  const { state, pet } = view({ count: 4, lastCompletedDate: '2026-10-20' });
  assert.equal(state.phase, 'out');
  assert.equal(shouldShowCareBar(state, pet), false);
});

check('restore window, quota and Plus allowance', () => {
  const base = { count: 1, lastCompletedDate: TODAY, brokenCount: 15, brokenAt: NOON.getTime() - 10 * 3600 * 1000, restoresUsedThisMonth: 0 };
  const fresh = view(base);
  assert.equal(fresh.state.restorable, true);
  assert.equal(fresh.state.restoreHoursLeft, 38);
  assert.equal(fresh.copy.action.kind, 'restore');
  assert.equal(shouldShowCareBar(fresh.state, fresh.pet), true);
  assert.equal(view({ ...base, restoresUsedThisMonth: 1 }).state.restorable, false);
  assert.equal(view({ ...base, restoresUsedThisMonth: 1 }, { isPlus: true }).state.restorable, true);
  assert.equal(view({ ...base, brokenAt: NOON.getTime() - 50 * 3600 * 1000 }).state.restorable, false);
  assert.equal(view({ ...base, brokenCount: 2 }).state.restorable, false);
});

check('growth stages and progress', () => {
  const keys = [0, 1, 2, 3, 9, 10, 29, 30, 99, 100, 365].map((n) => getPetStage(n).key);
  assert.deepEqual(keys, ['egg', 'spark', 'spark', 'kid', 'kid', 'fox', 'fox', 'wing', 'wing', 'legend', 'legend']);
  assert.equal(getPetStage(5).daysToNext, 5);
  assert.equal(getPetStage(5).progress, 2 / 7);
  assert.equal(getPetStage(150).next, null);
});

check('care calendar marks the run, today and burnt-out days', () => {
  const alive = getStreakState({ count: 3, lastCompletedDate: YESTERDAY, myLastDate: TODAY }, { now: NOON });
  assert.deepEqual(getCareHistory(alive).map((d) => d.status), ['empty', 'empty', 'empty', 'lit', 'lit', 'lit', 'half']);
  const out = getStreakState({ count: 2, lastCompletedDate: '2026-11-03' }, { now: NOON });
  assert.deepEqual(getCareHistory(out).map((d) => d.status), ['empty', 'empty', 'ash', 'ash', 'empty', 'empty', 'empty']);
  assert.equal(getCareHistory(out).at(-1).isToday, true);
});

console.log(`\n${passed} checks passed`);
