import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { Pressable } from './NativePressable';
import Text from './AppText';
import FeatureIcon from './FeatureIcon';
import SlideUpSheet from './sheets/SlideUpSheet';
import { useAppActions, useAppFeed, useAppProfile } from '../context/AppContext';
import { radius, spacing, type, useTheme } from '../theme';

const HIDE_DISTANCE_ICON = { ios: 'location.slash.fill', android: 'location-outline', web: 'location-outline' };

function photoCount(profile) {
  return [profile?.avatarUri, ...(Array.isArray(profile?.gallery) ? profile.gallery : [])]
    .filter((uri) => typeof uri === 'string' && uri.trim()).length;
}

/**
 * "เมนูการตั้งค่าโปรไฟล์": Smart Photos and quick visibility switches.
 * Each switch saves at once; the full list lives on /profile-visibility.
 */
export default function ProfileSettingsSheet({ onClose, onToast, visible }) {
  const { colors } = useTheme();
  const { profile } = useAppProfile();
  const { saveProfile } = useAppActions();
  const { campus } = useAppFeed();
  const [privacy, setPrivacy] = useState(profile?.privacy || {});
  const [pending, setPending] = useState(false);
  const afterDismiss = useRef(null);
  const photos = photoCount(profile);

  useEffect(() => {
    if (!pending) setPrivacy(profile?.privacy || {});
  }, [pending, profile?.privacy]);

  // One save at a time: each save merges into the latest committed profile.
  const update = async (key, value) => {
    if (pending) return;
    const previous = privacy;
    setPrivacy({ ...previous, [key]: value });
    setPending(true);
    try {
      await saveProfile({ privacy: { [key]: value } });
    } catch (error) {
      setPrivacy(previous);
      onToast?.(error?.message || 'บันทึกการตั้งค่าไม่สำเร็จ', 'info');
    } finally {
      setPending(false);
    }
  };

  const openVisibility = () => {
    afterDismiss.current = () => router.push('/profile-visibility');
    onClose();
  };

  const openCampus = () => {
    afterDismiss.current = () => router.push('/campus');
    onClose();
  };

  const smartPhotos = privacy.smartPhotos === true;
  const canUseSmartPhotos = smartPhotos || photos >= 2;

  return (
    <SlideUpSheet
      accessibilityLabel="เมนูการตั้งค่าโปรไฟล์"
      onClose={onClose}
      onDismissed={() => {
        const next = afterDismiss.current;
        afterDismiss.current = null;
        next?.();
      }}
      visible={visible}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.ink }]}>เมนูการตั้งค่าโปรไฟล์</Text>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={onClose} style={({ pressed }) => [styles.done, pressed && styles.pressed]}>
          <Text style={[styles.doneText, { color: colors.accentText }]}>เสร็จสิ้น</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[styles.sectionTitle, { color: colors.ink }]}>รูปภาพ</Text>
        <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
          <SettingRow
            disabled={pending || !canUseSmartPhotos}
            icon="sparkles"
            label="Smart Photos"
            onChange={(value) => update('smartPhotos', value)}
            value={smartPhotos}
          />
          <Text style={[styles.cardNote, { color: colors.inkMuted }]}>
            {canUseSmartPhotos
              ? 'Smart Photos จะเวียนใช้รูปโปรไฟล์ทั้งหมดของคุณเป็นรูปแรก ให้เพื่อนแต่ละคนได้เห็นมุมที่ต่างกัน'
              : 'เพิ่มรูปอย่างน้อย 2 รูปเพื่อใช้ Smart Photos'}
          </Text>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.ink }]}>ควบคุมการมองเห็น</Text>
        <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
          <SettingRow
            disabled={pending}
            icon="calendar"
            label="ซ่อนอายุของฉัน"
            onChange={(value) => update('showAge', !value)}
            value={privacy.showAge === false}
          />
          <View style={[styles.divider, { backgroundColor: colors.line }]} />
          <SettingRow
            disabled={pending}
            icon={HIDE_DISTANCE_ICON}
            label="ซ่อนระยะห่างของฉัน"
            onChange={(value) => update('showDistance', !value)}
            value={privacy.showDistance === false}
          />
          <Text style={[styles.cardNote, { color: colors.inkMuted }]}>
            เพื่อนจะไม่เห็นอายุหรือระยะห่างบนการ์ดของคุณ ระบบยังใช้ระยะห่างแนะนำเพื่อนใกล้ ๆ ให้ แต่ไม่เปิดเผยตำแหน่งของคุณ
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={openVisibility}
          style={({ pressed }) => [styles.card, styles.linkRow, { backgroundColor: colors.surfaceRaised }, pressed && styles.pressed]}
        >
          <FeatureIcon color={colors.primary} name="eye.fill" size={18} />
          <Text style={[styles.rowLabel, { color: colors.ink }]}>ข้อมูลที่เพื่อนมองเห็นทั้งหมด</Text>
          <FeatureIcon color={colors.inkMuted} name="chevron.right" size={16} />
        </Pressable>

        <Pressable
          accessibilityHint="สถานที่และจุดนัดหมายจะแสดงเฉพาะในวิทยาเขตนี้"
          accessibilityRole="button"
          onPress={openCampus}
          style={({ pressed }) => [styles.card, styles.linkRow, { backgroundColor: colors.surfaceRaised }, pressed && styles.pressed]}
        >
          <FeatureIcon color={colors.primary} name="building.columns.fill" size={18} />
          <Text style={[styles.rowLabel, { color: colors.ink }]}>วิทยาเขตของฉัน</Text>
          {campus?.name ? <Text numberOfLines={1} style={[styles.cardNote, { color: colors.inkMuted, flexShrink: 1, paddingBottom: 0 }]}>{campus.name}</Text> : null}
          <FeatureIcon color={colors.inkMuted} name="chevron.right" size={16} />
        </Pressable>
      </ScrollView>
    </SlideUpSheet>
  );
}

function SettingRow({ disabled, icon, label, onChange, value }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <FeatureIcon color={colors.primary} name={icon} size={18} />
      <Text style={[styles.rowLabel, { color: colors.ink }]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        disabled={disabled}
        ios_backgroundColor={colors.line}
        onValueChange={onChange}
        thumbColor={colors.onPrimary}
        trackColor={{ false: colors.line, true: colors.primary }}
        value={value}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center', minHeight: 44, paddingHorizontal: spacing.lg },
  title: { fontSize: type.headline, fontWeight: '700' },
  done: { justifyContent: 'center', minHeight: 44, position: 'absolute', right: spacing.lg },
  doneText: { fontSize: type.bodySmall, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  content: { gap: spacing.md, padding: spacing.lg, paddingTop: spacing.sm },
  sectionTitle: { fontSize: type.bodySmall, fontWeight: '700', marginTop: spacing.sm, paddingHorizontal: spacing.xs },
  card: { borderRadius: radius.xl, borderCurve: 'continuous', paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  cardNote: { fontSize: type.caption, lineHeight: 19, paddingBottom: spacing.md },
  row: { alignItems: 'center', flexDirection: 'row', gap: spacing.md, minHeight: 56 },
  rowLabel: { flex: 1, fontSize: type.body },
  divider: { height: StyleSheet.hairlineWidth },
  linkRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.md, minHeight: 56 },
});
