import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

// Plain-View shapes for the streak flame and the chat pet, so they scale to
// any size and need no SVG module.

/**
 * A teardrop pointing up: a square with one sharp corner, turned 45°. The
 * round part is a circle of diameter `size` centred in the box, and the tip
 * reaches 0.707 × size above that centre. `colors` run from the tip to the
 * base. Extra transforms (squash, tilt) go in `transform` and apply on screen.
 */
export function Drop({ size, colors, left, top, transform = [], opacity, style }) {
  return (
    <View
      pointerEvents="none"
      style={[
        styles.drop,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderTopLeftRadius: 0,
          left,
          top,
          opacity,
          transform: [...transform, { rotate: '45deg' }],
        },
        style,
      ]}
    >
      <LinearGradient colors={colors} end={{ x: 1, y: 1 }} start={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
    </View>
  );
}

/** Soft round glow made of stacked translucent circles (no blur module needed). */
export function Glow({ size, color, centerX, centerY, strength = 1 }) {
  const rings = [1, 0.74, 0.5];
  return rings.map((scale, index) => {
    const d = size * scale;
    return (
      <View
        key={scale}
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: d,
          height: d,
          borderRadius: d / 2,
          left: centerX - d / 2,
          top: centerY - d / 2,
          backgroundColor: color,
          opacity: (0.07 + index * 0.05) * strength,
        }}
      />
    );
  });
}

/** Four-point twinkle star. */
export function Twinkle({ size, color, style }) {
  const arm = { position: 'absolute', backgroundColor: color, borderRadius: size };
  return (
    <View pointerEvents="none" style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View style={[arm, { width: size * 0.24, height: size }]} />
      <View style={[arm, { width: size, height: size * 0.24 }]} />
      <View style={[arm, { width: size * 0.42, height: size * 0.42, borderRadius: size * 0.1, transform: [{ rotate: '45deg' }] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  drop: { position: 'absolute', overflow: 'hidden' },
});
