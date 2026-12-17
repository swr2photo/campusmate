import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const pr = createRequire(require.resolve('babel-preset-expo'));
const code = babel.transformSync(readFileSync('src/components/launch/ExpoGoLaunchBootstrap.js', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: [pr('@babel/plugin-transform-react-jsx'), pr('@babel/plugin-transform-modules-commonjs')],
}).code;
function harness() {
  const effects = [], timers = new Map(); let id = 0, finished = 0, holds = 0, appState;
  const react = { createElement: () => null, useRef: value => ({ current: value }),
    useState: value => [value, () => {}], useCallback: fn => fn, useEffect: fn => effects.push(fn) };
  const modules = {
    react,
    'react-native': { AppState: { addEventListener: (_, fn) => { appState = fn; return { remove() {} }; } },
      AccessibilityInfo: { isReduceMotionEnabled: async () => false }, StyleSheet: { create: s => s } },
    'expo-splash-screen': { hideAsync: async () => {} },
    './launchState': { finishLaunch: () => finished++, launchHolds: () => holds, useLaunchFinished: () => false, useLaunchHolds: () => 0 },
    '../../theme': { useTheme: () => ({ colors: {}, isDark: false }) }, '../../../assets/icon.png': 1,
  };
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    assert.ok(name in modules, `unexpected native dependency ${name}`); return modules[name];
  }, setTimeout: (fn, ms) => { timers.set(++id, { fn, ms }); return id; }, clearTimeout: key => timers.delete(key) });
  module.exports.default(); const cleanups = effects.map(fn => fn());
  return { timers, get finished() { return finished; }, hold: () => holds++,
    background: () => appState('background'), cleanup: () => cleanups.forEach(fn => fn?.()) };
}
test('static launch finishes at the intro deadline, without an exit timer cancelled by rerender', () => {
  const h = harness();
  [...h.timers.values()].find(t => t.ms <= 450).fn();
  assert.equal(h.finished, 1);
  h.cleanup(); assert.equal(h.timers.size, 0);
});
test('a new launch hold prevents early dismissal; fail-safe still completes once', () => {
  const h = harness(); h.hold();
  [...h.timers.values()].find(t => t.ms <= 450).fn();
  assert.equal(h.finished, 0);
  [...h.timers.values()].find(t => t.ms === 2000).fn();
  h.background(); assert.equal(h.finished, 1); h.cleanup();
});
test('unmount cancels outstanding launch timers', () => {
  const h = harness(); h.cleanup(); assert.equal(h.timers.size, 0); assert.equal(h.finished, 0);
});
test('diagnostic events retain the native/animation mode without accepting arbitrary metadata', () => {
  const { sanitizeEvent } = require('../src/utils/startup-log-protocol.cjs');
  assert.deepEqual(sanitizeEvent({ phase: 'startup-ui', meta: { native: true, animatedLaunch: false, privateData: 'ignored' } }),
    { phase: 'startup-ui', meta: { native: true, animatedLaunch: false } });
});
