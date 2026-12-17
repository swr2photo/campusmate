import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, StyleSheet, View } from 'react-native';
import Text from './AppText';
import FeatureIcon from './FeatureIcon';
import NativeCard from './NativeCard';
import { Pressable } from './NativePressable';
import { GlassBackground, useLiquidGlass, useSheetGlassTint } from './LiquidGlassSurface';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getPendingApprovals, respondToApproval } from '../services/mfaService';
import { RUST_BACKEND } from '../services/rust/backend';
import { onBackendChange } from '../services/rust/events';
import { radius, shadow, spacing, type, useTheme } from '../theme';

export default function MfaApprovalHost() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const glass = useLiquidGlass();
  const glassTint = useSheetGlassTint();
  const { showToast } = useToast();

  const uid = user?.id || user?.uid || '';
  const [approvals, setApprovals] = useState([]);
  const [submitting, setSubmitting] = useState('');
  const [errorText, setErrorText] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const dismissedRef = useRef(new Set());
  const inFlightRef = useRef(false);
  const queuedRefreshRef = useRef(false);
  const ownerRef = useRef(uid);
  ownerRef.current = uid;

  const refresh = useCallback(async () => {
    if (!RUST_BACKEND || !uid) return;
    if (inFlightRef.current) {
      queuedRefreshRef.current = true;
      return;
    }
    inFlightRef.current = true;
    try {
      const list = await getPendingApprovals();
      if (ownerRef.current !== uid) return;
      const filtered = list.filter((item) => item?.id && !dismissedRef.current.has(item.id));
      setApprovals(filtered);
    } catch {
      // Quietly ignore transient offline checks; next SSE/foreground trigger retries.
    } finally {
      inFlightRef.current = false;
      if (queuedRefreshRef.current && ownerRef.current === uid) {
        queuedRefreshRef.current = false;
        void refresh();
      }
    }
  }, [uid]);

  useEffect(() => {
    dismissedRef.current.clear();
    queuedRefreshRef.current = false;
    setApprovals([]);
    setSubmitting('');
    setErrorText('');
    if (!RUST_BACKEND || !uid) return undefined;

    void refresh();
    const stopEvents = onBackendChange('mfa', (event) => {
      // Clear dismissed flag when a resent approval or push tap targets this approvalId.
      if (event?.id) dismissedRef.current.delete(event.id);
      void refresh();
    });
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      stopEvents();
      appSub.remove();
    };
  }, [uid, refresh]);

  const active = approvals[0] || null;
  const activeExpiresAt = active?.expiresAt ? new Date(active.expiresAt).getTime() : 0;

  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (activeExpiresAt > 0 && current >= activeExpiresAt) {
        dismissedRef.current.add(active.id);
        setApprovals((prev) => prev.filter((item) => item.id !== active.id));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [active, activeExpiresAt]);

  const handleRespond = async (decision) => {
    if (!active || submitting) return;
    const targetId = active.id;
    setSubmitting(decision);
    setErrorText('');
    try {
      await respondToApproval(targetId, decision);
      if (ownerRef.current !== uid) return;
      dismissedRef.current.add(targetId);
      setApprovals((prev) => prev.filter((item) => item.id !== targetId));
      showToast?.(
        decision === 'approve'
          ? 'อนุญาตการเข้าสู่ระบบเรียบร้อยแล้ว'
          : 'ปฏิเสธคำขอยืนยันแล้ว แนะนำให้เปลี่ยนรหัสผ่านหากไม่ใช่คุณ',
        decision === 'approve' ? 'success' : 'info',
      );
    } catch (err) {
      if (ownerRef.current !== uid) return;
      const msg = err?.message || 'ส่งคำตอบไม่สำเร็จ กรุณาลองใหม่';
      setErrorText(msg);
      if (err?.code === 'failed-precondition' || err?.code === 'deadline-exceeded' || err?.code === 'not-found') {
        dismissedRef.current.add(targetId);
        setApprovals((prev) => prev.filter((item) => item.id !== targetId));
      }
    } finally {
      if (ownerRef.current === uid) setSubmitting('');
    }
  };

  if (!active) return null;

  const secondsLeft = activeExpiresAt > 0 ? Math.max(0, Math.ceil((activeExpiresAt - now) / 1000)) : 0;
  const isDisable = active.kind === 'disable';

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!submitting) {
          dismissedRef.current.add(active.id);
          setApprovals((prev) => prev.filter((item) => item.id !== active.id));
        }
      }}
    >
      <View style={styles.backdrop}>
        <NativeCard
          style={[
            styles.card,
            glass
              ? { backgroundColor: 'transparent', borderColor: 'transparent' }
              : { backgroundColor: colors.card, borderColor: colors.line },
          ]}
        >
          <GlassBackground style={{ borderRadius: radius.xl || 20 }} tintColor={glassTint} />
          <View style={styles.header}>
            <View style={styles.badge}>
              <FeatureIcon color={colors.ink} name="shield.lefthalf.filled" size={28} />
            </View>
            <Text style={[styles.title, { color: colors.ink }]}>
              {isDisable ? 'ยืนยันการปิดระบบ 2FA?' : 'ยืนยันการเข้าสู่ระบบ CampusMate?'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.inkMuted }]}>
              {isDisable
                ? 'มีคำขอปิดการยืนยันสองชั้นสำหรับบัญชีของคุณ'
                : 'มีคำขอเข้าสู่ระบบด้วยบัญชี CampusMate จากอุปกรณ์อื่น'}
            </Text>
          </View>

          <View style={[styles.infoBox, { backgroundColor: colors.surfaceRaised, borderColor: colors.line }]}>
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, { color: colors.inkMuted }]}>อุปกรณ์ที่ร้องขอ</Text>
              <Text style={[styles.infoValue, { color: colors.ink }]} numberOfLines={2}>
                {active.clientLabel || 'เว็บเบราว์เซอร์หรืออุปกรณ์อื่น'}
              </Text>
            </View>
            <View style={[styles.infoRow, { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
              <Text style={[styles.infoLabel, { color: colors.inkMuted }]}>บัญชี</Text>
              <Text style={[styles.infoValue, { color: colors.ink }]} numberOfLines={1}>
                {user?.email || '-'}
              </Text>
            </View>
            <View style={[styles.infoRow, { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
              <Text style={[styles.infoLabel, { color: colors.inkMuted }]}>เวลาที่เหลือ</Text>
              <Text style={[styles.infoValue, { color: colors.primary }]}>
                {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')} นาที
              </Text>
            </View>
          </View>

          <Text style={[styles.warning, { color: colors.danger }]}>
            หากคุณไม่ได้เป็นผู้ทำรายการนี้ กรุณากด “ปฏิเสธ” ทันที
          </Text>

          {errorText ? (
            <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.danger }]}>
              {errorText}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="ปฏิเสธคำขอยืนยัน"
              disabled={Boolean(submitting)}
              onPress={() => void handleRespond('deny')}
              style={({ pressed }) => [
                styles.btnDeny,
                { borderColor: colors.danger, backgroundColor: colors.dangerSoft || 'rgba(239,68,68,0.1)' },
                pressed && styles.pressed,
                Boolean(submitting) && { opacity: 0.6 },
              ]}
            >
              {submitting === 'deny' ? (
                <ActivityIndicator size="small" color={colors.danger} />
              ) : (
                <Text style={[styles.btnText, { color: colors.danger }]}>ปฏิเสธ</Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="อนุญาตคำขอยืนยัน"
              disabled={Boolean(submitting)}
              onPress={() => void handleRespond('approve')}
              style={({ pressed }) => [
                styles.btnApprove,
                { backgroundColor: colors.primary },
                pressed && styles.pressed,
                Boolean(submitting) && { opacity: 0.6 },
              ]}
            >
              {submitting === 'approve' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={[styles.btnText, { color: '#FFFFFF' }]}>อนุญาต</Text>
              )}
            </Pressable>
          </View>
        </NativeCard>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: spacing.lg,
  },
  card: {
    ...shadow.card,
    width: '100%',
    maxWidth: 400,
    borderRadius: radius.xl || 20,
    borderWidth: 1,
    padding: spacing.xl,
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  badge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 4,
  },
  infoBox: {
    borderRadius: radius.md || 12,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 12,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  infoValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
  },
  warning: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 12,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 10,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  btnDeny: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.md || 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnApprove: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.md || 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: {
    fontSize: 15,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.78,
  },
});
