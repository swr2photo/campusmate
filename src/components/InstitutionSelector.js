import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Text from './AppText';
import { Pressable } from './NativePressable';
import FeatureIcon from './FeatureIcon';
import EmailDomainMenu from './EmailDomainMenu';

/** Compact content-sized banner; larger text can grow vertically. */
export function InstitutionBanner({ institution, colors, fontScale = 1, onPress, style }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`สถาบันการศึกษา ${institution.nameTh}`}
      accessibilityHint="แตะเพื่อเปลี่ยนสถาบันการศึกษา"
      onPress={onPress}
      style={({ pressed }) => [style, styles.banner, { minHeight: Math.max(56, Math.ceil(36 * Math.max(1, fontScale) + 18)) }, pressed && styles.pressed]}
      testID="institution-banner"
    >
      <View style={styles.bannerIcon}>
        <FeatureIcon name="graduationcap.fill" size={21} color={colors.primary} />
      </View>
      <View style={styles.bannerCopy}>
        <Text numberOfLines={1} style={[styles.eyebrow, { color: colors.inkMuted }]}>สถาบันการศึกษา</Text>
        <Text numberOfLines={1} style={[styles.bannerName, { color: colors.ink }]}>{institution.shortName}</Text>
      </View>
      <View style={styles.bannerAction} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {fontScale <= 1.3 ? <Text style={[styles.change, { color: colors.accentText }]}>เปลี่ยน</Text> : null}
        <FeatureIcon name="chevron.right" size={14} color={colors.accentText} />
      </View>
    </Pressable>
  );
}

/** Institution choice only; email domains are selected beside the student ID. */
export function InstitutionOption({ institution, selected, colors, onSelect }) {
  return (
    <View style={[styles.option, { backgroundColor: selected ? colors.primarySoft : colors.card, borderColor: selected ? colors.primary : colors.outlineVariant }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`เลือก ${institution.nameTh}`}
        accessibilityHint={institution.emailDomains.length > 1 ? 'เลือกโดเมนอีเมลได้ที่ท้ายช่องรหัสนักศึกษา' : undefined}
        accessibilityState={{ selected }}
        onPress={onSelect}
        style={({ pressed }) => [styles.optionHeader, pressed && styles.pressed]}
      >
        <View style={styles.optionIcon}>
          <FeatureIcon name="building.columns.fill" size={16} color={selected ? colors.primary : colors.inkMuted} />
        </View>
        <View style={styles.optionCopy}>
          <Text numberOfLines={2} style={[styles.optionName, { color: colors.ink }]}>{institution.nameTh}</Text>
          <Text numberOfLines={1} style={[styles.optionRegion, { color: colors.inkMuted }]}>
            {institution.region}{institution.emailDomains.length > 1 ? ` • ${institution.emailDomains.length} โดเมนอีเมล` : ''}
          </Text>
        </View>
        <FeatureIcon name={selected ? 'checkmark.circle.fill' : 'chevron.right'} size={selected ? 20 : 13} color={selected ? colors.primary : colors.inkSoft} />
      </Pressable>
    </View>
  );
}

export function EmailDomainSuffix({ domains, selectedDomain, expanded, onPress, onSelect, colors, isDark, stacked = false }) {
  const canChoose = domains.length > 1;
  const content = <>
    <Text numberOfLines={1} style={[styles.suffixText, { color: canChoose ? colors.accentText : colors.inkMuted }]}>@{selectedDomain}</Text>
    {canChoose ? <FeatureIcon name={expanded ? 'chevron.up' : 'chevron.down'} size={12} color={colors.accentText} /> : null}
  </>;
  const style = [styles.suffix, { borderColor: colors.outlineVariant }, stacked && styles.suffixStacked];
  return canChoose ? (
    <EmailDomainMenu
      domains={domains}
      selectedDomain={selectedDomain}
      expanded={expanded}
      onPress={onPress}
      onSelect={onSelect}
      isDark={isDark}
      style={style}
    >{content}</EmailDomainMenu>
  ) : <View style={style} testID="email-domain-suffix">{content}</View>;
}

export function EmailDomainOptions({ domains, selectedDomain, colors, onSelect }) {
  return (
    <View accessibilityLabel="เลือกโดเมนอีเมล" style={[styles.domainOptions, { borderColor: colors.outlineVariant, backgroundColor: colors.card }]} testID="email-domain-options">
      {domains.map(domain => {
        const selected = domain === selectedDomain;
        return (
          <Pressable
            key={domain}
            accessibilityRole="radio"
            accessibilityLabel={`@${domain}`}
            accessibilityState={{ checked: selected }}
            onPress={() => onSelect(domain)}
            style={({ pressed }) => [styles.domainChoice, selected && { backgroundColor: colors.primarySoft }, pressed && styles.pressed]}
          >
            <Text style={[styles.domainChoiceText, { color: selected ? colors.accentText : colors.ink }]}>@{domain}</Text>
            {selected ? <FeatureIcon name="checkmark" size={16} color={colors.accentText} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const touchTarget = Platform.OS === 'android' ? 48 : 44;
const styles = StyleSheet.create({
  banner: { alignItems: 'center', borderCurve: 'continuous', borderRadius: 16, flexDirection: 'row', gap: 10, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, width: '100%' },
  bannerIcon: { alignItems: 'center', flexShrink: 0, height: 32, justifyContent: 'center', width: 28 },
  bannerCopy: { flex: 1, minWidth: 0 },
  eyebrow: { fontSize: 11, lineHeight: 16, fontWeight: '500' },
  bannerName: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
  bannerAction: { alignItems: 'center', flexDirection: 'row', flexShrink: 0, gap: 4 },
  change: { fontSize: 11, fontWeight: '600' },
  option: { borderCurve: 'continuous', borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, paddingVertical: 6 },
  optionHeader: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: touchTarget },
  optionIcon: { alignItems: 'center', flexShrink: 0, height: 32, justifyContent: 'center', width: 24 },
  optionCopy: { flex: 1, minWidth: 0 },
  optionName: { fontSize: 13, lineHeight: 19, fontWeight: '600' },
  optionRegion: { fontSize: 11, lineHeight: 16 },
  suffix: { alignItems: 'center', borderLeftWidth: StyleSheet.hairlineWidth, flexDirection: 'row', flexShrink: 1, gap: 6, justifyContent: 'flex-end', maxWidth: '50%', minHeight: touchTarget, paddingHorizontal: 8 },
  suffixStacked: { alignSelf: 'flex-end', borderLeftWidth: 0, maxWidth: '100%' },
  suffixText: { flexShrink: 1, fontSize: 12, fontWeight: '600' },
  domainOptions: { borderCurve: 'continuous', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 4 },
  domainChoice: { alignItems: 'center', borderRadius: 10, flexDirection: 'row', gap: 12, minHeight: touchTarget, paddingHorizontal: 12, paddingVertical: 8 },
  domainChoiceText: { flex: 1, fontSize: 13, fontWeight: '500' },
  pressed: { opacity: 0.72 },
});
