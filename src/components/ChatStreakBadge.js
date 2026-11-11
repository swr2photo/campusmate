import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from './NativePressable';
import Text from './AppText';
import FlameGlyph from './streak/FlameGlyph';
import { getStreakState, STREAK_PALETTES, STREAK_TIERS } from '../utils/chatStreak';

const WARNING = '#EF4444';

/**
 * Streak badge: drawn flame + day count. Hidden until the first day is done
 * and again once the fire has gone out (even before the server notices).
 * @param {object} streak conversation.streak
 * @param {boolean} compact list-row size
 * @param {boolean} animated flicker the flame (keep off in long lists)
 * @param {function} onPress optional, e.g. open the pet sheet
 */
export default function ChatStreakBadge({
  streak,
  compact = false,
  animated = false,
  showExpiringWarning = true,
  onPress,
  style,
}) {
  const state = getStreakState(streak);
  if (state.phase !== 'alive') return null;

  const { count, tier } = state;
  const palette = STREAK_PALETTES[tier] || STREAK_PALETTES.orange;
  const expiring = showExpiringWarning && state.expiring;
  const legendary = tier === STREAK_TIERS.CYAN_GOLD;
  const label = `ไฟต่อเนื่อง ${count} วัน${expiring ? ' ใกล้มอด ต้องคุยกันก่อนเที่ยงคืน' : ''}`;

  const content = (
    <View
      accessibilityLabel={onPress ? undefined : label}
      accessible={!onPress}
      style={[
        styles.badge,
        compact && styles.compact,
        {
          backgroundColor: expiring ? 'rgba(239, 68, 68, 0.13)' : palette.bgColor,
          borderColor: expiring ? WARNING : palette.borderColor,
        },
        legendary && styles.legendary,
        style,
      ]}
    >
      {expiring ? <Text style={[styles.hourglass, compact && styles.compactHourglass]}>⏳</Text> : null}
      <FlameGlyph animated={animated} size={compact ? 11 : 13} tier={tier} />
      <Text style={[styles.count, compact && styles.compactCount, { color: expiring ? WARNING : palette.color }, legendary && styles.legendaryCount]}>
        {count}
      </Text>
      {legendary ? <View style={[styles.goldDot, { backgroundColor: palette.accentColor }]} /> : null}
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable accessibilityHint="เปิดบ้านน้องไฟ" accessibilityLabel={label} accessibilityRole="button" hitSlop={8} onPress={onPress}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingLeft: 5,
    paddingRight: 7,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    alignSelf: 'center',
    flexShrink: 0,
  },
  compact: { paddingLeft: 4, paddingRight: 6, paddingVertical: 1, borderRadius: 9, gap: 2 },
  legendary: {
    borderWidth: 1.5,
    shadowColor: '#00D4F0',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 6,
    elevation: 3,
  },
  count: { fontSize: 12, fontWeight: '800', letterSpacing: 0.2, includeFontPadding: false },
  compactCount: { fontSize: 11, fontWeight: '800' },
  legendaryCount: { fontWeight: '900' },
  hourglass: { fontSize: 10, lineHeight: 12, marginRight: -1 },
  compactHourglass: { fontSize: 9, lineHeight: 11 },
  goldDot: { width: 4, height: 4, borderRadius: 2, marginLeft: 1 },
});
