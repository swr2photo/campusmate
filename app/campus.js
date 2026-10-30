import React from 'react';
import { Stack } from 'expo-router';
import CampusPickerScreen from '../src/screens/CampusPickerScreen';

export default function CampusRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: true, headerBackTitle: 'โปรไฟล์', title: 'วิทยาเขตของฉัน' }} />
      <CampusPickerScreen />
    </>
  );
}
