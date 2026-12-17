import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isUserOnline } from '../src/utils/chatPresence.js';

const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

test('isUserOnline correctly evaluates presence records and privacy visibility', () => {
  const now = 1700000000000;

  // 1. Both online and visible with valid expiration
  assert.equal(isUserOnline({ visible: true, isOnline: true, expiresAt: now + 30000 }, now), true);

  // 2. Both online and visible without expiresAt
  assert.equal(isUserOnline({ visible: true, isOnline: true }, now), true);

  // 3. Online flag true but expired session
  assert.equal(isUserOnline({ visible: true, isOnline: true, expiresAt: now - 5000 }, now), false);

  // 4. Online flag true but hidden by privacy settings (visible: false)
  assert.equal(isUserOnline({ visible: false, isOnline: true, expiresAt: now + 30000 }, now), false);

  // 5. Visible but not online (offline / expired session)
  assert.equal(isUserOnline({ visible: true, isOnline: false }, now), false);

  // 6. Null or undefined record
  assert.equal(isUserOnline(null), false);
  assert.equal(isUserOnline(undefined), false);
  assert.equal(isUserOnline({}), false);
});

test('HomeScreen.js imports and uses useProfilePresence and renders onlineDot on Discover card', () => {
  const code = read('src/screens/HomeScreen.js');
  assert.ok(code.includes("from '../hooks/useProfilePresence'"), 'HomeScreen.js must import from useProfilePresence');
  assert.ok(code.includes('useProfilePresence([currentCandidateId, nextCandidateId])'), 'HomeScreen.js must query presence for active candidates');
  assert.ok(code.includes('isOnline={isCurrentOnline}'), 'HomeScreen.js must pass isOnline to DiscoverProfileCard');
  assert.ok(code.includes('style={styles.onlineDot}'), 'HomeScreen.js must render onlineDot when isOnline is true');
  // Face verification icon rendered after name in nameRow instead of top badges
  assert.ok(!code.includes('ยืนยันใบหน้าแล้ว</Text>'), 'HomeScreen.js must not render text badge at card top');
  assert.ok(code.includes("candidate.isFaceVerified ? (\n                  <FeatureIcon\n                    accessibilityLabel=\"ยืนยันใบหน้าแล้ว\"\n                    color=\"#38BDF8\"\n                    name=\"checkmark.seal.fill\""), 'HomeScreen.js must render checkmark.seal.fill directly in nameRow');
});

test('HomeScreen.ios.js imports and uses useProfilePresence and renders onlineDot on Discover card', () => {
  const code = read('src/screens/HomeScreen.ios.js');
  assert.ok(code.includes("from '../hooks/useProfilePresence'"), 'HomeScreen.ios.js must import from useProfilePresence');
  assert.ok(code.includes('useProfilePresence([currentCandidateId, nextCandidateId])'), 'HomeScreen.ios.js must query presence for active candidates');
  assert.ok(code.includes('isOnline={isCurrentOnline}'), 'HomeScreen.ios.js must pass isOnline to ProfileCard');
  assert.ok(code.includes('accessibilityLabel="ออนไลน์"'), 'HomeScreen.ios.js must have accessible online dot');
  // Face verification icon rendered after name
  assert.ok(code.includes('candidate.isFaceVerified ? (\n                    <FeatureIcon\n                      accessibilityLabel="ยืนยันใบหน้าแล้ว"\n                      color="#38BDF8"\n                      name="checkmark.seal.fill"'), 'HomeScreen.ios.js must render checkmark.seal.fill directly after name');
});

test('useProfilePresence hook file exists and exports hook and isUserOnline', () => {
  const hookCode = read('src/hooks/useProfilePresence.js');
  assert.ok(hookCode.includes('export function useProfilePresence('), 'useProfilePresence must export hook');
  assert.ok(hookCode.includes('export { isUserOnline }'), 'useProfilePresence must export isUserOnline helper');
});
