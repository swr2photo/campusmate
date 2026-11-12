import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import FeatureIcon from './FeatureIcon';
import { motion as motionTokens } from '../theme';

// Shared navigation icon motion. Selection is communicated by the native tint
// and label, without adding a colored capsule around the icon.
// Gestures: bounce, beat, wiggle, flip, none.

export default function AnimatedTabIcon({ focused, color, iconName, size = 22, gesture = 'bounce', showDot = false, children }) {
  const reduceMotion = useReducedMotion();
  const selection = useSharedValue(focused ? 1 : 0);
  const kick = useSharedValue(0);
  const first = useRef(true);

  useEffect(() => {
    const target = focused ? 1 : 0;
    if (reduceMotion || first.current) {
      first.current = false;
      selection.set(target);
      return;
    }
    selection.set(withSpring(target, motionTokens.spring.snappy));
    if (focused && gesture !== 'none') {
      kick.set(withSequence(
        withTiming(gesture === 'wiggle' ? -1 : 1, { duration: 120 }),
        withSpring(0, motionTokens.spring.bouncy),
      ));
    }
  }, [focused, gesture, kick, reduceMotion, selection]);

  // All logic stays inside this worklet: calling a plain JS helper from the
  // UI runtime aborts the app in release builds (Worklets "remote function").
  const iconStyle = useAnimatedStyle(() => {
    const v = kick.get();
    const selectedScale = 1 + selection.get() * 0.04;
    if (gesture === 'bounce') return { transform: [{ translateY: -4 * v }, { scale: (1 + v * 0.08) * selectedScale }] };
    if (gesture === 'beat') return { transform: [{ scale: (1 + v * 0.22) * selectedScale }] };
    if (gesture === 'wiggle') return { transform: [{ rotate: `${v * 14}deg` }, { scale: selectedScale }] };
    if (gesture === 'flip') return { transform: [{ perspective: 200 }, { rotateY: `${v * 180}deg` }, { scale: selectedScale }] };
    return { transform: [{ scale: selectedScale }] };
  });

  return (
    <View style={styles.slot}>
      <Animated.View style={iconStyle}>
        {children || <FeatureIcon color={color} name={iconName} size={size} />}
      </Animated.View>
      {showDot && focused ? <View accessible={false} style={[styles.selectionDot, { backgroundColor: color }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { width: 48, height: 32, alignItems: 'center', justifyContent: 'center' },
  selectionDot: { position: 'absolute', bottom: -6, width: 4, height: 4, borderRadius: 2 },
});
