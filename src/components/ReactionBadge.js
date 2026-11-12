import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Text from './AppText';
import { radius, useTheme } from '../theme';

/**
 * ReactionBadge
 * Signature iOS reaction pill badge shown anchored to chat message bubbles.
 * Shows top reaction emojis and counter with a spring bounce on update.
 */
export default React.memo(function ReactionBadge({
  count = 0,
  colors: propColors,
  emojis = [],
  style,
}) {
  const theme = useTheme();
  const colors = propColors || theme.colors;
  const popAnim = useRef(new Animated.Value(1)).current;
  const isFirstMount = useRef(true);
  const emojiKey = Array.isArray(emojis) ? emojis.join(',') : '';

  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    Animated.sequence([
      Animated.timing(popAnim, { toValue: 1.25, duration: 110, useNativeDriver: true }),
      Animated.spring(popAnim, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }),
    ]).start();
  }, [count, emojiKey, popAnim]);

  if (!count) return null;
  const visibleEmojis = (emojis || []).slice(0, 3);
  const badgeWidth = Math.max(
    30,
    18 + (visibleEmojis.length * 13) + (count > 1 ? String(count).length * 6 : 0)
  );

  return (
    <Animated.View
      style={[
        styles.reactionBadge,
        {
          backgroundColor: colors.card,
          borderColor: colors.line,
          minWidth: badgeWidth,
          transform: [{ scale: popAnim }],
        },
        style,
      ]}
    >
      <View style={styles.reactionBadgeEmojiGroup}>
        {visibleEmojis.map((emoji, index) => (
          <View
            key={`${emoji}-${index}`}
            style={[styles.reactionEmojiPill, { backgroundColor: colors.surfaceRaised || 'rgba(0,0,0,0.06)' }]}
          >
            <Text style={styles.reactionBadgeEmoji}>{emoji}</Text>
          </View>
        ))}
      </View>
      {count > 1 ? (
        <View style={[styles.reactionBadgeCountPill, { backgroundColor: colors.surfaceRaised || 'rgba(0,0,0,0.06)' }]}>
          <Text style={[styles.reactionBadgeCount, { color: colors.inkMuted }]}>{count}</Text>
        </View>
      ) : null}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  reactionBadge: {
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    height: 24,
    justifyContent: 'center',
    paddingHorizontal: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2,
  },
  reactionBadgeEmojiGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 2,
  },
  reactionEmojiPill: {
    alignItems: 'center',
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    minWidth: 18,
    paddingHorizontal: 1,
  },
  reactionBadgeEmoji: {
    fontSize: 12,
    includeFontPadding: false,
    lineHeight: 15,
    textAlign: 'center',
  },
  reactionBadgeCount: {
    fontSize: 9,
    fontWeight: '700',
    includeFontPadding: false,
    minWidth: 8,
    textAlign: 'center',
  },
  reactionBadgeCountPill: {
    alignItems: 'center',
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    minWidth: 18,
    paddingHorizontal: 3,
  },
});
