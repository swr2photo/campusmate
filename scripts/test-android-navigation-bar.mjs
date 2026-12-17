// Run: node --test scripts/test-android-navigation-bar.mjs
// The Android system navigation bar (3-button contrast scrim + button color)
// follows the in-app theme, not the phone's, via modules/system-navigation-bar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const MODULE_DIR = 'modules/system-navigation-bar';
const KOTLIN = `${MODULE_DIR}/android/src/main/java/expo/modules/systemnavigationbar/SystemNavigationBarModule.kt`;

test('the root layout drives the nav bar from the same resolved theme as the status bar', () => {
  const layout = read('app/_layout.js');
  assert.match(layout, /import \{ SystemNavigationBar \} from '\.\.\/modules\/system-navigation-bar';/);
  assert.match(layout, /<StatusBar style=\{isDark \? 'light' : 'dark'\} \/>\s*<SystemNavigationBar style=\{isDark \? 'light' : 'dark'\} \/>/);
});

test('the JS side is Android-only and safe on binaries without the native module', () => {
  const js = read(`${MODULE_DIR}/index.js`);
  assert.match(js, /Platform\.OS === 'android' \? requireOptionalNativeModule\('SystemNavigationBar'\) : null/);
  assert.doesNotMatch(js, /requireNativeModule\(/, 'an OTA bundle on an older build must not throw');
  assert.match(js, /NativeNavigationBar\?\.setStyle\(style\)\.catch\(/);
});

test('autolinking registers only an Android module whose class matches the Kotlin file', () => {
  const config = JSON.parse(read(`${MODULE_DIR}/expo-module.config.json`));
  assert.deepEqual(config.platforms, ['android']);
  assert.deepEqual(config.android.modules, ['expo.modules.systemnavigationbar.SystemNavigationBarModule']);
  const kotlin = read(KOTLIN);
  assert.match(kotlin, /^package expo\.modules\.systemnavigationbar$/m);
  assert.match(kotlin, /class SystemNavigationBarModule : Module\(\), ExtraWindowEventListener/);
  assert.match(kotlin, /Name\("SystemNavigationBar"\)/);
  assert.match(read(`${MODULE_DIR}/android/build.gradle`), /namespace 'expo\.modules\.systemnavigationbar'/);
});

test('native side flips the light-nav flag on the main thread and keeps it across recreation and modals', () => {
  const kotlin = read(KOTLIN);
  assert.match(kotlin, /isAppearanceLightNavigationBars = lightBackground/);
  assert.match(kotlin, /requestedLightBackground = style == "dark"/, '"dark" style = dark buttons on a light bar');
  assert.match(kotlin, /\}\.runOnQueue\(Queues\.MAIN\)/);
  assert.match(kotlin, /OnActivityEntersForeground \{\s*applyToAllWindows\(\)/);
  assert.match(kotlin, /override fun onExtraWindowCreate\(window: Window\)/);
  assert.match(kotlin, /addExtraWindowEventListener\(this@SystemNavigationBarModule\)/);
  assert.match(kotlin, /removeExtraWindowEventListener\(this@SystemNavigationBarModule\)/);
  // Only edge-to-edge (transparent) bars are touched, so an opaque bar never gets invisible buttons.
  assert.match(kotlin, /Color\.alpha\(navigationBarColor\) != 0/);
  // Gesture navigation: the contrast-enforced setting React Native picked stays as it was.
  assert.doesNotMatch(kotlin, /isNavigationBarContrastEnforced\s*=/);
});
