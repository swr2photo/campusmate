import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Appearance, StyleSheet } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Constants from 'expo-constants';
import * as SplashScreen from 'expo-splash-screen';
import LaunchScene from './LaunchScene';
import { finishLaunch, launchHolds, useLaunchFinished, useLaunchHolds } from './launchState';
import { useTheme } from '../../theme';

// Long enough for the logo settle, wordmark, and rule to land before the app is revealed.
const MIN_INTRO_MS = 900;
// Boot stages hand over to one another; a short gap is not "ready".
const SETTLE_GAP_MS = 160;
const EXIT_MS = 380;
const HINT_AFTER_MS = 1500;
// Safety cap in case a boot hold never releases (matches profile wait timeout).
const MAX_HOLD_MS = 12000;
const EXIT_EASING = Easing.bezier(0.23, 1, 0.32, 1);

/** The colour the native splash used, so the first JS frame matches it. */
function nativeSplashBackground() {
  const plugin = Constants.expoConfig?.plugins?.find((entry) => Array.isArray(entry) && entry[0] === 'expo-splash-screen');
  const options = plugin?.[1] || {};
  const dark = Appearance.getColorScheme() === 'dark';
  return (dark && options.dark?.backgroundColor) || options.backgroundColor || (dark ? '#0C0F14' : '#F7F7F8');
}

/**
 * Cold-start brand moment, mounted once above the whole app. Placeholders
 * (AppSplashScreen) hold it open; it leaves when nothing waits any more.
 */
export default function LaunchOverlay() {
  const { isDark } = useTheme();
  const reduceMotion = useReducedMotion();
  const finished = useLaunchFinished();
  const holds = useLaunchHolds();
  const exit = useSharedValue(0);
  const mountedAt = useRef(Date.now());
  const [fromColor] = useState(nativeSplashBackground);
  const [exiting, setExiting] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const finishedRef = useRef(false);
  const splashHiddenRef = useRef(false);

  const hideNativeSplash = useCallback(() => {
    if (splashHiddenRef.current) return;
    splashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  const safeFinish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    hideNativeSplash();
    finishLaunch();
  }, [hideNativeSplash]);

  const startExit = useCallback(() => {
    if (finishedRef.current) return;
    setExiting(true);
    const duration = reduceMotion ? 220 : EXIT_MS;
    exit.set(withTiming(1, { duration, easing: EXIT_EASING }, (done) => {
      if (done) scheduleOnRN(safeFinish);
    }));
    setTimeout(safeFinish, duration + 60);
  }, [exit, reduceMotion, safeFinish]);

  useEffect(() => {
    const splashFallback = setTimeout(hideNativeSplash, 120);
    const hintTimer = setTimeout(() => setWaiting(true), HINT_AFTER_MS);
    return () => {
      clearTimeout(splashFallback);
      clearTimeout(hintTimer);
    };
  }, [hideNativeSplash]);

  // Safety cap if a boot hold gets stuck indefinitely: animate out gracefully.
  useEffect(() => {
    const maxTimer = setTimeout(() => {
      startExit();
    }, MAX_HOLD_MS);
    return () => clearTimeout(maxTimer);
  }, [startExit]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && !finishedRef.current) {
        cancelAnimation(exit);
        exit.set(1);
        setExiting(true);
        safeFinish();
      }
    });
    return () => subscription.remove();
  }, [exit, safeFinish]);

  useEffect(() => {
    if (finished || exiting || holds > 0) return undefined;
    const elapsed = Date.now() - mountedAt.current;
    const wait = Math.max(SETTLE_GAP_MS, (reduceMotion ? 0 : MIN_INTRO_MS) - elapsed);
    const timer = setTimeout(() => {
      // A later boot stage may have taken over in the meantime.
      if (launchHolds() > 0) return;
      startExit();
    }, wait);
    return () => clearTimeout(timer);
  }, [exiting, finished, holds, reduceMotion, startExit]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: 1 - exit.get() }));
  if (finished) return null;
  return (
    <Animated.View
      accessibilityLabel="กำลังเปิด CampusMate"
      accessibilityViewIsModal
      pointerEvents={exiting || finished ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, styles.overlay, overlayStyle]}
    >
      <LaunchScene
        exit={exit}
        fromColor={fromColor}
        hint={waiting && !exiting ? 'กำลังเตรียมพื้นที่ของคุณ' : null}
        hintDelay={0}
        isDark={isDark}
        mode="intro"
        onReady={hideNativeSplash}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { zIndex: 1000, elevation: 1000 },
});
