import assert from 'node:assert/strict';
import test from 'node:test';
import { isOperationDue, offlineRetryDelayMs } from './offlineRetryPolicy.mjs';

test('retry delay doubles per attempt and is capped', () => {
  assert.equal(offlineRetryDelayMs(1), 1000);
  assert.equal(offlineRetryDelayMs(2), 2000);
  assert.equal(offlineRetryDelayMs(4), 8000);
  assert.equal(offlineRetryDelayMs(50), 60000);
});

test('operation without a schedule is due immediately', () => {
  assert.equal(isOperationDue({}, 0), true);
  assert.equal(isOperationDue({ nextAttemptAt: 0 }, 5000), true);
});

test('operation is due once its scheduled time has arrived', () => {
  assert.equal(isOperationDue({ nextAttemptAt: 2000 }, 1999), false);
  assert.equal(isOperationDue({ nextAttemptAt: 2000 }, 2000), true);
});