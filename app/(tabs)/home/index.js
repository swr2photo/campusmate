import { Pressable } from '../../../src/components/NativePressable';
import NotificationBell from '../../../src/components/NotificationBell';
import { Platform, View } from 'react-native';
import React from 'react';

import { router, Stack } from 'expo-router';
import HomeScreen, { USE_EXPO_GO_HOME } from '../../../src/screens/HomeScreenEntry';
import FeatureIcon from '../../../src/components/FeatureIcon';
import { useTheme } from '../../../src/theme';
import { TourTarget } from '../../../src/context/AppTourContext';
import { StartupPhase } from '../../../src/components/StartupDiagnostics';

export default function HomeRoute() {
  const { colors } = useTheme();
  return (
    <>
      {__DEV__ ? <StartupPhase phase="home-mounted" /> : null}
      <Stack.Screen
        options={{
          title: 'หาเพื่อน',
          // The SwiftUI scene owns its header; Expo Go's RN scene uses this
          // stack header so the bell and matching filters remain available.
          headerShown: Platform.OS !== 'ios' || USE_EXPO_GO_HOME,
          headerTransparent: false,
          headerLargeTitle: false,
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <NotificationBell />
            <TourTarget id="home.filters">
            <Pressable
              accessibilityLabel="ตั้งค่าการจับคู่"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => router.push('/matching-filters')}
              style={{ minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <FeatureIcon color={colors.ink} name="slider.horizontal.3" size={20} />
            </Pressable>
            </TourTarget>
            </View>
          ),
        }}
      />
      <HomeScreen />
    </>
  );
}
