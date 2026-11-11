import test from 'node:test';
import assert from 'node:assert/strict';
import { canSendInRoom, isRoomClosed } from '../src/utils/matchState.js';

test('an unmatched room is closed and cannot receive messages', () => {
  assert.equal(isRoomClosed({ id: 'c-a-b', active: false }), true);
  assert.equal(canSendInRoom({ id: 'c-a-b', active: false }), false);
  assert.equal(canSendInRoom({ id: 'c-a-b', isClosed: true }), false);
});

test('a re-matched active room is sendable again', () => {
  assert.equal(isRoomClosed({ id: 'c-a-b', active: true }), false);
  assert.equal(canSendInRoom({ id: 'c-a-b', active: true }), true);
  assert.equal(canSendInRoom({ id: 'c-a-b' }), true);
});
