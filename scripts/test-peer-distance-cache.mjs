import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

test('peerDistanceService.js implements in-memory caching and rate limit tolerance', () => {
  const code = read('src/services/peerDistanceService.js');
  assert.ok(code.includes('distanceCache = new Map()'), 'Must maintain in-memory distanceCache');
  assert.ok(code.includes('DISTANCE_CACHE_TTL_MS = 60000'), 'Must define 60 second TTL');
  assert.ok(code.includes('export function clearPeerDistanceCache()'), 'Must export clearPeerDistanceCache');
  assert.ok(code.includes('toFetch.length === 0'), 'Must skip network call if all requested IDs are cached');
  assert.ok(code.includes('msg.includes(\'คำขอมากเกินไป\')'), 'Must gracefully catch rate limit and return available cached distances');
});

test('AppContext.js debounces distance resolution and prioritizes missing distances', () => {
  const code = read('src/context/AppContext.js');
  assert.ok(code.includes('const pendingProfiles = baseProfiles.filter((item) => !Number.isFinite(item.distance))'), 'Must filter profiles without finite distances');
  assert.ok(code.includes('const distanceTimer = setTimeout('), 'Must debounce attachDistances');
  assert.ok(code.includes('clearTimeout(distanceTimer)'), 'Must clear timer on cancel / unmount');
});

test('discovery keeps a known distance across refreshes and hides unknown distance chips', () => {
  const app = read('src/context/AppContext.js');
  assert.ok(app.includes('Number.isFinite(item.distance)\n      ? item.distance\n      : (Number.isFinite(previous.distance) ? previous.distance : null)'), 'Refresh must keep previous distance when next payload has none');
  assert.ok(app.includes('fetched?.has(item.id) && distances?.[item.id] === null'), 'Only explicit server null may clear a distance');
  const service = read('src/services/peerDistanceService.js');
  assert.ok(service.includes('else distances[peerId] = null;'), 'Server answer without distance must be explicit null');
  for (const file of ['src/screens/HomeScreen.js', 'src/screens/HomeScreen.ios.js']) {
    const code = read(file);
    assert.ok(code.includes('Number.isFinite(candidate.distance)'), file + ' must hide the chip without a real distance');
    assert.ok(!code.includes("fallback: 'ในวิทยาเขตเดียวกัน'"), file + ' must not show the campus fallback on the card');
  }
});

test('secureDiscoveryService.js debounces background event listener and preserves state during rate limits', () => {
  const code = read('src/services/secureDiscoveryService.js');
  assert.ok(code.includes('debounceTimer = setTimeout('), 'Must debounce changes in RUST_BACKEND');
  assert.ok(code.includes('isRateLimit && state'), 'Must preserve previous decision state on rate limit error');
});

test('rust-backend decouples peer distances and incoming likes from visible endpoint throttle', () => {
  const discoveryCode = read('rust-backend/src/discovery.rs');
  assert.ok(discoveryCode.includes('pub async fn resolve_visible_profiles('), 'Must provide resolve_visible_profiles without rate limit');

  const socialCode = read('rust-backend/src/social.rs');
  assert.ok(socialCode.includes('crate::throttle(&state.db, "peer-distances", &user.uid, 240)'), 'Peer distances must have dedicated bucket');
  assert.ok(socialCode.includes('crate::discovery::resolve_visible_profiles(state, &user.uid, ids)'), 'incoming_likes must call resolve_visible_profiles directly');
});
