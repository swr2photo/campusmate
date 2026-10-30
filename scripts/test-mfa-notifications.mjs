import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url), babel = require('@babel/core');
const presets = createRequire(require.resolve('babel-preset-expo'));
const transform = path => babel.transformSync(readFileSync(path, 'utf8'), { configFile: false, babelrc: false,
  plugins: [presets('@babel/plugin-transform-react-jsx'), presets('@babel/plugin-transform-modules-commonjs')] }).code;
function load(path, modules = {}) {
  const module = { exports: {} };
  vm.runInNewContext(`(function(require,module,exports){${transform(path)}\n})`, { URL, URLSearchParams, Uint8Array, Object, console })(name => {
    if (!(name in modules)) throw Error(`unmocked ${name}`); return modules[name];
  }, module, module.exports);
  return module.exports;
}
const ORIGIN = 'https://api.example.test', ticket = 'a'.repeat(64), exchangeCode = 'b'.repeat(64);
function browserFixture(callback) {
  const opened = [], exchanges = [];
  const exports = load('src/services/passkeyMfa.js', {
    'expo-web-browser': { openAuthSessionAsync: async (url, redirect) => { opened.push({ url: new URL(url), redirect }); return callback(new URL(url)); } },
    'expo-crypto': { getRandomBytes: size => randomBytes(size), CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, digestStringAsync: async (_, value) => createHash('sha256').update(value).digest('hex') },
  });
  const run = (challenge = {}, options = {}) => exports.performPasskeyMfa({ ticket, kind: 'login', url: `${ORIGIN}/v1/mfa/page`, ...challenge }, async (path, opts) => { exchanges.push({ path, ...opts }); return { done: true }; }, { origin: ORIGIN, ...options });
  return { run, opened, exchanges };
}
const success = url => ({ type: 'success', url: `campusmate://mfa-callback?state=${new URLSearchParams(url.hash.slice(1)).get('state')}&code=${exchangeCode}` });
test('browser gets only a ticket and proof; verifier is bound to the returned exchange code', async () => {
  const f = browserFixture(success); await f.run();
  const sent = new URLSearchParams(f.opened[0].url.hash.slice(1));
  assert.equal(f.opened[0].redirect, 'campusmate://mfa-callback');
  assert.equal(sent.has('verifier'), false); assert.equal(sent.get('ticket'), ticket);
  assert.equal(f.exchanges[0].body.code, exchangeCode);
  assert.equal(createHash('sha256').update(f.exchanges[0].body.verifier).digest('hex'), sent.get('proof'));
});
test('origin spoofing, HTTP, absent trusted origin, and arbitrary page paths cannot open a browser', async () => {
  for (const [url, options] of [['https://evil.test/v1/mfa/page', {}], ['http://api.example.test/v1/mfa/page', {}], [`${ORIGIN}/v1/mfa/page`, { origin: undefined }], [`${ORIGIN}/wrong`, {}]]) {
    const f = browserFixture(success); await assert.rejects(f.run({ url }, options)); assert.equal(f.opened.length, 0); assert.equal(f.exchanges.length, 0);
  }
});
test('cancel, wrong callback state, callback credentials, duplicate fields and account change never exchange', async () => {
  for (const callback of [() => ({ type: 'cancel' }), url => ({ ...success(url), url: success(url).url.replace('state=', 'state=incorrect') }),
    url => ({ ...success(url), url: success(url).url.replace('campusmate://', 'campusmate://attacker@') }), url => ({ ...success(url), url: `${success(url).url}&code=${exchangeCode}` })]) {
    const f = browserFixture(callback); await assert.rejects(f.run()); assert.equal(f.exchanges.length, 0);
  }
  let active = true; const f = browserFixture(url => { active = false; return success(url); });
  await assert.rejects(f.run({}, { isCurrent: () => active })); assert.equal(f.exchanges.length, 0);
});

function serviceFixture({ status, fail, exchange, swap, revisionSwap, readySwap } = {}) {
  let owner = 'alice', revision = 0; const calls = [];
  const client = { origin: ORIGIN, ready: async () => { if (readySwap) revision++; return { uid: owner }; }, get sessionVersion() { return revision; }, get user() { return { uid: owner }; }, request: async (path, options) => {
    calls.push({ path, options }); if (fail) throw Error('offline'); if (swap) owner = 'bob'; if (revisionSwap) revision++;
    return status || { ticket, kind: 'enroll', url: `${ORIGIN}/v1/mfa/page` };
  } };
  const exported = load('src/services/mfaService.js', {
    './rustBackendClient': { getRustBackendClient: () => client }, './rust/backend': { RUST_BACKEND: true },
    './passkeyMfa': { performPasskeyMfa: async (_, request, context) => { if (!context.isCurrent()) throw Error('changed'); await request('/v1/mfa/exchange', {}); return exchange; } },
  });
  return { exported, calls };
}

for (const kind of ['enroll', 'login']) {
  test(`browser ${kind} converts WebAuthn buffers correctly and returns only an exchange code`, async () => {
    const script = readFileSync('rust-backend/web/mfa.html', 'utf8').replace('{{WEB_ORIGINS}}', '[]').match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
    const elements = new Map(), requests = [], changes = [];
    const $ = id => { if (!elements.has(id)) elements.set(id, { hidden: false, value: '', addEventListener(name, handler) { this[name] = handler; } }); return elements.get(id); };
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const credential = { id: 'credential', rawId: bytes, type: 'public-key', getClientExtensionResults: () => ({}), response: {
      clientDataJSON: bytes, attestationObject: bytes, getTransports: () => ['internal'], authenticatorData: bytes, signature: bytes, userHandle: null,
    } };
    const authenticate = async ({ publicKey }) => {
      assert.equal(publicKey.challenge[2], 3);
      if (kind === 'enroll') assert.equal(publicKey.user.id[0], 1); else assert.equal(publicKey.allowCredentials[0].id[0], 1);
      return credential;
    };
    const proof = 'c'.repeat(64), state = 'd'.repeat(64);
    vm.runInNewContext(script, {
      URLSearchParams, Uint8Array, atob, btoa, document: { getElementById: $ },
      location: { hash: `#ticket=${ticket}&proof=${proof}&state=${state}&kind=${kind}`, pathname: '/v1/mfa/page' },
      history: { replaceState: (...args) => changes.push(args) }, window: { PublicKeyCredential: function () {} },
      navigator: { credentials: { create: authenticate, get: authenticate } },
      fetch: async (path, options) => {
        requests.push({ path, body: JSON.parse(options.body) });
        return { ok: true, json: async () => path.endsWith('/start') ? { kind, options: { publicKey: { challenge: 'AQID', ...(kind === 'enroll' ? { user: { id: 'AQID' } } : { allowCredentials: [{ id: 'AQID' }] }) } } } : { code: exchangeCode } };
      },
    });
    assert.equal(changes[0][2], '/v1/mfa/page');
    await $('verify').click(); assert.equal($('error').textContent, '');
    assert.equal(requests[1].body.response.response.clientDataJSON, 'AQID');
    assert.equal(requests[1].body.response.rawId, 'AQID'); assert.equal(requests[1].body.proofHash, proof);
    if (kind === 'enroll') assert.equal(requests[1].body.response.response.transports[0], 'internal');
    else assert.equal(requests[1].body.response.response.signature, 'AQID');
    assert.equal($('back').href, `campusmate://mfa-callback?state=${state}&code=${exchangeCode}`);
    assert.equal($('back').href.includes(ticket), false);
  });
}
test('MFA status uses GET and never invents disabled state on network failure or malformed responses', async () => {
  const f = serviceFixture({ status: { enabled: true, available: true } }); assert.equal((await f.exported.getMfaStatus()).enabled, true);
  assert.equal(f.calls[0].options.method, 'GET');
  await assert.rejects(serviceFixture({ fail: true }).exported.getMfaStatus());
  await assert.rejects(serviceFixture({ status: {} }).exported.getMfaStatus());
  await assert.rejects(serviceFixture({ swap: true, status: { enabled: true, available: true } }).exported.getMfaStatus());
  await assert.rejects(serviceFixture({ revisionSwap: true, status: { enabled: true, available: true } }).exported.getMfaStatus());
  const changed = serviceFixture({ readySwap: true }); await assert.rejects(changed.exported.getMfaStatus()); assert.equal(changed.calls.length, 0);
});
test('management validates server result and cannot carry a ceremony to another account', async () => {
  const codes = Array.from({ length: 10 }, () => 'C'.repeat(32));
  assert.equal((await serviceFixture({ exchange: { enabled: true, recoveryCodes: codes } }).exported.enrollMfa()).recoveryCodes.length, 10);
  await assert.rejects(serviceFixture({ exchange: { enabled: false } }).exported.enrollMfa());
  const swapped = serviceFixture({ swap: true, exchange: { enabled: true, recoveryCodes: codes } });
  await assert.rejects(swapped.exported.enrollMfa()); assert.equal(swapped.calls.length, 1);
});

function securityScreenFixture(getMfaStatus) {
  const cells = [], effects = []; let index = 0, uid = 'alice', onActive;
  const react = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useState: initial => { const at = index++; if (!cells[at]) cells[at] = { value: typeof initial === 'function' ? initial() : initial }; return [cells[at].value, value => { cells[at].value = typeof value === 'function' ? value(cells[at].value) : value; }]; },
    useRef: initial => { const at = index++; return cells[at] ||= { current: initial }; },
    useCallback: (fn, deps) => { const at = index++; if (!cells[at] || deps.some((dep, i) => dep !== cells[at].deps[i])) cells[at] = { value: fn, deps }; return cells[at].value; },
    useEffect: (fn, deps) => { const at = index++; if (!cells[at] || deps.some((dep, i) => dep !== cells[at].deps[i])) { const previous = cells[at]; cells[at] = { deps }; effects.push(() => { previous?.cleanup?.(); cells[at].cleanup = fn(); }); } },
  };
  const exports = load('src/screens/AccountSecurityScreen.js', {
    react, 'react-native': { ActivityIndicator: 'Spinner', Alert: {}, AppState: { addEventListener: (_, handler) => { onActive = handler; return { remove() {} }; } }, KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal', Platform: { OS: 'android' }, ScrollView: 'ScrollView', StyleSheet: { create: value => value }, TextInput: 'TextInput', View: 'View' },
    'expo-router': { router: {} }, 'expo-clipboard': {}, '../components/NativePressable': { Pressable: 'Pressable' },
    '../components/NativeCard': { __esModule: true, default: 'Card' }, '../components/AppText': { __esModule: true, default: 'Text' }, '../components/FeatureIcon': { __esModule: true, default: 'Icon' },
    '../context/AuthContext': { useAuth: () => ({ user: { id: uid, email: '6912345678@psu.ac.th' } }) },
    '../context/AppContext': { useAppActions: () => ({}), useAppProfile: () => ({ profile: {} }) }, '../context/ToastContext': { useToast: () => ({ showToast() {} }) },
    '../theme': { radius: {}, shadow: {}, spacing: {}, type: {}, useTheme: () => ({ colors: { primary: '#007aff', ink: '#fff' } }) },
    '../services/accountSecurityService': { maskEmail: value => value }, '../services/mfaService': { getMfaStatus, enrollMfa() {}, disableMfa() {} }, '../utils/studentId': { getStudentIdFromEmail: () => '' },
    '../components/LiquidGlassSurface': { GlassBackground: 'Glass', useLiquidGlass: () => false, useSheetGlassTint: () => '' },
  });
  const all = node => !node || typeof node !== 'object' ? [] : [node, ...(node.props?.children || []).flat(Infinity).flatMap(all)];
  return { render: () => { index = 0; const tree = exports.default(); while (effects.length) effects.shift()(); return all(tree); }, setOwner: value => { uid = value; }, foreground: () => onActive('active') };
}
test('account security reports unknown on failed status and disables enrollment', async () => {
  const f = securityScreenFixture(async () => { throw Error('offline'); }); f.render(); await new Promise(resolve => setImmediate(resolve));
  const nodes = f.render();
  assert.ok(nodes.some(node => node.props?.accessibilityRole === 'alert' && node.props.children.includes('offline')));
  assert.equal(nodes.find(node => node.props?.accessibilityLabel === 'เปิดใช้งานด้วย Face ID หรือ ลายนิ้วมือ').props.disabled, true);
  assert.ok(nodes.some(node => node.props?.children.includes('ตรวจสอบไม่ได้')));
});
test('a delayed MFA status cannot display the previous account setting after account change', async () => {
  let resolve, calls = 0; const old = new Promise(done => { resolve = done; });
  const f = securityScreenFixture(async () => ++calls === 1 ? old : { enabled: false, available: true });
  f.render(); f.setOwner('bob'); f.render(); await new Promise(done => setImmediate(done));
  resolve({ enabled: true, available: true }); await new Promise(done => setImmediate(done));
  const nodes = f.render();
  assert.ok(nodes.some(node => node.props?.children.includes('ปิดอยู่')));
  assert.equal(nodes.some(node => node.props?.children.includes('เปิดใช้งานแล้ว')), false);
});
test('a stale status request cannot replace the newer foreground result', async () => {
  let resolve, calls = 0; const old = new Promise(done => { resolve = done; });
  const f = securityScreenFixture(async () => ++calls === 1 ? old : { enabled: false, available: true });
  f.render(); f.foreground(); await new Promise(done => setImmediate(done));
  resolve({ enabled: true, available: true }); await new Promise(done => setImmediate(done));
  const nodes = f.render();
  assert.ok(nodes.some(node => node.props?.children.includes('ปิดอยู่')));
  assert.equal(nodes.some(node => node.props?.children.includes('เปิดใช้งานแล้ว')), false);
});
test('all Android notification glyphs use font-independent vectors with explicit geometry', () => {
  for (const os of ['android', 'ios']) {
    const { default: Icon, notificationIconName } = load('src/components/NotificationIcon.js', {
      react: { createElement: (type, props) => ({ type, props }) }, 'react-native': { Platform: { OS: os } },
      'expo-image': { Image: 'Image' }, './FeatureIcon': { __esModule: true, default: 'FeatureIcon' },
    });
    assert.equal(notificationIconName(undefined), 'bell'); assert.equal(notificationIconName({}), 'bell');
    for (const name of ['bell', 'heart', 'shield', 'message', 'users', 'calendar', 'close', 'unknown']) {
      const rendered = Icon({ name, size: 22, color: '#ffffff' });
      assert.equal(rendered.type, os === 'android' ? 'Image' : 'FeatureIcon');
      if (os === 'android') {
        assert.ok(decodeURIComponent(rendered.props.source.uri).includes('<svg'));
        assert.equal(rendered.props.tintColor, '#ffffff'); assert.equal(rendered.props.style.at(-1).height, 22);
      }
    }
  }
});
