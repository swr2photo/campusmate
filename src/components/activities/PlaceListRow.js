import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Pressable } from '../NativePressable';
import Text from '../AppText';
import FeatureIcon from '../FeatureIcon';
import PlacePhoto from '../PlacePhoto';
import { categoryMeta } from './categories';
import { getSpotCampusLabel } from '../../utils/placeDetails';
import { highlightSegments, spotUsageCount } from '../../utils/spotSearch.mjs';
import { useTheme } from '../../theme';

const IOS = Platform.OS === 'ios';
const THUMB = 56;
const PAD_X = 16;
const GAP = 12;
// iOS: one inset grouped section, so only its outer corners round.
// Android: Material 3 Expressive segmented list, large ends and tight joins.
const OUTER_RADIUS = IOS ? 22 : 24;
const INNER_RADIUS = IOS ? 0 : 6;
// Separator starts under the text, as in iOS grouped lists.
const SEPARATOR_INSET = PAD_X + THUMB + GAP;
// Mint is too light for small text on its own soft background.
const SELECTED_TEXT = '#0B7A55';

/** Space between rows: iOS rows touch (a hairline separates them), Android segments float 2dp apart. */
export const PLACE_ROW_GAP = IOS ? 0 : 2;

/** `index` and `count` of a row in its group -> where it sits. */
export function rowPosition(index, count) {
  if (count <= 1) return 'single';
  if (index === 0) return 'first';
  return index === count - 1 ? 'last' : 'middle';
}

function cornerStyle(position) {
  const top = position === 'first' || position === 'single' ? OUTER_RADIUS : INNER_RADIUS;
  const bottom = position === 'last' || position === 'single' ? OUTER_RADIUS : INNER_RADIUS;
  return { borderTopLeftRadius: top, borderTopRightRadius: top, borderBottomLeftRadius: bottom, borderBottomRightRadius: bottom };
}

/**
 * One place in a list: photo, name (matches from `query` emphasised), category
 * and distance. `position` shapes the row's corners within its group.
 */
export default React.memo(function PlaceListRow({ spot, onPress, selected = false, showUsage = false, query = '', position = 'single' }) {
  const { colors, isDark } = useTheme();
  const meta = categoryMeta(spot.category);
  const campusLabel = getSpotCampusLabel(spot);
  const usage = showUsage ? spotUsageCount(spot) : 0;
  const lead = selected ? 'จุดนัดหมายของคุณ' : showUsage ? `${usage.toLocaleString('th-TH')} นัดหมาย/ตี้ · 30 วัน` : (spot.categoryLabel || meta.label || 'สถานที่');
  const segments = highlightSegments(spot.name, query);
  const separated = IOS && (position === 'first' || position === 'middle');
  return (
    <Pressable
      accessibilityHint="เปิดข้อมูลสถานที่ นัดหมาย ปักหมุด และแผนที่"
      accessibilityLabel={`ดูรายละเอียด ${spot.name}${campusLabel ? ` ${campusLabel}` : ''}${showUsage ? ` ${usage} นัดหมายและตี้ใน 30 วัน` : ''}${spot.distance ? ` ห่าง ${spot.distance}` : ''}${selected ? ' จุดนัดหมายของคุณ' : ''}`}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      android_ripple={{ color: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)' }}
      onPress={() => onPress?.(spot)}
      style={({ pressed }) => [
        styles.row,
        cornerStyle(position),
        { backgroundColor: IOS && pressed ? colors.surfaceRaised : colors.card },
      ]}
    >
      <View style={[styles.thumb, { backgroundColor: colors.surfaceRaised }]}>
        <PlacePhoto showCredit={false} spot={spot} style={StyleSheet.absoluteFill} />
      </View>
      <View style={styles.copy}>
        <Text numberOfLines={2} style={[styles.name, { color: colors.ink }]}>
          {segments.map((part, i) => (part.match
            ? <Text key={i} style={[styles.match, { color: colors.accentText }]}>{part.text}</Text>
            : part.text))}
        </Text>
        <View style={styles.metaRow}>
          <FeatureIcon color={selected ? colors.mint : meta.color} name={selected ? 'checkmark.circle.fill' : (showUsage ? 'flame.fill' : meta.icon)} size={12} />
          <Text numberOfLines={1} style={[styles.meta, { color: selected ? (isDark ? colors.mint : SELECTED_TEXT) : colors.inkMuted }]}>
            {selected ? lead : `${campusLabel ? `${campusLabel} · ` : ''}${lead}`}{spot.distance ? ` · ${spot.distance}` : ''}
          </Text>
        </View>
      </View>
      {IOS ? <FeatureIcon color={colors.inkMuted} name="chevron.right" size={13} /> : null}
      {separated ? <View pointerEvents="none" style={[styles.separator, { backgroundColor: colors.line }]} /> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    borderCurve: 'continuous',
    flexDirection: 'row',
    gap: GAP,
    minHeight: IOS ? 72 : 76,
    overflow: 'hidden',
    paddingHorizontal: PAD_X,
    paddingVertical: 10,
    width: '100%',
  },
  thumb: { borderCurve: 'continuous', borderRadius: 12, height: THUMB, overflow: 'hidden', width: THUMB },
  copy: { flex: 1, gap: 3, minWidth: 0 },
  name: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
  match: { fontWeight: '800' },
  metaRow: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  meta: { flexShrink: 1, fontSize: 13, lineHeight: 18 },
  separator: { bottom: 0, height: StyleSheet.hairlineWidth, left: SEPARATOR_INSET, position: 'absolute', right: 0 },
});
