import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { STREAK_PALETTES } from '../../utils/chatStreak';
import { Drop, Glow } from './shapes';

const TAU = Math.PI * 2;
const BOTTOM = { transformOrigin: '50% 100%' };

/**
 * The streak flame: three gradient layers (outer, middle, white-hot core)
 * plus two side licks, tinted by tier. `animated` adds a looping flicker on
 * the UI thread; keep it off in long lists.
 */
export default function FlameGlyph({ size = 16, tier = 'orange', animated = false, glow = false, style }) {
  const reduceMotion = useReducedMotion();
  const palette = STREAK_PALETTES[tier] || STREAK_PALETTES.orange;
  const { outer, mid, core } = palette.flame;
  const moving = animated && !reduceMotion && tier !== 'out';
  const phase = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(phase);
    phase.set(0);
    if (moving) phase.set(withRepeat(withTiming(1, { duration: 1600, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(phase);
  }, [moving, phase]);

  const outerStyle = useAnimatedStyle(() => {
    const p = phase.get() * TAU;
    return {
      transform: [
        { rotate: `${2.6 * Math.sin(p)}deg` },
        { scaleY: 1 + 0.055 * Math.sin(p * 2) + 0.025 * Math.sin(p * 5) },
        { scaleX: 1 - 0.03 * Math.sin(p * 2) },
      ],
    };
  });
  const midStyle = useAnimatedStyle(() => {
    const p = phase.get() * TAU;
    return {
      transform: [
        { rotate: `${-3.2 * Math.sin(p + 1.3)}deg` },
        { scaleY: 1 + 0.08 * Math.sin(p * 3 + 0.6) },
      ],
    };
  });
  const coreStyle = useAnimatedStyle(() => {
    const p = phase.get() * TAU;
    return { opacity: 0.86 + 0.14 * Math.sin(p * 4), transform: [{ scaleY: 1 + 0.1 * Math.sin(p * 4 + 2) }] };
  });

  const W = size;
  const H = size * 1.25;
  const base = size * 1.2;
  const o = size * 0.82;
  const m = size * 0.56;
  const c = size * 0.3;
  const lickL = size * 0.4;
  const lickR = size * 0.32;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[{ width: W, height: H }, style]}
    >
      {glow ? <Glow centerX={W / 2} centerY={base - o * 0.45} color={palette.glow} size={size * 1.5} strength={tier === 'out' ? 0.4 : 1} /> : null}
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: H }, BOTTOM, outerStyle]}>
        <Drop colors={outer} left={W * 0.3 - lickL / 2} size={lickL} top={base - size * 0.16 - lickL} transform={[{ rotate: '-28deg' }]} />
        <Drop colors={outer} left={W * 0.72 - lickR / 2} size={lickR} top={base - size * 0.28 - lickR} transform={[{ rotate: '24deg' }]} />
        <Drop colors={outer} left={(W - o) / 2} size={o} top={base - o} transform={[{ scaleX: 0.86 }]} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: H }, BOTTOM, midStyle]}>
        <Drop colors={mid} left={(W - m) / 2} size={m} top={base - size * 0.02 - m} transform={[{ scaleX: 0.9 }]} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W, height: H }, BOTTOM, coreStyle]}>
        <Drop colors={core} left={(W - c) / 2} size={c} top={base - size * 0.05 - c} />
      </Animated.View>
    </View>
  );
}
