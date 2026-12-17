import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../src/services/nativeCallRuntime.js', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function load({ platform = 'ios', expoGo = false, webRTC = true, liveKit = true, failFirstRegistration = false } = {}) {
  const imports = [];
  let registrations = 0;
  const modules = {
    'react-native': {
      Platform: { OS: platform },
      NativeModules: { WebRTCModule: webRTC ? {} : null, LivekitReactNativeModule: liveKit ? {} : undefined },
    },
    '../utils/expoGoRuntime': { isExpoGoRuntime: () => expoGo },
    '@livekit/react-native': {
      registerGlobals() {
        registrations += 1;
        if (failFirstRegistration && registrations === 1) throw Error('transient native initialization failure');
      },
    },
    '@livekit/react-native-webrtc': { RTCPeerConnection: class {} },
    'livekit-client': { Room: class {} },
  };
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    require(name) {
      if (name.includes('livekit')) imports.push(name);
      return modules[name];
    },
  });
  return { ...exports, imports, registrations: () => registrations };
}

test('Expo Go never evaluates the native SDK, even if bridge shims are present', () => {
  const runtime = load({ expoGo: true });
  assert.equal(runtime.hasNativeCallRuntime(), false);
  assert.equal(runtime.initializeNativeCallRuntime(), null);
  assert.deepEqual(runtime.imports, []);
});

test('missing native modules and non-native platforms are handled before require', () => {
  for (const options of [{ webRTC: false }, { platform: 'android', liveKit: false }, { platform: 'web' }]) {
    const runtime = load(options);
    assert.equal(runtime.initializeNativeCallRuntime(), null);
    assert.deepEqual(runtime.imports, []);
  }
});

test('a supported installed build registers globals only once across call entry points', () => {
  for (const platform of ['ios', 'android']) {
    const runtime = load({ platform });
    assert.equal(runtime.hasNativeCallRuntime(), true);
    assert.deepEqual(runtime.imports, []);
    const first = runtime.initializeNativeCallRuntime();
    assert.equal(typeof first.client.Room, 'function');
    assert.equal(typeof first.webRTC.RTCPeerConnection, 'function');
    assert.equal(runtime.initializeNativeCallRuntime(), first);
    assert.equal(runtime.registrations(), 1);
  }
});

test('failed native registration does not cache an unusable runtime', () => {
  const runtime = load({ failFirstRegistration: true });
  assert.equal(runtime.initializeNativeCallRuntime(), null);
  assert.ok(runtime.initializeNativeCallRuntime());
  assert.equal(runtime.registrations(), 2);
});
