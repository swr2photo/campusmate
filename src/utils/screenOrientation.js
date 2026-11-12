import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';

let isLocking = false;
let hasLocked = false;

/**
 * Safely enforces portrait orientation lock on handheld mobile devices (iOS & Android).
 * Uses requireOptionalNativeModule to ensure that if the current app binary does not
 * include the compiled native module, it degrades gracefully without crashing the app on startup.
 */
export async function enforcePhonePortraitLock() {
  // On iOS, orientation is configured at project level in app.json ("orientation": "portrait")
  // and enforced natively by iOS Info.plist. Calling lockAsync imperatively on iOS
  // triggers UIKit geometry update exceptions that crash on iPhones.
  if (Platform.OS === 'ios') return;
  if (Platform.OS !== 'android') return;
  if (hasLocked || isLocking) return;

  isLocking = true;
  try {
    const NativeModule = typeof requireOptionalNativeModule === 'function'
      ? requireOptionalNativeModule('ExpoScreenOrientation')
      : null;
    if (NativeModule && typeof NativeModule.lockAsync === 'function') {
      // Resolve the public enum only after verifying the native module exists.
      // Numeric 1 is ALL, not PORTRAIT_UP, in the installed Expo SDK.
      const { lockAsync, OrientationLock } = require('expo-screen-orientation');
      await lockAsync(OrientationLock.PORTRAIT_UP);
      hasLocked = true;
    }
  } catch (error) {
    // Non-fatal - app.json orientation: portrait and AndroidManifest.xml enforce it at OS level
  } finally {
    isLocking = false;
  }
}
