import assert from 'node:assert/strict';
import test from 'node:test';
import { findRetiredEnvelopeDevice } from './envelopeEviction.mjs';

test('returns a device whose envelope is no longer published', () => {
  assert.equal(findRetiredEnvelopeDevice(['a', 'b', 'old'], ['a', 'b', 'me'], 'me'), 'old');
});

test('never evicts an active device or the current identity device', () => {
  assert.equal(findRetiredEnvelopeDevice(['a', 'me'], ['a', 'b', 'me'], 'me'), null);
  assert.equal(findRetiredEnvelopeDevice(['me', 'a'], [], 'me'), 'a');
});

test('returns null when every envelope belongs to an active device', () => {
  assert.equal(findRetiredEnvelopeDevice(['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd', 'e', 'me'], 'me'), null);
});
