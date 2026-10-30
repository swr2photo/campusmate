import React, { useCallback } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import ProfileFieldScreen, { profileFieldTitle } from '../src/screens/ProfileFieldScreen';
import { useToast } from '../src/context/ToastContext';

export default function ProfileFieldRoute() {
  const { showToast } = useToast();
  const params = useLocalSearchParams();
  const field = typeof params.field === 'string' ? params.field : '';
  const card = typeof params.card === 'string' ? params.card : '';
  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/me');
  }, []);

  return (
    <>
      <Stack.Screen options={{ headerShown: true, headerBackTitle: 'โปรไฟล์', title: profileFieldTitle(field, card) }} />
      <ProfileFieldScreen card={card} field={field} onDone={close} onToast={showToast} />
    </>
  );
}
