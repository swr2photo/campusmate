import React, { useCallback } from 'react';
import { router, Stack } from 'expo-router';
import ProfilePhotosScreen from '../src/screens/ProfilePhotosScreen';

export default function ProfilePhotosRoute() {
  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/me');
  }, []);

  return (
    <>
      {/* Native bar: iOS UINavigationBar, Android glass header. The screen adds Save/Done. */}
      <Stack.Screen options={{ headerShown: true, title: 'รูปภาพของฉัน', headerBackTitle: 'โปรไฟล์', gestureEnabled: false }} />
      <ProfilePhotosScreen onClose={close} />
    </>
  );
}
