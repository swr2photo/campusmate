import { Pressable } from '../NativePressable';
import React, { useCallback, useEffect, useRef } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import Text from '../AppText';
import FeatureIcon from '../FeatureIcon';
import { CALM_SPRING } from './motion';
import { radius, useTheme } from '../../theme';

const EDGE = 24;
const ANDROID = Platform.OS === 'android';

/**
 * Horizontally scrolling category filter; `bleed` lets the row run to the
 * screen edges inside padded content.
 * iOS: a filled capsule glides to the selected chip (critically damped, so it
 * never overshoots). Android: Material 3 filter chips, where the selected chip
 * fills with the container colour and gains a check mark.
 */
export default function ActivityCategoryChips({ categories, counts = {}, selected, onSelect, bleed = 0 }) {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReducedMotion();
  const scrollRef = useRef(null);
  const layouts = useRef({});
  const viewport = useRef({ x: 0, width: 0 });
  const placed = useRef(false);
  const x = useSharedValue(0);
  const width = useSharedValue(0);

  const reveal = useCallback((layout) => {
    // Bring a partly hidden chip fully into view.
    const left = bleed + layout.x;
    const right = left + layout.width;
    const { x: offset, width: visible } = viewport.current;
    if (!visible) return;
    if (left < offset + EDGE) scrollRef.current?.scrollTo({ x: Math.max(0, left - EDGE), animated: !reduceMotion });
    else if (right > offset + visible - EDGE) scrollRef.current?.scrollTo({ x: right - visible + EDGE, animated: !reduceMotion });
  }, [bleed, reduceMotion]);

  const moveTo = useCallback((id, animate) => {
    const layout = layouts.current[id];
    if (!layout) return;
    if (!ANDROID) {
      const glide = animate && placed.current && !reduceMotion;
      x.set(glide ? withSpring(layout.x, CALM_SPRING) : layout.x);
      width.set(glide ? withSpring(layout.width, CALM_SPRING) : layout.width);
    }
    placed.current = true;
    reveal(layout);
  }, [reduceMotion, reveal, width, x]);

  useEffect(() => { moveTo(selected, true); }, [moveTo, selected]);

  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }], width: width.get() }));

  return (
    <ScrollView
      contentContainerStyle={{ paddingHorizontal: bleed }}
      horizontal
      keyboardShouldPersistTaps="handled"
      onLayout={({ nativeEvent }) => { viewport.current.width = nativeEvent.layout.width; }}
      onScroll={({ nativeEvent }) => { viewport.current.x = nativeEvent.contentOffset.x; }}
      ref={scrollRef}
      scrollEventThrottle={32}
      showsHorizontalScrollIndicator={false}
      style={bleed ? { marginHorizontal: -bleed } : null}
    >
      <View style={[styles.row, ANDROID ? styles.rowAndroid : styles.rowIos]}>
        {ANDROID ? null : <Animated.View pointerEvents="none" style={[styles.indicator, { backgroundColor: colors.primary }, indicator]} />}
        {categories.map((category) => {
          const active = category.id === selected;
          const count = counts[category.id] ?? 0;
          const select = () => {
            if (active) return;
            Haptics.selectionAsync().catch(() => {});
            onSelect(category.id);
          };
          const onLayout = ({ nativeEvent }) => {
            layouts.current[category.id] = nativeEvent.layout;
            if (active) moveTo(category.id, false);
          };
          const a11y = {
            accessibilityLabel: `${category.label} ${count} แห่ง`,
            accessibilityRole: 'button',
            accessibilityState: { selected: active },
          };
          if (ANDROID) {
            // 48dp touch row around a 36dp chip (taller than M3's 32dp so Thai marks never clip).
            return (
              <Pressable {...a11y} key={category.id} onLayout={onLayout} onPress={select} style={styles.androidTouch}>
                {({ pressed }) => (
                  // Pressed state layer: the chip's own fill, a step deeper.
                  <View style={[styles.androidChip, active
                    ? { backgroundColor: colors.primarySoft, borderColor: 'transparent', opacity: pressed ? 0.8 : 1 }
                    : { backgroundColor: pressed ? colors.surfaceContainerHigh : 'transparent', borderColor: colors.outlineVariant }]}>
                    <FeatureIcon color={active ? colors.accentText : category.color} name={active ? 'checkmark' : category.icon} size={16} />
                    <Text numberOfLines={1} style={[styles.label, { color: active ? colors.accentText : colors.ink }]}>{category.label}</Text>
                    <Text style={[styles.androidCount, { color: active ? colors.accentText : colors.inkMuted }]}>{count}</Text>
                  </View>
                )}
              </Pressable>
            );
          }
          return (
            <Pressable
              {...a11y}
              hitSlop={{ top: 4, bottom: 4 }}
              key={category.id}
              onLayout={onLayout}
              onPress={select}
              style={[styles.chip, { backgroundColor: active ? 'transparent' : (isDark ? colors.surfaceRaised : colors.chipIdle) }]}
            >
              <FeatureIcon color={active ? '#FFFFFF' : category.color} name={category.icon} size={14} />
              <Text numberOfLines={1} style={[styles.label, { color: active ? '#FFFFFF' : colors.ink }]}>{category.label}</Text>
              <Text style={[styles.countText, { color: active ? 'rgba(255,255,255,0.86)' : colors.inkMuted }]}>{count}</Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  rowIos: { gap: 8, paddingVertical: 4 },
  rowAndroid: { gap: 8 },
  indicator: { position: 'absolute', top: 4, bottom: 4, left: 0, borderRadius: radius.pill },
  chip: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: radius.pill,
    flexDirection: 'row',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
  },
  label: { fontSize: 14, fontWeight: '600' },
  countText: { fontSize: 13, fontWeight: '700' },
  androidTouch: { justifyContent: 'center', minHeight: 48 },
  androidChip: {
    alignItems: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 36,
    paddingLeft: 10,
    paddingRight: 14,
  },
  androidCount: { fontSize: 13, fontWeight: '500' },
});
