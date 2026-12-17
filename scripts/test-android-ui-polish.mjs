// Run: node --test scripts/test-android-ui-polish.mjs
// Verifies the Android UI redesign cohesion and Android bug fixes (IME avoidance,
// Settings theme + glass headers, Discover contrast, M3 sliders, dark-mode badge,
// Reanimated 4 web-only deps, and platform-appropriate copy) without altering iOS.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('Android chat rooms enable KeyboardAvoidingView padding for edge-to-edge IME avoidance', () => {
  for (const file of ['src/screens/ChatRoomScreen.js', 'src/screens/GroupChatRoomScreen.js']) {
    const source = read(file);
    assert.match(source, /<KeyboardAvoidingView[\s\S]*?behavior="padding"/, file);
    assert.doesNotMatch(source, /behavior=\{Platform\.OS === 'ios' \? 'padding' : undefined\}/, file);
  }
  for (const file of [
    'src/components/ReportModal.js',
    'src/components/CampusQrScannerModal.js',
    'src/components/ChatImageEditorModal.js',
    'src/screens/LoginScreen.js',
    'src/screens/ProfileSetupScreen.js',
  ]) {
    const source = read(file);
    assert.doesNotMatch(source, /behavior=\{Platform\.OS === 'ios' \? 'padding' : undefined\}/, file);
  }
});

test('Settings screens use CampusMate theme tokens and Android glass header buttons', () => {
  const primitives = read('src/components/settings-primitives.js');
  assert.match(primitives, /useTheme\(\)/);
  assert.match(primitives, /GlassIconButton as AndroidGlassIconButton/);
  assert.doesNotMatch(primitives, /#F5F3F1/, 'do not hardcode warm beige canvas');
  assert.doesNotMatch(primitives, /accent:\s*'#FF453A'/, 'do not use Tinder red as Settings accent');

  const settings = read('src/screens/ProfileSettingsScreen.js');
  assert.doesNotMatch(settings, /name="flame\.fill"/, 'version footer uses CampusMate sparkles badge');

  const detail = read('src/screens/SettingsDetailScreen.js');
  assert.match(detail, /version:\s*'เวอร์ชันและการอัปเดต'/);
  assert.match(detail, /case 'version':/);
  assert.match(detail, /function VersionSettings/);
});

test('DiscoverProfileScreen fixes Android back-button contrast, rewind tint, and light status bar', () => {
  const source = read('src/screens/DiscoverProfileScreen.js');
  assert.match(source, /GlassIconButton as AndroidGlassIconButton/);
  assert.match(source, /<StatusBar style="light" \/>/);
  assert.doesNotMatch(source, /colors\.warning/, 'theme.js defines colors.amber, not colors.warning');
  assert.match(source, /Platform\.OS === 'android' \? \(\s*<AndroidGlassIconButton/);
});

test('Android sliders avoid dense Compose stop dots and hydrate AgeRangeSlider track width on Fabric', () => {
  const filterControls = read('src/components/filter-controls.js');
  assert.match(filterControls, /denseStepsOnAndroid = Platform\.OS === 'android' && step > 0 && \(max - min\) \/ step > 10/);
  assert.match(filterControls, /const nativeStep = denseStepsOnAndroid \? undefined : step;/);

  const ageSlider = read('src/components/age-range-slider.js');
  assert.match(ageSlider, /const \[layoutWidth, setLayoutWidth\] = useState\(0\);/);
  assert.match(ageSlider, /trackWidth\.get\(\) \|\| layoutWidth/);

  const filters = read('src/screens/MatchingFiltersScreen.js');
  assert.match(filters, /GlassIconButton as AndroidGlassIconButton/);
  assert.match(filters, /GlassCapsule/);
});

test('Dark-mode offline avatar ring and Reanimated 4 hooks are Android-safe', () => {
  const ring = read('src/components/status/AvatarStatusRing.js');
  assert.match(ring, /useTheme\(\)/);
  assert.match(ring, /borderColor:\s*colors\.canvas/);

  for (const file of ['src/components/streak/FireSpirit.js', 'src/components/streak/ChatPetSheet.js']) {
    const source = read(file);
    assert.match(source, /Platform\.OS === 'web' \? \[[^\]]+\] : undefined/, file);
  }
});

test('Android icons are strictly monochrome black/white without colored icon frames', () => {
  const icon = read('src/components/FeatureIcon.js');
  assert.match(icon, /resolveAndroidMonochromeColor/);
  assert.match(icon, /Platform\.OS === 'android' \? resolveAndroidMonochromeColor\(color, colors\) : color/);

  const tabBar = read('src/components/FloatingGlassTabBar.js');
  assert.match(tabBar, /activeTint=\{colors\.ink\}/);

  const settings = read('src/components/settings-primitives.js');
  assert.match(settings, /styles\.iconPlain/);
  assert.doesNotMatch(settings, /styles\.iconCircle/);

  const about = read('src/screens/AboutScreen.js');
  assert.doesNotMatch(about, /iconCircle|brandBadge/);

  const visibility = read('src/screens/ProfileVisibilityScreen.js');
  assert.doesNotMatch(visibility, /iconCircle/);
});

test('Android headers, visibility switches, and platform copy stay consistent', () => {
  assert.match(read('src/screens/ProfileHubScreen.js'), /GlassCapsule/);
  assert.match(read('src/screens/ChatRoomScreen.js'), /GlassCapsule/);
  assert.match(read('src/components/IncognitoVisibility.js'), /FilterSwitch/);
  assert.match(read('src/screens/ProfileVisibilityScreen.js'), /FilterSwitch/);
  assert.match(read('app/_layout.js'), /name="account-security"[\s\S]*?title:\s*'บัญชีและความปลอดภัย'/);
  assert.match(read('src/screens/AccountSecurityScreen.js'), /Platform\.OS === 'ios' \? 'Face ID \/ ลายนิ้วมือ' : 'สแกนใบหน้า \/ ลายนิ้วมือ'/);
  assert.match(read('src/screens/MembershipScreen.js'), /Platform\.OS === 'ios'[\s\S]*?Liquid Glass/);
});

test('App LaunchScene and Web Landing Hero use formal Monochrome & Deep Navy palette and animations', () => {
  const launch = read('src/components/launch/LaunchScene.js');
  assert.match(launch, /export const NATIVE_LOGO_SIZE = 180/);
  assert.match(launch, /useReducedMotion/);
  assert.match(launch, /#1B365D/);
  assert.match(launch, /#F7F7F8/);
  assert.match(launch, /#0C0F14/);
  assert.doesNotMatch(launch, /#7C5CFF|#33C6FF|#F3EEFF|FloatingGlyph|GLYPHS/);

  const appJson = read('app.json');
  assert.match(appJson, /"expo-splash-screen"[\s\S]*?"backgroundColor":\s*"#F7F7F8"[\s\S]*?"backgroundColor":\s*"#0C0F14"/);

  const landingCss = read('web/src/landing/landing.css');
  const landingHeroCss = landingCss.slice(0, landingCss.indexOf('/* ---------- CSS phone ---------- */'));
  assert.match(landingCss, /--lp-blue:\s*#1b365d/);
  assert.match(landingCss, /--lp-grad:\s*linear-gradient\(104deg,\s*#111318/);
  assert.match(landingCss, /@keyframes lp-enter-up/);
  assert.match(landingCss, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.lp-hero__copy > \*/);
  assert.doesNotMatch(landingHeroCss, /#ff8a70|#ff9a80|#3fd3a4|#ffa48c/);

  const heroScene = read('web/src/landing/hero-scene.ts');
  assert.match(heroScene, /const deepNavy = keep\(satin\('#1b365d'/);
  assert.doesNotMatch(heroScene, /#ff7a62|#1fbf8f|#f4c64e|#7cc2ff/);
});

test('ProfilePhotoCarousel top indicator bar stays ultra-compact and centered', () => {
  const carousel = read('src/components/ProfilePhotoCarousel.js');
  assert.match(carousel, /indicatorsRow:\s*\{[\s\S]*?left:\s*64,[\s\S]*?right:\s*64,[\s\S]*?gap:\s*4,/);
  assert.match(carousel, /indicatorBar:\s*\{[\s\S]*?height:\s*2,[\s\S]*?maxWidth:\s*16,/);
});

test('ChatImageEditorModal uses formal Studio Darkroom monochrome UI without neon blue or amber clutter', () => {
  const editor = read('src/components/ChatImageEditorModal.js');
  assert.match(editor, /bg:\s*'#080A0D'/);
  assert.match(editor, /handleRotate\(-90\)/);
  assert.match(editor, /cropQuickActions/);
  assert.match(editor, /filterSwatchDisc/);
  assert.match(editor, /typeof ratio !== 'number'/);
  assert.doesNotMatch(editor, /#2563EB|#3B82F6|#60A5FA|#3B5AFE|#F59E0B|cornerGuide/);
});

test('Android media picker removes redundant GIF, Music, Video, and duplicate Library controls', () => {
  const chatRoom = read('src/screens/ChatRoomScreen.js');
  const pickerBlock = chatRoom.slice(
    chatRoom.indexOf('<ChatMediaPickerSheet'),
    chatRoom.indexOf('<ChatSettingsSheet'),
  );
  assert.ok(pickerBlock.length > 0);
  assert.doesNotMatch(pickerBlock, /onSelectGif=|onSelectMusic=|onSelectVideo=/);

  const picker = read('src/components/ChatMediaPickerSheet.js');
  assert.match(picker, /!isAndroid && \(onSelectGif \|\| onSelectMusic\)/);
  assert.match(picker, /!isAndroid && onSelectVideo/);
  assert.match(picker, /const showLibraryGridTile = !isAndroid;/);
});

test('ChatMediaPickerSheet right-edge scrubber uses compact floating thumb, SharedValue height, and day+month Thai labels', () => {
  const picker = read('src/components/ChatMediaPickerSheet.js');
  assert.doesNotMatch(picker, /scrubberRail/, 'must not draw a full-height static rail');
  assert.match(picker, /const scrubTrackHeightSv = useSharedValue\(1\);/);
  assert.match(picker, /scrubTrackHeightSv\.set\(nextH\);/);
  assert.match(picker, /\.minDistance\(0\)/);
  assert.match(picker, /collapsable=\{false\}[\s\S]*?style=\{styles\.scrubberTrack\}/);
  assert.match(picker, /onScroll=\{handleGridScroll\}/);

  // Extract and execute pure date/month helpers directly
  const ast = babel.parseSync(picker, { configFile: false, babelrc: false, parserOpts: { sourceType: 'module', plugins: ['jsx'] } });
  const snippets = [];
  for (const node of ast.program.body) {
    if (node.type === 'VariableDeclaration') {
      const names = node.declarations.map((d) => d.id?.name);
      if (names.includes('TH_MONTHS_SHORT') || names.includes('TH_MONTHS_FULL')) {
        snippets.push(picker.slice(node.start, node.end));
      }
    }
    if (node.type === 'ExportNamedDeclaration' && node.declaration?.type === 'FunctionDeclaration') {
      const fnName = node.declaration.id?.name;
      if (['getAssetTimestamp', 'formatAssetDateParts', 'buildAssetDateMarks'].includes(fnName)) {
        snippets.push(picker.slice(node.declaration.start, node.declaration.end));
      }
    }
  }
  const ctx = vm.createContext({});
  vm.runInContext(`${snippets.join('\n')}\nglobalThis.helpers = { getAssetTimestamp, formatAssetDateParts, buildAssetDateMarks };`, ctx);
  const { getAssetTimestamp, formatAssetDateParts, buildAssetDateMarks } = ctx.helpers;

  const nowMs = new Date(2026, 10, 20, 14, 0, 0).getTime(); // 20 Nov 2026 (2569 BE)
  const todaySec = Math.floor(new Date(2026, 10, 20, 9, 30, 0).getTime() / 1000);
  const yesterdayMs = new Date(2026, 10, 19, 18, 0, 0).getTime();
  const octMs = new Date(2026, 9, 5, 12, 0, 0).getTime();

  assert.equal(getAssetTimestamp({ creationTime: todaySec }), todaySec * 1000);
  const todayParts = formatAssetDateParts(todaySec, nowMs);
  assert.equal(todayParts.primary, 'วันนี้');
  assert.equal(todayParts.secondary, '20 พ.ย. 2569');

  const yesterdayParts = formatAssetDateParts(yesterdayMs, nowMs);
  assert.equal(yesterdayParts.primary, 'เมื่อวาน');
  assert.equal(yesterdayParts.secondary, '19 พ.ย. 2569');

  const octParts = formatAssetDateParts(octMs, nowMs);
  assert.equal(octParts.primary, '5 ต.ค.');
  assert.equal(octParts.secondary, 'ตุลาคม 2569');

  const marks = buildAssetDateMarks(
    [
      { id: 'a1', creationTime: todaySec },
      { id: 'a2', creationTime: todaySec - 60 },
      { id: 'a3', creationTime: yesterdayMs },
      { id: 'a4', creationTime: octMs },
    ],
    1,
    nowMs,
  );
  assert.equal(marks.length, 3);
  assert.deepEqual(Array.from(marks.map((m) => m.gridIndex)), [1, 3, 4]);
  assert.deepEqual(Array.from(marks.map((m) => m.primary)), ['วันนี้', 'เมื่อวาน', '5 ต.ค.']);
});
