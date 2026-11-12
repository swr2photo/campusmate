import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Text, { AppTextInput as TextInput } from './AppText';
import FeatureIcon from './FeatureIcon';
import TrackPreviewButton from './TrackPreviewButton';
import { INTEREST_CARD_MAX_ITEMS, interestItemLabel } from '../data/profileInterestCards';
import { INTEREST_SEARCH_CATEGORIES, searchInterestCards } from '../services/interestSearchService';
import { radius, spacing, type, useTheme } from '../theme';
import { SkeletonBox } from './LikesSkeleton';

const SEARCH_DEBOUNCE_MS = 350;

const CATEGORY_LABELS = {
  music: 'เพลง',
  artist: 'ศิลปิน',
  anime: 'อนิเมะ',
  movie: 'หนัง/ซีรีส์',
  game: 'เกม',
  sports: 'ทีมกีฬา',
};

function sameItem(a, b) {
  return Boolean(a && b) && a.id === b.id;
}

/**
 * Media picker for one interest card: category tabs, a debounced search and
 * image cards. Selection is local until the caller saves it through `onSave`.
 */
export default function InterestSearchPicker({ cardTitle, categories = INTEREST_SEARCH_CATEGORIES, initialItems = [], onSave, onSelectedChange, hideBottomSave = false, saving = false }) {
  const { colors } = useTheme();
  const [category, setCategory] = useState(categories[0]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState(() => initialItems.filter((item) => typeof item === 'object'));
  const requestRef = useRef(0);

  useEffect(() => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoading(true);
    setFailed(false);
    const timer = setTimeout(() => {
      searchInterestCards({ category, q: query })
        .then((items) => {
          if (requestId === requestRef.current) setResults(items);
        })
        .catch(() => {
          if (requestId === requestRef.current) {
            setResults([]);
            setFailed(true);
          }
        })
        .finally(() => {
          if (requestId === requestRef.current) setLoading(false);
        });
    }, query.trim() ? SEARCH_DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
  }, [category, query]);

  const full = selected.length >= INTEREST_CARD_MAX_ITEMS;
  const toggle = (item) => {
    setSelected((current) => {
      let next;
      if (current.some((entry) => sameItem(entry, item))) {
        next = current.filter((entry) => !sameItem(entry, item));
      } else if (current.length >= INTEREST_CARD_MAX_ITEMS) {
        next = current;
      } else {
        next = [...current, item];
      }
      onSelectedChange?.(next);
      return next;
    });
  };

  const selectedLabels = useMemo(() => selected.map(interestItemLabel), [selected]);

  return (
    <View style={styles.wrap}>
      {selected.length > 0 ? (
        <View style={styles.selectedSection}>
          <Text style={[styles.selectedTitle, { color: colors.inkMuted }]}>ที่เลือกไว้ · แตะเพื่อยกเลือก</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.selectedRow}>
            {selected.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="checkbox"
                accessibilityLabel={`ยกเลือก ${interestItemLabel(item)}`}
                accessibilityState={{ checked: true }}
                onPress={() => toggle(item)}
                style={[styles.selectedCard, { backgroundColor: colors.card, borderColor: colors.primary }]}
              >
                {item.imageUrl ? (
                  <Image cachePolicy="memory-disk" contentFit="cover" source={{ uri: item.imageUrl }} style={styles.selectedArt} transition={0} />
                ) : (
                  <View style={[styles.selectedArt, { backgroundColor: colors.primarySoft }]}>
                    <FeatureIcon color={colors.accentText} name="sparkles" size={14} />
                  </View>
                )}
                <Text numberOfLines={1} style={[styles.selectedLabel, { color: colors.ink }]}>{interestItemLabel(item)}</Text>
                <FeatureIcon color={colors.inkMuted} name="xmark.circle.fill" size={16} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
      {categories.length > 1 ? (

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {categories.map((key) => {
          const active = key === category;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setCategory(key)}
              style={[styles.tab, { backgroundColor: active ? colors.primary : colors.card, borderColor: colors.line }]}
            >
              <Text style={[styles.tabText, { color: active ? colors.onPrimary : colors.ink }]}>{CATEGORY_LABELS[key]}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      ) : null}
      <TextInput
        onChangeText={setQuery}
        placeholder={`ค้นหา${CATEGORY_LABELS[category]}`}
        placeholderTextColor={colors.inkSoft}
        returnKeyType="search"
        style={[styles.search, { backgroundColor: colors.card, borderColor: colors.line, color: colors.ink }]}
        value={query}
      />
      <Text style={[styles.footnote, { color: colors.inkMuted }]}>
        {cardTitle}: เลือกแล้ว {selected.length}/{INTEREST_CARD_MAX_ITEMS}
      </Text>
      {loading ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel="กำลังค้นหา" style={styles.grid}>
          {[0, 1, 2, 3].map((index) => (
            <View key={index} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
              <View style={styles.skeletonArt}><SkeletonBox width="100%" height="100%" borderRadius={12} /></View>
              <SkeletonBox width="80%" height={12} borderRadius={4} />
              <SkeletonBox width="50%" height={10} borderRadius={4} />
            </View>
          ))}
        </View>
      ) : failed ? (
        <Text style={[styles.footnote, { color: colors.amber }]}>ค้นหาไม่สำเร็จ ลองอีกครั้งในอีกสักครู่</Text>
      ) : results.length === 0 ? (
        <Text style={[styles.footnote, { color: colors.inkMuted }]}>ไม่พบรายการ ลองคำค้นอื่น</Text>
      ) : (
        <View style={styles.grid}>
          {results.map((item) => {
            const on = selected.some((entry) => sameItem(entry, item));
            const disabled = !on && full;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="checkbox"
                accessibilityLabel={item.title}
                accessibilityState={{ checked: on, disabled }}
                disabled={disabled}
                onPress={() => toggle(item)}
                style={[styles.card, { backgroundColor: colors.card, borderColor: on ? colors.primary : colors.line, opacity: disabled ? 0.45 : 1 }]}
              >
                {item.imageUrl ? (
                  <Image cachePolicy="memory-disk" contentFit="cover" source={{ uri: item.imageUrl }} style={styles.art} transition={0} />
                ) : (
                  <View style={[styles.art, { backgroundColor: colors.primarySoft }]}>
                    <FeatureIcon color={colors.accentText} name="sparkles" size={20} />
                  </View>
                )}
                <Text numberOfLines={2} style={[styles.cardTitle, { color: colors.ink }]}>{item.title}</Text>
                {item.subtitle ? (
                  <Text numberOfLines={1} style={[styles.cardSubtitle, { color: colors.inkMuted }]}>{item.subtitle}</Text>
                ) : null}
                <View style={styles.cardFooter}>
                  {item.previewUrl ? <TrackPreviewButton track={{ id: item.id, name: item.title, artists: item.subtitle, previewUrl: item.previewUrl }} /> : <View />}
                  {on ? <FeatureIcon color={colors.primary} name="checkmark.circle.fill" size={20} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      {!hideBottomSave ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: saving }}
          disabled={saving}
          onPress={() => onSave(selected)}
          style={[styles.save, { backgroundColor: colors.primary, opacity: saving ? 0.5 : 1 }]}
        >
          <Text style={[styles.saveText, { color: colors.onPrimary }]}>{saving ? 'กำลังบันทึก…' : `บันทึก (${selectedLabels.length})`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  tabs: { flexDirection: 'row', gap: spacing.sm },
  tab: { borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: 6 },
  tabText: { fontSize: type.caption, fontWeight: '700' },
  search: { borderRadius: radius.lg, borderWidth: 1, fontSize: type.body, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  footnote: { fontSize: type.caption },
  loader: { marginVertical: spacing.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { borderRadius: 16, borderWidth: 1.5, gap: 4, padding: 8, width: '48%' },
  art: { aspectRatio: 1, borderRadius: 12, width: '100%' },
  selectedSection: { gap: spacing.sm },
  selectedTitle: { fontSize: type.caption, fontWeight: '700' },
  selectedRow: { gap: spacing.sm, paddingVertical: 2 },
  selectedCard: { alignItems: 'center', borderRadius: 14, borderWidth: 1.5, flexDirection: 'row', gap: 6, maxWidth: 200, paddingHorizontal: 6, paddingVertical: 6 },
  selectedArt: { borderRadius: 8, height: 28, width: 28 },
  selectedLabel: { flexShrink: 1, fontSize: type.caption, fontWeight: '700' },
  skeletonArt: { aspectRatio: 1, width: '100%' },
  cardTitle: { fontSize: type.caption, fontWeight: '800' },
  cardSubtitle: { fontSize: type.caption },
  cardFooter: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  save: { alignItems: 'center', borderRadius: radius.pill, paddingVertical: spacing.md },
  saveText: { fontSize: type.body, fontWeight: '800' },
});