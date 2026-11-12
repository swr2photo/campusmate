import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { Pressable } from './NativePressable';
import Text from './AppText';
import FeatureIcon from './FeatureIcon';
import SlideUpSheet from './sheets/SlideUpSheet';
import { useAuth } from '../context/AuthContext';
import { useAppProfile } from '../context/AppContext';
import { useCall } from '../context/CallContext';
import { isMainTabPath } from '../context/AppTourContext';
import { useLaunchFinished } from './launch/launchState';
import { hasPendingAlerts, subscribeAlerts } from '../utils/appAlert';
import { useAnyOverlayActive, useOverlayGate } from '../utils/overlayGate';
import { useTheme } from '../theme';
import {
  detectRestoreOffer,
  isRestoreOfferSnoozed,
  keyBackupAvailable,
  lockFromStatus,
  snoozeRestoreOffer,
  subscribeRestoreOffer,
} from '../services/keyBackupFlow';

const OVERLAY_KEY = 'keyRestore';
const KEY_COLOR = '#18A878';

/**
 * Startup restore offer for a signed-in device that lacks its E2EE chat key
 * while the account already has a PIN backup on the server.
 *
 * Detection runs as soon as the user id is known (before AppContext's 3.5s
 * deferred task creates a fresh device key) so the "this device had no key"
 * marker is persisted first. The sheet itself waits until the launch overlay
 * finishes and the user is on the main tabs with no competing modal.
 */
export default function KeyRestorePrompt() {
  const { user, isLoggedIn } = useAuth();
  const { profile } = useAppProfile();
  const { isCallActive } = useCall();
  const pathname = usePathname();
  const launchFinished = useLaunchFinished();
  const alertsPending = useSyncExternalStore(subscribeAlerts, hasPendingAlerts, hasPendingAlerts);
  const otherOverlay = useAnyOverlayActive(OVERLAY_KEY);
  const { colors, isDark } = useTheme();

  const userId = isLoggedIn ? (user?.id || user?.uid || null) : null;
  const [offerState, setOfferState] = useState({ uid: null, offer: false, status: null });
  const [snoozed, setSnoozed] = useState(false);
  const [closing, setClosing] = useState(false);
  const navigateOnDismiss = useRef(false);

  const checkOffer = useCallback(async (uid) => {
    if (!uid || !keyBackupAvailable()) {
      setOfferState({ uid: null, offer: false, status: null });
      return;
    }
    try {
      const result = await detectRestoreOffer(uid);
      setOfferState((prev) => (
        prev.uid === uid && prev.offer === Boolean(result.offer) && prev.status === (result.status || null)
          ? prev
          : { uid, offer: Boolean(result.offer), status: result.status || null }
      ));
    } catch {
      // Offline at startup: the local marker is already saved for the next foreground check.
    }
  }, []);

  useEffect(() => {
    navigateOnDismiss.current = false;
    if (!userId || !keyBackupAvailable()) {
      setOfferState({ uid: null, offer: false, status: null });
      setSnoozed(false);
      return undefined;
    }
    setSnoozed(isRestoreOfferSnoozed(userId));
    void checkOffer(userId);

    const unsubscribeOffer = subscribeRestoreOffer((changedUid) => {
      if (String(changedUid) !== String(userId)) return;
      setSnoozed(isRestoreOfferSnoozed(userId));
      void checkOffer(userId);
    });

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkOffer(userId);
    });

    return () => {
      unsubscribeOffer();
      subscription.remove();
    };
  }, [checkOffer, userId]);

  const activeOffer = Boolean(userId) && offerState.uid === userId && offerState.offer && !snoozed;
  const visible = activeOffer
    && launchFinished
    && isMainTabPath(pathname)
    && Boolean(profile)
    && profile?.id === userId
    && !profile?.isNewUser
    && !isCallActive
    && !alertsPending
    && !otherOverlay
    && !closing;

  useOverlayGate(OVERLAY_KEY, visible);

  const handleLater = () => {
    navigateOnDismiss.current = false;
    if (userId) snoozeRestoreOffer(userId);
  };

  const handleRestoreNow = () => {
    navigateOnDismiss.current = true;
    setClosing(true);
  };

  const handleDismissed = () => {
    if (!navigateOnDismiss.current) return;
    navigateOnDismiss.current = false;
    if (userId) snoozeRestoreOffer(userId);
    router.push('/chat-key-backup');
  };

  if (!activeOffer) return null;

  const lock = lockFromStatus(offerState.status);

  return (
    <SlideUpSheet
      accessibilityLabel="กู้คืนกุญแจแชตของคุณ"
      onClose={handleLater}
      onDismissed={handleDismissed}
      visible={visible}
    >
      <ScrollView bounces={false} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.body}>
          <View style={[styles.iconCircle, { backgroundColor: isDark ? 'rgba(24,168,120,0.18)' : 'rgba(24,168,120,0.12)' }]}>
            <FeatureIcon color={KEY_COLOR} name="key.fill" size={28} />
          </View>

          <View style={styles.copy}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
              กู้คืนกุญแจแชตของคุณ
            </Text>
            <Text style={[styles.message, { color: colors.inkMuted }]}>
              บัญชีนี้มีข้อมูลสำรองกุญแจแชตที่เข้ารหัสไว้ กรอกรหัส PIN 6 หลักที่ตั้งไว้เพื่อให้เครื่องนี้อ่านข้อความแชตเดิมได้ทันที
            </Text>
          </View>

          {lock ? (
            <View style={[styles.lockBanner, { backgroundColor: isDark ? 'rgba(255,200,89,0.12)' : '#FFF6E5' }]}>
              <FeatureIcon color={isDark ? '#FFC859' : '#9A5B00'} name="lock.fill" size={14} />
              <Text style={[styles.lockText, { color: isDark ? '#FFC859' : '#7A4800' }]}>{lock.message}</Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              accessibilityLabel="ใส่รหัส PIN เพื่อกู้คืนกุญแจแชต"
              accessibilityRole="button"
              onPress={handleRestoreNow}
              style={({ pressed }) => [styles.primaryButton, { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 }]}
            >
              <FeatureIcon color="#FFFFFF" name="key.fill" size={17} />
              <Text style={styles.primaryText}>ใส่รหัส PIN กู้คืน</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="ไว้ทีหลัง"
              accessibilityRole="button"
              onPress={handleLater}
              style={({ pressed }) => [styles.laterButton, pressed && { opacity: 0.7 }]}
            >
              <Text style={[styles.laterText, { color: colors.inkMuted }]}>ไว้ทีหลัง</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SlideUpSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 4 },
  body: { alignItems: 'center', paddingHorizontal: 22, gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' },
  iconCircle: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  copy: { alignItems: 'center', gap: 8, width: '100%' },
  title: { fontSize: 22, fontWeight: '800', textAlign: 'center' },
  message: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  lockBanner: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  lockText: { flex: 1, fontSize: 13, fontWeight: '700', lineHeight: 19 },
  actions: { alignSelf: 'stretch', gap: 4, marginTop: 4 },
  primaryButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 54, borderRadius: 27 },
  primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  laterButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  laterText: { fontSize: 15, fontWeight: '700' },
});
