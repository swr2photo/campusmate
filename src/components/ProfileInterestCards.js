import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Text from './AppText';
import FeatureIcon from './FeatureIcon';
import { filledInterestCards } from '../data/profileInterestCards';
import { radius, spacing, type, useTheme } from '../theme';

/** Read-only "Interests" cards on someone's profile; renders nothing when empty. */
export default function ProfileInterestCards({ cards, style }) {
  const { colors, isDark } = useTheme();
  const filled = useMemo(() => filledInterestCards(cards), [cards]);
  if (!filled.length) return null;

  return (
    <View style={[styles.section, style]}>
      <View style={styles.titleRow}>
        <FeatureIcon color={colors.accentText} name="sparkles" size={17} />
        <Text style={[styles.title, { color: colors.ink }]}>Interests</Text>
      </View>
      <View style={styles.grid}>
        {filled.map((card) => (
          <View
            accessible
            accessibilityLabel={`${card.title}: ${card.items.join(', ')}`}
            key={card.key}
            style={[styles.card, { backgroundColor: isDark ? colors.surfaceRaised : colors.primarySoft }]}
          >
            <View style={styles.cardTitleRow}>
              <View style={[styles.icon, { backgroundColor: `${card.color}26` }]}>
                <FeatureIcon color={card.color} name={card.icon} size={15} />
              </View>
              <Text numberOfLines={1} style={[styles.cardTitle, { color: colors.inkMuted }]}>{card.title}</Text>
            </View>
            <View style={styles.items}>
              {card.items.map((item) => (
                <View key={item} style={[styles.chip, { backgroundColor: colors.card }]}>
                  <Text style={[styles.chipText, { color: colors.ink }]}>{item}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm, marginTop: spacing.md },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  title: { fontSize: type.body, fontWeight: '900' },
  grid: { gap: spacing.sm },
  card: { borderRadius: 18, borderCurve: 'continuous', gap: spacing.sm, padding: 14 },
  cardTitleRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  icon: { alignItems: 'center', borderRadius: 14, height: 28, justifyContent: 'center', width: 28 },
  cardTitle: { flexShrink: 1, fontSize: type.caption, fontWeight: '800' },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
  chipText: { fontSize: type.caption, fontWeight: '700' },
});
