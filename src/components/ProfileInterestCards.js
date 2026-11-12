import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Text from './AppText';
import FeatureIcon from './FeatureIcon';
import { filledInterestCards } from '../data/profileInterestCards';
import { radius, spacing, type, useTheme } from '../theme';

/** Read-only "Interests" cards on someone's profile; renders nothing when empty. */
export default function ProfileInterestCards({ cards, style, hideTitle = false, themePalette }) {
  const { colors, isDark } = useTheme();
  const filled = useMemo(() => filledInterestCards(cards), [cards]);
  if (!filled.length) return null;

  const cardBg = themePalette?.cardBg || (isDark ? colors.surfaceRaised : colors.primarySoft);
  const cardBorder = themePalette?.cardBorder || colors.line;
  const chipBg = isDark ? (themePalette?.chipBg || 'rgba(255,255,255,0.08)') : colors.card;
  const chipTextColor = themePalette?.chipText || colors.ink;
  const titleColor = themePalette?.titleText || colors.ink;

  return (
    <View style={[styles.section, style]}>
      {!hideTitle ? (
        <View style={styles.titleRow}>
          <FeatureIcon color={themePalette?.accent || colors.accentText} name="sparkles" size={17} />
          <Text style={[styles.title, { color: titleColor }]}>Interests</Text>
        </View>
      ) : null}
      <View style={styles.grid}>
        {filled.map((card) => (
          <View
            accessible
            accessibilityLabel={`${card.title}: ${card.items.join(', ')}`}
            key={card.key}
            style={[
              styles.card,
              {
                backgroundColor: cardBg,
                borderColor: cardBorder,
              },
            ]}
          >
            <View style={styles.cardTitleRow}>
              <View style={[styles.icon, { backgroundColor: themePalette?.iconBackdrop || (isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.06)") }]}>
                <FeatureIcon color={themePalette?.accent || colors.ink} name={card.icon} size={15} />
              </View>
              <Text numberOfLines={1} style={[styles.cardTitle, { color: themePalette?.mutedText || colors.inkMuted }]}>{card.title}</Text>
            </View>
            <View style={styles.items}>
              {card.items.map((item) => (
                <View key={item} style={[styles.chip, { backgroundColor: chipBg }]}>
                  <Text style={[styles.chipText, { color: chipTextColor }]}>{item}</Text>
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
  card: { borderCurve: 'continuous', borderRadius: 18, borderWidth: 1, gap: spacing.sm, padding: 14 },
  cardTitleRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  icon: { alignItems: 'center', borderRadius: 14, height: 28, justifyContent: 'center', width: 28 },
  cardTitle: { flexShrink: 1, fontSize: type.caption, fontWeight: '800' },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
  chipText: { fontSize: type.caption, fontWeight: '700' },
});
