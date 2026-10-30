import { Pressable } from './NativePressable';
import React from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import FeatureIcon from './FeatureIcon';
import { useTheme } from '../theme';

/**
 * PartyFinderBottomBar (Cross-Platform / Android / Web fallback)
 * ─────────────────────────────────────────────────────────────
 * Ultra-compact Apple Liquid Glass Minimized Search Icon Button for Party Finder:
 * - When idle: Ultra-compact 52x52 circular Liquid Glass floating icon button.
 * - When query active: Compact capsule showing filtered text and quick clear button.
 */
export default function PartyFinderBottomBar({
  query = '',
  placeholder = 'ค้นหาตี้',
  onPressSearch,
  onClearSearch,
  style,
}) {
  const { colors, isDark } = useTheme();

  // Authentic Prismatic Dispersion Rim Stops
  const rimColors = isDark
    ? ['rgba(255, 255, 255, 0.45)', 'rgba(140, 195, 255, 0.25)', 'rgba(220, 160, 255, 0.18)', 'rgba(255, 255, 255, 0.08)']
    : ['rgba(255, 255, 255, 0.95)', 'rgba(190, 225, 255, 0.45)', 'rgba(255, 215, 245, 0.35)', 'rgba(255, 255, 255, 0.20)'];

  const blurTint = isDark ? 'systemUltraThinMaterialDark' : 'systemUltraThinMaterialLight';

  if (!query) {
    return (
      <View style={[styles.outerWrapper, style]} pointerEvents="box-none">
        <View style={styles.circleShadowWrapper}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ค้นหากิจกรรมหรือสถานที่ตี้"
            onPress={onPressSearch}
            style={({ pressed }) => [
              styles.circleContainer,
              {
                borderColor: isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(0, 0, 0, 0.08)',
                transform: [{ scale: pressed ? 0.92 : 1 }],
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            {/* Layer 1: Frosted Glass */}
            {Platform.OS === 'ios' ? (
              <BlurView intensity={85} tint={blurTint} style={StyleSheet.absoluteFill} />
            ) : (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: isDark ? 'rgba(30, 32, 42, 0.94)' : 'rgba(255, 255, 255, 0.94)' },
                ]}
              />
            )}

            {/* Layer 2: Crystal Glass Sheer Tint */}
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.22)' },
              ]}
              pointerEvents="none"
            />

            {/* Layer 3: Prismatic Refraction Rim */}
            <LinearGradient
              colors={rimColors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[StyleSheet.absoluteFill, styles.circleRimBorder]}
              pointerEvents="none"
            />

            {/* Layer 4: Specular Meniscus Highlight */}
            <LinearGradient
              colors={
                isDark
                  ? ['rgba(255, 255, 255, 0.26)', 'rgba(255, 255, 255, 0.05)', 'transparent']
                  : ['rgba(255, 255, 255, 0.75)', 'rgba(255, 255, 255, 0.20)', 'transparent']
              }
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.circleSpecular}
              pointerEvents="none"
            />

            {/* Layer 5: Search Icon */}
            {Platform.OS === 'ios' ? (
              <SymbolView name="magnifyingglass" size={20} tintColor={colors.ink} style={styles.centerIcon} />
            ) : (
              <FeatureIcon name="magnifyingglass" size={20} color={colors.ink} />
            )}
          </Pressable>
        </View>
      </View>
    );
  }

  // Active query state: Compact Capsule
  return (
    <View style={[styles.outerWrapper, style]} pointerEvents="box-none">
      <View style={styles.pillShadowWrapper}>
        <View
          style={[
            styles.pillGlassContainer,
            { borderColor: isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(0, 0, 0, 0.08)' },
          ]}
        >
          {Platform.OS === 'ios' ? (
            <BlurView intensity={85} tint={blurTint} style={StyleSheet.absoluteFill} />
          ) : (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: isDark ? 'rgba(30, 32, 42, 0.94)' : 'rgba(255, 255, 255, 0.94)' },
              ]}
            />
          )}

          <LinearGradient
            colors={rimColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[StyleSheet.absoluteFill, styles.pillRimBorder]}
            pointerEvents="none"
          />

          <View style={styles.pillControlsRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`ค้นหาตี้: ${query}`}
              onPress={onPressSearch}
              style={({ pressed }) => [styles.pillPressArea, pressed && { opacity: 0.7 }]}
            >
              <FeatureIcon name="magnifyingglass" size={15} color={colors.ink} />
              <Text numberOfLines={1} style={[styles.pillText, { color: colors.ink }]}>
                {query}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="ล้างคำค้นหา"
              hitSlop={8}
              onPress={onClearSearch}
              style={styles.clearMiniButton}
            >
              <FeatureIcon name="xmark.circle.fill" size={16} color={colors.inkMuted} />
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrapper: {
    position: 'absolute',
    right: 20,
    alignItems: 'flex-end',
    justifyContent: 'center',
    zIndex: 99,
  },
  circleShadowWrapper: {
    width: 52,
    height: 52,
    borderRadius: 26,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.20,
        shadowRadius: 14,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  circleContainer: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  circleRimBorder: {
    borderRadius: 26,
    borderWidth: 1.2,
    borderColor: 'transparent',
  },
  circleSpecular: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 24,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
  },
  centerIcon: {
    width: 20,
    height: 20,
  },
  pillShadowWrapper: {
    maxWidth: 240,
    height: 46,
    borderRadius: 999,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.18,
        shadowRadius: 14,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  pillGlassContainer: {
    flex: 1,
    borderRadius: 999,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    position: 'relative',
  },
  pillRimBorder: {
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: 'transparent',
  },
  pillControlsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  pillPressArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pillText: {
    fontSize: 14,
    fontWeight: '600',
    maxWidth: 150,
  },
  clearMiniButton: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
