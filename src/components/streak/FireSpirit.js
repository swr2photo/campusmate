import React, { useEffect } from 'react';
import { Platform, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { STREAK_PALETTES } from '../../utils/chatStreak';
import { Drop, Glow, Twinkle } from './shapes';

// "น้องไฟ", the chat pet: a little fire spirit drawn with plain Views. It
// grows with the streak (egg, spark, kid, fox ears, neon wings, gold crown)
// and its face and motion follow how it was cared for today (see getPetState).
// Under Reduce Motion it holds a still key frame.

const TAU = Math.PI * 2;
const STAGE_SCALE = { egg: 1, spark: 0.7, kid: 0.84, fox: 0.92, wing: 0.96, legend: 1 };
const EYE_SCALE = { spark: 1.3, kid: 1.12 };
const LOOP_MS = { joy: 1500, waiting: 2400, hungry: 2800, weak: 3600, sleep: 3800, idle: 2600, warm: 1900 };
const INK = '#3A1C17';
const INK_SLEEP = '#3A3F48';
const BLUSH = 'rgba(255, 86, 120, 0.42)';
const EGG_SHELL = ['#FFF7E6', '#F4C783'];
const GOLD = ['#FFE58A', '#F0A500'];
const fill = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 };

function Arc({ size, width, color, up }) {
  // Half of an outlined ring: `up` draws ∩ (happy closed eye), else ∪.
  return (
    <View style={{ width: size, height: size / 2, overflow: 'hidden' }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: width, borderColor: color, marginTop: up ? 0 : -size / 2 }} />
    </View>
  );
}

function Eyes({ mood, b, eye, ink, blinkStyle, pupilStyle }) {
  const gap = b * 0.38;
  const line = Math.max(1.4, b * 0.045);
  let one;
  if (mood === 'joy') one = <Arc color={ink} size={eye * 1.05} up width={line} />;
  else if (mood === 'sleep') one = <Arc color={ink} size={eye * 1.05} width={line} />;
  else {
    const squint = mood === 'weak' ? 0.62 : 1;
    const pupil = eye * 0.62;
    one = (
      <View style={{ width: eye, height: eye * squint, borderRadius: eye / 2, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <Animated.View style={[{ width: pupil, height: pupil, borderRadius: pupil / 2, backgroundColor: ink }, pupilStyle]}>
          <View style={{ position: 'absolute', top: pupil * 0.14, right: pupil * 0.14, width: pupil * 0.36, height: pupil * 0.36, borderRadius: pupil, backgroundColor: '#FFFFFF' }} />
        </Animated.View>
      </View>
    );
  }
  const round = mood !== 'joy' && mood !== 'sleep';
  return (
    <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: gap + eye }, round && blinkStyle]}>
      {one}
      {one}
    </Animated.View>
  );
}

function Mouth({ mood, b, ink }) {
  const line = Math.max(1.4, b * 0.04);
  if (mood === 'joy') {
    const w = b * 0.2;
    return (
      <View style={{ width: w, height: w / 2, borderBottomLeftRadius: w / 2, borderBottomRightRadius: w / 2, backgroundColor: ink, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' }}>
        <View style={{ width: w * 0.5, height: w * 0.26, borderTopLeftRadius: w, borderTopRightRadius: w, backgroundColor: '#FF7A8A' }} />
      </View>
    );
  }
  if (mood === 'hungry') return <View style={{ width: b * 0.09, height: b * 0.11, borderRadius: b * 0.06, backgroundColor: ink }} />;
  if (mood === 'sleep') return <View style={{ width: b * 0.06, height: b * 0.05, borderRadius: b * 0.03, backgroundColor: ink }} />;
  if (mood === 'weak') return <View style={{ width: b * 0.13, height: line, borderRadius: line, backgroundColor: ink, transform: [{ rotate: '-6deg' }] }} />;
  return <Arc color={ink} size={b * 0.15} width={line} />;
}

function Crown({ b, left, top }) {
  const w = b * 0.44;
  const point = b * 0.13;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left, top, width: w, height: b * 0.24, alignItems: 'center' }}>
      {[-1, 0, 1].map((side) => (
        <View
          key={side}
          style={{
            position: 'absolute',
            left: w / 2 + side * w * 0.34 - point / 2,
            top: side === 0 ? 0 : b * 0.035,
            width: point,
            height: point,
            borderRadius: point * 0.18,
            overflow: 'hidden',
            transform: [{ rotate: '45deg' }],
          }}
        >
          <LinearGradient colors={GOLD} style={fill} />
        </View>
      ))}
      <View style={{ position: 'absolute', bottom: 0, width: w, height: b * 0.12, borderRadius: b * 0.03, overflow: 'hidden' }}>
        <LinearGradient colors={GOLD} end={{ x: 0, y: 1 }} start={{ x: 0, y: 0 }} style={fill} />
      </View>
      <View style={{ position: 'absolute', bottom: b * 0.03, width: b * 0.07, height: b * 0.07, borderRadius: b, backgroundColor: '#FF4F7A' }} />
    </View>
  );
}

function Egg({ S, cx, ground, palette, warm, style }) {
  const d = S * 0.74;
  const cy = ground - S * 0.47;
  const spot = S * 0.14;
  return (
    <Animated.View style={[fill, { transformOrigin: '50% 100%' }, style]}>
      <View style={{ position: 'absolute', left: cx - d / 2, top: cy - d / 2, width: d, height: d, borderRadius: d / 2, overflow: 'hidden', transform: [{ scaleY: 1.24 }] }}>
        <LinearGradient colors={EGG_SHELL} end={{ x: 0.7, y: 1 }} start={{ x: 0.3, y: 0 }} style={fill} />
        <View style={{ position: 'absolute', left: d * 0.18, top: d * 0.12, width: d * 0.22, height: d * 0.3, borderRadius: d, backgroundColor: 'rgba(255,255,255,0.7)', transform: [{ rotate: '24deg' }] }} />
      </View>
      <Drop colors={palette.flame.outer} left={cx - S * 0.2 - spot / 2} size={spot} top={cy + S * 0.02} transform={[{ rotate: '-14deg' }]} />
      <Drop colors={palette.flame.mid} left={cx + S * 0.12 - spot * 0.4} size={spot * 0.8} top={cy + S * 0.16} transform={[{ rotate: '10deg' }]} />
      <Drop colors={palette.flame.outer} left={cx + S * 0.06 - spot * 0.35} size={spot * 0.7} top={cy - S * 0.2} />
      {warm ? (
        <View style={{ position: 'absolute', left: cx - S * 0.2, top: cy - S * 0.1, width: S * 0.4, height: S * 0.1, flexDirection: 'row', alignItems: 'center' }}>
          {[38, -38, 38, -38].map((angle, i) => (
            <View key={i} style={{ width: S * 0.11, height: Math.max(1.4, S * 0.022), backgroundColor: '#B9773A', borderRadius: 2, marginLeft: i ? -S * 0.012 : 0, transform: [{ rotate: `${angle}deg` }] }} />
          ))}
        </View>
      ) : null}
    </Animated.View>
  );
}

/**
 * @param {object} props
 * @param {number} [props.size] nominal body size in dp; the drawing is 2× wide and 1.9× tall.
 * @param {'egg'|'spark'|'kid'|'fox'|'wing'|'legend'} [props.stage]
 * @param {'joy'|'waiting'|'hungry'|'weak'|'sleep'|'idle'|'warm'} [props.mood]
 * @param {string} [props.tier] STREAK_PALETTES key for the flame colours.
 * @param {number} [props.bounceKey] change it to make the pet hop (a tap).
 */
export default function FireSpirit({ size = 80, stage = 'kid', mood = 'joy', tier = 'orange', animated = true, bounceKey = 0, style }) {
  const reduceMotion = useReducedMotion();
  const moving = animated && !reduceMotion;
  const sleeping = mood === 'sleep';
  const isEgg = stage === 'egg';
  const palette = STREAK_PALETTES[sleeping ? 'out' : tier] || STREAK_PALETTES.orange;
  const ink = sleeping ? INK_SLEEP : INK;

  const S = size;
  const CW = S * 2;
  const CH = S * 1.9;
  const cx = CW / 2;
  const ground = CH - S * 0.06;
  const b = S * (STAGE_SCALE[stage] || 0.84);
  const headY = ground - b / 2;
  const eye = b * 0.2 * (EYE_SCALE[stage] || 1);
  const hasArms = !isEgg && stage !== 'spark';
  const hasEars = stage === 'fox' || stage === 'wing' || stage === 'legend';
  const hasWings = stage === 'wing' || stage === 'legend';
  const originHead = `50% ${((headY / CH) * 100).toFixed(1)}%`;

  const t = useSharedValue(0);
  const blink = useSharedValue(1);
  const hop = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(t);
    cancelAnimation(blink);
    t.set(0);
    blink.set(1);
    if (!moving) return undefined;
    t.set(withRepeat(withTiming(1, { duration: LOOP_MS[mood] || 2400, easing: Easing.linear }), -1, false));
    blink.set(withRepeat(withSequence(
      withDelay(2800, withTiming(0.1, { duration: 70 })),
      withTiming(1, { duration: 110 }),
    ), -1, false));
    return () => { cancelAnimation(t); cancelAnimation(blink); };
  }, [moving, mood, t, blink]);

  useEffect(() => {
    if (!bounceKey || !moving) return;
    hop.set(withSequence(
      withTiming(-b * 0.34, { duration: 210, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 520, easing: Easing.bounce }),
    ));
  }, [bounceKey, moving, b, hop]);

  const bodyStyle = useAnimatedStyle(() => {
    const k = t.get();
    const p = k * TAU;
    let x = 0; let y = 0; let rot = 0; let sx = 1; let sy = 1;
    if (mood === 'joy') {
      const up = Math.max(0, Math.sin(p));
      const land = Math.max(0, -Math.sin(p));
      y = -up * b * 0.14;
      sy = 1 + up * 0.04 - land * 0.07;
      sx = 1 + land * 0.06;
    } else if (mood === 'waiting') {
      y = -b * 0.03 * Math.sin(p);
      rot = 3 * Math.sin(p);
    } else if (mood === 'hungry') {
      y = -b * 0.02 * Math.sin(p);
      if (k > 0.76) x = b * 0.035 * Math.sin(((k - 0.76) / 0.24) * Math.PI * 6);
    } else if (mood === 'weak') {
      sy = 0.95 + 0.025 * Math.sin(p);
      rot = -5 + 2 * Math.sin(p);
    } else if (mood === 'sleep') {
      sy = 1 + 0.035 * Math.sin(p);
      sx = 1 - 0.015 * Math.sin(p);
    } else {
      const span = mood === 'warm' ? 0.55 : 0.32;
      rot = k < span ? (mood === 'warm' ? 9 : 5) * Math.sin((k / span) * Math.PI * 4) : 0;
    }
    return { transform: [{ translateX: x }, { translateY: y + hop.get() }, { rotate: `${rot}deg` }, { scaleX: sx }, { scaleY: sy }] };
  }, Platform.OS === 'web' ? [mood, b] : undefined);

  const flickerStyle = useAnimatedStyle(() => {
    if (sleeping) return { transform: [{ scaleY: 1 }] };
    const p = t.get() * TAU;
    return { transform: [{ scaleY: 1 + 0.045 * Math.sin(p * 3) + 0.02 * Math.sin(p * 7) }, { rotate: `${1.8 * Math.sin(p * 2)}deg` }] };
  }, Platform.OS === 'web' ? [sleeping] : undefined);

  const wingStyle = useAnimatedStyle(() => {
    const p = t.get() * TAU;
    return { transform: [{ scaleX: (sleeping ? 0.86 : 0.94) + (sleeping ? 0 : 0.12 * Math.sin(p * 2)) }] };
  }, Platform.OS === 'web' ? [sleeping] : undefined);

  const armStyle = useAnimatedStyle(() => {
    const p = t.get() * TAU;
    const wave = mood === 'joy' ? 14 * Math.sin(p * 2) : mood === 'sleep' || mood === 'weak' ? 0 : 5 * Math.sin(p);
    return { transform: [{ rotate: `${wave}deg` }] };
  }, Platform.OS === 'web' ? [mood] : undefined);

  const blinkStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: blink.get() }] }));
  const pupilStyle = useAnimatedStyle(() => {
    const look = mood === 'waiting' ? Math.sin(t.get() * TAU) * eye * 0.16 : 0;
    return { transform: [{ translateX: look }, { translateY: mood === 'weak' ? eye * 0.08 : 0 }] };
  }, Platform.OS === 'web' ? [mood, eye] : undefined);

  const sweatStyle = useAnimatedStyle(() => {
    const q = t.get();
    return { opacity: 1 - q * 0.8, transform: [{ translateY: q * b * 0.12 }] };
  }, Platform.OS === 'web' ? [b] : undefined);
  const orbitStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${t.get() * 360}deg` }] }));

  if (isEgg) {
    return (
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[{ width: CW, height: CH }, style]}>
        <Glow centerX={cx} centerY={ground - S * 0.45} color={palette.glow} size={S * 1.5} strength={mood === 'warm' ? 1.5 : 0.7} />
        <Egg S={S} cx={cx} ground={ground} palette={palette} style={bodyStyle} warm={mood === 'warm'} />
      </View>
    );
  }

  const tipY = ground - b * 1.207;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[{ width: CW, height: CH }, style]}>
      {sleeping ? null : <Glow centerX={cx} centerY={headY} color={palette.glow} size={b * 1.9} strength={mood === 'weak' ? 0.5 : 1} />}

      {stage === 'legend' && !sleeping ? (
        <Animated.View style={[fill, { transformOrigin: originHead }, orbitStyle]}>
          {[0, 1, 2].map((i) => {
            const a = (i / 3) * TAU;
            const r = b * 0.86;
            const star = b * 0.14;
            return <Twinkle color={i === 1 ? GOLD[0] : '#FFFFFF'} key={i} size={star} style={{ position: 'absolute', left: cx + Math.cos(a) * r - star / 2, top: headY + Math.sin(a) * r - star / 2 }} />;
          })}
        </Animated.View>
      ) : null}

      <Animated.View style={[fill, { transformOrigin: '50% 100%' }, bodyStyle]}>
        {hasWings ? (
          <Animated.View style={[fill, { transformOrigin: originHead }, wingStyle]}>
            <Drop colors={palette.flame.mid} left={cx - b * 0.56 - b * 0.31} opacity={0.92} size={b * 0.62} top={headY - b * 0.2 - b * 0.31} transform={[{ rotate: '-64deg' }, { scaleY: 0.8 }]} />
            <Drop colors={palette.flame.mid} left={cx + b * 0.56 - b * 0.31} opacity={0.92} size={b * 0.62} top={headY - b * 0.2 - b * 0.31} transform={[{ rotate: '64deg' }, { scaleY: 0.8 }]} />
          </Animated.View>
        ) : null}

        <Animated.View style={[fill, { transformOrigin: '50% 100%' }, flickerStyle]}>
          {hasEars ? (
            <>
              <Drop colors={palette.flame.outer} left={cx - b * 0.3 - b * 0.19} size={b * 0.38} top={ground - b * 0.98 - b * 0.19} transform={[{ rotate: '-34deg' }]} />
              <Drop colors={palette.flame.outer} left={cx + b * 0.3 - b * 0.19} size={b * 0.38} top={ground - b * 0.98 - b * 0.19} transform={[{ rotate: '34deg' }]} />
            </>
          ) : null}
          <Drop colors={palette.flame.outer} left={cx - b / 2} size={b} top={ground - b} transform={[{ scaleX: 0.95 }]} />
          <Drop colors={palette.flame.mid} left={cx - b * 0.17} opacity={0.75} size={b * 0.34} top={ground - b * 0.98} transform={[{ rotate: '8deg' }]} />
        </Animated.View>

        <View style={{ position: 'absolute', left: cx - b * 0.29, top: ground - b * 0.46, width: b * 0.58, height: b * 0.42, borderRadius: b, overflow: 'hidden', opacity: sleeping ? 0.55 : 0.95 }}>
          <LinearGradient colors={palette.flame.core} end={{ x: 0.5, y: 1 }} start={{ x: 0.5, y: 0 }} style={fill} />
        </View>

        {hasArms ? (
          <>
            <Animated.View style={[{ position: 'absolute', left: cx - b * 0.6, top: headY + b * 0.02, width: b * 0.26, height: b * 0.26, transformOrigin: '100% 50%' }, armStyle]}>
              <Drop colors={palette.flame.mid} left={0} size={b * 0.24} top={0} transform={[{ rotate: '-112deg' }]} />
            </Animated.View>
            <Animated.View style={[{ position: 'absolute', left: cx + b * 0.34, top: headY + b * 0.02, width: b * 0.26, height: b * 0.26, transformOrigin: '0% 50%' }, armStyle]}>
              <Drop colors={palette.flame.mid} left={0} size={b * 0.24} top={0} transform={[{ rotate: '112deg' }]} />
            </Animated.View>
          </>
        ) : null}

        {stage === 'legend' ? <Crown b={b} left={cx - b * 0.22} top={ground - b * 1.06} /> : null}

        <View style={{ position: 'absolute', left: cx - b * 0.4, top: headY - b * 0.16, width: b * 0.8, alignItems: 'center' }}>
          <Eyes b={b} blinkStyle={blinkStyle} eye={eye} ink={ink} mood={mood} pupilStyle={pupilStyle} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: b * 0.7, marginTop: b * 0.01 }}>
            <View style={{ width: b * 0.16, height: b * 0.08, borderRadius: b, backgroundColor: sleeping ? 'rgba(255,255,255,0.12)' : BLUSH }} />
            <View style={{ width: b * 0.16, height: b * 0.08, borderRadius: b, backgroundColor: sleeping ? 'rgba(255,255,255,0.12)' : BLUSH }} />
          </View>
          <View style={{ marginTop: -b * 0.04 }}>
            <Mouth b={b} ink={ink} mood={mood} />
          </View>
        </View>

        {mood === 'weak' ? (
          <Animated.View style={[{ position: 'absolute', left: cx + b * 0.32, top: headY - b * 0.4 }, sweatStyle]}>
            <Drop colors={['#D7F0FF', '#7CC4FF']} left={0} size={b * 0.13} top={0} />
          </Animated.View>
        ) : null}
      </Animated.View>

      {sleeping ? (
        <>
          {[0, 1].map((i) => <Smoke b={b} index={i} key={i} left={cx - b * 0.08} t={t} top={tipY - b * 0.05} />)}
          {[0, 1, 2].map((i) => <Snore b={b} index={i} key={i} left={cx + b * 0.32} t={t} top={headY - b * 0.42} />)}
        </>
      ) : null}

      {mood === 'joy' ? SPARKLE_SPOTS.map(([dx, dy], i) => {
        const star = b * (i === 1 ? 0.2 : 0.15);
        return <Sparkle index={i} key={i} left={cx + dx * b - star / 2} size={star} t={t} top={headY + dy * b - star / 2} />;
      }) : null}
    </View>
  );
}

const SPARKLE_SPOTS = [[-0.7, -0.5], [0.66, -0.7], [0.74, 0.12]];

function Snore({ t, index, b, left, top }) {
  const style = useAnimatedStyle(() => {
    const q = (t.get() + index / 3) % 1;
    return { opacity: Math.sin(q * Math.PI), transform: [{ translateY: -q * b * 0.55 }, { translateX: q * b * 0.18 }] };
  }, Platform.OS === 'web' ? [index, b] : undefined);
  return (
    <Animated.View style={[{ position: 'absolute', left, top }, style]}>
      <Text style={{ color: '#C9D2DE', fontSize: b * (0.15 + index * 0.05), fontWeight: '900', includeFontPadding: false }}>z</Text>
    </Animated.View>
  );
}

function Smoke({ t, index, b, left, top }) {
  const style = useAnimatedStyle(() => {
    const q = (t.get() + index / 2) % 1;
    return { opacity: 0.4 * (1 - q), transform: [{ translateY: -q * b * 0.5 }, { scale: 0.7 + q * 0.9 }] };
  }, Platform.OS === 'web' ? [index, b] : undefined);
  return <Animated.View style={[{ position: 'absolute', left, top, width: b * 0.16, height: b * 0.16, borderRadius: b, backgroundColor: '#AEB4BE' }, style]} />;
}

function Sparkle({ t, index, left, top, size }) {
  const style = useAnimatedStyle(() => {
    const s = Math.max(0, Math.sin(t.get() * TAU * 2 + index * 2.1));
    return { opacity: s, transform: [{ scale: 0.3 + s * 0.8 }] };
  }, Platform.OS === 'web' ? [index] : undefined);
  return (
    <Animated.View style={[{ position: 'absolute', left, top }, style]}>
      <Twinkle color="#FFF3B0" size={size} />
    </Animated.View>
  );
}
