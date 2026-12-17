import React from 'react';
import { Platform, View } from 'react-native';
import { Host, Slider, Switch } from '@expo/ui';
import { useTheme } from '../theme';

export function FilterSlider({ value, onValueChange, min, max, step = 1, disabled = false, testID, label }) {
  const { colors, isDark } = useTheme();
  // On Android Jetpack Compose Material 3 Slider, passing step=1 across a large
  // range (e.g. 1..100) renders 98 overlapping stop dots on the track. Use a
  // continuous native track and quantize in JS so the slider stays sleek.
  const denseStepsOnAndroid = Platform.OS === 'android' && step > 0 && (max - min) / step > 10;
  const nativeStep = denseStepsOnAndroid ? undefined : step;
  const handleValueChange = (next) => {
    if (disabled) return;
    if (denseStepsOnAndroid && step > 0) {
      const snapped = Math.min(max, Math.max(min, Math.round((next - min) / step) * step + min));
      onValueChange?.(snapped);
      return;
    }
    onValueChange?.(next);
  };
  return <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityState={{ disabled }} accessibilityValue={{ min, max, now: value }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={({ nativeEvent }) => {
    if (disabled) return;
    if (nativeEvent.actionName === 'increment') onValueChange(Math.min(max, value + step));
    if (nativeEvent.actionName === 'decrement') onValueChange(Math.max(min, value - step));
  }}>
    <Host importantForAccessibility="no-hide-descendants" colorScheme={isDark ? 'dark' : 'light'} seedColor={colors.primary} ignoreSafeArea="all" style={{ width: '100%', height: 44 }}>
      <Slider value={value} onValueChange={handleValueChange} min={min} max={max} step={nativeStep} disabled={disabled} testID={testID} />
    </Host>
  </View>;
}

export function FilterSwitch({ value, onValueChange, disabled = false, testID, label }) {
  const { colors, isDark } = useTheme();
  return <View accessible accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value, disabled }} onAccessibilityTap={() => { if (!disabled) onValueChange(!value); }} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={({ nativeEvent }) => { if (!disabled && nativeEvent.actionName === 'activate') onValueChange(!value); }}>
    <Host importantForAccessibility="no-hide-descendants" colorScheme={isDark ? 'dark' : 'light'} seedColor={colors.primary} ignoreSafeArea="all" style={{ width: 56, height: 38 }}>
      <Switch value={value} onValueChange={onValueChange} disabled={disabled} testID={testID} />
    </Host>
  </View>;
}
