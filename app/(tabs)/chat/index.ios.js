import React from 'react';
import { Stack } from 'expo-router';
import ChatScreen from '../../../src/screens/ChatScreen.ios';

export default function ChatRoute() {
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => null,
          headerShown: true,
          title: 'ข้อความ',
          headerTransparent: false,
          headerLargeTitle: false,
        }}
      />
      <ChatScreen />
    </>
  );
}
