import { Pressable } from '../NativePressable';
import React, { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Text from '../AppText';
import FeatureIcon from '../FeatureIcon';
import Mascot from '../illustrations/Mascot';
import { motion, radius, useTheme } from '../../theme';
import { useIsFocused } from 'expo-router/react-navigation';
import { useIsTabPreview } from '../../context/TabPreviewContext';

// Common campus search recommendations to help students quickly discover spots
const SUGGESTED_QUERIES = ['คาเฟ่', 'สนามกีฬา', 'หอสมุด'];

/** Floating decorative element with gentle harmonic drift */
function FloatyBadge({ icon, color, bg, size = 32, delay = 0, style, animate = true }) {
  const reduceMotion = useReducedMotion();
  const y = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || !animate) { y.set(0); return undefined; }
    y.set(
      withDelay(
        delay,
        withRepeat(
          withSequence(
            withTiming(-7, { duration: 1200, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 1200, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
        ),
      ),
    );
    return () => cancelAnimation(y);
  }, [animate, delay, reduceMotion, y]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: y.get() }],
  }));

  return (
    <Animated.View
      style={[
        styles.floatyContainer,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
        },
        style,
        animatedStyle,
      ]}
    >
      <FeatureIcon name={icon} size={Math.round(size * 0.5)} color={color} />
    </Animated.View>
  );
}

/** Animated Mascot searching radar scene */
function MascotSearchScene({ searching = false, size = 150, animate = true }) {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReducedMotion();

  // Radar ping ripple animation
  const radarScale = useSharedValue(0.85);
  const radarOpacity = useSharedValue(0.4);

  useEffect(() => {
    if (reduceMotion || !animate) {
      radarScale.set(1);
      radarOpacity.set(0.2);
      return undefined;
    }
    radarScale.set(
      withRepeat(
        withSequence(
          withTiming(1.22, { duration: 2200, easing: Easing.out(Easing.cubic) }),
          withTiming(0.85, { duration: 1 }),
        ),
        -1,
      ),
    );
    radarOpacity.set(
      withRepeat(
        withSequence(
          withTiming(0, { duration: 2200, easing: Easing.out(Easing.cubic) }),
          withTiming(0.4, { duration: 1 }),
        ),
        -1,
      ),
    );
    return () => {
      cancelAnimation(radarScale);
      cancelAnimation(radarOpacity);
    };
  }, [animate, reduceMotion, radarOpacity, radarScale]);

  const radarStyle = useAnimatedStyle(() => ({
    transform: [{ scale: radarScale.get() }],
    opacity: radarOpacity.get(),
  }));

  const haloSize = size * 0.95;

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.sceneContainer, { width: size * 1.5, height: size * 1.15 }]}>
      {/* Animated radar sonar pulse ring */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.absCenter,
          styles.radarRing,
          {
            width: haloSize * 1.25,
            height: haloSize * 1.25,
            borderRadius: (haloSize * 1.25) / 2,
            borderColor: colors.primary,
          },
          radarStyle,
        ]}
      />

      {/* Soft circular background halo */}
      <View
        pointerEvents="none"
        style={[
          styles.absCenter,
          {
            width: haloSize,
            height: haloSize,
            borderRadius: haloSize / 2,
            backgroundColor: isDark ? 'rgba(35, 123, 231, 0.16)' : colors.primarySoft,
          },
        ]}
      />

      {/* Floating search badges */}
      <FloatyBadge
        animate={animate}
        icon={searching ? 'magnifyingglass' : 'square.grid.2x2.fill'}
        color={colors.primary}
        bg={isDark ? 'rgba(35, 123, 231, 0.28)' : '#FFFFFF'}
        size={36}
        delay={100}
        style={{ left: size * 0.08, top: size * 0.12 }}
      />
      <FloatyBadge
        animate={animate}
        icon="mappin.slash.circle.fill"
        color={colors.coral || '#FF6B6B'}
        bg={isDark ? 'rgba(255, 107, 107, 0.2)' : '#FFFFFF'}
        size={32}
        delay={450}
        style={{ right: size * 0.1, top: size * 0.08 }}
      />
      <FloatyBadge
        animate={animate}
        icon="sparkles"
        color="#F59E0B"
        bg={isDark ? 'rgba(245, 158, 11, 0.2)' : '#FFFFFF'}
        size={28}
        delay={800}
        style={{ right: size * 0.05, top: size * 0.55 }}
      />

      {/* Mascot looking around attentively for spots */}
      <Mascot
        animate={animate}
        size={size * 0.58}
        pose={searching ? 'scan' : 'think'}
        mood={searching ? 'calm' : 'sad'}
        accessory="none"
      />
    </View>
  );
}

/**
 * Redesigned Activities Empty State with lively Mascot animation,
 * helpful suggestion chips, and robust search-clearing actions.
 */
export default function ActivitiesEmptyState({
  searching = false,
  query = '',
  selectedCategory = 'all',
  onClearSearch,
  onShowAll,
  onSelectSuggestion,
  suggestions = SUGGESTED_QUERIES,
}) {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const preview = useIsTabPreview();
  const animate = focused && !preview && !reduceMotion;

  const titleText = searching
    ? (query.trim() ? `ไม่พบสถานที่ที่ตรงกับ "${query.trim()}"` : 'ไม่พบสถานที่ที่ตรงกับการค้นหา')
    : (selectedCategory === 'popular' ? 'ยังไม่มีข้อมูลสถานที่ยอดนิยม' : 'ยังไม่มีสถานที่ในหมวดนี้');

  const descriptionText = searching
    ? 'ลองชื่อสถานที่สั้น ๆ หรือเลือกคำค้นหาด้านล่าง แล้วมาหาจุดนัดพบด้วยกัน'
    : selectedCategory === 'popular' ? 'อันดับมาจากยอดนัดหมายและตี้ที่ยังไม่ถูกยกเลิกใน 30 วัน เมื่อมีการใช้งาน สถานที่จะเริ่มแสดงที่นี่' : 'ลองเลือกหมวดกิจกรรมอื่นเพื่อดูสถานที่เพิ่มเติม';

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(motion.duration.base)}
      style={[
        styles.card,
        {
          backgroundColor: isDark ? 'rgba(28, 30, 38, 0.72)' : colors.card,
          borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : colors.line,
        },
      ]}
    >
      {/* Animated Mascot Scene */}
      <MascotSearchScene searching={searching} size={140} animate={animate} />

      {/* Headings */}
      <View style={styles.textContainer}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          {titleText}
        </Text>
        <Text style={[styles.body, { color: colors.inkMuted }]}>
          {descriptionText}
        </Text>
      </View>

      {/* Quick search suggestions when searching yields no results */}
      {searching && onSelectSuggestion ? (
        <Animated.View
          entering={reduceMotion ? undefined : FadeInDown.delay(120).duration(280)}
          style={styles.suggestionSection}
        >
          <Text style={[styles.suggestionLabel, { color: colors.inkSoft }]}>
            ลองค้นหาด้วยคำเหล่านี้
          </Text>
          <View style={styles.chipsRow}>
            {suggestions.map((item) => (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityLabel={`ค้นหา ${item}`}
                onPress={() => onSelectSuggestion?.(item)}
                style={({ pressed }) => [
                  styles.suggestionChip,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : colors.surfaceRaised,
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : colors.line,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <FeatureIcon name="magnifyingglass" size={11} color={colors.primary} />
                <Text numberOfLines={1} style={[styles.suggestionChipText, { color: colors.ink }]}>{item}</Text>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      ) : null}

      {/* Action Buttons */}
      <View style={styles.actionsRow}>
        {searching && onClearSearch ? (
          <Pressable
            accessibilityLabel="ล้างคำค้นหา"
            accessibilityRole="button"
            onPress={onClearSearch}
            style={({ pressed }) => [
              styles.action,
              {
                backgroundColor: colors.primary,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <FeatureIcon color="#FFFFFF" name="arrow.counterclockwise" size={15} />
            <Text style={styles.actionPrimaryText}>ล้างคำค้นหา</Text>
          </Pressable>
        ) : null}

        {onShowAll ? (
          <Pressable
            accessibilityLabel="ดูสถานที่ทุกหมวด"
            accessibilityRole="button"
            onPress={onShowAll}
            style={({ pressed }) => [
              styles.actionSecondary,
              {
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : colors.surfaceRaised,
                borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : colors.line,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <FeatureIcon color={colors.ink} name="square.grid.2x2.fill" size={14} />
            <Text style={[styles.actionSecondaryText, { color: colors.ink }]}>
              {searching ? 'ดูทุกหมวด' : 'ดูสถานที่ทั้งหมด'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: radius.xxl,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 14,
    paddingHorizontal: 20,
    paddingVertical: 28,
    marginVertical: 8,
  },
  sceneContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  absCenter: {
    position: 'absolute',
  },
  radarRing: {
    borderWidth: 2,
    borderStyle: 'dashed',
  },
  floatyContainer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  textContainer: {
    alignItems: 'center',
    gap: 6,
    maxWidth: 340,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 24,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  suggestionSection: {
    alignItems: 'center',
    gap: 8,
    width: '100%',
    paddingTop: 4,
  },
  suggestionLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  chipsRow: {
    width: '100%',
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    justifyContent: 'center',
    maxWidth: 360,
  },
  suggestionChip: {
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: Platform.OS === 'android' ? 48 : 44,
    maxWidth: '100%',
  },
  suggestionChipText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
    marginTop: 6,
  },
  action: {
    alignItems: 'center',
    borderRadius: radius.pill,
    flexDirection: 'row',
    gap: 7,
    minHeight: Platform.OS === 'android' ? 48 : 44,
    maxWidth: '100%',
    paddingVertical: 8,
    paddingHorizontal: 20,
    shadowColor: '#237BE7',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  actionPrimaryText: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  actionSecondary: {
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 6,
    minHeight: Platform.OS === 'android' ? 48 : 44,
    maxWidth: '100%',
    paddingVertical: 8,
    paddingHorizontal: 18,
  },
  actionSecondaryText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '700',
  },
});
