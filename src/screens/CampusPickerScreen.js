import NativeCard from '../components/NativeCard';
import Text from '../components/AppText';
import { Pressable } from '../components/NativePressable';
import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useAppFeed, useAppProfile } from '../context/AppContext';
import { updateUserCampus } from '../services/firestoreService';
import { useToast } from '../context/ToastContext';
import FeatureIcon from '../components/FeatureIcon';
import { radius, spacing, type, useTheme } from '../theme';

/**
 * Picks the campus that places, place search and meetups are scoped to.
 * Only campuses of the user's own university are offered (the server checks
 * this too); the list and the current pick come from listSpots.
 */
export default function CampusPickerScreen() {
  const { colors } = useTheme();
  const { campus, campuses = [] } = useAppFeed();
  const { profile } = useAppProfile();
  const { showToast } = useToast();
  const [savingId, setSavingId] = useState('');

  const choose = async (next) => {
    if (savingId || next.id === campus?.id) return;
    Haptics.selectionAsync().catch(() => {});
    setSavingId(next.id);
    try {
      // Waits for the server: places must not switch campus on an unsaved pick.
      await updateUserCampus(profile?.id, next.id);
      showToast?.(`เปลี่ยนเป็น${next.name}แล้ว สถานที่จะอัปเดตในไม่กี่วินาที`, 'success');
    } catch (error) {
      showToast?.(error?.message || 'เปลี่ยนวิทยาเขตไม่สำเร็จ กรุณาลองใหม่', 'error');
    } finally {
      setSavingId('');
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      style={[styles.container, { backgroundColor: colors.canvas }]}
    >
      <Text style={[styles.intro, { color: colors.inkMuted }]}>
        สถานที่ การค้นหาสถานที่ และจุดนัดหมาย จะแสดงเฉพาะในวิทยาเขตที่เลือก ถ้าจะนัดข้างนอก ให้เลือกโหมดนอกมหาวิทยาลัยตอนเลือกสถานที่
      </Text>
      {campuses.length ? (
        <NativeCard style={[styles.list, { backgroundColor: colors.card, borderColor: colors.line }]}>
          {campuses.map((item, index) => {
            const selected = item.id === campus?.id;
            return (
              <Pressable
                accessibilityLabel={item.name}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, busy: savingId === item.id }}
                disabled={Boolean(savingId)}
                key={item.id}
                onPress={() => choose(item)}
                style={({ pressed }) => [
                  styles.row,
                  index < campuses.length - 1 && { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth },
                  pressed && { opacity: 0.6 },
                ]}
              >
                <FeatureIcon color={selected ? colors.primary : colors.inkMuted} name="building.columns.fill" size={18} />
                <Text style={[styles.label, { color: colors.ink }]}>{item.name}</Text>
                {savingId === item.id ? (
                  <ActivityIndicator color={colors.primary} size="small" />
                ) : selected ? (
                  <FeatureIcon color={colors.primary} name="checkmark" size={18} />
                ) : null}
              </Pressable>
            );
          })}
        </NativeCard>
      ) : (
        <View style={[styles.empty, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <FeatureIcon color={colors.inkMuted} name="map.fill" size={24} />
          <Text style={[styles.emptyText, { color: colors.inkMuted }]}>
            {campus === null
              ? 'มหาวิทยาลัยของคุณยังไม่มีข้อมูลวิทยาเขตในระบบ ทีมงานกำลังเพิ่มให้'
              : 'กำลังโหลดรายชื่อวิทยาเขต...'}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.lg },
  intro: { fontSize: type.body, lineHeight: 22, marginBottom: spacing.lg },
  list: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
  row: { alignItems: 'center', flexDirection: 'row', minHeight: 60, paddingHorizontal: spacing.lg },
  label: { flex: 1, fontSize: type.body, fontWeight: '700', marginHorizontal: spacing.md },
  empty: { alignItems: 'center', borderRadius: radius.lg, borderWidth: 1, gap: spacing.sm, padding: spacing.xl },
  emptyText: { fontSize: type.body, lineHeight: 22, textAlign: 'center' },
});
