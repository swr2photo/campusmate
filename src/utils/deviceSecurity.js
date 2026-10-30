import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';

/**
 * Known paths indicating root / jailbreak environment
 */
const ANDROID_ROOT_PATHS = [
  '/system/app/Superuser.apk',
  '/sbin/su',
  '/system/bin/su',
  '/system/xbin/su',
  '/data/local/xbin/su',
  '/data/local/bin/su',
  '/system/sd/xbin/su',
  '/system/bin/failsafe/su',
  '/data/local/su',
  '/system/xbin/daemonsu',
  '/system/etc/init.d/99SuperSUDaemon',
  '/dev/com.koushikdutta.superuser.daemon/',
];

const ANDROID_ROOT_PACKAGES = [
  'com.noshufou.android.su',
  'com.thirdparty.superuser',
  'eu.chainfire.supersu',
  'com.koushikdutta.superuser',
  'com.topjohnwu.magisk',
];

const IOS_JAILBREAK_PATHS = [
  '/Applications/Cydia.app',
  '/Library/MobileSubstrate/MobileSubstrate.dylib',
  '/bin/bash',
  '/usr/sbin/sshd',
  '/etc/apt',
  '/private/var/lib/apt/',
  '/private/var/lib/cydia',
  '/Applications/Sileo.app',
  '/Applications/Zebra.app',
];

/**
 * Check if the current device environment exhibits signs of root, jailbreak, or tampering.
 * Safe to call at startup; non-blocking and handles permission denials gracefully.
 */
export async function checkDeviceSecurity() {
  const result = {
    isSecure: true,
    isRooted: false,
    isJailbroken: false,
    isEmulator: false,
    issues: [],
  };

  try {
    if (Platform.OS === 'android') {
      // Check known root binary paths
      for (const path of ANDROID_ROOT_PATHS) {
        try {
          const info = await FileSystem.getInfoAsync(path);
          if (info.exists) {
            result.isRooted = true;
            result.isSecure = false;
            result.issues.push(`Suspicious binary detected: ${path}`);
            break;
          }
        } catch {
          // Access restricted or file not found — expected on secure devices
        }
      }
    } else if (Platform.OS === 'ios') {
      // Check known jailbreak files
      for (const path of IOS_JAILBREAK_PATHS) {
        try {
          const info = await FileSystem.getInfoAsync(path);
          if (info.exists) {
            result.isJailbroken = true;
            result.isSecure = false;
            result.issues.push(`Jailbreak indicator detected: ${path}`);
            break;
          }
        } catch {
          // Expected on sandboxed iOS devices
        }
      }
    }
  } catch (err) {
    // Fail-open for checking errors so normal users are never falsely locked out
    console.warn('[SecurityCheck] Error evaluating device security:', err?.message);
  }

  return result;
}
