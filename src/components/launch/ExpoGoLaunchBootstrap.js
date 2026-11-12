import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  AccessibilityInfo,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { finishLaunch, launchHolds, useLaunchFinished, useLaunchHolds } from './launchState';
import { useTheme } from '../../theme';

const MIN_INTRO_MS = 450;
const SETTLE_GAP_MS = 80;
const HINT_AFTER_MS = 1400;
const FAILSAFE_MS = 2000;
const LOGO = require('../../../assets/icon.png');

/**
 * Expo Go cold-start only: static native views, no Worklets graph and no
 * LaunchScene decorations. Installed clients keep LaunchOverlay.js.
 */
export default function ExpoGoLaunchBootstrap() {
  const { colors, isDark } = useTheme();
  const finished = useLaunchFinished();
  const holds = useLaunchHolds();
  const mountedAt = useRef(Date.now());
  const finishedRef = useRef(false);
  const reduceMotionRef = useRef(false);
  const [hint, setHint] = useState(false);
  const [exiting, setExiting] = useState(false);
  const backgroundColor = isDark ? '#0B1020' : '#F5FAFF';

  const safeFinish = React.useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
    finishLaunch();
  }, []);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => { if (alive) reduceMotionRef.current = Boolean(enabled); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setHint(true), HINT_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = setTimeout(safeFinish, FAILSAFE_MS);
    return () => clearTimeout(timer);
  }, [safeFinish]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && !finishedRef.current) {
        setExiting(true);
        safeFinish();
      }
    });
    return () => subscription.remove();
  }, [safeFinish]);

  useEffect(() => {
    if (finished || exiting || holds > 0) return undefined;
    const elapsed = Date.now() - mountedAt.current;
    const wait = Math.max(SETTLE_GAP_MS, (reduceMotionRef.current ? 0 : MIN_INTRO_MS) - elapsed);
    const timer = setTimeout(() => {
      if (launchHolds() > 0) return;
      setExiting(true);
      // No animation to wait for. Finish in this callback: an exiting-state
      // update cleans this effect up and would cancel a second exit timer.
      safeFinish();
    }, wait);
    return () => {
      clearTimeout(timer);
    };
  }, [exiting, finished, holds, safeFinish]);

  if (finished) return null;

  return (
    <View
      accessibilityLabel="กำลังเปิด CampusMate"
      accessibilityViewIsModal
      onLayout={() => { SplashScreen.hideAsync().catch(() => {}); }}
      pointerEvents={exiting || finished ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor }]}
    >
      <View style={styles.center}>
        <Image accessibilityIgnoresInvertColors source={LOGO} style={styles.logo} />
        <Text style={[styles.title, { color: colors.ink || (isDark ? '#F5FAFF' : '#0B1020') }]}>
          CampusMate
        </Text>
        {hint && !exiting ? (
          <Text style={[styles.hint, { color: colors.inkSoft || (isDark ? '#A8B3C7' : '#5B6B82') }]}>
            กำลังเตรียมพื้นที่ของคุณ
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { zIndex: 1000, elevation: 1000, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', gap: 12, paddingHorizontal: 24 },
  logo: { width: 88, height: 88, borderRadius: 22 },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: 0.2 },
  hint: { fontSize: 14, marginTop: 4 },
});
