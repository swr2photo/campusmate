import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const presetRequire = createRequire(require.resolve('babel-preset-expo'));
const code = babel.transformSync(readFileSync('src/components/NativeTabsLayout.ios.js', 'utf8'), {
  configFile: false, babelrc: false,
  plugins: [presetRequire('@babel/plugin-transform-react-jsx'), presetRequire('@babel/plugin-transform-modules-commonjs')],
}).code;
function render({ auth = {}, profile = { id: 'one' }, badges = {}, conversations = [], blocked = false, migration = false, avatar = { source: null, rasterizer: null } } = {}) {
  const React = { Fragment: 'Fragment', createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useEffect: () => {} };
  const NativeTabs = Object.assign(() => {}, { Trigger: Object.assign(() => {}, { Icon: 'Icon', Label: 'Label', Badge: 'Badge' }) });
  const imports = {
    react: React, 'expo-router': { Redirect: 'Redirect' }, 'expo-router/native-tabs': { NativeTabs },
    '../context/AppContext': { useAppBadges: () => badges, useAppConversations: () => ({ conversations }), useAppProfile: () => ({ profile }) },
    '../context/AuthContext': { useAuth: () => ({ isReady: true, isLoggedIn: true, user: { uid: 'one' }, ...auth }) },
    '../theme': { useTheme: () => ({ colors: { accentText: 'blue' } }) },
    './AppSplashScreen': 'Splash',
    './NativeTabAvatar.ios': { useNativeTabAvatar: () => avatar },
    './launch/launchState': { useLaunchFinished: () => true },
    '../utils/campusEmail': { isBlockedCampusAccount: () => blocked, needsCampusEmailMigration: () => migration },
    '../utils/startupDiagnostics': { recordStartupPhase: () => {} },
  };
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    assert.ok(name in imports, `unexpected dependency/self import: ${name}`); return imports[name];
  } });
  return { tree: module.exports.default(), NativeTabs };
}
test('signed-in iOS mounts real native tabs with five stable routes and accessible hidden labels', () => {
  const { tree, NativeTabs } = render();
  const tabs = tree.props.children[0];
  assert.equal(tabs.type, NativeTabs);
  assert.equal(tabs.props.key, undefined);
  assert.deepEqual(tabs.props.children.map(t => t.props.name), ['home', 'discover', 'chat', 'meetup', 'me']);
  for (const tab of tabs.props.children) {
    assert.ok(tab.props.accessibilityLabel);
    assert.equal(tab.props.children.find(c => c?.type === 'Label').props.hidden, true);
  }
});
test('authorization and onboarding gates remain ahead of native navigation', () => {
  assert.equal(render({ auth: { isReady: false } }).tree.type, 'Splash');
  assert.equal(render({ auth: { isLoggedIn: false } }).tree.props.href, '/');
  assert.equal(render({ profile: null }).tree.type, 'Splash');
  assert.equal(render({ blocked: true }).tree.type, 'Splash');
  assert.equal(render({ migration: true }).tree.props.href, '/verify-campus-email');
  assert.equal(render({ profile: { isNewUser: true } }).tree.props.href, '/setup');
});
test('zero badges do not render raw numbers into a native view', () => {
  for (const count of [0, 7]) {
    const tabs = render({ badges: { pendingLikeCount: count, totalUnreadMessages: count } }).tree.props.children[0];
    for (const index of [1, 2]) {
      const badge = tabs.props.children[index].props.children[2];
      if (count === 0) assert.equal(badge, null);
      else assert.deepEqual(badge.props.children, ['7']);
    }
  }
});
test('iOS profile tab uses the SF Symbol icon until a cached avatar exists, with fixed minimize behavior', () => {
  const tabs = render({ profile: { id: 'one', avatarUri: 'https://x/a.jpg' } }).tree.props.children[0];
  assert.equal(tabs.props.minimizeBehavior, 'never');
  const icon = tabs.props.children[4].props.children[0];
  assert.deepEqual(JSON.parse(JSON.stringify(icon.props.sf)), { default: 'person.crop.circle', selected: 'person.crop.circle.fill' });
  assert.equal(icon.props.src, undefined);
});
test('a ready avatar becomes the profile icon as a small local file; navigator and other tabs are unchanged', () => {
  const source = Object.freeze({ uri: 'file:///cache/tab-avatar/abc@3x.png', width: 26, height: 26, scale: 3 });
  const rasterizer = { type: 'Rasterizer', props: {} };
  const plain = render().tree;
  const { tree, NativeTabs } = render({ avatar: { source, rasterizer } });
  const tabs = tree.props.children[0];
  assert.equal(tabs.type, NativeTabs);
  assert.equal(tabs.props.key, undefined);
  const icon = tabs.props.children[4].props.children[0];
  assert.equal(icon.props.src, source);
  assert.equal(icon.props.renderingMode, 'original');
  assert.equal(icon.props.sf, undefined);
  assert.equal(tree.props.children[1], rasterizer, 'offscreen rasterizer renders beside, not inside, the tab bar');
  const iconProps = (root, index) => JSON.stringify(root.props.children[0].props.children[index].props.children[0].props);
  for (const index of [0, 1, 2, 3]) assert.equal(iconProps(tree, index), iconProps(plain, index));
});
test('iOS builds the four non-initial tabs on first visit, then keeps them mounted', () => {
  const deferCode = babel.transformSync(readFileSync('src/components/DeferUntilFocused.js', 'utf8'), {
    configFile: false, babelrc: false,
    plugins: [presetRequire('@babel/plugin-transform-react-jsx'), presetRequire('@babel/plugin-transform-modules-commonjs')],
  }).code;
  let focused = false;
  const slots = [];
  let index = 0;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useState: (initial) => { const i = index++; if (!(i in slots)) slots[i] = initial; return [slots[i], (v) => { slots[i] = v; }]; },
    useEffect: (fn) => { fn(); },
  };
  const module = { exports: {} };
  vm.runInNewContext(deferCode, { module, exports: module.exports, require: (name) => ({
    react: React, 'react-native': { View: 'View', StyleSheet: { create: (s) => s } },
    'expo-router': { useIsFocused: () => focused }, '../theme': { useTheme: () => ({ colors: { canvas: '#fff' } }) },
  })[name] });
  const Defer = module.exports.default;
  const render = () => { index = 0; return Defer({ children: 'TabStack' }); };
  assert.equal(render().type, 'View', 'unvisited tab renders only a placeholder');
  focused = true;
  assert.equal(render(), 'TabStack');
  focused = false;
  assert.equal(render(), 'TabStack', 'stays mounted after the first visit');
  for (const tab of ['discover', 'chat', 'meetup', 'me']) {
    const source = readFileSync(`app/(tabs)/${tab}/_layout.ios.js`, 'utf8');
    assert.match(source, /DeferUntilFocused/, tab);
    assert.match(source, /from 'campusmate-exact\/\.\/_layout\.js'/, `${tab} must not import itself`);
  }
  assert.throws(() => readFileSync('app/(tabs)/home/_layout.ios.js'), 'home (initial tab) renders immediately');
});
