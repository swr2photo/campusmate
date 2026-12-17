import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from '../AppText';

const APP_ICON = require('../../../assets/adaptive-icon.png');

// The first frame matches the native splash (app.json `expo-splash-screen`:
// the icon 180 pt wide, centred), so the hand-off has no visible jump.
export const NATIVE_LOGO_SIZE = 180;
const SETTLED_SCALE = 0.72;
const SETTLED_OFFSET = -58;
const SETTLED_SIZE = NATIVE_LOGO_SIZE * SETTLED_SCALE;
// The rounded icon tile inside the adaptive artwork, for clipping the sheen sweep.
const TILE_INSET = 0.045;
const TILE_RADIUS = 0.2;
const TRACK_WIDTH = 112;
const INDICATOR_WIDTH = 40;

const PALETTES = {
  light: {
    canvas: '#F7F7F8',
    background: ['#FFFFFF', '#F7F7F8', '#EFEFF2'],
    wash: ['rgba(27,54,93,0.065)', 'rgba(27,54,93,0.015)', 'rgba(27,54,93,0)'],
    title: '#111318',
    accent: '#1B365D',
    muted: '#586070',
    hairline: 'rgba(17,19,24,0.075)',
    hairlineInner: 'rgba(27,54,93,0.12)',
    pulseRing: 'rgba(27,54,93,0.26)',
    rule: '#1B365D',
    track: 'rgba(17,19,24,0.09)',
    indicator: '#1B365D',
    shadow: '#0F172A',
    shadowAlpha: 0.14,
    sheen: 'rgba(255,255,255,0.42)',
  },
  dark: {
    canvas: '#0C0F14',
    background: ['#0C0F14', '#10141C', '#141821'],
    wash: ['rgba(45,86,145,0.16)', 'rgba(27,54,93,0.05)', 'rgba(12,15,20,0)'],
    title: '#F5F7FA',
    accent: '#8EB4E6',
    muted: '#97A2B4',
    hairline: 'rgba(255,255,255,0.075)',
    hairlineInner: 'rgba(142,180,230,0.16)',
    pulseRing: 'rgba(142,180,230,0.28)',
    rule: '#8EB4E6',
    track: 'rgba(255,255,255,0.12)',
    indicator: '#8EB4E6',
    shadow: '#000000',
    shadowAlpha: 0.48,
    sheen: 'rgba(255,255,255,0.34)',
  },
};

// Stable top-level bezier curves: allocating inside render would restart animations.
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_SETTLE = Easing.bezier(0.22, 1, 0.36, 1);
const EASE_IN_OUT = Easing.bezier(0.65, 0, 0.35, 1);

function withAlpha(hex, alpha) {
  const value = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
}

/** A repeating 0→1 value on the UI thread; held at `rest` when reduced motion is on. */
function useLoop(still, delay, duration, { reverse = false, easing = EASE_OUT, rest = 0 } = {}) {
  const value = useSharedValue(still ? rest : 0);
  useEffect(() => {
    if (still) {
      value.set(rest);
      return undefined;
    }
    value.set(withDelay(delay, withRepeat(withTiming(1, { duration, easing }), -1, reverse)));
    return () => cancelAnimation(value);
  }, [delay, duration, easing, rest, reverse, still, value]);
  return value;
}

function PrecisionRing({ color, delay, still }) {
  const t = useLoop(still, delay, 2800, { easing: EASE_OUT });
  const style = useAnimatedStyle(() => {
    const progress = t.get();
    return {
      opacity: still ? 0 : (1 - progress) * (1 - progress) * 0.9,
      transform: [{ scale: 0.96 + progress * 0.56 }],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.pulseRing, { borderColor: color }, style]} />;
}

function ProgressBar({ trackColor, indicatorColor, still }) {
  const t = useLoop(still, 0, 1350, { reverse: true, easing: EASE_IN_OUT, rest: 0.5 });
  const travel = TRACK_WIDTH - INDICATOR_WIDTH;
  const barStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: t.get() * travel }],
  }));
  return (
    <View style={[styles.track, { backgroundColor: trackColor }]}>
      <Animated.View style={[styles.indicator, { backgroundColor: indicatorColor }, barStyle]} />
    </View>
  );
}

/**
 * Formal institutional brand scene for launch and loading.
 * `mode="intro"` plays the entrance from the native splash frame;
 * `mode="settled"` starts finished. `exit` (0→1) is driven by the launch overlay.
 */
export default function LaunchScene({ mode = 'settled', isDark, fromColor, exit, hint, hintDelay = 700, onReady }) {
  const reduceMotion = useReducedMotion();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const palette = isDark ? PALETTES.dark : PALETTES.light;
  const intro = mode === 'intro' && !reduceMotion;
  const still = reduceMotion;

  const backdrop = useSharedValue(intro ? 0 : 1);
  const settle = useSharedValue(intro ? 0 : 1);
  const wordmark = useSharedValue(intro ? 0 : 1);
  const rule = useSharedValue(intro ? 0 : 1);
  const tagline = useSharedValue(intro ? 0 : 1);
  const shine = useSharedValue(0);
  const [showHint, setShowHint] = useState(false);

  const layoutReadyRef = useRef(false);
  const imageReadyRef = useRef(false);
  const notifiedReadyRef = useRef(false);

  const checkReady = useCallback(() => {
    if (notifiedReadyRef.current) return;
    if (layoutReadyRef.current && imageReadyRef.current) {
      notifiedReadyRef.current = true;
      onReady?.();
    }
  }, [onReady]);

  useEffect(() => {
    if (!intro) return undefined;
    backdrop.set(withTiming(1, { duration: 420, easing: EASE_OUT }));
    settle.set(withDelay(110, withTiming(1, { duration: 520, easing: EASE_SETTLE })));
    wordmark.set(withDelay(310, withTiming(1, { duration: 400, easing: EASE_OUT })));
    rule.set(withDelay(430, withTiming(1, { duration: 360, easing: EASE_OUT })));
    tagline.set(withDelay(500, withTiming(1, { duration: 380, easing: EASE_OUT })));
    shine.set(withDelay(520, withTiming(1, { duration: 720, easing: EASE_IN_OUT })));
    return () => {
      cancelAnimation(backdrop);
      cancelAnimation(settle);
      cancelAnimation(wordmark);
      cancelAnimation(rule);
      cancelAnimation(tagline);
      cancelAnimation(shine);
    };
  }, [backdrop, intro, rule, settle, shine, tagline, wordmark]);

  useEffect(() => {
    if (!hint) {
      setShowHint(false);
      return undefined;
    }
    const timer = setTimeout(() => setShowHint(true), hintDelay);
    return () => clearTimeout(timer);
  }, [hint, hintDelay]);

  const cx = size.width / 2;
  const cy = size.height / 2;
  const logoCenterY = cy + SETTLED_OFFSET;
  const innerRingSize = Math.round(SETTLED_SIZE * 1.62);
  const outerRingSize = Math.round(SETTLED_SIZE * 2.38);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdrop.get() * (1 - (exit ? exit.get() : 0)),
  }));

  const ringsStyle = useAnimatedStyle(() => {
    const b = backdrop.get();
    const leaving = exit ? exit.get() : 0;
    return {
      opacity: b * (1 - leaving),
      transform: [{ scale: 0.93 + b * 0.07 }],
    };
  });

  const logoStyle = useAnimatedStyle(() => {
    const s = settle.get();
    const leaving = exit ? exit.get() : 0;
    return {
      opacity: 1 - leaving,
      transform: [
        { translateY: SETTLED_OFFSET * s - leaving * 14 },
        { scale: (1 + (SETTLED_SCALE - 1) * s) * (1 + leaving * 0.04) },
      ],
    };
  });

  const shadowLayerStyle = useAnimatedStyle(() => ({
    opacity: settle.get(),
  }));

  const shineStyle = useAnimatedStyle(() => {
    const p = shine.get();
    return {
      opacity: p > 0 && p < 1 ? 1 : 0,
      transform: [
        { translateX: interpolate(p, [0, 1], [-NATIVE_LOGO_SIZE, NATIVE_LOGO_SIZE]) },
        { rotate: '20deg' },
      ],
    };
  });

  const wordmarkStyle = useAnimatedStyle(() => {
    const w = wordmark.get();
    const leaving = exit ? exit.get() : 0;
    return {
      opacity: w * (1 - Math.min(1, leaving * 1.5)),
      transform: [{ translateY: (1 - w) * 10 - leaving * 8 }],
    };
  });

  const ruleStyle = useAnimatedStyle(() => {
    const r = rule.get();
    const leaving = exit ? exit.get() : 0;
    return {
      opacity: r * (1 - Math.min(1, leaving * 1.5)),
      transform: [{ scaleX: 0.2 + r * 0.8 }],
    };
  });

  const taglineStyle = useAnimatedStyle(() => {
    const t = tagline.get();
    const leaving = exit ? exit.get() : 0;
    return {
      opacity: t * (1 - Math.min(1, leaving * 1.5)),
      transform: [{ translateY: (1 - t) * 7 - leaving * 6 }],
    };
  });

  const hintStyle = useAnimatedStyle(() => ({
    opacity: 1 - (exit ? exit.get() : 0),
  }));

  const tileInset = NATIVE_LOGO_SIZE * TILE_INSET;
  const tileRadius = NATIVE_LOGO_SIZE * TILE_RADIUS;
  const wordTop = logoCenterY + SETTLED_SIZE / 2 + 28;
  const elevationShadow = Platform.OS === 'android'
    ? { boxShadow: `0 14px 32px ${withAlpha(palette.shadow, palette.shadowAlpha)}` }
    : {
        shadowColor: palette.shadow,
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: palette.shadowAlpha,
        shadowRadius: 24,
      };

  return (
    <View
      onLayout={({ nativeEvent }) => {
        const { width, height } = nativeEvent.layout;
        if (width && height && (width !== size.width || height !== size.height)) setSize({ width, height });
        layoutReadyRef.current = true;
        checkReady();
      }}
      style={[styles.root, { backgroundColor: fromColor || palette.canvas }]}
    >
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backdropStyle]}>
        <LinearGradient
          colors={palette.background}
          end={{ x: 0.5, y: 1 }}
          start={{ x: 0.5, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={palette.wash}
          end={{ x: 0.5, y: 0.58 }}
          start={{ x: 0.5, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ringsStyle]}>
        <View
          style={[
            styles.staticRing,
            {
              width: outerRingSize,
              height: outerRingSize,
              borderRadius: outerRingSize / 2,
              left: cx - outerRingSize / 2,
              top: logoCenterY - outerRingSize / 2,
              borderColor: palette.hairline,
            },
          ]}
        />
        <View
          style={[
            styles.staticRing,
            {
              width: innerRingSize,
              height: innerRingSize,
              borderRadius: innerRingSize / 2,
              left: cx - innerRingSize / 2,
              top: logoCenterY - innerRingSize / 2,
              borderColor: palette.hairlineInner,
            },
          ]}
        />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.logo,
          { left: cx - NATIVE_LOGO_SIZE / 2, top: cy - NATIVE_LOGO_SIZE / 2 },
          logoStyle,
        ]}
      >
        <PrecisionRing color={palette.pulseRing} delay={intro ? 560 : 0} still={still} />
        <Animated.View
          style={[
            styles.shadowPlate,
            {
              top: tileInset + 8,
              left: tileInset + 8,
              right: tileInset + 8,
              bottom: tileInset + 8,
              borderRadius: tileRadius,
              backgroundColor: palette.canvas,
            },
            elevationShadow,
            shadowLayerStyle,
          ]}
        />
        <Image
          accessibilityIgnoresInvertColors
          contentFit="contain"
          onLoad={() => {
            imageReadyRef.current = true;
            checkReady();
          }}
          source={APP_ICON}
          style={StyleSheet.absoluteFill}
          transition={0}
        />
        <View
          collapsable={false}
          style={[
            styles.tile,
            {
              top: tileInset,
              left: tileInset,
              right: tileInset,
              bottom: tileInset,
              borderRadius: tileRadius,
            },
          ]}
        >
          <Animated.View style={[styles.shine, shineStyle]}>
            <LinearGradient
              colors={['rgba(255,255,255,0)', palette.sheen, 'rgba(255,255,255,0)']}
              end={{ x: 1, y: 0.5 }}
              start={{ x: 0, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
      </Animated.View>

      <View
        accessibilityLabel="CampusMate เพื่อนใหม่ในรั้วมหาวิทยาลัย"
        accessible
        style={[styles.copy, { top: wordTop }]}
      >
        <Animated.View importantForAccessibility="no-hide-descendants" style={[styles.wordRow, wordmarkStyle]}>
          <Text style={[styles.wordmark, { color: palette.title }]}>Campus</Text>
          <Text style={[styles.wordmark, { color: palette.accent }]}>Mate</Text>
        </Animated.View>
        <Animated.View
          importantForAccessibility="no-hide-descendants"
          style={[styles.rule, { backgroundColor: palette.rule }, ruleStyle]}
        />
        <Animated.View importantForAccessibility="no-hide-descendants" style={taglineStyle}>
          <Text style={[styles.tagline, { color: palette.muted }]}>เพื่อนใหม่ในรั้วมหาวิทยาลัย</Text>
        </Animated.View>
      </View>

      {showHint ? (
        <Animated.View
          accessibilityLiveRegion="polite"
          accessibilityRole="progressbar"
          style={[styles.hint, { bottom: Math.max(insets.bottom, 16) + 38 }, hintStyle]}
        >
          <ProgressBar indicatorColor={palette.indicator} still={still} trackColor={palette.track} />
          <Text style={[styles.hintText, { color: palette.muted }]}>{hint}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  staticRing: { position: 'absolute', borderWidth: 1 },
  logo: {
    position: 'absolute',
    width: NATIVE_LOGO_SIZE,
    height: NATIVE_LOGO_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: NATIVE_LOGO_SIZE,
    height: NATIVE_LOGO_SIZE,
    borderRadius: NATIVE_LOGO_SIZE / 2,
    borderWidth: 1.25,
  },
  shadowPlate: { position: 'absolute' },
  tile: { position: 'absolute', overflow: 'hidden' },
  shine: {
    position: 'absolute',
    top: -NATIVE_LOGO_SIZE * 0.3,
    bottom: -NATIVE_LOGO_SIZE * 0.3,
    left: NATIVE_LOGO_SIZE * 0.25,
    width: NATIVE_LOGO_SIZE * 0.28,
  },
  copy: { position: 'absolute', left: 24, right: 24, alignItems: 'center', gap: 10 },
  wordRow: { flexDirection: 'row', alignItems: 'baseline' },
  wordmark: { fontSize: 30, fontWeight: '700', letterSpacing: -0.5 },
  rule: { width: 32, height: 1.5, borderRadius: 1 },
  tagline: { fontSize: 14, fontWeight: '500', letterSpacing: 0.2, textAlign: 'center' },
  hint: { position: 'absolute', left: 24, right: 24, alignItems: 'center', gap: 12 },
  track: { width: TRACK_WIDTH, height: 2.5, borderRadius: 2, overflow: 'hidden' },
  indicator: { width: INDICATOR_WIDTH, height: 2.5, borderRadius: 2 },
  hintText: { fontSize: 13, fontWeight: '500', textAlign: 'center' },
});
