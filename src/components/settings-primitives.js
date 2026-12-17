import { Pressable } from './NativePressable';
import NativeCard from './NativeCard';
import React from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Host, Switch } from '@expo/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Text from './AppText';
import FeatureIcon from './FeatureIcon';
import { useTheme } from '../theme';
import { GlassBackground, GlassIconButton, useLiquidGlass, withAlpha } from './LiquidGlassSurface';
import { GlassIconButton as AndroidGlassIconButton } from './GlassStackHeader';
import ScrollFadeEdges from './ScrollFadeEdges';

const SettingsScroll = Platform.OS === 'web' ? ScrollView : KeyboardAwareScrollView;
const settingsScrollKeyboardProps = Platform.OS === 'web' ? {} : { bottomOffset: 140 };

export const SETTINGS_RED = '#FF453A';

export function useSettingsPalette() {
  const { colors, isDark } = useTheme();
  return {
    isDark,
    canvas: colors.canvas,
    header: colors.canvas,
    card: colors.card,
    surfaceRaised: colors.surfaceRaised,
    text: colors.ink,
    muted: colors.inkMuted,
    line: colors.line,
    button: colors.surfaceRaised,
    primary: colors.primary,
    accent: colors.accentText,
    danger: colors.danger,
  };
}

export function SettingsFrame({ title, children, detail = false, busy = false, error, onClose, footer, scrollRef, topBar }) {
  const palette = useSettingsPalette();
  const insets = useSafeAreaInsets();
  const glass = useLiquidGlass();
  const isAndroid = Platform.OS === 'android';
  const close = onClose || (() => router.canGoBack() ? router.back() : router.replace('/me'));
  return (
    <View style={[styles.frame, { backgroundColor: palette.canvas }]}>
      {isAndroid ? (
        <View style={[styles.androidHeader, { backgroundColor: palette.header, paddingTop: insets.top }]}>
          <View style={styles.androidHeaderRow}>
            <View style={styles.androidHeaderSide}>
              <AndroidGlassIconButton
                accessibilityLabel={detail ? 'กลับ' : 'ย้อนกลับ'}
                color={palette.text}
                disabled={busy}
                icon="chevron.left"
                onPress={close}
                size={22}
              />
            </View>
            <View style={styles.androidHeaderCenter}>
              <Text accessibilityRole="header" numberOfLines={1} style={[styles.androidTitle, { color: palette.text }]}>{title}</Text>
            </View>
            <View style={[styles.androidHeaderSide, styles.androidHeaderSideEnd]}>
              {busy ? <ActivityIndicator color={palette.primary} /> : null}
            </View>
          </View>
        </View>
      ) : (
        <View style={[styles.header, { backgroundColor: palette.header, paddingTop: insets.top + 12, borderBottomColor: palette.line }]}>
          {detail ? (
            <GlassIconButton
              accessibilityLabel="กลับ"
              disabled={busy}
              fallbackBackgroundColor={palette.button}
              hitSlop={8}
              icon="chevron.left"
              iconColor={palette.text}
              iconSize={23}
              onPress={close}
              size={45}
            />
          ) : <View style={styles.headerButton} />}
          <Text accessibilityRole="header" numberOfLines={2} style={[styles.title, { color: palette.text }]}>{title}</Text>
          {detail ? <View style={styles.headerButton} /> : (
            <Pressable accessibilityLabel="เสร็จสิ้นการตั้งค่า" accessibilityRole="button" disabled={busy} hitSlop={8} onPress={close} style={({ pressed }) => [styles.headerButton, { backgroundColor: glass ? 'transparent' : palette.text }, pressed && styles.pressed]}>
              {/* iOS 26 prominent bar button: glass tinted with the button's own fill. */}
              <GlassBackground style={{ borderRadius: 24 }} tintColor={palette.text} />
              {busy ? <ActivityIndicator color={palette.canvas} /> : <FeatureIcon name="checkmark" size={29} weight="bold" color={palette.canvas} />}
            </Pressable>
          )}
        </View>
      )}
      {topBar ? (
        <View style={[styles.topBarWrap, { backgroundColor: palette.header, borderBottomColor: palette.line }]}>
          <View style={styles.topBarInner}>{topBar}</View>
        </View>
      ) : null}
      <View style={styles.body}>
        <SettingsScroll
          ref={scrollRef}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 36 }]}
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          {...settingsScrollKeyboardProps}
        >
          {error ? <Text accessibilityRole="alert" selectable style={[styles.error, { color: palette.danger }]}>{error}</Text> : null}
          {children}
          {footer}
        </SettingsScroll>
        <ScrollFadeEdges color={palette.canvas} bottomSize={Math.max(24, insets.bottom)} />
      </View>
    </View>
  );
}

export function SettingsSection({ title, badge, children, style }) {
  const palette = useSettingsPalette();
  return (
    <View style={[styles.section, style]}>
      {title ? <View style={styles.sectionHeading}><Text accessibilityRole="header" style={[styles.sectionTitle, { color: palette.text }]}>{title}</Text>{badge ? <SettingsBadge>{badge}</SettingsBadge> : null}</View> : null}
      {children}
    </View>
  );
}

export function SettingsBadge({ children }) {
  const palette = useSettingsPalette();
  const isPlus = String(children || '').toUpperCase().includes('PLUS');
  return (
    <View style={[
      styles.badge,
      isPlus
        ? { backgroundColor: palette.isDark ? 'rgba(245, 158, 11, 0.2)' : '#FEF3C7', borderColor: '#F59E0B', borderWidth: 1 }
        : { backgroundColor: palette.primary },
    ]}>
      <Text style={[styles.badgeText, isPlus ? { color: palette.isDark ? '#FCD34D' : '#B45309' } : { color: '#FFFFFF' }]}>{children}</Text>
    </View>
  );
}

export function SettingsGroup({ children, style }) {
  const palette = useSettingsPalette();
  return (
    <NativeCard style={[
      styles.group,
      {
        backgroundColor: palette.card,
        borderColor: palette.isDark ? 'rgba(255,255,255,0.06)' : palette.line,
        borderWidth: StyleSheet.hairlineWidth,
      },
      style,
    ]}>
      {children}
    </NativeCard>
  );
}

export function SettingsDescription({ children, style }) {
  const palette = useSettingsPalette();
  return <Text style={[styles.description, { color: palette.muted }, style]}>{children}</Text>;
}

// Leading icon: iOS Settings-style filled tile, clean borderless monochrome glyph on Android.
function SettingsIcon({ name, color, monoColor }) {
  if (Platform.OS === 'ios') {
    return <View style={[styles.iconTile, { backgroundColor: color }]}><FeatureIcon name={name} size={17} color="#FFFFFF" /></View>;
  }
  return <View style={styles.iconPlain}><FeatureIcon name={name} size={20} color={monoColor} /></View>;
}

export function SettingsRow({ label, description, value, onPress, last = false, selected, badge, disabled = false, busy = false, danger = false, centered = false, icon, iconColor = '#2869C7', children }) {
  const palette = useSettingsPalette();
  const selection = typeof selected === 'boolean';
  const dangerColor = palette.danger || SETTINGS_RED;
  const accentColor = Platform.OS === 'android' ? palette.text : (palette.accent || palette.primary);
  const inner = (
    <>
      {icon ? <SettingsIcon name={icon} color={danger ? dangerColor : iconColor} monoColor={palette.text} /> : null}
      <View style={[styles.rowCopy, centered && { alignItems: 'center' }]}>
        <View style={styles.labelLine}>
          <Text style={[styles.label, { color: danger ? dangerColor : palette.text }, centered && styles.centeredLabel]}>{label}</Text>
          {badge ? <SettingsBadge>{badge}</SettingsBadge> : null}
        </View>
        {description ? <Text style={[styles.rowDescription, { color: palette.muted }]}>{description}</Text> : null}
      </View>
      {value ? <Text numberOfLines={2} style={[styles.value, { color: palette.muted }]}>{value}</Text> : null}
      {children}
      {busy ? <ActivityIndicator color={palette.primary} /> : selection ? (
        <View style={styles.checkSpace}>{selected ? <FeatureIcon name="checkmark.circle.fill" color={accentColor} size={22} /> : null}</View>
      ) : onPress && !centered ? <FeatureIcon name="chevron.right" color={palette.muted} size={16} /> : null}
    </>
  );
  const rowStyle = [styles.row, !last && { borderBottomColor: palette.line, borderBottomWidth: StyleSheet.hairlineWidth }, (disabled || busy) && { opacity: 0.55 }];
  return onPress ? (
    <Pressable accessibilityLabel={label} accessibilityRole={selection ? 'radio' : 'button'} accessibilityState={{ checked: selection ? selected : undefined, disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress} style={({ pressed }) => [...rowStyle, pressed && styles.pressed]}>{inner}</Pressable>
  ) : <View style={rowStyle}>{inner}</View>;
}

export function SettingsToggle({ label, value, onValueChange, disabled = false, busy = false, last = true }) {
  const palette = useSettingsPalette();
  return (
    <SettingsRow label={label} last={last} busy={busy}>
      {!busy ? <Host accessible accessibilityLabel={label} accessibilityRole="switch" accessibilityState={{ checked: value, disabled }} colorScheme={palette.isDark ? 'dark' : 'light'} seedColor={palette.primary} style={styles.switchHost} matchContents>
        <Switch value={value} onValueChange={onValueChange} disabled={disabled} />
      </Host> : null}
    </SettingsRow>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1 },
  topBarWrap: { borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 10 },
  topBarInner: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  body: { flex: 1 },
  androidHeader: { width: '100%' },
  androidHeaderRow: { alignItems: 'center', flexDirection: 'row', minHeight: 60, paddingHorizontal: 10 },
  androidHeaderSide: { alignItems: 'flex-start', flexDirection: 'row', minWidth: 56 },
  androidHeaderSideEnd: { justifyContent: 'flex-end' },
  androidHeaderCenter: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 6 },
  androidTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 15, borderBottomWidth: StyleSheet.hairlineWidth },
  headerButton: { width: 45, height: 45, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 21, fontWeight: '500' },
  // 20 between grouped cards keeps sections distinct without a cluttered feel.
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 14, gap: 18 },
  section: { gap: 8 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingHorizontal: 14 },
  sectionTitle: { fontSize: 14, fontWeight: '700', opacity: 0.72 },
  group: { borderRadius: 22, borderCurve: 'continuous', paddingHorizontal: 16, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 12 },
  rowCopy: { flex: 1, minWidth: 0 },
  labelLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  label: { fontSize: 16, lineHeight: 23, fontWeight: '500' },
  centeredLabel: { fontWeight: '700' },
  rowDescription: { fontSize: 13, lineHeight: 19, marginTop: 2 },
  value: { fontSize: 14, maxWidth: '45%', textAlign: 'right' },
  iconTile: { width: 30, height: 30, borderRadius: 8, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  iconPlain: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  checkSpace: { width: 26, alignItems: 'center' },
  description: { fontSize: 13, lineHeight: 19, paddingHorizontal: 14 },
  switchHost: { width: 60, minHeight: 34, flexShrink: 0 },
  badge: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  pressed: { opacity: 0.68 },
  error: { color: SETTINGS_RED, fontSize: 14, lineHeight: 22, paddingHorizontal: 16 },
});
