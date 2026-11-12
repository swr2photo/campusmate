import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../theme';

// Android stand-in for iOS 26 Liquid Glass on the navigation layer only
// (floating tab bar, header buttons). Android has no system glass material, so
// it is drawn as a translucent frosted fill, a top specular sheen and a light
// rim, with an outset shadow that never shows through the translucent fill
// (Android elevation shadows would). Cards, rows and bubbles stay opaque.

export function glassPalette(isDark) {
  return isDark
    ? {
      fill: 'rgba(46, 42, 38, 0.80)',
      fillStrong: 'rgba(46, 42, 38, 0.94)',
      rim: 'rgba(255, 255, 255, 0.13)',
      sheen: ['rgba(255, 255, 255, 0.10)', 'rgba(255, 255, 255, 0)'],
      shadow: '0px 10px 28px rgba(0, 0, 0, 0.46), 0px 1px 3px rgba(0, 0, 0, 0.30)',
      shadowSoft: '0px 4px 14px rgba(0, 0, 0, 0.34)',
      selection: 'rgba(255, 255, 255, 0.13)',
      pressed: 'rgba(255, 255, 255, 0.08)',
    }
    : {
      fill: 'rgba(255, 255, 255, 0.80)',
      fillStrong: 'rgba(255, 255, 255, 0.95)',
      rim: 'rgba(255, 255, 255, 0.95)',
      hairline: 'rgba(20, 24, 32, 0.07)',
      sheen: ['rgba(255, 255, 255, 0.70)', 'rgba(255, 255, 255, 0)'],
      shadow: '0px 10px 28px rgba(18, 24, 38, 0.14), 0px 1px 3px rgba(18, 24, 38, 0.10)',
      shadowSoft: '0px 4px 14px rgba(18, 24, 38, 0.12)',
      selection: 'rgba(118, 118, 128, 0.14)',
      pressed: 'rgba(118, 118, 128, 0.10)',
    };
}

/**
 * Translucent glass background. Absolutely fills its parent; give the parent
 * the radius. `strong` raises opacity where content behind would hurt legibility.
 */
export default function AndroidGlassSurface({ radius, strong = false, soft = false }) {
  const { isDark } = useTheme();
  const palette = glassPalette(isDark);
  const shape = { borderRadius: radius, borderCurve: 'continuous' };
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        shape,
        {
          backgroundColor: strong ? palette.fillStrong : palette.fill,
          boxShadow: soft ? palette.shadowSoft : palette.shadow,
        },
      ]}
    >
      <View style={[StyleSheet.absoluteFill, shape, styles.clip]}>
        <LinearGradient colors={palette.sheen} end={{ x: 0.5, y: 0.6 }} start={{ x: 0.5, y: 0 }} style={StyleSheet.absoluteFill} />
      </View>
      <View
        style={[
          StyleSheet.absoluteFill,
          shape,
          { borderColor: palette.rim, borderWidth: 1 },
        ]}
      />
      {palette.hairline ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            shape,
            { borderColor: palette.hairline, borderWidth: StyleSheet.hairlineWidth },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
});
