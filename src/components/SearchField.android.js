import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import FeatureIcon from './FeatureIcon';
import { useTheme } from '../theme';

/**
 * Material 3 search bar: a 56dp pill on a tonal surface. While focused the
 * leading search icon turns into a Back arrow that closes the search
 * (clears it and hides the keyboard), as in Material's search view; the
 * trailing button clears the text. A 2dp outline marks keyboard focus.
 */
const SearchField = forwardRef(function SearchField({ value = '', onChangeText,
  placeholder = 'ค้นหาสถานที่หรือกิจกรรม', onClear, onCancel, autoFocus = false, style, autoCapitalize = 'none', showCancelButton = true }, ref) {
  const { colors, isDark } = useTheme();
  const input = useRef(null);
  const [focused, setFocused] = useState(Boolean(autoFocus));
  const clear = () => { onChangeText?.(''); onClear?.(); };
  const cancel = () => { input.current?.blur(); Keyboard.dismiss(); setFocused(false); clear(); onCancel?.(); };
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus(), blur: () => input.current?.blur(), clear }));
  const ripple = { color: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.1)', borderless: true, radius: 22 };
  const closable = showCancelButton && focused;
  return (
    <View style={[styles.field, { backgroundColor: colors.surfaceContainerHigh, borderColor: focused ? colors.primary : 'transparent' }, style]}>
      {closable ? (
        <Pressable accessibilityLabel="ยกเลิกการค้นหา" accessibilityRole="button" android_ripple={ripple} onPress={cancel} style={styles.action}>
          <FeatureIcon color={colors.ink} name="arrow.left" size={22} />
        </Pressable>
      ) : (
        <View importantForAccessibility="no" style={styles.action}>
          <FeatureIcon color={colors.inkMuted} name="magnifyingglass" size={22} />
        </View>
      )}
      <TextInput ref={input} value={value} onChangeText={onChangeText} placeholder={placeholder} autoFocus={autoFocus}
        accessibilityLabel={placeholder} placeholderTextColor={colors.inkMuted} autoCapitalize={autoCapitalize}
        autoCorrect={false} cursorColor={colors.primary} returnKeyType="search" selectionColor={`${colors.primary}59`}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onSubmitEditing={() => Keyboard.dismiss()}
        style={[styles.input, { color: colors.ink }]} />
      {value.length > 0 ? (
        <Pressable accessibilityLabel="ล้างคำค้นหา" accessibilityRole="button" android_ripple={ripple} onPress={clear} style={styles.action}>
          <FeatureIcon color={colors.inkMuted} name="xmark.circle.fill" size={20} />
        </Pressable>
      ) : null}
    </View>
  );
});
export default SearchField;
const styles = StyleSheet.create({
  field: { alignItems: 'center', borderRadius: 28, borderWidth: 2, flexDirection: 'row', minHeight: 56, paddingHorizontal: 2, width: '100%' },
  input: { flex: 1, fontSize: 16, minHeight: 48, minWidth: 0, paddingHorizontal: 4, paddingVertical: 8 },
  action: { alignItems: 'center', height: 48, justifyContent: 'center', width: 48 },
});
