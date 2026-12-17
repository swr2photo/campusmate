// Run: node --test scripts/test-discovery-swipe-ui.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const expoRequire = createRequire(require.resolve('babel-preset-expo/package.json'));
const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function interpolate(value, inputRange, outputRange) {
  if (value <= inputRange[0]) return outputRange[0];
  const last = inputRange.length - 1;
  if (value >= inputRange[last]) return outputRange[last];
  for (let i = 0; i < last; i += 1) {
    const a = inputRange[i];
    const b = inputRange[i + 1];
    if (value >= a && value <= b) {
      const t = b === a ? 0 : (value - a) / (b - a);
      return outputRange[i] + (outputRange[i + 1] - outputRange[i]) * t;
    }
  }
  return outputRange[0];
}

function makeSharedValue(initial) {
  let current = initial;
  return {
    get: () => current,
    set: (next) => {
      current = typeof next === 'function' ? next(current) : next;
    },
  };
}

function flattenStyle(style) {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
  return typeof style === 'object' ? style : {};
}

function renderActionBar({ translateX, actionFocusX, superPulse, reducedMotion = false, isMatched = false, barWidthPx = 328 }) {
  const source = read('src/components/discovery/SwipeDecisionActionBar.js');
  const { code } = babel.transformSync(source, {
    configFile: false,
    babelrc: false,
    plugins: [
      expoRequire.resolve('@babel/plugin-transform-react-jsx'),
      expoRequire.resolve('@babel/plugin-transform-modules-commonjs'),
    ],
  });

  const sharedValues = [];
  const React = {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat().filter((c) => c != null && c !== false) };
    },
  };

  const mockReanimated = {
    __esModule: true,
    default: { View: 'AnimatedView' },
    Extrapolation: { CLAMP: 'clamp' },
    interpolate,
    useReducedMotion: () => reducedMotion,
    useSharedValue: (init) => {
      const sv = makeSharedValue(init);
      sharedValues.push(sv);
      return sv;
    },
    useAnimatedStyle: (fn) => fn(),
  };

  const mod = { exports: {} };
  const ctx = vm.createContext({
    module: mod,
    exports: mod.exports,
    require: (id) => {
      if (id === 'react') return React;
      if (id === 'react-native') {
        return {
          StyleSheet: { create: (s) => s, absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } },
          View: 'View',
        };
      }
      if (id === 'react-native-reanimated') return mockReanimated;
      if (id === '../NativePressable') return { Pressable: 'Pressable' };
      if (id === '../AppText') return { __esModule: true, default: 'Text' };
      if (id === '../FeatureIcon') return { __esModule: true, default: 'FeatureIcon' };
      throw new Error(`Unexpected import: ${id}`);
    },
  });
  vm.runInContext(code, ctx);
  const SwipeDecisionActionBar = mod.exports.default;

  // First pass to capture barWidth shared value if non-default width is requested.
  const renderOnce = () => SwipeDecisionActionBar({
    translateX,
    actionFocusX,
    superPulse,
    colors: { card: '#FFFFFF', line: '#E4E5E8', ink: '#111827', inkMuted: '#676C74' },
    isDark: false,
    isMatched,
    processing: false,
    bottomInset: 24,
  });

  let tree = renderOnce();
  if (barWidthPx !== 328) {
    tree.props.onLayout?.({ nativeEvent: { layout: { width: barWidthPx } } });
    // Re-evaluate with updated barWidth by keeping the same sharedValue
    const capturedBarWidth = sharedValues[0];
    mockReanimated.useSharedValue = () => capturedBarWidth;
    tree = renderOnce();
  }

  // Children of bar: [skipGroup, msgPillWrap, superGroup, likeGroup]
  const [skipGroup, msgPillWrap, superGroup, likeGroup] = tree.children;

  function inspectActionGroup(group) {
    const [labelWrap, auraRing, buttonScaleWrap] = group.children;
    const pressable = buttonScaleWrap.children[0];
    const [activeFill, idleIconSlot, activeIconSlot] = pressable.children;
    const groupStyle = flattenStyle(group.props.style);
    const scaleStyle = flattenStyle(buttonScaleWrap.props.style);
    const fillStyle = flattenStyle(activeFill.props.style);
    const idleIconStyle = flattenStyle(idleIconSlot.props.style);
    const activeIconStyle = flattenStyle(activeIconSlot.props.style);
    const labelStyle = flattenStyle(labelWrap.props.style);
    const auraStyle = flattenStyle(auraRing.props.style);
    const transformOf = (s) => Object.assign({}, ...(s.transform || []));
    return {
      opacity: groupStyle.opacity,
      zIndex: groupStyle.zIndex,
      translateX: transformOf(groupStyle).translateX ?? 0,
      translateY: transformOf(groupStyle).translateY ?? 0,
      scale: transformOf(scaleStyle).scale ?? 1,
      fillOpacity: fillStyle.opacity,
      fillColor: fillStyle.backgroundColor,
      idleIconOpacity: idleIconStyle.opacity,
      activeIconOpacity: activeIconStyle.opacity,
      labelOpacity: labelStyle.opacity,
      auraOpacity: auraStyle.opacity,
      activeIconColor: activeIconSlot.children[0].props.color,
    };
  }

  const msgStyle = flattenStyle(msgPillWrap.props.style);
  return {
    skip: inspectActionGroup(skipGroup),
    msg: { opacity: msgStyle.opacity },
    superLike: inspectActionGroup(superGroup),
    like: inspectActionGroup(likeGroup),
  };
}

test('SwipeDecisionActionBar: idle state shows all 4 controls in monochrome resting surfaces', () => {
  const state = renderActionBar({
    translateX: makeSharedValue(0),
    actionFocusX: makeSharedValue(0),
    superPulse: makeSharedValue(0),
  });
  assert.equal(state.skip.opacity, 1);
  assert.equal(state.msg.opacity, 1);
  assert.equal(state.superLike.opacity, 1);
  assert.equal(state.like.opacity, 1);
  assert.equal(state.like.fillOpacity, 0);
  assert.equal(state.skip.fillOpacity, 0);
  assert.equal(state.like.labelOpacity, 0);
  assert.equal(state.skip.labelOpacity, 0);
  assert.equal(state.like.translateX, 0);
  assert.equal(state.skip.translateX, 0);
});

test('SwipeDecisionActionBar: swiping right to Like hides all other UI and focuses/recolors ONLY Like', () => {
  const state = renderActionBar({
    translateX: makeSharedValue(110),
    actionFocusX: makeSharedValue(0),
    superPulse: makeSharedValue(0),
    barWidthPx: 328,
  });
  // Other 3 UI elements completely hidden
  assert.equal(state.skip.opacity, 0);
  assert.equal(state.msg.opacity, 0);
  assert.equal(state.superLike.opacity, 0);
  // ONLY Like stays visible, centered, enlarged, and shifted to rose-red with white heart
  assert.equal(state.like.opacity, 1);
  assert.equal(state.like.translateX, -(328 / 2 - 24));
  assert.ok(state.like.scale > 1.24, `expected scaled Like orb, got ${state.like.scale}`);
  assert.equal(state.like.fillOpacity, 1);
  assert.equal(state.like.fillColor, '#FF3B5C');
  assert.equal(state.like.idleIconOpacity, 0);
  assert.equal(state.like.activeIconOpacity, 1);
  assert.equal(state.like.activeIconColor, '#FFFFFF');
  assert.equal(state.like.labelOpacity, 1);
  assert.ok(state.like.auraOpacity > 0.5);

  // Early-drag non-overlap check: at +28dp, inactive controls are already gone and color is saturated
  const early = renderActionBar({
    translateX: makeSharedValue(28),
    actionFocusX: makeSharedValue(0),
    superPulse: makeSharedValue(0),
    barWidthPx: 328,
  });
  assert.equal(early.skip.opacity, 0);
  assert.equal(early.msg.opacity, 0);
  assert.equal(early.superLike.opacity, 0);
  assert.equal(early.like.fillOpacity, 1);
  assert.equal(early.like.activeIconOpacity, 1);
});

test('SwipeDecisionActionBar: swiping left to Skip hides all other UI and focuses/recolors ONLY Skip', () => {
  const state = renderActionBar({
    translateX: makeSharedValue(-110),
    actionFocusX: makeSharedValue(0),
    superPulse: makeSharedValue(0),
    barWidthPx: 328,
  });
  assert.equal(state.like.opacity, 0);
  assert.equal(state.msg.opacity, 0);
  assert.equal(state.superLike.opacity, 0);
  assert.equal(state.skip.opacity, 1);
  assert.equal(state.skip.translateX, +(328 / 2 - 24));
  assert.ok(state.skip.scale > 1.24);
  assert.equal(state.skip.fillOpacity, 1);
  assert.equal(state.skip.fillColor, '#EF4444');
  assert.equal(state.skip.idleIconOpacity, 0);
  assert.equal(state.skip.activeIconOpacity, 1);
  assert.equal(state.skip.activeIconColor, '#FFFFFF');
  assert.equal(state.skip.labelOpacity, 1);
});

test('SwipeDecisionActionBar: Super Like pulse isolates ONLY Super Like even when iOS translateX animates', () => {
  const state = renderActionBar({
    translateX: makeSharedValue(140),
    actionFocusX: makeSharedValue(0),
    superPulse: makeSharedValue(1),
  });
  assert.equal(state.skip.opacity, 0);
  assert.equal(state.msg.opacity, 0);
  assert.equal(state.like.opacity, 0);
  assert.equal(state.superLike.opacity, 1);
  assert.equal(state.superLike.fillOpacity, 1);
  assert.equal(state.superLike.fillColor, '#2563EB');
  assert.equal(state.superLike.activeIconOpacity, 1);
  assert.equal(state.superLike.labelOpacity, 1);
});

test('SwipeDecisionActionBar: reduced motion keeps selective opacity and color morph without motion overshoot', () => {
  const state = renderActionBar({
    translateX: makeSharedValue(110),
    actionFocusX: makeSharedValue(0),
    superPulse: makeSharedValue(0),
    reducedMotion: true,
  });
  assert.equal(state.skip.opacity, 0);
  assert.equal(state.msg.opacity, 0);
  assert.equal(state.superLike.opacity, 0);
  assert.equal(state.like.opacity, 1);
  assert.equal(state.like.fillOpacity, 1);
  assert.equal(state.like.labelOpacity, 1);
  assert.equal(state.like.translateX, 0);
  assert.equal(state.like.translateY, 0);
  assert.equal(state.like.scale, 1);
});

test('DiscoverProfileScreen Android & iOS wire SwipeDecisionActionBar, directional glow, detent haptics, and valid relative imports', () => {
  const files = [
    'src/components/discovery/SwipeDecisionActionBar.js',
    'src/screens/DiscoverProfileScreen.js',
    'src/screens/DiscoverProfileScreen.ios.js',
  ];
  const exts = ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json'];
  for (const relFile of files) {
    const absFile = path.join(root, relFile);
    const src = fs.readFileSync(absFile, 'utf8');
    for (const match of src.matchAll(/(?:from|require\()\s*['"](\.[^'"]+)['"]/g)) {
      const target = match[1];
      const base = path.resolve(path.dirname(absFile), target);
      const exists = exts.some((ext) => fs.existsSync(base + ext))
        || exts.some((ext) => fs.existsSync(path.join(base, 'index' + ext)));
      assert.ok(exists, `Broken relative import in ${relFile}: ${target}`);
    }
  }

  const android = read('src/screens/DiscoverProfileScreen.js');
  const ios = read('src/screens/DiscoverProfileScreen.ios.js');
  for (const [name, src] of [['Android', android], ['iOS', ios]]) {
    assert.match(src, /<SwipeDecisionActionBar/, `${name} must render SwipeDecisionActionBar`);
    assert.match(src, /useAnimatedReaction/, `${name} must trigger threshold detent haptic via useAnimatedReaction`);
    assert.match(src, /ReduceMotion\.System/, `${name} must respect ReduceMotion.System`);
  }
  assert.doesNotMatch(android, /backgroundColor:\s*colors\.primary[\s\S]{0,40}likeGlowStyle/, 'flat blue card wash must be replaced with rose directional gradient');
  assert.match(android, /heroCopySwipeStyle/, 'heroCopy should step back while swiping so active UI stays uncluttered');
  assert.match(android, /swipePhotos=\{!isUnderCard && \(detailsExpanded \|\| isViewOnly\)\}/, 'photo ScrollView must not steal left card swipes while collapsed');

  const barSrc = read('src/components/discovery/SwipeDecisionActionBar.js');
  assert.match(barSrc, /needsOffscreenAlphaCompositing/, 'fading action wrappers must enable offscreen alpha compositing on Android');
  assert.doesNotMatch(barSrc, /\belevation:/, 'fading action controls must not use Android elevation that leaves ghost shadows at opacity 0');
});
