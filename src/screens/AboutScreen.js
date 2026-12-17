import { Pressable } from '../components/NativePressable';
import NativeCard from '../components/NativeCard';
import Text from '../components/AppText';
import React from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getCurrentAppVersion, getCurrentAppBuild } from '../services/versionCheckService';
import FeatureIcon from '../components/FeatureIcon';
import { LEGAL_CONTACT, LEGAL_LAST_UPDATED } from '../content/legalDocuments';
import { spacing, type, useTheme } from '../theme';

export default function AboutScreen() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const build = getCurrentAppBuild();
  const rawVersion = getCurrentAppVersion() || Constants.expoConfig?.version || '3.2.8';
  const version = `v${rawVersion}${build ? ` (${build})` : ''}`;
  const cardBorder = isDark ? 'rgba(255,255,255,0.06)' : colors.line;
  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(40, insets.bottom + 24) }]}
      contentInsetAdjustmentBehavior="automatic"
      style={[styles.container, { backgroundColor: colors.canvas }]}
    >
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/settings-detail', params: { section: 'version' } })}
        style={({ pressed }) => [styles.brand, { backgroundColor: colors.card, borderColor: cardBorder }, pressed && { opacity: 0.85 }]}
      >
        <FeatureIcon color={colors.ink} name="sparkles" size={28} />
        <Text style={[styles.brandTitle, { color: colors.ink }]}>CampusMate</Text>
        <Text style={[styles.version, { color: colors.inkMuted }]}>{version} • แตะเพื่อตรวจสอบอัปเดต</Text>
      </Pressable>

      <Text style={[styles.intro, { color: colors.inkMuted }]}>
        CampusMate เป็นพื้นที่หาเพื่อนร่วมกิจกรรมในรั้วมหาวิทยาลัย เราเก็บและใช้ข้อมูลส่วนบุคคลตาม
        พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 และคุณสามารถอ่าน ใช้สิทธิ์ หรือถอนความยินยอมได้จากเอกสารด้านล่าง
      </Text>

      <NativeCard style={[styles.list, { backgroundColor: colors.card, borderColor: cardBorder }]}>
        <AboutRow icon="arrow.triangle.2.circlepath" label="เวอร์ชันและการอัปเดต" onPress={() => router.push({ pathname: '/settings-detail', params: { section: 'version' } })} colors={colors} />
        <AboutRow icon="lock.shield.fill" label="นโยบายความเป็นส่วนตัว (PDPA)" onPress={() => router.push('/privacy-policy')} colors={colors} />
        <AboutRow icon="hand.raised.fill" label="เงื่อนไขการให้บริการ" onPress={() => router.push('/terms')} colors={colors} />
        <AboutRow icon="checkmark.seal.fill" label="นโยบายชุมชนและความปลอดภัย" onPress={() => router.push('/community-guidelines')} colors={colors} />
        <AboutRow icon="doc.text.fill" label="ข้อกำหนดทางกฎหมาย" onPress={() => router.push('/legal-notice')} colors={colors} last />
      </NativeCard>

      <NativeCard style={[styles.contactCard, { backgroundColor: colors.card, borderColor: cardBorder }]}>
        <Text style={[styles.contactTitle, { color: colors.ink }]}>ติดต่อเรื่องข้อมูลส่วนบุคคล</Text>
        <Text style={[styles.contactCopy, { color: colors.inkMuted }]}>
          ปรับปรุงเอกสารล่าสุด {LEGAL_LAST_UPDATED}
        </Text>
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`mailto:${LEGAL_CONTACT.dpoEmail}`)} style={styles.contactLinkTarget}>
          <Text style={[styles.contactLink, { color: colors.accentText }]}>{LEGAL_CONTACT.dpoEmail}</Text>
        </Pressable>
      </NativeCard>
    </ScrollView>
  );
}

function AboutRow({ colors, icon, label, onPress, last }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth }, pressed && { opacity: 0.7 }]}
    >
      <View style={styles.iconSlot}>
        <FeatureIcon color={colors.ink} name={icon} size={20} />
      </View>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      <FeatureIcon color={colors.inkMuted} name="chevron.right" size={16} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { alignSelf: 'center', maxWidth: 640, padding: spacing.lg, width: '100%' },
  brand: { alignItems: 'center', borderCurve: 'continuous', borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, marginBottom: spacing.lg, padding: spacing.xl },
  brandTitle: { fontSize: type.h2, fontWeight: '800', marginTop: spacing.sm },
  version: { fontSize: type.caption, marginTop: 4 },
  intro: { fontSize: 14, lineHeight: 22, marginBottom: spacing.lg, paddingHorizontal: 4 },
  list: { borderCurve: 'continuous', borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 58, paddingHorizontal: spacing.lg, paddingVertical: 10 },
  iconSlot: { alignItems: 'center', height: 26, justifyContent: 'center', width: 26 },
  label: { flex: 1, fontSize: 16, fontWeight: '500' },
  contactCard: {
    borderCurve: 'continuous',
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: spacing.lg,
    padding: spacing.lg,
  },
  contactTitle: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  contactCopy: { fontSize: 13, lineHeight: 20, marginBottom: 4 },
  contactLinkTarget: { justifyContent: 'center', minHeight: 44 },
  contactLink: { fontSize: 14, fontWeight: '700' },
});
