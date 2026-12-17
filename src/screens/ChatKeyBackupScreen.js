import React, { forwardRef, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Text, { AppTextInput as TextInput } from '../components/AppText';
import {
  SettingsDescription, SettingsFrame, SettingsGroup, SettingsRow, SettingsSection, useSettingsPalette,
} from '../components/settings-primitives';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useToast } from '../context/ToastContext';
import {
  PIN_LENGTH, attemptsMessage, createBackupFromPin, declineRestore, describeRecoveryError, formatWait, keyBackupAvailable,
  loadKeyBackupState, lockFromStatus, restoreFromPin, sanitizePinInput,
} from '../services/keyBackupFlow';

const KEY_COLOR = '#18A878';

function noticeColors(isDark) {
  // Darker than SETTINGS_RED so small text keeps 4.5:1 on the light card.
  return { error: isDark ? '#FF6B60' : '#C62828', success: isDark ? '#3DD68C' : '#0B7A55' };
}

const PinField = forwardRef(function PinField({ label, value, onChange, editable = true, onSubmit, last = false }, ref) {
  const palette = useSettingsPalette();
  return (
    <View style={[styles.field, !last && { borderBottomColor: palette.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <Text importantForAccessibility="no" style={[styles.fieldLabel, { color: palette.muted }]}>{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={`ตัวเลข ${PIN_LENGTH} หลัก`}
        autoComplete="off"
        autoCorrect={false}
        contextMenuHidden
        editable={editable}
        importantForAutofill="no"
        keyboardType="number-pad"
        maxLength={PIN_LENGTH}
        onChangeText={(text) => onChange(sanitizePinInput(text))}
        onSubmitEditing={onSubmit}
        placeholder="••••••"
        placeholderTextColor={palette.muted}
        returnKeyType="done"
        secureTextEntry
        style={[
          styles.pinInput,
          {
            backgroundColor: palette.surfaceRaised,
            borderColor: palette.line,
            color: palette.text,
          },
        ]}
        textContentType="none"
        value={value}
      />
    </View>
  );
});

function Notice({ tone, children }) {
  const palette = useSettingsPalette();
  if (!children) return null;
  const color = tone === 'muted' ? palette.muted : noticeColors(palette.isDark)[tone] || palette.text;
  return (
    <Text
      accessibilityLiveRegion="polite"
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      style={[styles.notice, { color }, tone === 'muted' && styles.noticeMuted]}
    >
      {children}
    </Text>
  );
}

export default function ChatKeyBackupScreen() {
  const { user } = useAuth();
  const userId = user?.id || user?.uid || null;
  const { confirm } = useConfirm();
  const { showToast } = useToast();

  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [lock, setLock] = useState(null);
  const [busy, setBusy] = useState('');
  // PIN digits live only in this screen's state and are cleared after every
  // attempt, when the app leaves the foreground and when the account changes.
  const [restorePin, setRestorePin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [restoreNotice, setRestoreNotice] = useState(null);
  const [backupNotice, setBackupNotice] = useState(null);
  const confirmRef = useRef(null);
  const live = useRef(true);
  const owner = useRef(userId);
  owner.current = userId;

  const clearPins = useCallback(() => {
    setRestorePin('');
    setNewPin('');
    setConfirmPin('');
  }, []);

  const reload = useCallback(async () => {
    const uid = owner.current;
    if (!uid) return null;
    try {
      const next = await loadKeyBackupState(uid);
      if (!live.current || owner.current !== uid) return null;
      setState(next);
      setLoadError('');
      setLock(lockFromStatus(next.status));
      return next;
    } catch (error) {
      if (live.current && owner.current === uid) setLoadError(error?.message || 'โหลดข้อมูลสำรองกุญแจไม่สำเร็จ');
      return null;
    }
  }, []);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  useEffect(() => {
    clearPins();
    setState(null);
    setRestoreNotice(null);
    setBackupNotice(null);
    if (userId && keyBackupAvailable()) void reload();
  }, [clearPins, reload, userId]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') clearPins();
    });
    return () => subscription.remove();
  }, [clearPins]);

  // While locked, keep the wait current and look again once it has passed.
  useEffect(() => {
    if (!lock) return undefined;
    const timer = setInterval(() => {
      if (Date.now() >= lock.until) void reload();
      else setLock(lockFromStatus({ isLocked: true, lockedUntil: lock.until }));
    }, 30_000);
    return () => clearInterval(timer);
  }, [lock, reload]);

  const announce = (message) => {
    if (message) AccessibilityInfo.announceForAccessibility?.(message);
  };

  const restore = async () => {
    if (busy || restorePin.length !== PIN_LENGTH || lock || !userId) return;
    const pin = restorePin;
    setRestorePin('');
    setRestoreNotice(null);
    setBusy('restore');
    try {
      const result = await restoreFromPin(pin, userId);
      if (!live.current) return;
      const message = result.published
        ? 'กู้คืนกุญแจแชตแล้ว แชตที่เข้ารหัสเดิมจะอ่านได้บนเครื่องนี้'
        : 'กู้คืนกุญแจแชตแล้ว แต่ยังลงทะเบียนเครื่องนี้ไม่สำเร็จ ระบบจะลองอีกครั้งเมื่อเปิดแอปครั้งถัดไป';
      showToast?.(message, result.published ? 'success' : 'info');
      setBackupNotice({ tone: 'success', text: message });
      announce(message);
      await reload();
    } catch (error) {
      if (!live.current) return;
      const failure = describeRecoveryError(error);
      if (failure.lock) setLock(failure.lock);
      setRestoreNotice({ tone: 'error', text: failure.message });
      announce(failure.message);
      // The server charged the attempt: show the count it now holds.
      if (failure.kind === 'wrong-pin' || failure.kind === 'locked') await reload();
    } finally {
      if (live.current) setBusy('');
    }
  };

  const decline = async () => {
    if (busy || !userId) return;
    const accepted = await confirm({
      icon: 'key.fill',
      title: 'ไม่กู้คืนกุญแจเดิม?',
      body: 'แชตที่เข้ารหัสไว้ก่อนหน้าจะยังอ่านบนเครื่องนี้ไม่ได้ ข้อมูลสำรองเดิมยังอยู่ จนกว่าคุณจะสำรองกุญแจของเครื่องนี้แทน',
      confirmLabel: 'ไม่กู้คืน',
      destructive: true,
    });
    if (!accepted || !live.current) return;
    setBusy('decline');
    try {
      await declineRestore(userId);
      clearPins();
      setRestoreNotice(null);
      await reload();
    } catch (error) {
      if (live.current) setRestoreNotice({ tone: 'error', text: error?.message || 'บันทึกไม่สำเร็จ ลองอีกครั้งนะ' });
    } finally {
      if (live.current) setBusy('');
    }
  };

  const backup = async () => {
    if (busy || !userId || newPin.length !== PIN_LENGTH || confirmPin.length !== PIN_LENGTH) return;
    const replacing = state?.status?.hasBackup === true;
    if (replacing) {
      const accepted = await confirm({
        icon: 'key.fill',
        title: 'แทนที่ข้อมูลสำรองเดิม?',
        body: 'รหัส PIN เดิมจะใช้กู้คืนไม่ได้อีก และข้อมูลสำรองจะเป็นกุญแจของเครื่องนี้',
        confirmLabel: 'แทนที่',
        destructive: false,
      });
      if (!accepted || !live.current) return;
    }
    const pin = newPin;
    const confirmation = confirmPin;
    clearPins();
    setBackupNotice(null);
    setBusy('backup');
    try {
      await createBackupFromPin(pin, confirmation, userId);
      if (!live.current) return;
      const message = replacing ? 'เปลี่ยนรหัส PIN และสำรองกุญแจใหม่แล้ว' : 'สำรองกุญแจแชตแล้ว';
      showToast?.(message, 'success');
      setBackupNotice({ tone: 'success', text: message });
      announce(message);
      await reload();
    } catch (error) {
      if (!live.current) return;
      const message = error?.message || 'สำรองกุญแจไม่สำเร็จ ลองอีกครั้งนะ';
      setBackupNotice({ tone: 'error', text: message });
      announce(message);
    } finally {
      if (live.current) setBusy('');
    }
  };

  const status = state?.status;
  const hasBackup = status?.hasBackup === true;
  const wrongTries = hasBackup ? Math.max(0, 5 - Math.floor(Number(status.remainingAttempts) || 0)) : 0;
  const pinMismatch = confirmPin.length === PIN_LENGTH && newPin.length === PIN_LENGTH && confirmPin !== newPin;
  const activeBackupNotice = backupNotice || (pinMismatch ? { tone: 'error', text: 'รหัส PIN ทั้งสองช่องไม่ตรงกัน' } : null);

  let content;
  if (!keyBackupAvailable()) {
    content = (
      <SettingsSection>
        <SettingsGroup><SettingsRow label="สำรองกุญแจแชต" value="ใช้ได้ในแอปบนมือถือ" last /></SettingsGroup>
      </SettingsSection>
    );
  } else if (!state) {
    content = (
      <SettingsSection>
        <SettingsGroup>
          {loadError
            ? <SettingsRow icon="arrow.clockwise" iconColor={KEY_COLOR} label="โหลดอีกครั้ง" onPress={() => void reload()} last />
            : <SettingsRow label="กำลังโหลดข้อมูลสำรอง..." busy last />}
        </SettingsGroup>
      </SettingsSection>
    );
  } else if (state.restorable) {
    content = (
      <>
        <SettingsSection title="กู้คืนกุญแจแชต">
          <SettingsDescription>บัญชีนี้มีข้อมูลสำรองกุญแจแชต ใส่รหัส PIN 6 หลักที่ตั้งไว้ เพื่อให้เครื่องนี้อ่านแชตที่เข้ารหัสเดิมได้</SettingsDescription>
          <SettingsGroup>
            <PinField label="รหัส PIN สำรอง" value={restorePin} onChange={setRestorePin} editable={!busy && !lock} onSubmit={restore} />
            <SettingsRow
              icon="key.fill"
              iconColor={KEY_COLOR}
              label="กู้คืนกุญแจ"
              busy={busy === 'restore'}
              disabled={Boolean(busy) || Boolean(lock) || restorePin.length !== PIN_LENGTH}
              onPress={restore}
              last
            />
          </SettingsGroup>
          <Notice tone="error">{lock?.message}</Notice>
          <Notice tone={restoreNotice?.tone}>{!lock ? restoreNotice?.text : null}</Notice>
          <Notice tone="muted">{!lock && !restoreNotice ? attemptsMessage(status) : null}</Notice>
        </SettingsSection>
        <SettingsSection>
          <SettingsGroup>
            <SettingsRow label="ไม่กู้คืน ใช้กุญแจใหม่ของเครื่องนี้" busy={busy === 'decline'} disabled={Boolean(busy)} danger centered onPress={decline} last />
          </SettingsGroup>
          <SettingsDescription>ถ้าลืมรหัส PIN จะกู้คืนกุญแจเดิมไม่ได้ เลือกไม่กู้คืนแล้วสำรองกุญแจของเครื่องนี้ด้วย PIN ใหม่ได้</SettingsDescription>
        </SettingsSection>
      </>
    );
  } else {
    content = (
      <>
        <SettingsSection title="สถานะ">
          <SettingsGroup>
            <SettingsRow icon="key.fill" iconColor={KEY_COLOR} label="ข้อมูลสำรอง" value={hasBackup ? 'สำรองแล้ว' : 'ยังไม่ได้สำรอง'} last={!lock && !wrongTries} />
            {lock ? <SettingsRow icon="lock.fill" iconColor="#D8901B" label="การกู้คืน" value={`ล็อกอีก ${formatWait(lock.retryAfterMinutes)}`} last={!wrongTries} /> : null}
            {wrongTries ? <SettingsRow icon="exclamationmark.triangle.fill" iconColor="#D8901B" label="กรอก PIN ผิดล่าสุด" value={`${wrongTries} ครั้ง`} last /> : null}
          </SettingsGroup>
          {wrongTries ? <SettingsDescription>มีการกรอกรหัส PIN ผิดตอนกู้คืน ถ้าไม่ใช่คุณ ให้ตั้งรหัส PIN ใหม่ด้านล่าง</SettingsDescription> : null}
        </SettingsSection>
        <SettingsSection title={hasBackup ? 'เปลี่ยนรหัส PIN' : 'ตั้งรหัส PIN สำรอง'}>
          <SettingsGroup>
            <PinField label="รหัส PIN ใหม่ 6 หลัก" value={newPin} onChange={setNewPin} editable={!busy} onSubmit={() => confirmRef.current?.focus()} />
            <PinField ref={confirmRef} label="ยืนยันรหัส PIN" value={confirmPin} onChange={setConfirmPin} editable={!busy} onSubmit={backup} />
            <SettingsRow
              label={hasBackup ? 'บันทึก PIN ใหม่และสำรองอีกครั้ง' : 'สำรองกุญแจ'}
              busy={busy === 'backup'}
              disabled={Boolean(busy) || newPin.length !== PIN_LENGTH || confirmPin.length !== PIN_LENGTH}
              onPress={backup}
              last
            />
          </SettingsGroup>
          <Notice tone={activeBackupNotice?.tone}>{activeBackupNotice?.text}</Notice>
          <SettingsDescription>
            กุญแจแชตของเครื่องนี้จะถูกเข้ารหัสด้วยรหัส PIN บนเครื่องก่อนอัปโหลด ใช้ PIN นี้กู้คืนแชตที่เข้ารหัสเมื่อเปลี่ยนเครื่อง กรอกผิดได้ 5 ครั้ง จากนั้นจะถูกล็อกชั่วคราว ถ้าลืม PIN จะกู้คืนกุญแจไม่ได้
          </SettingsDescription>
        </SettingsSection>
      </>
    );
  }

  return (
    <SettingsFrame title="สำรองกุญแจแชต" detail busy={Boolean(busy)} error={loadError} onClose={() => router.back()}>
      {content}
    </SettingsFrame>
  );
}

const styles = StyleSheet.create({
  field: { paddingVertical: 12, minHeight: 48, gap: 8 },
  fieldLabel: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  pinInput: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 22,
    letterSpacing: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  notice: { fontSize: 14, lineHeight: 21, paddingHorizontal: 16, fontWeight: '500' },
  noticeMuted: { opacity: 0.75, fontWeight: '400' },
});
