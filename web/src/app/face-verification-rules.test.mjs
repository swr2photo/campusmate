import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivilegedProfileSummary, needsFaceVerification } from './face-verification-rules.mjs';

test('admins are exempt, but an admin switched to user mode is not', () => {
  assert.equal(isPrivilegedProfileSummary({ isAdmin: true }), true);
  assert.equal(isPrivilegedProfileSummary({ isAdmin: true, role: 'user' }), false);
  assert.equal(isPrivilegedProfileSummary({ isAdmin: false }), false);
  assert.equal(isPrivilegedProfileSummary(null), false);
});

test('only a verified or under-review account skips the forced face check', () => {
  assert.equal(needsFaceVerification({}, { status: 'VERIFIED' }), false);
  assert.equal(needsFaceVerification({}, { status: 'REVIEW_REQUIRED' }), false);
  assert.equal(needsFaceVerification({}, { status: 'UNVERIFIED' }), true);
  assert.equal(needsFaceVerification({}, { status: 'LEGACY' }), true);
  assert.equal(needsFaceVerification({}, { status: 'REVOKED' }), true);
  assert.equal(needsFaceVerification({ isAdmin: true }, { status: 'UNVERIFIED' }), false);
  assert.equal(needsFaceVerification({}, null), false);
});