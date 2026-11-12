import React from 'react';
import { StyleSheet, View } from 'react-native';
import Text from '../AppText';
import { useTheme } from '../../theme';

/**
 * Heading for the results view while a search query is typed. The count is a
 * polite live region, so TalkBack reads the new total as the list narrows.
 */
export default function PlaceSearchSummary({ count, query, categoryLabel }) {
  const { colors } = useTheme();
  const scope = categoryLabel ? ` ใน${categoryLabel}` : '';
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: colors.ink }]}>ผลการค้นหา</Text>
      <Text accessibilityLiveRegion="polite" numberOfLines={2} style={[styles.count, { color: colors.inkMuted }]}>
        {/* At zero the empty state below names the query; this line only keeps the live total. */}
        {count ? `พบ ${count.toLocaleString('th-TH')} แห่ง${scope} สำหรับ “${query.trim()}”` : `0 แห่ง${scope}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 2 },
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  count: { fontSize: 14, lineHeight: 20 },
});
