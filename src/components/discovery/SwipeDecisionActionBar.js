import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { Pressable } from '../NativePressable';
import Text from '../AppText';
import FeatureIcon from '../FeatureIcon';

export const SWIPE_COMMIT_THRESHOLD = 100;
export const SWIPE_FOCUS_START = 8;
export const SWIPE_HIDE_END = 28;
const SWIPE_GLIDE_START = 20;
const SWIPE_CENTER_END = 80;

const BUTTON_SIZE = 48;
const BUTTON_RADIUS = BUTTON_SIZE / 2;
const BUTTON_GAP = 10;

export const SWIPE_ACCENT_COLORS = {
  like: '#FF3B5C',
  likeAura: 'rgba(255, 59, 92, 0.28)',
  likeAuraBorder: 'rgba(255, 59, 92, 0.55)',
  matched: '#10B981',
  matchedAura: 'rgba(16, 185, 129, 0.28)',
  matchedAuraBorder: 'rgba(16, 185, 129, 0.55)',
  skip: '#EF4444',
  skipAura: 'rgba(239, 68, 68, 0.28)',
  skipAuraBorder: 'rgba(239, 68, 68, 0.55)',
  superLike: '#2563EB',
  superLikeAura: 'rgba(37, 99, 235, 0.28)',
  superLikeAuraBorder: 'rgba(37, 99, 235, 0.55)',
};

/**
 * Pure worklet helper: picks the live horizontal swipe value while dragging,
 * falling back to the smooth post-commit focus value so the active button
 * finishes its color bloom instead of snapping back on release.
 */
function activeHorizontalSwipe(translateX, actionFocusX, superPulse) {
  'worklet';
  const s = superPulse ? superPulse.get() : 0;
  if (s > 0.05) return 0;
  const live = translateX ? translateX.get() : 0;
  if (Math.abs(live) > 0.5) return live;
  return actionFocusX ? actionFocusX.get() : 0;
}

export default function SwipeDecisionActionBar({
  translateX,
  actionFocusX,
  superPulse,
  colors,
  isDark = false,
  isMatched = false,
  processing = false,
  bottomInset = 18,
  maxWidth = null,
  onSkip,
  onMessage,
  onSuperLike,
  onLike,
}) {
  const reducedMotion = useReducedMotion();
  const barWidth = useSharedValue(328);

  const likeFillColor = isMatched ? SWIPE_ACCENT_COLORS.matched : SWIPE_ACCENT_COLORS.like;
  const likeAuraBg = isMatched ? SWIPE_ACCENT_COLORS.matchedAura : SWIPE_ACCENT_COLORS.likeAura;
  const likeAuraBorder = isMatched ? SWIPE_ACCENT_COLORS.matchedAuraBorder : SWIPE_ACCENT_COLORS.likeAuraBorder;
  const likeLabel = isMatched ? 'ไปห้องแชต' : 'ถูกใจ';
  const likeIconName = isMatched ? 'message.fill' : 'heart.fill';

  const restingCardBg = colors?.card || (isDark ? '#26221E' : '#FFFFFF');
  const restingBorder = colors?.line || (isDark ? 'rgba(255,255,255,0.16)' : '#E4E5E8');
  const restingInk = colors?.ink || (isDark ? '#F7F8FA' : '#25272B');
  const msgPillBg = isDark ? 'rgba(30, 41, 59, 0.88)' : 'rgba(241, 245, 249, 0.96)';
  const msgPillBorder = isDark ? 'rgba(255, 255, 255, 0.16)' : restingBorder;
  const msgPillText = isDark ? 'rgba(255, 255, 255, 0.88)' : (colors?.inkMuted || '#676C74');

  // --- 1. Skip (✕) — active on left swipe (x < 0), hidden on right swipe or Super Like ---
  const skipGroupStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    const s = superPulse ? superPulse.get() : 0;
    const hideOther = Math.max(
      interpolate(x, [SWIPE_FOCUS_START, SWIPE_HIDE_END], [0, 1], Extrapolation.CLAMP),
      interpolate(s, [0.05, 0.45], [0, 1], Extrapolation.CLAMP),
    );
    const glide = interpolate(-x, [SWIPE_GLIDE_START, SWIPE_CENTER_END], [0, 1], Extrapolation.CLAMP);
    const centerShift = Math.max(0, barWidth.get() / 2 - BUTTON_RADIUS);
    const tx = reducedMotion ? 0 : glide * centerShift;
    const ty = reducedMotion ? 0 : (glide * -10 + hideOther * 10);
    return {
      opacity: 1 - hideOther,
      zIndex: -x > SWIPE_FOCUS_START ? 20 : 1,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scale: reducedMotion ? 1 : interpolate(hideOther, [0, 1], [1, 0.84], Extrapolation.CLAMP) },
      ],
    };
  });

  const skipButtonScaleStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    const focus = interpolate(-x, [SWIPE_FOCUS_START, SWIPE_CENTER_END], [0, 1], Extrapolation.CLAMP);
    const commitPop = interpolate(-x, [90, 126], [0, 1], Extrapolation.CLAMP);
    return {
      transform: [{ scale: reducedMotion ? 1 : 1 + focus * 0.24 + commitPop * 0.12 }],
    };
  });

  const skipActiveFillStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    return {
      opacity: interpolate(-x, [SWIPE_FOCUS_START, SWIPE_HIDE_END], [0, 1], Extrapolation.CLAMP),
    };
  });

  const skipIdleIconStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    return {
      opacity: interpolate(-x, [SWIPE_FOCUS_START, 22], [1, 0], Extrapolation.CLAMP),
    };
  });

  const skipActiveIconStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    return {
      opacity: interpolate(-x, [12, SWIPE_HIDE_END], [0, 1], Extrapolation.CLAMP),
    };
  });

  const skipAuraStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    const progress = interpolate(-x, [26, 104], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: progress * 0.9,
      transform: [{ scale: reducedMotion ? 1.12 : interpolate(progress, [0, 1], [1, 1.6], Extrapolation.CLAMP) }],
    };
  });

  const skipLabelStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    const show = interpolate(-x, [24, 52], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: show,
      transform: [
        { translateY: reducedMotion ? 0 : interpolate(show, [0, 1], [8, 0], Extrapolation.CLAMP) },
        { scale: reducedMotion ? 1 : interpolate(show, [0, 1], [0.9, 1], Extrapolation.CLAMP) },
      ],
    };
  });

  // --- 2. Message Pill — fades out on ANY horizontal swipe or Super Like ---
  const messagePillStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    const s = superPulse ? superPulse.get() : 0;
    const hide = Math.max(
      interpolate(Math.abs(x), [SWIPE_FOCUS_START, SWIPE_HIDE_END], [0, 1], Extrapolation.CLAMP),
      interpolate(s, [0.05, 0.45], [0, 1], Extrapolation.CLAMP),
    );
    return {
      opacity: 1 - hide,
      transform: [
        { translateY: reducedMotion ? 0 : hide * 10 },
        { scale: reducedMotion ? 1 : interpolate(hide, [0, 1], [1, 0.86], Extrapolation.CLAMP) },
      ],
    };
  });

  // --- 3. Super Like (★) — fades out on horizontal swipe, focuses on Super Like tap ---
  const superGroupStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    const s = superPulse ? superPulse.get() : 0;
    const hideHorizontal = interpolate(Math.abs(x), [SWIPE_FOCUS_START, SWIPE_HIDE_END], [0, 1], Extrapolation.CLAMP);
    const centerShift = Math.max(0, barWidth.get() / 2 - (BUTTON_SIZE + BUTTON_GAP + BUTTON_RADIUS));
    const tx = reducedMotion || s <= 0 ? 0 : -s * centerShift;
    const ty = reducedMotion ? 0 : (s * -10 + hideHorizontal * 10);
    return {
      opacity: 1 - hideHorizontal,
      zIndex: s > 0.05 ? 20 : 1,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scale: reducedMotion ? 1 : interpolate(hideHorizontal, [0, 1], [1, 0.82], Extrapolation.CLAMP) },
      ],
    };
  });

  const superButtonScaleStyle = useAnimatedStyle(() => {
    const s = superPulse ? superPulse.get() : 0;
    return {
      transform: [{ scale: reducedMotion ? 1 : 1 + s * 0.3 }],
    };
  });

  const superActiveFillStyle = useAnimatedStyle(() => {
    const s = superPulse ? superPulse.get() : 0;
    return { opacity: interpolate(s, [0.05, 0.5], [0, 1], Extrapolation.CLAMP) };
  });

  const superIdleIconStyle = useAnimatedStyle(() => {
    const s = superPulse ? superPulse.get() : 0;
    return { opacity: interpolate(s, [0.05, 0.45], [1, 0], Extrapolation.CLAMP) };
  });

  const superActiveIconStyle = useAnimatedStyle(() => {
    const s = superPulse ? superPulse.get() : 0;
    return { opacity: interpolate(s, [0.1, 0.5], [0, 1], Extrapolation.CLAMP) };
  });

  const superAuraStyle = useAnimatedStyle(() => {
    const s = superPulse ? superPulse.get() : 0;
    return {
      opacity: s * 0.9,
      transform: [{ scale: reducedMotion ? 1.12 : interpolate(s, [0, 1], [1, 1.62], Extrapolation.CLAMP) }],
    };
  });

  const superLabelStyle = useAnimatedStyle(() => {
    const s = superPulse ? superPulse.get() : 0;
    const show = interpolate(s, [0.15, 0.7], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: show,
      transform: [
        { translateY: reducedMotion ? 0 : interpolate(show, [0, 1], [8, 0], Extrapolation.CLAMP) },
        { scale: reducedMotion ? 1 : interpolate(show, [0, 1], [0.9, 1], Extrapolation.CLAMP) },
      ],
    };
  });

  // --- 4. Like (♥) — active on right swipe (x > 0), hidden on left swipe or Super Like ---
  const likeGroupStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    const s = superPulse ? superPulse.get() : 0;
    const hideOther = Math.max(
      interpolate(-x, [SWIPE_FOCUS_START, SWIPE_HIDE_END], [0, 1], Extrapolation.CLAMP),
      interpolate(s, [0.05, 0.45], [0, 1], Extrapolation.CLAMP),
    );
    const glide = interpolate(x, [SWIPE_GLIDE_START, SWIPE_CENTER_END], [0, 1], Extrapolation.CLAMP);
    const centerShift = Math.max(0, barWidth.get() / 2 - BUTTON_RADIUS);
    const tx = reducedMotion || glide <= 0 ? 0 : -glide * centerShift;
    const ty = reducedMotion ? 0 : (glide * -10 + hideOther * 10);
    return {
      opacity: 1 - hideOther,
      zIndex: x > SWIPE_FOCUS_START ? 20 : 1,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { scale: reducedMotion ? 1 : interpolate(hideOther, [0, 1], [1, 0.84], Extrapolation.CLAMP) },
      ],
    };
  });

  const likeButtonScaleStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    const focus = interpolate(x, [SWIPE_FOCUS_START, SWIPE_CENTER_END], [0, 1], Extrapolation.CLAMP);
    const commitPop = interpolate(x, [90, 126], [0, 1], Extrapolation.CLAMP);
    return {
      transform: [{ scale: reducedMotion ? 1 : 1 + focus * 0.24 + commitPop * 0.12 }],
    };
  });

  const likeActiveFillStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    return {
      opacity: interpolate(x, [SWIPE_FOCUS_START, SWIPE_HIDE_END], [0, 1], Extrapolation.CLAMP),
    };
  });

  const likeIdleIconStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    return {
      opacity: interpolate(x, [SWIPE_FOCUS_START, 22], [1, 0], Extrapolation.CLAMP),
    };
  });

  const likeActiveIconStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    return {
      opacity: interpolate(x, [12, SWIPE_HIDE_END], [0, 1], Extrapolation.CLAMP),
    };
  });

  const likeAuraStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    const progress = interpolate(x, [26, 104], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: progress * 0.9,
      transform: [{ scale: reducedMotion ? 1.12 : interpolate(progress, [0, 1], [1, 1.6], Extrapolation.CLAMP) }],
    };
  });

  const likeLabelStyle = useAnimatedStyle(() => {
    const x = activeHorizontalSwipe(translateX, actionFocusX, superPulse);
    const show = interpolate(x, [24, 52], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: show,
      transform: [
        { translateY: reducedMotion ? 0 : interpolate(show, [0, 1], [8, 0], Extrapolation.CLAMP) },
        { scale: reducedMotion ? 1 : interpolate(show, [0, 1], [0.9, 1], Extrapolation.CLAMP) },
      ],
    };
  });

  return (
    <View
      onLayout={(event) => {
        const nextWidth = Math.round(event?.nativeEvent?.layout?.width || 0);
        if (nextWidth > 0) barWidth.set(nextWidth);
      }}
      pointerEvents="box-none"
      style={[
        styles.bar,
        { bottom: bottomInset },
        maxWidth ? { maxWidth, alignSelf: 'center', left: 'auto', right: 'auto', width: '92%' } : null,
      ]}
    >
      {/* 1. ปุ่มข้าม (✕) */}
      <Animated.View needsOffscreenAlphaCompositing style={[styles.actionGroup, skipGroupStyle]}>
        <Animated.View needsOffscreenAlphaCompositing pointerEvents="none" style={[styles.focusLabelWrap, skipLabelStyle]}>
          <View style={[styles.focusLabelPill, { backgroundColor: SWIPE_ACCENT_COLORS.skip }]}>
            <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.focusLabelText}>ข้าม</Text>
          </View>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.auraRing,
            { backgroundColor: SWIPE_ACCENT_COLORS.skipAura, borderColor: SWIPE_ACCENT_COLORS.skipAuraBorder },
            skipAuraStyle,
          ]}
        />
        <Animated.View style={skipButtonScaleStyle}>
          <Pressable
            accessibilityLabel="ข้าม"
            accessibilityRole="button"
            disabled={processing}
            onPress={onSkip}
            style={({ pressed }) => [
              styles.circleButton,
              { backgroundColor: restingCardBg },
              pressed && styles.pressed,
              processing && styles.disabled,
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.activeFill, { backgroundColor: SWIPE_ACCENT_COLORS.skip }, skipActiveFillStyle]}
            />
            <Animated.View pointerEvents="none" style={[styles.iconSlot, skipIdleIconStyle]}>
              <FeatureIcon color={restingInk} name="xmark" size={24} />
            </Animated.View>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.iconSlot, skipActiveIconStyle]}>
              <FeatureIcon color="#FFFFFF" name="xmark" size={24} />
            </Animated.View>
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.idleRing, { borderColor: restingBorder }, skipIdleIconStyle]}
            />
          </Pressable>
        </Animated.View>
      </Animated.View>

      {/* 2. แถบส่งข้อความ (ส่งข้อความ...) */}
      <Animated.View needsOffscreenAlphaCompositing style={[styles.msgPillWrap, messagePillStyle]}>
        <Pressable
          accessibilityLabel={isMatched ? 'ไปห้องแชต' : 'ส่งข้อความ'}
          accessibilityRole="button"
          disabled={processing}
          onPress={onMessage}
          style={({ pressed }) => [
            styles.msgPill,
            { backgroundColor: msgPillBg, borderColor: msgPillBorder },
            pressed && styles.pressed,
            processing && styles.disabled,
          ]}
        >
          <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.msgText, { color: msgPillText }]}>
            {isMatched ? 'ไปที่ห้องแชต...' : 'ส่งข้อความ...'}
          </Text>
        </Pressable>
      </Animated.View>

      {/* 3. ปุ่ม Super Like (★) */}
      <Animated.View needsOffscreenAlphaCompositing style={[styles.actionGroup, superGroupStyle]}>
        <Animated.View needsOffscreenAlphaCompositing pointerEvents="none" style={[styles.focusLabelWrap, superLabelStyle]}>
          <View style={[styles.focusLabelPill, { backgroundColor: SWIPE_ACCENT_COLORS.superLike }]}>
            <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.focusLabelText}>Super Like</Text>
          </View>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.auraRing,
            { backgroundColor: SWIPE_ACCENT_COLORS.superLikeAura, borderColor: SWIPE_ACCENT_COLORS.superLikeAuraBorder },
            superAuraStyle,
          ]}
        />
        <Animated.View style={superButtonScaleStyle}>
          <Pressable
            accessibilityLabel="ส่ง Super Like"
            accessibilityRole="button"
            disabled={processing}
            onPress={onSuperLike}
            style={({ pressed }) => [
              styles.circleButton,
              { backgroundColor: restingCardBg },
              pressed && styles.pressed,
              processing && styles.disabled,
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.activeFill, { backgroundColor: SWIPE_ACCENT_COLORS.superLike }, superActiveFillStyle]}
            />
            <Animated.View pointerEvents="none" style={[styles.iconSlot, superIdleIconStyle]}>
              <FeatureIcon color={restingInk} name="star.fill" size={22} />
            </Animated.View>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.iconSlot, superActiveIconStyle]}>
              <FeatureIcon color="#FFFFFF" name="star.fill" size={22} />
            </Animated.View>
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.idleRing, { borderColor: restingBorder }, superIdleIconStyle]}
            />
          </Pressable>
        </Animated.View>
      </Animated.View>

      {/* 4. ปุ่มถูกใจ (♥) */}
      <Animated.View needsOffscreenAlphaCompositing style={[styles.actionGroup, likeGroupStyle]}>
        <Animated.View needsOffscreenAlphaCompositing pointerEvents="none" style={[styles.focusLabelWrap, likeLabelStyle]}>
          <View style={[styles.focusLabelPill, { backgroundColor: likeFillColor }]}>
            <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={styles.focusLabelText}>{likeLabel}</Text>
          </View>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.auraRing,
            { backgroundColor: likeAuraBg, borderColor: likeAuraBorder },
            likeAuraStyle,
          ]}
        />
        <Animated.View style={likeButtonScaleStyle}>
          <Pressable
            accessibilityLabel={isMatched ? 'ไปห้องแชต' : 'ถูกใจ'}
            accessibilityRole="button"
            disabled={processing}
            onPress={onLike}
            style={({ pressed }) => [
              styles.circleButton,
              { backgroundColor: restingCardBg },
              pressed && styles.pressed,
              processing && styles.disabled,
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.activeFill, { backgroundColor: likeFillColor }, likeActiveFillStyle]}
            />
            <Animated.View pointerEvents="none" style={[styles.iconSlot, likeIdleIconStyle]}>
              <FeatureIcon color={restingInk} name={likeIconName} size={24} />
            </Animated.View>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.iconSlot, likeActiveIconStyle]}>
              <FeatureIcon color="#FFFFFF" name={likeIconName} size={24} />
            </Animated.View>
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.idleRing, { borderColor: restingBorder }, likeIdleIconStyle]}
            />
          </Pressable>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: BUTTON_GAP,
    justifyContent: 'center',
    left: 16,
    position: 'absolute',
    right: 16,
    zIndex: 30,
  },
  actionGroup: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  auraRing: {
    borderRadius: BUTTON_RADIUS,
    borderWidth: 1.5,
    height: BUTTON_SIZE,
    position: 'absolute',
    width: BUTTON_SIZE,
  },
  circleButton: {
    alignItems: 'center',
    borderRadius: BUTTON_RADIUS,
    height: BUTTON_SIZE,
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 5,
    width: BUTTON_SIZE,
  },
  idleRing: {
    borderRadius: BUTTON_RADIUS,
    borderWidth: 1,
  },
  activeFill: {
    borderRadius: BUTTON_RADIUS,
  },
  iconSlot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusLabelWrap: {
    alignItems: 'center',
    bottom: 70,
    left: -48,
    position: 'absolute',
    right: -48,
  },
  focusLabelPill: {
    alignItems: 'center',
    borderRadius: 999,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 5,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
  },
  focusLabelText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  msgPillWrap: {
    flex: 1,
  },
  msgPill: {
    alignItems: 'center',
    borderRadius: BUTTON_RADIUS,
    borderWidth: 1,
    flexDirection: 'row',
    height: BUTTON_SIZE,
    justifyContent: 'center',
    paddingHorizontal: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    width: '100%',
  },
  msgText: {
    fontSize: 13,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.96 }],
  },
  disabled: {
    opacity: 0.45,
  },
});
