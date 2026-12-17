import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeviceTier,
  classifyDeviceTier,
  getMediaPerformanceConfig,
  _resetDeviceTierCacheForTest,
} from './deviceTier.js';

const GIB = 1024 * 1024 * 1024;

test('deviceTier exports correct tier constants', () => {
  assert.equal(DeviceTier.LOW, 'low');
  assert.equal(DeviceTier.MID, 'mid');
  assert.equal(DeviceTier.HIGH, 'high');
});

test('large-screen Android with <= 4 GB RAM or isLowRamDevice classifies as LOW', () => {
  assert.equal(
    classifyDeviceTier({
      platform: 'android',
      width: 412,
      height: 915,
      scale: 2.625,
      apiLevel: 34,
      totalMemoryBytes: 3.7 * GIB, // 4 GB class phone with big FHD+ display
      cpuCores: 8,
    }),
    DeviceTier.LOW,
  );
  assert.equal(
    classifyDeviceTier({
      platform: 'android',
      width: 412,
      height: 915,
      scale: 3,
      apiLevel: 34,
      totalMemoryBytes: 6 * GIB,
      isLowRamDevice: true,
    }),
    DeviceTier.LOW,
  );
});

test('6 GB Android classifies as MID and 8 GB+ modern Android classifies as HIGH', () => {
  assert.equal(
    classifyDeviceTier({
      platform: 'android',
      width: 412,
      height: 915,
      scale: 2.625,
      apiLevel: 33,
      totalMemoryBytes: 5.6 * GIB, // e.g. Galaxy M32 6 GB
      cpuCores: 8,
    }),
    DeviceTier.MID,
  );
  assert.equal(
    classifyDeviceTier({
      platform: 'android',
      width: 412,
      height: 915,
      scale: 3,
      apiLevel: 34,
      totalMemoryBytes: 8 * GIB,
      cpuCores: 8,
    }),
    DeviceTier.HIGH,
  );
  // 8 GB RAM on very old Android API 29 stays capped at MID
  assert.equal(
    classifyDeviceTier({
      platform: 'android',
      width: 412,
      height: 915,
      scale: 3,
      apiLevel: 29,
      totalMemoryBytes: 8 * GIB,
      cpuCores: 8,
    }),
    DeviceTier.MID,
  );
});

test('OTA fallback without native RAM uses physical pixels, API level, and budget model rules', () => {
  // Large-screen budget model without native RAM probe -> LOW
  assert.equal(
    classifyDeviceTier({
      platform: 'android',
      width: 412,
      height: 915,
      scale: 2.5,
      apiLevel: 33,
      model: 'SM-A055F',
    }),
    DeviceTier.LOW,
  );
  // Old Android 10 -> LOW
  assert.equal(
    classifyDeviceTier({
      platform: 'android',
      width: 412,
      height: 915,
      scale: 2.625,
      apiLevel: 29,
      model: 'Pixel 3',
    }),
    DeviceTier.LOW,
  );
  // Sub-720p physical screen -> LOW
  assert.equal(
    classifyDeviceTier({
      platform: 'android',
      width: 360,
      height: 740,
      scale: 1.75,
      apiLevel: 33,
    }),
    DeviceTier.LOW,
  );
  // Standard modern Android without RAM probe stays conservative MID (fixes old dp-area bug)
  assert.equal(
    classifyDeviceTier({
      platform: 'android',
      width: 412,
      height: 915,
      scale: 2.625,
      apiLevel: 33,
      model: 'SM-M325F',
    }),
    DeviceTier.MID,
  );
});

test('iOS classifies standard iPhones as HIGH and compact / low-RAM iPhones as MID', () => {
  assert.equal(
    classifyDeviceTier({ platform: 'ios', width: 393, height: 852, scale: 3 }),
    DeviceTier.HIGH,
  );
  assert.equal(
    classifyDeviceTier({ platform: 'ios', width: 320, height: 568, scale: 2 }),
    DeviceTier.MID,
  );
  _resetDeviceTierCacheForTest();
  assert.equal(typeof getMediaPerformanceConfig().carouselRenderRadius, 'number');
});
