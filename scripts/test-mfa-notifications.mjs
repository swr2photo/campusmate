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
  let owner = 'alice', revision = 0; const calls = [], modes = [];
  const client = { origin: ORIGIN, ready: async () => { if (readySwap) revision++; return { uid: owner }; }, get sessionVersion() { return revision; }, get user() { return { uid: owner }; }, request: async (path, options) => {
    calls.push({ path, options }); if (fail) throw Error('offline'); if (swap) owner = 'bob'; if (revisionSwap) revision++;
    return typeof status === 'function' ? status(path, options) : (status || { ticket, kind: 'enroll', url: `${ORIGIN}/v1/mfa/page` });
  } };
  const exported = load('src/services/mfaService.js', {
    './rustBackendClient': { getRustBackendClient: () => client }, './rust/backend': { RUST_BACKEND: true },
    './passkeyMfa': { performPasskeyMfa: async (ch, request, context) => { if (!context.isCurrent()) throw Error('changed'); modes.push({ kind: ch.kind, mode: context.mode }); await request('/v1/mfa/exchange', {}); return exchange; } },
  });
  return { exported, calls, modes };
}

for (const kind of ['enroll', 'add_passkey', 'login']) {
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
      if (kind === 'enroll' || kind === 'add_passkey') assert.equal(publicKey.user.id[0], 1); else assert.equal(publicKey.allowCredentials[0].id[0], 1);
      return credential;
    };
    const proof = 'c'.repeat(64), state = 'd'.repeat(64);
    vm.runInNewContext(script, {
      URLSearchParams, Uint8Array, atob, btoa, setTimeout, clearTimeout, document: { getElementById: $ },
      location: { hash: `#ticket=${ticket}&proof=${proof}&state=${state}&kind=${kind}`, pathname: '/v1/mfa/page' },
      history: { replaceState: (...args) => changes.push(args) }, window: { PublicKeyCredential: function () {}, addEventListener() {} },
      navigator: { credentials: { create: authenticate, get: authenticate } },
      fetch: async (path, options) => {
        requests.push({ path, body: JSON.parse(options.body) });
        const isReg = kind === 'enroll' || kind === 'add_passkey';
        return { ok: true, json: async () => path.endsWith('/start') ? { kind, options: { publicKey: { challenge: 'AQID', ...(isReg ? { user: { id: 'AQID' } } : { allowCredentials: [{ id: 'AQID' }] }) } } } : { code: exchangeCode } };
      },
    });
    assert.equal(changes[0][2], '/v1/mfa/page');
    await $('verify').click(); assert.equal($('error').textContent, '');
    assert.equal(requests[1].body.response.response.clientDataJSON, 'AQID');
    assert.equal(requests[1].body.response.rawId, 'AQID'); assert.equal(requests[1].body.proofHash, proof);
    if (kind === 'enroll' || kind === 'add_passkey') assert.equal(requests[1].body.response.response.transports[0], 'internal');
    else assert.equal(requests[1].body.response.response.signature, 'AQID');
    assert.equal($('back').href, `campusmate://mfa-callback?state=${state}&code=${exchangeCode}`);
    assert.equal($('back').href.includes(ticket), false);
  });
}

test('mfa.html supports totp verification and app-approval immediate exchange', async () => {
  const script = readFileSync('rust-backend/web/mfa.html', 'utf8').replace('{{WEB_ORIGINS}}', '[]').match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  const elements = new Map(), requests = [];
  const $ = id => { if (!elements.has(id)) elements.set(id, { hidden: false, value: '', addEventListener(name, handler) { this[name] = handler; } }); return elements.get(id); };
  const proof = 'c'.repeat(64), state = 'd'.repeat(64);
  vm.runInNewContext(script, {
    URLSearchParams, Uint8Array, atob, btoa, setTimeout, clearTimeout, document: { getElementById: $ },
    location: { hash: `#ticket=${ticket}&proof=${proof}&state=${state}&kind=login`, pathname: '/v1/mfa/page' },
    history: { replaceState() {} }, window: { addEventListener() {} }, navigator: {},
    fetch: async (path, options) => {
      requests.push({ path, body: JSON.parse(options.body) });
      if (path.endsWith('/totp')) return { ok: true, json: async () => ({ code: exchangeCode }) };
      if (path.endsWith('/app-request')) return { ok: true, json: async () => ({ status: 'approved' }) };
      if (path.endsWith('/app-status')) return { ok: true, json: async () => ({ status: 'approved', code: exchangeCode }) };
      return { ok: false, json: async () => ({}) };
    },
  });
  $('totp-code').value = '123 456';
  await $('totp-verify').click();
  assert.equal(requests[0].path, '/v1/mfa/ceremony/totp');
  assert.equal(requests[0].body.totpCode, '123456');
  assert.equal($('back').href, `campusmate://mfa-callback?state=${state}&code=${exchangeCode}`);
  await $('app-send').click();
  assert.equal(requests.some(r => r.path.endsWith('/app-request')), true);
  assert.equal(requests.some(r => r.path.endsWith('/app-status')), true);
});
test('mfa.html mode=hybrid clarifies button copy, hides duplicate button, and passes mode=hybrid', async () => {
  const script = readFileSync('rust-backend/web/mfa.html', 'utf8').replace('{{WEB_ORIGINS}}', '[]').match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  for (const [kind, expectedLabel] of [['login', 'ใช้มือถือสแกน QR (เครื่องอื่น)'], ['add_passkey', 'ใช้มือถือสแกน QR เพื่อเพิ่ม Passkey']]) {
    const elements = new Map(), requests = [];
    const $ = id => { if (!elements.has(id)) elements.set(id, { hidden: false, value: '', addEventListener(name, handler) { this[name] = handler; } }); return elements.get(id); };
    const proof = 'c'.repeat(64), state = 'd'.repeat(64);
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const isReg = kind === 'add_passkey';
    const cred = { id: 'c1', rawId: bytes, type: 'public-key', getClientExtensionResults: () => ({}), response: { clientDataJSON: bytes, attestationObject: bytes, getTransports: () => ['hybrid'], authenticatorData: bytes, signature: bytes, userHandle: null } };
    vm.runInNewContext(script, {
      URLSearchParams, Uint8Array, atob, btoa, setTimeout, clearTimeout, document: { getElementById: $ },
      location: { hash: `#ticket=${ticket}&proof=${proof}&state=${state}&kind=${kind}&mode=hybrid`, pathname: '/v1/mfa/page' },
      history: { replaceState() {} }, window: { PublicKeyCredential: function () {}, addEventListener() {} },
      navigator: { credentials: { create: async () => cred, get: async () => cred } },
      fetch: async (path, options) => {
        requests.push({ path, body: JSON.parse(options.body) });
        return { ok: true, json: async () => path.endsWith('/start') ? { kind, options: { publicKey: { challenge: 'AQID', ...(isReg ? { user: { id: 'AQID' } } : { allowCredentials: [{ id: 'AQID' }] }) } } } : { code: exchangeCode } };
      },
    });
    assert.equal($('verify').textContent, expectedLabel);
    assert.equal($('verify-hybrid').hidden, true);
    await $('verify').click();
    assert.equal(requests[0].path, '/v1/mfa/ceremony/start');
    assert.equal(requests[0].body.mode, 'hybrid');
  }
});

test('passkeyMfa forwards add_passkey and hybrid mode when requested', async () => {
  const f = browserFixture(success);
  await f.run({ kind: 'add_passkey' }, { mode: 'hybrid' });
  const sent = new URLSearchParams(f.opened[0].url.hash.slice(1));
  assert.equal(sent.get('kind'), 'add_passkey');
  assert.equal(sent.get('mode'), 'hybrid');
});
test('mfa.html restores hash from sessionStorage on reload, filters methods, and handles Enter + denied', async () => {
  const script = readFileSync('rust-backend/web/mfa.html', 'utf8').replace('{{WEB_ORIGINS}}', JSON.stringify(['https://getcampusmate.app'])).match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  const storeMap = new Map();
  const sessionStorage = {
    getItem: k => storeMap.has(k) ? storeMap.get(k) : null,
    setItem: (k, v) => storeMap.set(k, String(v)),
    removeItem: k => storeMap.delete(k),
  };
  const proof = 'c'.repeat(64), state = 'd'.repeat(64);
  const runPage = (hash) => {
    const elements = new Map(), sent = [], requests = [];
    const $ = id => {
      if (!elements.has(id)) {
        const el = { hidden: false, value: '', disabled: false, open: false, textContent: '', listeners: {}, addEventListener(name, handler) { this.listeners[name] = handler; this[name] = handler; } };
        elements.set(id, el);
      }
      return elements.get(id);
    };
    const loc = { hash, pathname: '/v1/mfa/page' };
    vm.runInNewContext(script, {
      URLSearchParams, Uint8Array, atob, btoa, setTimeout, clearTimeout, sessionStorage,
      document: { getElementById: $ },
      location: loc,
      history: { replaceState: () => { loc.hash = ''; } },
      window: { opener: { postMessage: (data, target) => sent.push({ data, target }), focus() {} }, addEventListener() {} },
      navigator: {},
      fetch: async (path, options) => {
        requests.push({ path, body: JSON.parse(options.body) });
        if (path.endsWith('/totp')) return { ok: true, json: async () => ({ code: exchangeCode }) };
        return { ok: false, status: 502, json: async () => { throw new SyntaxError('Unexpected token <'); } };
      },
    });
    return { $, sent, requests };
  };
  // First load with hash & method hints (TOTP only: m=t)
  const first = runPage(`#ticket=${ticket}&proof=${proof}&state=${state}&kind=login&webOrigin=https%3A%2F%2Fgetcampusmate.app&m=t`);
  assert.equal(first.$('verify').hidden, true);
  assert.equal(first.$('totp-box').hidden, false);
  assert.equal(first.$('totp-box').open, true);
  assert.equal(first.$('app-approval-box').hidden, true);
  assert.equal(first.$('email-recovery').hidden, true);
  assert.ok(!first.$('copy').textContent.includes('เว็บแอดมิน'));
  // Reload with empty hash restores from sessionStorage and supports Enter on totp-code!
  const reloaded = runPage('');
  assert.equal(reloaded.$('error').textContent, '');
  assert.equal(reloaded.$('totp-verify').disabled, false);
  reloaded.$('totp-code').value = '654321';
  await reloaded.$('totp-code').listeners.keydown({ key: 'Enter', preventDefault() {} });
  assert.equal(reloaded.requests[0].path, '/v1/mfa/ceremony/totp');
  assert.equal(reloaded.sent[0].data.type, 'campusmate:mfa-result');
  assert.equal(storeMap.size, 0);
});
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

  const multi = serviceFixture({ status: { ticket, kind: 'add_passkey', url: `${ORIGIN}/v1/mfa/page` }, exchange: { added: true, credentialId: 'c2' } });
  assert.equal((await multi.exported.addPasskey({ label: 'iPad', mode: 'hybrid' })).added, true);
  assert.equal(multi.modes[0].mode, 'hybrid');
  assert.equal(multi.calls[0].path, '/v1/mfa/passkeys/add');

  const totp = serviceFixture({ status: path => path.endsWith('/totp/setup') ? { otpauthUrl: 'otpauth://totp/x', secretBase32: 'JBSWY3DPEHPK3PXP' } : { totpEnabled: true } });
  assert.equal((await totp.exported.setupTotp({ password: 'pw' })).secretBase32, 'JBSWY3DPEHPK3PXP');
  assert.equal((await totp.exported.confirmTotp('123456')).totpEnabled, true);
  await totp.exported.disableTotp({ password: 'pw' });
  await totp.exported.renamePasskey('c1', 'Work Phone');
  await totp.exported.removePasskey('c1', { password: 'pw' });

  const uuid = '12345678-1234-4234-8234-1234567890ab';
  const approvals = serviceFixture({ status: { approvals: [{ id: uuid, clientLabel: 'Chrome' }] } });
  assert.equal((await approvals.exported.getPendingApprovals()).length, 1);
  await assert.rejects(approvals.exported.respondToApproval('not-a-uuid', 'approve'));
  await approvals.exported.respondToApproval(uuid, 'approve');
  assert.equal(approvals.calls[1].path, `/v1/mfa/approvals/${uuid}/respond`);
  assert.equal(approvals.calls[1].options.body.decision, 'approve');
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
    '../components/LikesSkeleton': { SkeletonBox: 'SkeletonBox' }, '../components/QrCodeBox': { __esModule: true, default: 'QrCodeBox' },
    '../context/AuthContext': { useAuth: () => ({ user: { id: uid, email: '6912345678@psu.ac.th' } }) },
    '../context/AppContext': { useAppActions: () => ({}), useAppProfile: () => ({ profile: {} }) }, '../context/ToastContext': { useToast: () => ({ showToast() {} }) },
    '../theme': { radius: {}, shadow: {}, spacing: {}, type: {}, useTheme: () => ({ colors: { primary: '#007aff', ink: '#fff' } }) },
    '../services/accountSecurityService': { maskEmail: value => value },
    '../services/mfaService': { getMfaStatus, enrollMfa() {}, addPasskey() {}, removePasskey() {}, renamePasskey() {}, setupTotp() {}, confirmTotp() {}, disableTotp() {}, disableMfa() {}, regenerateRecoveryCodes() {} },
    '../utils/studentId': { getStudentIdFromEmail: () => '' },
    '../services/analyticsManager': { __esModule: true, default: { trackScreen() {} }, trackScreen() {} },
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
test('account security displays multiple passkeys and authenticator controls when enabled', async () => {
  const f = securityScreenFixture(async () => ({
    enabled: true, available: true, usableCredentialCount: 1, totpEnabled: true, recoveryCodesRemaining: 8,
    credentials: [{ id: 'c1', label: 'iPhone 16', currentRp: true }, { id: 'c2', label: 'Old Web', currentRp: false }],
  }));
  f.render(); await new Promise(resolve => setImmediate(resolve));
  const nodes = f.render();
  assert.ok(nodes.some(node => node.props?.children?.includes('เปิดใช้งานแล้ว')));
  assert.ok(nodes.some(node => node.props?.accessibilityLabel === 'เปลี่ยนชื่อ iPhone 16'));
  assert.ok(nodes.some(node => node.props?.accessibilityLabel === 'เพิ่ม Passkey ด้วย QR เครื่องอื่น'));
  assert.ok(nodes.some(node => node.props?.accessibilityLabel === 'ปิดการใช้แอป Authenticator' && node.props.disabled === false));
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
      assert.equal(rendered.type, 'FeatureIcon');
      if (os === 'android') {
        assert.match(rendered.props.name, /-outline$/);
        assert.equal(rendered.props.color, '#ffffff');
        assert.equal(rendered.props.size, 22);
      }
    }
  }
});
