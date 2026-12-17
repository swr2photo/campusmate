import { Pressable } from '../../../src/components/NativePressable';
import React from 'react';
import { Stack, useRouter } from 'expo-router';
import MeetupScreen from '../../../src/screens/MeetupScreen.ios';
import { useToast } from '../../../src/context/ToastContext';
import FeatureIcon from '../../../src/components/FeatureIcon';
import { useTheme } from '../../../src/theme';


export default function MeetupRoute() {
  const { showToast } = useToast();
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <>
      <Stack.Screen options={{
        title: 'กิจกรรม', headerShown: true, headerTransparent: false, headerLargeTitle: false,
        headerRight: () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ประวัติการนัดหมาย"
            onPress={() => router.push('/appointments')}
            style={({ pressed }) => ({ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
          >
            <FeatureIcon name="calendar.badge.clock" color={colors.ink} size={22} />
          </Pressable>
        ),
      }} />
      <MeetupScreen onToast={showToast} />
    </>
  );
}
