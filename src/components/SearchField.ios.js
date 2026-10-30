import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Host, HStack, Image, TextField, useNativeState } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  autocorrectionDisabled,
  background,
  buttonStyle,
  fixedSize,
  foregroundStyle,
  frame,
  glassEffect,
  labelStyle,
  onSubmit,
  padding,
  shapes,
  submitLabel,
  textFieldStyle,
  textInputAutocapitalization,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { useTheme } from '../theme';
import { canUseLiquidGlass } from './LiquidGlassView';

/**
 * iOS 26 Native Liquid Glass SearchField
 * ──────────────────────────────────────
 * - Uses SwiftUI `.glassEffect(.regular, in: .capsule)` for the search input container.
 * - `textFieldStyle('plain')` eliminates the legacy roundedBorder frame in favor of pure Liquid Glass.
 * - Dynamic high-contrast typography (`foregroundStyle(colors.ink)`) avoiding muddy blue tints.
 * - Clear button and cancel button with native spring haptics.
 */
const SearchField = forwardRef(function SearchField(
  {
    value = '',
    onChangeText,
    placeholder = 'ค้นหาสถานที่หรือกิจกรรม',
    onClear,
    onCancel,
    autoFocus = false,
    style,
    autoCapitalize = 'none',
    showCancelButton = true,
  },
  ref
) {
  const { colors, isDark } = useTheme();
  const inputRef = useRef(null);
  const text = useNativeState(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (text.get() !== value) {
      text.set(value);
    }
  }, [text, value]);

  useEffect(() => {
    if (autoFocus) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [autoFocus]);

  const clear = () => {
    text.set('');
    onChangeText?.('');
    onClear?.();
  };

  const handleCancel = () => {
    clear();
    void inputRef.current?.blur();
    setFocused(false);
    onCancel?.();
  };

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    blur: () => inputRef.current?.blur(),
    clear,
  }));

  const isLiquidGlass = canUseLiquidGlass();

  return (
    <View style={[styles.root, style]}>
      <Host
        colorScheme={isDark ? 'dark' : 'light'}
        matchContents={{ vertical: true }}
        style={styles.host}
      >
        <HStack spacing={10} alignment="center" modifiers={[frame({ maxWidth: Infinity, minHeight: 48 })]}>
          {/* iOS 26 Liquid Glass Search Input Capsule */}
          <HStack
            spacing={8}
            alignment="center"
            modifiers={[
              padding({ horizontal: 14, vertical: 6 }),
              frame({ maxWidth: Infinity, minHeight: 46 }),
              fixedSize({ horizontal: false, vertical: true }),
              isLiquidGlass
                ? glassEffect({ glass: { variant: 'regular', interactive: false }, shape: 'capsule' })
                : background(isDark ? 'rgba(40, 42, 54, 0.85)' : 'rgba(240, 242, 248, 0.85)', shapes.capsule()),
            ]}
          >
            <Image systemName="magnifyingglass" size={17} color={colors.inkMuted} />
            <TextField
              ref={inputRef}
              text={text}
              placeholder={placeholder}
              onTextChange={onChangeText}
              onFocusChange={setFocused}
              modifiers={[
                textFieldStyle('plain'),
                frame({ maxWidth: Infinity, minHeight: 34 }),
                autocorrectionDisabled(),
                textInputAutocapitalization(autoCapitalize === 'none' ? 'never' : autoCapitalize),
                submitLabel('search'),
                onSubmit(() => inputRef.current?.blur()),
                accessibilityLabel(placeholder),
                foregroundStyle(colors.ink),
              ]}
            />
            {value ? (
              <Button
                label="ล้างคำค้นหา"
                systemImage="xmark.circle.fill"
                onPress={clear}
                modifiers={[
                  buttonStyle('plain'),
                  labelStyle('iconOnly'),
                  frame({ width: 36, height: 36 }),
                  tint(colors.inkMuted),
                ]}
              />
            ) : null}
          </HStack>

          {/* Cancel Button (High contrast, never muddy blue) */}
          {showCancelButton && (focused || Boolean(value)) ? (
            <Button
              label="ยกเลิก"
              onPress={handleCancel}
              modifiers={[
                buttonStyle('plain'),
                frame({ minWidth: 44, minHeight: 44 }),
                padding({ horizontal: 4 }),
                tint(colors.ink),
              ]}
            />
          ) : null}
        </HStack>
      </Host>
    </View>
  );
});

export default SearchField;

const styles = StyleSheet.create({
  root: {
    minHeight: 48,
    width: '100%',
  },
  host: {
    minHeight: 48,
    width: '100%',
  },
});
