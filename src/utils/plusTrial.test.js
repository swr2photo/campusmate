import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trialStatus } from './plusTrial.js';

const now = 1_800_000_000_000;
const window = { enabled: true, startsAt: now - 1000, endsAt: now + 1000 };

test('trial is offered only while enabled and inside the window', () => {
  assert.deepEqual(trialStatus(window, now), { endsAt: now + 1000, days: 7 });
  assert.equal(trialStatus({ ...window, enabled: false }, now), null);
  assert.equal(trialStatus({ ...window, startsAt: now + 1 }, now), null);
  assert.equal(trialStatus({ ...window, endsAt: now - 1 }, now), null);
  assert.equal(trialStatus(null, now), null);
  assert.equal(trialStatus({ enabled: true, startsAt: 0, endsAt: now }, now), null);
});