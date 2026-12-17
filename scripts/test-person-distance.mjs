import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDistancePrivacyFloor, formatPersonDistance } from '../src/utils/distance.js';
import { formatDistance } from '../src/utils/formatters.js';

test('applyDistancePrivacyFloor enforces floor at 0.7 km', () => {
  assert.equal(applyDistancePrivacyFloor(0.1), 0.7);
  assert.equal(applyDistancePrivacyFloor(0.7), 0.7);
  assert.equal(applyDistancePrivacyFloor(1.5), 1.5);
  assert.equal(applyDistancePrivacyFloor(-1), null);
  assert.equal(applyDistancePrivacyFloor(NaN), null);
});

test('formatPersonDistance formats distances <= 1 km naturally', () => {
  // Within campus / close range: shows "< 1 กม." instead of awkward "700 เมตร"
  assert.equal(formatPersonDistance(0.1), '< 1 กม.');
  assert.equal(formatPersonDistance(0.7), '< 1 กม.');
  assert.equal(formatPersonDistance(1.0), '< 1 กม.');
});

test('formatPersonDistance detailed mode gives friendly campus context for <= 1 km', () => {
  assert.equal(formatPersonDistance(0.5, { detailed: true }), 'อยู่ในบริเวณวิทยาเขตเดียวกัน (< 1 กม.)');
  assert.equal(formatPersonDistance(1.0, { detailed: true }), 'อยู่ในบริเวณวิทยาเขตเดียวกัน (< 1 กม.)');
});

test('formatPersonDistance handles abnormal/mock/emulator distances gracefully', () => {
  // If an emulator has coordinates in USA or mock profile is far (> 100km)
  assert.equal(formatPersonDistance(500), 'ในวิทยาเขตเดียวกัน');
  assert.equal(formatPersonDistance(12500, { detailed: true }), 'อยู่ในบริเวณวิทยาเขตเดียวกัน');
});

test('formatPersonDistance formats realistic off-campus distances properly', () => {
  assert.equal(formatPersonDistance(2.34), '2.3 กม.');
  assert.equal(formatPersonDistance(8.9), '8.9 กม.');
  assert.equal(formatPersonDistance(15.2), '15 กม.');
});

test('formatPersonDistance handles null/undefined with custom fallback', () => {
  assert.equal(formatPersonDistance(null, { fallback: 'ในวิทยาเขตเดียวกัน' }), 'ในวิทยาเขตเดียวกัน');
  assert.equal(formatPersonDistance(undefined, { fallback: 'ในวิทยาเขตเดียวกัน' }), 'ในวิทยาเขตเดียวกัน');
  assert.equal(formatPersonDistance(null), '');
});

test('formatDistance in formatters.js passes options through to formatPersonDistance', () => {
  assert.equal(formatDistance(0.4), '< 1 กม.');
  assert.equal(formatDistance(0.4, { detailed: true }), 'อยู่ในบริเวณวิทยาเขตเดียวกัน (< 1 กม.)');
  assert.equal(formatDistance(null, { fallback: 'ในวิทยาเขตเดียวกัน' }), 'ในวิทยาเขตเดียวกัน');
});
