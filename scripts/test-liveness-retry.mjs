import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { createPhotoVerification, messageFor } from '../src/services/photoVerificationProtocol.mjs';

const require = createRequire(import.meta.url), babel = require('@babel/core');
const presetRequire = createRequire(require.resolve('babel-preset-expo'));
const code = babel.transformSync(readFileSync('src/components/LivenessVerificationSheet.js', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: [presetRequire('@babel/plugin-transform-react-jsx'), presetRequire('@babel/plugin-transform-modules-commonjs')],
}).code;
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.props?.children || []).flat(Infinity).flatMap(nodes)];
const textOf = tree => nodes(tree).filter(node => node.type === 'Text').flatMap(node => node.props.children).filter(value => typeof value === 'string');
const button = (tree, label) => nodes(tree).find(node => node.type === 'Pressable' && textOf(node).includes(label));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

function screen(flow, { result = null, step = 'consent', consent = false } = {}) {
  const states = [], refs = []; let stateIndex = 0, refIndex = 0;
  const element = (type, props, ...children) => ({ type, props: { ...props, children } });
  const react = {
    createElement: element,
    useState(initial) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial;
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
    },
    useRef(initial) { const index = refIndex++; return refs[index] ||= { current: initial }; },
    useEffect() {}, useCallback: callback => callback,
  };
  const defaultComponent = name => ({ __esModule: true, default: name });
  const modules = {
    react,
    'react-native': { View: 'View', Modal: 'Modal', ScrollView: 'ScrollView', Switch: 'Switch',
      StyleSheet: { create: value => value }, useWindowDimensions: () => ({ width: 390, height: 844 }) },
    '@expo/ui': { BottomSheet: 'BottomSheet', RNHostView: 'RNHostView' },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    './NativePressable': { Pressable: 'Pressable' }, './NativeCard': defaultComponent('NativeCard'),
    './AppText': { ...defaultComponent('Text'), AppTextInput: 'TextInput' },
    './FeatureIcon': defaultComponent('FeatureIcon'), './FaceGestureStage': defaultComponent('FaceGestureStage'),
    './NativeButton': defaultComponent('NativeButton'), './LiquidGlassSurface': { GlassIconButton: 'GlassIconButton' },
    './illustrations': Object.fromEntries(['CheckingScene', 'FaceScanScene', 'Mascot', 'ResultScene'].map(name => [name, name])),
    '../hooks/useResponsiveSize': { useResponsiveSize: () => ({ gutter: 20, font: { display: 28 }, illustration: { hero: 180, compact: 90 } }) },
    '../theme': { useTheme: () => ({ colors: { canvas: '#000', card: '#111', ink: '#fff', inkMuted: '#aaa', primary: '#55f' } }) },
    '../services/photoVerificationProtocol.mjs': { messageFor },
    '../services/photoVerificationService': { getPhotoVerification: () => flow },
  };
  const module = { exports: {} };
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`, { AbortController, __DEV__: false })(name => modules[name] || {}, module, module.exports);
  const successes = [];
  const render = () => { stateIndex = refIndex = 0; return module.exports.default({ visible: true, onSuccess: result => successes.push(result) }); };
  render();
  // Initial snapshot of the real sheet's state, representing a server result.
  states[0] = step; states[1] = consent; states[4] = result;
  return { render, states, successes };
}

test('a failed round can be retried directly with a new server session and no stale result', async () => {
  const ids = ['7c9e6679-7425-40de-944b-e07fc1f90ae1', '7c9e6679-7425-40de-944b-e07fc1f90ae2'];
  const calls = [], streams = []; const second = deferred(); let creates = 0;
  const flow = createPhotoVerification({ consentVersion: 'test',
    bridge: { isAvailable: () => true, present: async options => { streams.push(options.sessionId); return { streamCompleted: true }; } },
    client: { request: async (path, options) => {
      calls.push({ path, options });
      if (path === '/v1/identity/photo-verifications') {
        const index = creates++;
        const session = { verificationId: ids[index], sessionId: `session-${index + 1}`, region: 'ap-southeast-7' };
        if (index === 1) await second.promise;
        return session;
      }
      const id = path.split('/').at(-2);
      return { verificationId: id, status: id === ids[0] ? 'FAILED' : 'VERIFIED', reason: 'FACE_NOT_MATCHED', badge: 'PHOTO_VERIFIED' };
    } },
  });
  const s = screen(flow, { consent: true });
  await nodes(s.render()).find(node => node.type === 'NativeButton').props.onPress();
  const failed = s.render(); assert.ok(textOf(failed).includes('ยังไม่ผ่าน ไม่เป็นไรนะ')); assert.equal(s.successes.length, 0);
  const retry = button(failed, 'ลองอีกครั้ง'); assert.ok(retry);
  const pending = retry.props.onPress();
  assert.equal(s.states[4], null, 'the previous failed result is cleared synchronously');
  assert.equal(s.states[0], 'running');
  await retry.props.onPress(); // duplicate tap must not create another round
  second.resolve(); await pending;
  assert.equal(creates, 2); assert.deepEqual(streams, ['session-1', 'session-2']);
  assert.ok(calls.some(call => call.path === `/v1/identity/photo-verifications/${ids[1]}/complete`));
  assert.ok(textOf(s.render()).includes('ยืนยันใบหน้าสำเร็จแล้ว!')); assert.equal(s.successes.length, 1);
});

for (const [reason, title] of [
  ['RATE_LIMITED', 'พักการสแกนสักครู่'], ['resource-exhausted', 'พักการสแกนสักครู่'],
  ['VERIFICATION_IN_PROGRESS', 'รอบก่อนยังไม่สิ้นสุด'],
]) test(`${reason} is distinguished from a new failed face check`, () => {
  const s = screen({}, { step: 'result', consent: true, result: { status: 'FAILED', reason } });
  const text = textOf(s.render());
  assert.ok(text.includes(title)); assert.ok(text.includes(messageFor(reason)));
  assert.equal(text.includes('ยังไม่ผ่าน ไม่เป็นไรนะ'), false);
  assert.equal(text.includes('เคล็ดลับให้ผ่านง่ายขึ้น'), false);
});

test('retry still requires consent when the sheet no longer has it', async () => {
  let calls = 0;
  const s = screen({ run: async () => { calls++; } }, { step: 'result', consent: false, result: { status: 'FAILED', reason: 'FACE_NOT_MATCHED' } });
  await button(s.render(), 'ลองอีกครั้ง').props.onPress();
  assert.equal(calls, 0); assert.equal(s.states[0], 'consent'); assert.equal(s.states[4], null);
});

test('a rejected second create request cannot open the camera or report the first decision', async () => {
  let streams = 0;
  const flow = createPhotoVerification({ consentVersion: 'test', bridge: { isAvailable: () => true, present: async () => { streams++; } },
    client: { request: async () => { throw Object.assign(Error('busy'), { code: 'aborted', details: { reason: 'VERIFICATION_IN_PROGRESS' } }); } } });
  const s = screen(flow, { step: 'result', consent: true, result: { status: 'FAILED', reason: 'FACE_NOT_MATCHED' } });
  await button(s.render(), 'ลองอีกครั้ง').props.onPress();
  assert.equal(streams, 0); assert.equal(s.successes.length, 0);
  assert.ok(textOf(s.render()).includes('รอบก่อนยังไม่สิ้นสุด'));
});
