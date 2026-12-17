// Run: node --test scripts/test-android-glass-navigation.mjs
// Android navigation chrome follows the iOS 26 look (floating glass tab bar,
// glass header buttons, iOS-style push) without changing the iOS files.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('only the Android tabs layout swaps in the floating glass tab bar', () => {
  const android = read('app/(tabs)/_layout.android.js');
  assert.match(android, /<JsTabsLayout tabBar=\{renderTabBar\} \/>/);
  assert.match(android, /<FloatingTabBarInsetProvider>/);
  for (const file of ['app/(tabs)/_layout.js', 'app/(tabs)/_layout.ios.js']) {
    assert.doesNotMatch(read(file), /FloatingGlassTabBar|GlassStackHeader/, `${file} must keep its own tab bar`);
  }
});

test('the floating tab bar keeps Android tab semantics, 48dp targets and keyboard hiding', () => {
  const bar = read('src/components/FloatingGlassTabBar.js');
  assert.match(bar, /accessibilityRole="tablist"/);
  assert.match(bar, /accessibilityRole="tab"/);
  assert.match(bar, /accessibilityState=\{\{ selected: focused \}\}/);
  assert.match(bar, /emitter\.emit\(\{ type: 'tabPress', target: route\.key, canPreventDefault: true \}\)/);
  assert.match(bar, /if \(!focused && !event\.defaultPrevented\) navigateToTab\(route\.key\)/);
  assert.match(bar, /keyboardDidShow/);
  assert.match(bar, /tabBarHideOnKeyboard !== false/);
  assert.match(bar, /useReducedMotion\(\)/);
  const barHeight = Number(bar.match(/const BAR_HEIGHT = (\d+);/)[1]);
  const padding = Number(bar.match(/const BAR_PADDING = (\d+);/)[1]);
  assert.ok(barHeight - padding * 2 >= 48, 'each tab is at least 48dp tall');
  assert.match(bar, /insets\.bottom > 0 \? insets\.bottom \+ \d+ : \d+/, 'bar floats above the gesture or 3-button inset');
});

test('tab screens reserve room for the floating bar so their last rows stay reachable', () => {
  for (const file of [
    'src/screens/HomeScreen.js',
    'src/screens/LikesScreen.js',
    'src/screens/ChatScreen.js',
    'src/screens/MeetupScreen.js',
    'src/screens/ProfileHubScreen.js',
  ]) {
    const source = read(file);
    assert.match(source, /const tabBarInset = useFloatingTabBarInset\(\);/, file);
    assert.match(source, /tabBarInset/, file);
  }
  // Outside the Android tabs (iOS, web, pushed /likes and /party-finder) the inset is 0.
  assert.match(read('src/components/FloatingGlassTabBar.js'), /createContext\(0\)/);
});

test('glass headers, back button and iOS-style push are Android-only', () => {
  const header = read('src/components/GlassStackHeader.js');
  assert.match(header, /androidGlassHeaderOptions = Platform\.OS === 'android' \? \{ header: renderCompactHeader \} : \{\}/);
  assert.match(header, /androidLargeTitleHeaderOptions = Platform\.OS === 'android' \? \{ header: renderLargeHeader \} : \{\}/);
  assert.match(header, /PUSH_ANIMATION = Platform\.OS === 'android' \? 'ios_from_right' : 'slide_from_right'/);
  assert.match(header, /onPress=\{\(\) => navigation\.goBack\(\)\}/);
  assert.match(header, /accessibilityLabel=\{options\.headerBackAccessibilityLabel \?\? 'ย้อนกลับ'\}/);
  assert.match(header, /const TOUCH_SIZE = 48;/);

  const root = read('app/_layout.js');
  assert.match(root, /\.\.\.androidGlassHeaderOptions,/);
  assert.doesNotMatch(root, /'slide_from_right'/, 'root stack pushes use PUSH_ANIMATION');
  for (const tab of ['home', 'discover', 'chat', 'meetup', 'me']) {
    assert.match(read(`app/(tabs)/${tab}/_layout.js`), /\.\.\.androidLargeTitleHeaderOptions,/, tab);
  }
});

test('the Android glass surface draws a real shadow outside the translucent fill', () => {
  const surface = read('src/components/AndroidGlassSurface.js');
  assert.match(surface, /boxShadow:/);
  assert.doesNotMatch(surface, /elevation:/, 'elevation shadows show through translucent fills');
  assert.doesNotMatch(surface, /absoluteFillObject/, 'RN 0.88 removed StyleSheet.absoluteFillObject');
});
