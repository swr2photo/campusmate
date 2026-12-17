import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '../../../src/theme';
import { androidLargeTitleHeaderOptions } from '../../../src/components/GlassStackHeader';

export default function MeLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        ...androidLargeTitleHeaderOptions,
        headerShown: true,
        headerShadowVisible: false,
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: colors.canvas },
        headerTitleStyle: { color: colors.ink, fontWeight: 'normal' , fontFamily: 'NotoSansThai_600SemiBold', fontSize: 18 },
        contentStyle: { backgroundColor: colors.canvas },
      }}
    />
  );
}
