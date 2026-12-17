import { requireOptionalNativeModule } from 'expo';
import { useEffect } from 'react';
import { Platform } from 'react-native';

// Android only. Null on iOS/web and on Android builds made before this module
// existed (an OTA update can reach those), which keep the system's look.
const NativeNavigationBar = Platform.OS === 'android' ? requireOptionalNativeModule('SystemNavigationBar') : null;

/**
 * Makes the Android navigation bar (3-button contrast scrim and button color)
 * follow the app's own light/dark theme instead of the phone's. `style` uses
 * expo-status-bar's naming: 'light' = light buttons on a dark bar, 'dark' =
 * dark buttons on a light bar. Mount once, at the root, next to <StatusBar>.
 */
export function SystemNavigationBar({ style }) {
  useEffect(() => {
    if (style !== 'light' && style !== 'dark') return;
    NativeNavigationBar?.setStyle(style).catch(() => {});
  }, [style]);
  return null;
}
