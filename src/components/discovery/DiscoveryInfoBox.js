import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Text from '../AppText';

export default function DiscoveryInfoBox({ sections }) {
  const [active, setActive] = useState(0);
  if (!sections.length) return null;
  const current = sections[Math.min(active, sections.length - 1)];
  return (
    <View style={styles.box}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {sections.map((section, index) => {
          const selected = section.key === current.key;
          return (
            <Pressable
              key={section.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={section.title}
              onPress={() => setActive(index)}
              style={[styles.tab, selected && styles.tabActive]}
            >
              <Text style={[styles.tabText, selected && styles.tabTextActive]}>{section.title}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.content}>
        {current.rows.slice(0, 3).map((row, rowIndex) => (
          <Text key={`${row.label}-${rowIndex}`} numberOfLines={1} style={styles.row}>
            <Text style={styles.label}>{row.label}  </Text>
            {row.value}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: 'rgba(8,12,20,0.55)', borderColor: 'rgba(255,255,255,0.14)', borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 10, gap: 8 },
  tabs: { flexDirection: 'row', gap: 6 },
  tab: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: 'rgba(255,255,255,0.14)' },
  tabActive: { backgroundColor: '#FFFFFF' },
  tabText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  tabTextActive: { color: '#0B132B' },
  content: { gap: 4, minHeight: 48 },
  row: { color: 'rgba(255,255,255,0.92)', fontSize: 12, fontWeight: '500' },
  label: { color: '#FFFFFF', fontWeight: '700' },
});