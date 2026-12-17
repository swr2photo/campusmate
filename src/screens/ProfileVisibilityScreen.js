import NativeCard from '../components/NativeCard';
import Text from '../components/AppText';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppActions, useAppProfile } from '../context/AppContext';
import FeatureIcon from '../components/FeatureIcon';
import { FilterSwitch } from '../components/filter-controls';
import IncognitoVisibility from '../components/IncognitoVisibility';
import { spacing, useTheme } from '../theme';
import { interestCardsShown } from '../data/profileInterestCards';

export default function ProfileVisibilityScreen() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { profile } = useAppProfile();
  const { saveProfile } = useAppActions();
  const [discoverable, setDiscoverable] = useState(profile?.isDiscoverable ?? true);
  const [locationEnabled, setLocationEnabled] = useState(profile?.locationEnabled !== false);
  const [privacy, setPrivacy] = useState(profile?.privacy || {});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (saving) return;
    setDiscoverable(profile?.isDiscoverable ?? true);
    setLocationEnabled(profile?.locationEnabled !== false);
    setPrivacy(profile?.privacy || {});
  }, [profile?.id, profile?.isDiscoverable, profile?.locationEnabled, profile?.privacy, saving]);

  const updateSetting = async (key, value) => {
    const nextPrivacy = { ...privacy, [key]: value };
    setPrivacy(nextPrivacy);
    setSaving(true);
    try {
      await saveProfile({ privacy: nextPrivacy });
    } catch (error) {
      setPrivacy(privacy);
      console.error('[ProfileVisibility] Failed to save visibility setting:', error);
    } finally {
      setSaving(false);
    }
  };

  const updateDiscoverability = async (value) => {
    setDiscoverable(value);
    setSaving(true);
    try {
      await saveProfile({ isDiscoverable: value });
    } catch (error) {
      setDiscoverable(!value);
      console.error('[ProfileVisibility] Failed to save discoverability:', error);
    } finally {
      setSaving(false);
    }
  };

  const updateLocationEnabled = async (value) => {
    setLocationEnabled(value);
    setSaving(true);
    try {
      await saveProfile({ locationEnabled: value });
    } catch (error) {
      setLocationEnabled(!value);
      console.error('[ProfileVisibility] Failed to save location sharing:', error);
    } finally {
      setSaving(false);
    }
  };

  const cardBorder = isDark ? 'rgba(255,255,255,0.06)' : colors.line;

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(36, insets.bottom + 24) }]}
      contentInsetAdjustmentBehavior="automatic"
      style={[styles.container, { backgroundColor: colors.canvas }]}
    >
      <Text style={[styles.intro, { color: colors.inkMuted }]}>
        ตาม PDPA คุณกำหนดได้ว่าข้อมูลใดจะถูกเปิดเผยต่อผู้ใช้อื่น การปิดการแสดงโปรไฟล์ในการค้นหาจะไม่ลบบัญชี
        เพียงซ่อนคุณจากการค้นหาเพื่อน พิกัด GPS จริงไม่ถูกใส่ในโปรไฟล์สาธารณะ ระยะห่างที่แสดงใกล้สุดคือ 700 เมตร
      </Text>
      <IncognitoVisibility />
      <NativeCard style={[styles.list, { backgroundColor: colors.card, borderColor: cardBorder }]}>
        <VisibilityRow colors={colors} label="แสดงโปรไฟล์ในการค้นหา" value={discoverable} onChange={updateDiscoverability} icon="eye.fill" />
        <VisibilityRow colors={colors} label="เปิดตำแหน่งขณะใช้แอป" value={locationEnabled} onChange={updateLocationEnabled} icon="location.fill" last />
      </NativeCard>
      <Text style={[styles.helper, { color: colors.inkMuted }]}>
        อัปเดตตำแหน่งเฉพาะตอนเปิดแอป ไม่ติดตามตอนปิดแอป ผู้อื่นเห็นระยะห่างจริงเป็นเมตรหรือกิโลเมตร แต่จะไม่เห็นตำแหน่งของคุณ
      </Text>
      <NativeCard style={[styles.list, { backgroundColor: colors.card, borderColor: cardBorder }]}>
        <VisibilityRow colors={colors} label="แสดงอายุ" value={privacy.showAge ?? true} onChange={(value) => updateSetting('showAge', value)} icon="calendar" />
        <VisibilityRow colors={colors} label="แสดงเพศ" value={privacy.showGender ?? true} onChange={(value) => updateSetting('showGender', value)} icon="person.2.fill" />
        <VisibilityRow colors={colors} label="แสดงคณะและชั้นปี" value={privacy.showFaculty ?? true} onChange={(value) => updateSetting('showFaculty', value)} icon="graduationcap.fill" />
        <VisibilityRow colors={colors} label="แสดงกิจกรรม" value={privacy.showActivity ?? true} onChange={(value) => updateSetting('showActivity', value)} icon="figure.run" />
        <VisibilityRow colors={colors} label="แสดงสิ่งที่คุณสนใจ" value={interestCardsShown(privacy)} onChange={(value) => updateSetting('showInterests', value)} icon="heart.fill" last />
      </NativeCard>
      {saving ? <Text style={[styles.saving, { color: colors.inkMuted }]}>กำลังบันทึก...</Text> : null}
    </ScrollView>
  );
}

function VisibilityRow({ colors, icon, label, last, onChange, value }) {
  return (
    <View style={[styles.row, !last && { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <View style={styles.iconSlot}>
        <FeatureIcon color={colors.ink} name={icon} size={20} />
      </View>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      <FilterSwitch label={label} onValueChange={onChange} value={value} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { alignSelf: 'center', maxWidth: 640, padding: spacing.lg, width: '100%' },
  intro: { fontSize: 14, lineHeight: 21, marginBottom: spacing.lg },
  helper: { fontSize: 13, lineHeight: 20, marginBottom: spacing.lg, marginTop: spacing.sm, paddingHorizontal: 4 },
  list: { borderCurve: 'continuous', borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 58, paddingHorizontal: spacing.lg, paddingVertical: 10 },
  iconSlot: { alignItems: 'center', height: 26, justifyContent: 'center', width: 26 },
  label: { flex: 1, fontSize: 16, fontWeight: '500' },
  saving: { fontSize: 13, marginTop: spacing.md, textAlign: 'center' },
});
