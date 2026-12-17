import { Pressable } from '../components/NativePressable';
import NativeCard from '../components/NativeCard';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Text from '../components/AppText';
import FeatureIcon from '../components/FeatureIcon';
import { useAuth } from '../context/AuthContext';
import { useAppActions, useAppProfile } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { radius, shadow, spacing, type, useTheme } from '../theme';
import {
  maskEmail,
  requestDeletionOtp,
  verifyDeletionOtp,
  verifyUserPassword,
} from '../services/accountSecurityService';
import * as Clipboard from 'expo-clipboard';
import {
  addPasskey,
  confirmTotp,
  disableMfa,
  disableTotp,
  enrollMfa,
  getMfaStatus,
  regenerateRecoveryCodes,
  removePasskey,
  renamePasskey,
  setupTotp,
} from '../services/mfaService';
import { getStudentIdFromEmail } from '../utils/studentId';
import { GlassBackground, useLiquidGlass, useSheetGlassTint } from '../components/LiquidGlassSurface';
import AnalyticsManager from '../services/analyticsManager';
import { SkeletonBox } from '../components/LikesSkeleton';
import QrCodeBox from '../components/QrCodeBox';

export default function AccountSecurityScreen() {
  const { colors } = useTheme();
  const glass = useLiquidGlass();
  const glassTint = useSheetGlassTint();
  const biometricLabel = Platform.OS === 'ios' ? 'Face ID / ลายนิ้วมือ' : 'สแกนใบหน้า / ลายนิ้วมือ';
  const biometricOrLabel = Platform.OS === 'ios' ? 'Face ID หรือลายนิ้วมือ' : 'การสแกนใบหน้าหรือลายนิ้วมือ';
  const { user } = useAuth();
  const { profile } = useAppProfile();
  const { deleteAccount } = useAppActions();
  const { showToast } = useToast();

  const [modalVisible, setModalVisible] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    AnalyticsManager.trackScreen('account-security', {
      strict_masking: 'active',
    });
  }, []);

  // 2FA Passkey (Face ID / Fingerprint) & Authenticator App State
  const [mfaStatus, setMfaStatus] = useState({ enabled: false, available: false, unknown: true });
  const [mfaError, setMfaError] = useState('');
  const [mfaLoading, setMfaLoading] = useState(true);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [enrollModalVisible, setEnrollModalVisible] = useState(false);
  const [enrollPassword, setEnrollPassword] = useState('');
  const [enrollLabel, setEnrollLabel] = useState('');
  const [showEnrollPassword, setShowEnrollPassword] = useState(false);
  const [enrollError, setEnrollError] = useState('');
  // Purpose: 'enroll' | 'add_passkey' | 'add_passkey_hybrid' | 'remove_passkey' | 'codes' | 'totp_setup' | 'totp_disable'
  const [passwordPurpose, setPasswordPurpose] = useState('enroll');
  const [pendingCredTarget, setPendingCredTarget] = useState(null);
  const [totpSetup, setTotpSetup] = useState(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState('');
  const [totpConfirmError, setTotpConfirmError] = useState('');
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameLabel, setRenameLabel] = useState('');
  const [recoveryModalVisible, setRecoveryModalVisible] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState([]);

  const cooldownTimerRef = useRef(null);
  const mfaOwner = user?.id || user?.uid;
  const mfaScope = useRef(mfaOwner); mfaScope.current = mfaOwner;
  const mfaVersion = useRef(0), mfaBusyRef = useRef(false), mfaStatusRequest = useRef(0);

  const email = user?.email || profile?.email || '';
  const studentId = profile?.studentId || getStudentIdFromEmail(email) || '-';

  // Cooldown timer effect
  useEffect(() => {
    if (otpCooldown > 0) {
      cooldownTimerRef.current = setTimeout(() => {
        setOtpCooldown((c) => c - 1);
      }, 1000);
    }
    return () => clearTimeout(cooldownTimerRef.current);
  }, [otpCooldown]);

  const refreshMfaStatus = useCallback(async ({ preserveError = false } = {}) => {
    const version = mfaVersion.current;
    const requestId = ++mfaStatusRequest.current;
    try {
      setMfaLoading(true);
      const status = await getMfaStatus();
      if (mfaScope.current === mfaOwner && mfaVersion.current === version && mfaStatusRequest.current === requestId) { setMfaStatus(status); if (!preserveError) setMfaError(''); }
    } catch (reason) {
      if (mfaScope.current === mfaOwner && mfaVersion.current === version && mfaStatusRequest.current === requestId) {
        setMfaStatus({ enabled: false, available: false, unknown: true });
        setMfaError(reason?.message || 'ตรวจสอบสถานะการยืนยันสองชั้นไม่ได้');
      }
    } finally {
      if (mfaScope.current === mfaOwner && mfaVersion.current === version && mfaStatusRequest.current === requestId) setMfaLoading(false);
    }
  }, [mfaOwner]);

  useEffect(() => {
    mfaVersion.current++; mfaBusyRef.current = false;
    setMfaBusy(false); setMfaError(''); setMfaStatus({ enabled: false, available: false, unknown: true });
    setEnrollModalVisible(false); setEnrollPassword(''); setEnrollLabel(''); setPendingCredTarget(null);
    setTotpSetup(null); setTotpConfirmCode(''); setTotpConfirmError('');
    setRenameTarget(null); setRenameLabel('');
    setRecoveryModalVisible(false); setRecoveryCodes([]);
    void refreshMfaStatus();
    const subscription = AppState.addEventListener('change', value => {
      if (value === 'active' && !mfaBusyRef.current) void refreshMfaStatus();
    });
    return () => { mfaVersion.current++; subscription.remove(); };
  }, [refreshMfaStatus]);

  const openPasswordActionModal = (purpose, target = null) => {
    setPasswordPurpose(purpose);
    setPendingCredTarget(target);
    setEnrollPassword('');
    setEnrollLabel('');
    setShowEnrollPassword(false);
    setEnrollError('');
    setEnrollModalVisible(true);
  };

  const handleOpenEnrollModal = () => openPasswordActionModal('enroll');
  const handleOpenAddPasskeyModal = (hybrid = false) => openPasswordActionModal(hybrid ? 'add_passkey_hybrid' : 'add_passkey');
  const handleOpenCodesModal = () => openPasswordActionModal('codes');

  const handleConfirmPasswordAction = async () => {
    if (mfaBusyRef.current) return;
    mfaBusyRef.current = true;
    mfaStatusRequest.current++; setMfaLoading(false);
    const version = mfaVersion.current;
    setMfaBusy(true);
    setEnrollError('');
    const suppliedPassword = enrollPassword;
    const suppliedLabel = enrollLabel.trim();
    const purpose = passwordPurpose;
    const targetCred = pendingCredTarget;
    try {
      if (purpose === 'codes') {
        const codes = await regenerateRecoveryCodes({ password: suppliedPassword });
        if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
        setEnrollPassword('');
        setEnrollModalVisible(false);
        setRecoveryCodes(codes);
        setRecoveryModalVisible(true);
        showToast?.('สร้างรหัสสำรองชุดใหม่แล้ว รหัสชุดเดิมใช้ไม่ได้อีก', 'success');
      } else if (purpose === 'enroll') {
        const res = await enrollMfa({ password: suppliedPassword, label: suppliedLabel });
        if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
        setEnrollPassword('');
        setEnrollLabel('');
        setEnrollModalVisible(false);
        setMfaStatus({ enabled: true, available: true, credentialCount: 1, usableCredentialCount: 1 });
        if (res?.recoveryCodes && res.recoveryCodes.length > 0) {
          setRecoveryCodes(res.recoveryCodes);
          setRecoveryModalVisible(true);
        }
        showToast?.(`เปิดการยืนยันสองชั้นด้วย ${biometricLabel} สำเร็จแล้ว`, 'success');
      } else if (purpose === 'add_passkey' || purpose === 'add_passkey_hybrid') {
        await addPasskey({
          password: suppliedPassword,
          label: suppliedLabel,
          mode: purpose === 'add_passkey_hybrid' ? 'hybrid' : undefined,
        });
        if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
        setEnrollPassword('');
        setEnrollLabel('');
        setEnrollModalVisible(false);
        showToast?.('เพิ่ม Passkey ใหม่เรียบร้อยแล้ว', 'success');
      } else if (purpose === 'remove_passkey' && targetCred?.id) {
        await removePasskey(targetCred.id, { password: suppliedPassword });
        if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
        setEnrollPassword('');
        setPendingCredTarget(null);
        setEnrollModalVisible(false);
        showToast?.('ลบ Passkey แล้ว', 'info');
      } else if (purpose === 'totp_setup') {
        const setup = await setupTotp({ password: suppliedPassword });
        if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
        setEnrollPassword('');
        setEnrollModalVisible(false);
        setTotpConfirmCode('');
        setTotpConfirmError('');
        setTotpSetup(setup);
      } else if (purpose === 'totp_disable') {
        await disableTotp({ password: suppliedPassword });
        if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
        setEnrollPassword('');
        setEnrollModalVisible(false);
        showToast?.('ปิดการใช้แอป Authenticator แล้ว', 'info');
      }
      if (purpose !== 'totp_setup') {
        await refreshMfaStatus({ preserveError: true });
      }
    } catch (err) {
      if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
      if (err?.code === 'auth/cancelled') {
        setEnrollModalVisible(false);
        showToast?.('ยกเลิกการลงทะเบียนชีวมิติแล้ว', 'info');
      } else {
        const msg = err?.message || 'ดำเนินการไม่สำเร็จ กรุณาลองใหม่';
        setEnrollError(msg);
        if (purpose === 'enroll' || purpose === 'add_passkey' || purpose === 'add_passkey_hybrid') {
          setMfaError(msg);
        }
        showToast?.(msg, 'error');
      }
      await refreshMfaStatus({ preserveError: true });
    } finally {
      if (mfaVersion.current === version) { mfaBusyRef.current = false; setMfaBusy(false); }
    }
  };

  const handleConfirmTotpSetup = async () => {
    const clean = totpConfirmCode.replace(/\D/g, '');
    if (clean.length !== 6) {
      setTotpConfirmError('กรุณากรอกรหัส 6 หลักให้ครบ');
      return;
    }
    if (mfaBusyRef.current) return;
    mfaBusyRef.current = true;
    const version = mfaVersion.current;
    setMfaBusy(true);
    setTotpConfirmError('');
    try {
      const res = await confirmTotp(clean);
      if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
      setTotpSetup(null);
      setTotpConfirmCode('');
      if (Array.isArray(res?.recoveryCodes) && res.recoveryCodes.length > 0) {
        setRecoveryCodes(res.recoveryCodes);
        setRecoveryModalVisible(true);
      }
      showToast?.('เปิดใช้แอป Authenticator เรียบร้อยแล้ว', 'success');
      await refreshMfaStatus({ preserveError: true });
    } catch (err) {
      if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
      setTotpConfirmError(err?.message || 'รหัส 6 หลักไม่ถูกต้อง กรุณาลองใหม่');
    } finally {
      if (mfaVersion.current === version) { mfaBusyRef.current = false; setMfaBusy(false); }
    }
  };

  const handleConfirmRename = async () => {
    const clean = renameLabel.trim();
    if (!renameTarget?.id || !clean || mfaBusyRef.current) return;
    mfaBusyRef.current = true;
    const version = mfaVersion.current;
    setMfaBusy(true);
    try {
      await renamePasskey(renameTarget.id, clean);
      if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
      setRenameTarget(null);
      setRenameLabel('');
      showToast?.('เปลี่ยนชื่ออุปกรณ์ Passkey แล้ว', 'success');
      await refreshMfaStatus({ preserveError: true });
    } catch (err) {
      if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
      showToast?.(err?.message || 'เปลี่ยนชื่อไม่สำเร็จ', 'error');
    } finally {
      if (mfaVersion.current === version) { mfaBusyRef.current = false; setMfaBusy(false); }
    }
  };

  const handlePromptDisableMfa = () => {
    if (mfaBusyRef.current) return;
    const version = mfaVersion.current;
    Alert.alert(
      'ปิดการยืนยันสองชั้น?',
      'ระบบจะให้ยืนยันด้วย passkey หรือรหัสกู้คืนก่อนปิด และออกจากระบบในเครื่องอื่น',
      [
        { text: 'ยกเลิก', style: 'cancel' },
        {
          text: 'ปิดการใช้งาน',
          style: 'destructive',
          onPress: async () => {
            if (mfaBusyRef.current || version !== mfaVersion.current || mfaScope.current !== mfaOwner) return;
            mfaBusyRef.current = true; setMfaError('');
            mfaStatusRequest.current++; setMfaLoading(false);
            setMfaBusy(true);
            try {
              await disableMfa();
              if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
              setMfaStatus({ enabled: false, available: true, credentialCount: 0 });
              showToast?.('ปิดการยืนยันสองชั้นเรียบร้อยแล้ว', 'info');
            } catch (err) {
              if (mfaVersion.current !== version || mfaScope.current !== mfaOwner) return;
              if (err?.code !== 'auth/cancelled') {
                setMfaError(err?.message || 'ปิดการยืนยันสองชั้นไม่สำเร็จ');
                showToast?.(err?.message || 'ปิดการยืนยันสองชั้นไม่สำเร็จ', 'error');
              }
              await refreshMfaStatus({ preserveError: true });
            } finally {
              if (mfaVersion.current === version) { mfaBusyRef.current = false; setMfaBusy(false); }
            }
          },
        },
      ]
    );
  };

  const handleCopyRecoveryCodes = async () => {
    if (!recoveryCodes.length) return;
    try {
      await Clipboard.setStringAsync(recoveryCodes.join('\n'));
      showToast?.('คัดลอกรหัสสำรองทั้งหมดแล้ว', 'success');
    } catch {
      showToast?.('คัดลอกไม่สำเร็จ กรุณาคัดลอกด้วยตนเอง', 'error');
    }
  };

  const handleOpenDeleteModal = () => {
    setPassword('');
    setShowPassword(false);
    setOtp('');
    setOtpSent(false);
    setErrorMessage('');
    setModalVisible(true);
  };

  const handleSendOtp = async () => {
    if (otpSending || otpCooldown > 0) return;
    setOtpSending(true);
    setErrorMessage('');

    try {
      const result = await requestDeletionOtp();
      setOtpSent(true);
      setOtpCooldown(60);
      showToast?.('ส่งรหัสยืนยัน 6 หลักไปยังอีเมลของคุณแล้ว', 'info');
      if (result?.devCode) {
        // In local development environment, surface code helper
        console.log('[AccountSecurity] OTP Code:', result.devCode);
      }
    } catch (err) {
      setErrorMessage(err?.message || 'ส่งรหัสยืนยันไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setOtpSending(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!password.trim()) {
      setErrorMessage('กรุณากรอกรหัสผ่านบัญชีของคุณ (รหัสที่ตัวเองตั้ง)');
      return;
    }
    if (!otp.trim() || otp.trim().length !== 6) {
      setErrorMessage('กรุณากรอกรหัสยืนยันจากอีเมลให้ครบ 6 หลัก');
      return;
    }

    setDeleting(true);
    setErrorMessage('');

    try {
      // 1. Verify user password (รหัสที่ตัวเองตั้ง)
      await verifyUserPassword(password);

      // 2. Verify email OTP code (รหัสที่ได้รับจากอีเมล)
      await verifyDeletionOtp(otp);

      // 3. Both verified: execute irreversible account deletion
      showToast?.('กำลังลบบัญชีและข้อมูลทั้งหมด...', 'info');
      await deleteAccount();

      setModalVisible(false);
      showToast?.('ลบบัญชีถาวรเรียบร้อยแล้ว', 'success');
      router.replace('/');
    } catch (err) {
      setErrorMessage(err?.message || 'ลบบัญชีไม่สำเร็จ กรุณาตรวจสอบข้อมูลและลองใหม่');
      setDeleting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.canvas }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
      >
        {/* Section 1: ข้อมูลบัญชี */}
        <Text style={[styles.sectionLabel, { color: colors.inkMuted }]}>ข้อมูลบัญชี</Text>
        <NativeCard style={[styles.list, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <View style={styles.row}>
            <View style={styles.iconWrap}>
              <FeatureIcon color={colors.ink} name="envelope.fill" size={20} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[styles.label, { color: colors.ink }]}>อีเมลบัญชี</Text>
            </View>
            <Text numberOfLines={1} ellipsizeMode="middle" style={[styles.value, { color: colors.inkMuted }]}>
              {email}
            </Text>
          </View>

          <View style={[styles.row, { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
            <View style={styles.iconWrap}>
              <FeatureIcon color={colors.ink} name="checkmark.seal.fill" size={20} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[styles.label, { color: colors.ink }]}>สถานะอีเมล</Text>
            </View>
            <View style={[styles.badgePill, { backgroundColor: colors.greenSoft }]}>
              <Text style={[styles.badgePillText, { color: colors.green }]}>
                {user?.emailVerified ? 'ยืนยันตัวตนแล้ว' : 'รอการยืนยัน'}
              </Text>
            </View>
          </View>

          <View style={[styles.row, { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
            <View style={styles.iconWrap}>
              <FeatureIcon color={colors.ink} name="person.text.rectangle.fill" size={20} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[styles.label, { color: colors.ink }]}>รหัสนักศึกษา</Text>
            </View>
            <Text style={[styles.value, { color: colors.inkMuted }]}>{studentId}</Text>
          </View>
        </NativeCard>

        {/* Section 2: ความปลอดภัย */}
        <Text style={[styles.sectionLabel, { color: colors.inkMuted }]}>ความปลอดภัยและรหัสผ่าน</Text>
        <NativeCard style={[styles.list, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <View style={styles.row}>
            <View style={styles.iconWrap}>
              <FeatureIcon color={colors.ink} name="lock.fill" size={20} />
            </View>
            <View style={styles.rowCopy}>
              <Text style={[styles.label, { color: colors.ink }]}>รหัสผ่านบัญชี</Text>
            </View>
            <Text style={[styles.value, { color: colors.inkMuted }]}>••••••••</Text>
          </View>

          {(() => {
            const mfaCredentials = Array.isArray(mfaStatus.credentials) ? mfaStatus.credentials : [];
            const usablePasskeys = Number.isFinite(mfaStatus.usableCredentialCount)
              ? mfaStatus.usableCredentialCount
              : mfaCredentials.filter((cred) => cred?.currentRp !== false).length;
            const totpEnabled = Boolean(mfaStatus.totpEnabled);

            return (
              <View style={[styles.mfaContainer, { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
                <View style={styles.row}>
                  <View style={styles.iconWrap}>
                    <FeatureIcon
                      color={colors.ink}
                      name={mfaStatus.enabled ? 'checkmark.shield.fill' : 'shield.lefthalf.filled'}
                      size={20}
                    />
                  </View>
                  <View style={styles.rowCopy}>
                    <Text style={[styles.label, { color: colors.ink }]}>การยืนยัน 2 ขั้นตอน (2FA)</Text>
                    <Text style={[styles.subLabel, { color: colors.inkMuted }]}>
                      {mfaStatus.enabled
                        ? 'รองรับ Passkey หลายอุปกรณ์ แอป Authenticator และอนุมัติผ่านแอป CampusMate'
                        : `ใช้ Passkey (${biometricLabel}) หรือแอป Authenticator เพิ่มความปลอดภัย`}
                    </Text>
                  </View>
                  {mfaLoading ? (
                    <SkeletonBox width={72} height={24} borderRadius={12} />
                  ) : (
                    <View
                      style={[
                        styles.badgePill,
                        {
                          backgroundColor: mfaStatus.enabled
                            ? (colors.greenSoft || 'rgba(47, 158, 68, 0.15)')
                            : colors.surfaceRaised,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.badgePillText,
                          { color: mfaStatus.enabled ? (colors.green || '#2F9E44') : colors.inkMuted },
                        ]}
                      >
                        {mfaStatus.unknown ? 'ตรวจสอบไม่ได้' : mfaStatus.enabled ? 'เปิดใช้งานแล้ว' : 'ปิดอยู่'}
                      </Text>
                    </View>
                  )}
                </View>

                {mfaStatus.enabled && !mfaLoading && Number.isFinite(mfaStatus.recoveryCodesRemaining) ? (
                  <Text
                    style={[
                      styles.subLabel,
                      { color: mfaStatus.recoveryCodesRemaining <= 2 ? colors.danger : colors.inkMuted, paddingHorizontal: 12, paddingBottom: 8 },
                    ]}
                  >
                    {mfaStatus.recoveryCodesRemaining <= 2
                      ? `รหัสสำรองเหลือ ${mfaStatus.recoveryCodesRemaining} ชุด สร้างชุดใหม่แล้วเก็บไว้ เผื่อใช้ passkey หรือแอปไม่ได้`
                      : `รหัสสำรองเหลือ ${mfaStatus.recoveryCodesRemaining} ชุด`}
                  </Text>
                ) : null}

                {mfaStatus.enabled && mfaStatus.needsReenrollment ? (
                  <Text style={[styles.subLabel, { color: colors.danger, paddingHorizontal: 12, paddingBottom: 8 }]}>
                    passkey เดิมผูกกับที่อยู่เก่าของระบบ ใช้ยืนยันไม่ได้แล้ว กรุณาปิดแล้วเปิดใหม่ หรือตั้งค่าแอป Authenticator สำรองไว้
                  </Text>
                ) : mfaStatus.enabled && mfaStatus.passkeyNeedsReenrollment ? (
                  <Text style={[styles.subLabel, { color: colors.danger, paddingHorizontal: 12, paddingBottom: 8 }]}>
                    พบ passkey บางชุดที่ผูกกับโดเมนเดิม แนะนำให้เพิ่ม passkey ใหม่บนอุปกรณ์นี้หรือเปิดใช้แอป Authenticator
                  </Text>
                ) : null}

                {!mfaLoading && !mfaStatus.unknown ? (
                  <View style={[styles.mfaMethodCard, { backgroundColor: colors.surfaceRaised, borderColor: colors.line }]}>
                    <View style={styles.mfaMethodHeader}>
                      <Text style={[styles.mfaMethodTitle, { color: colors.ink }]}>
                        Passkey ที่ตั้งไว้ ({mfaCredentials.length}/10)
                      </Text>
                    </View>
                    {mfaCredentials.length > 0 ? (
                      mfaCredentials.map((cred, index) => {
                        const cannotRemove = usablePasskeys <= 1 && !totpEnabled;
                        return (
                          <View
                            key={cred.id || String(index)}
                            style={[
                              styles.mfaCredRow,
                              index > 0 && { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
                            ]}
                          >
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text numberOfLines={1} style={[styles.mfaCredTitle, { color: colors.ink }]}>
                                {cred.label || 'Passkey'}{' '}
                                {cred.currentRp === false ? '(โดเมนเดิม)' : ''}
                              </Text>
                              <Text style={[styles.subLabel, { color: cred.currentRp === false ? colors.danger : colors.inkMuted }]}>
                                {cred.currentRp === false ? 'ใช้ไม่ได้บนที่อยู่ใหม่' : 'พร้อมใช้งานและซิงค์ข้ามอุปกรณ์'}
                              </Text>
                            </View>
                            <View style={styles.mfaCredActions}>
                              <Pressable
                                accessibilityLabel={`เปลี่ยนชื่อ ${cred.label || 'Passkey'}`}
                                accessibilityRole="button"
                                disabled={mfaBusy}
                                onPress={() => {
                                  setRenameTarget(cred);
                                  setRenameLabel(cred.label || 'Passkey');
                                }}
                                style={({ pressed }) => [
                                  styles.mfaMiniBtn,
                                  { borderColor: colors.line },
                                  pressed && styles.pressed,
                                  mfaBusy && { opacity: 0.5 },
                                ]}
                              >
                                <Text style={[styles.mfaMiniBtnText, { color: colors.ink }]}>เปลี่ยนชื่อ</Text>
                              </Pressable>
                              <Pressable
                                accessibilityLabel={`ลบ ${cred.label || 'Passkey'}`}
                                accessibilityRole="button"
                                disabled={mfaBusy || cannotRemove}
                                onPress={() => openPasswordActionModal('remove_passkey', cred)}
                                style={({ pressed }) => [
                                  styles.mfaMiniBtn,
                                  { borderColor: colors.dangerSoft || '#FFA8A8' },
                                  pressed && styles.pressed,
                                  (mfaBusy || cannotRemove) && { opacity: 0.45 },
                                ]}
                              >
                                <Text style={[styles.mfaMiniBtnText, { color: colors.danger }]}>ลบ</Text>
                              </Pressable>
                            </View>
                          </View>
                        );
                      })
                    ) : (
                      <Text style={[styles.subLabel, { color: colors.inkMuted }]}>
                        {mfaStatus.enabled
                          ? 'ยังไม่ได้ผูก Passkey (กำลังใช้แอป Authenticator หรือวิธีอื่น)'
                          : `ยังไม่มี Passkey สามารถสร้างด้วย ${biometricLabel} หรือสแกน QR ข้ามอุปกรณ์`}
                      </Text>
                    )}
                  </View>
                ) : null}

                {!mfaLoading && !mfaStatus.unknown ? (
                  <View style={[styles.mfaMethodCard, { backgroundColor: colors.surfaceRaised, borderColor: colors.line }]}>
                    <View style={styles.mfaCredRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.mfaMethodTitle, { color: colors.ink }]}>
                          แอป Authenticator (รหัส 6 หลัก)
                        </Text>
                        <Text style={[styles.subLabel, { color: colors.inkMuted }]}>
                          {totpEnabled
                            ? 'เปิดใช้งานอยู่ — ใช้คู่กับ Google / Apple / Microsoft Authenticator ได้ทุกเครื่อง'
                            : 'ใช้สแกน QR เพื่อรับรหัส 6 หลักแม้ใช้งานบนเครื่องอื่นที่ไม่มี Passkey'}
                        </Text>
                      </View>
                      {totpEnabled ? (
                        <Pressable
                          accessibilityLabel="ปิดการใช้แอป Authenticator"
                          accessibilityRole="button"
                          disabled={mfaBusy || usablePasskeys === 0}
                          onPress={() => openPasswordActionModal('totp_disable')}
                          style={({ pressed }) => [
                            styles.mfaMiniBtn,
                            { borderColor: colors.dangerSoft || '#FFA8A8' },
                            pressed && styles.pressed,
                            (mfaBusy || usablePasskeys === 0) && { opacity: 0.45 },
                          ]}
                        >
                          <Text style={[styles.mfaMiniBtnText, { color: colors.danger }]}>ปิดแอป</Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          accessibilityLabel="ตั้งค่าแอป Authenticator"
                          accessibilityRole="button"
                          disabled={mfaBusy}
                          onPress={() => openPasswordActionModal('totp_setup')}
                          style={({ pressed }) => [
                            styles.mfaMiniBtn,
                            { borderColor: colors.primary },
                            pressed && styles.pressed,
                            mfaBusy && { opacity: 0.5 },
                          ]}
                        >
                          <Text style={[styles.mfaMiniBtnText, { color: colors.primary }]}>ตั้งค่า</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                ) : null}

                <View style={[styles.mfaActionsRow, { gap: 8 }]}>
                  {mfaStatus.enabled ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="เพิ่ม Passkey อุปกรณ์นี้"
                        disabled={mfaBusy || mfaLoading || !mfaStatus.available || mfaCredentials.length >= 10}
                        onPress={() => handleOpenAddPasskeyModal(false)}
                        style={({ pressed }) => [
                          styles.mfaBtnPrimary,
                          { backgroundColor: colors.primary },
                          pressed && styles.pressed,
                          (mfaBusy || mfaLoading || !mfaStatus.available || mfaCredentials.length >= 10) && { opacity: 0.6 },
                        ]}
                      >
                        <FeatureIcon color="#FFFFFF" name="plus.circle.fill" size={16} />
                        <Text style={[styles.mfaBtnText, { color: '#FFFFFF' }]}>เพิ่ม Passkey อุปกรณ์นี้</Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="เพิ่ม Passkey ด้วย QR เครื่องอื่น"
                        disabled={mfaBusy || mfaLoading || !mfaStatus.available || mfaCredentials.length >= 10}
                        onPress={() => handleOpenAddPasskeyModal(true)}
                        style={({ pressed }) => [
                          styles.mfaBtnOutline,
                          { borderColor: colors.line },
                          pressed && styles.pressed,
                          (mfaBusy || mfaLoading || !mfaStatus.available || mfaCredentials.length >= 10) && { opacity: 0.6 },
                        ]}
                      >
                        <FeatureIcon color={colors.primary} name="qrcode" size={16} />
                        <Text style={[styles.mfaBtnText, { color: colors.primary }]}>เพิ่ม Passkey ด้วย QR เครื่องอื่น</Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="สร้างรหัสสำรองชุดใหม่"
                        disabled={mfaBusy || mfaLoading}
                        onPress={handleOpenCodesModal}
                        style={({ pressed }) => [
                          styles.mfaBtnOutline,
                          { borderColor: colors.line },
                          pressed && styles.pressed,
                          (mfaBusy || mfaLoading) && { opacity: 0.6 },
                        ]}
                      >
                        <FeatureIcon color={colors.primary} name="key.fill" size={16} />
                        <Text style={[styles.mfaBtnText, { color: colors.primary }]}>สร้างรหัสสำรองชุดใหม่</Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="ปิดการยืนยันสองขั้นตอน"
                        disabled={mfaBusy || mfaLoading || mfaStatus.unknown || (!mfaStatus.available && !totpEnabled)}
                        onPress={handlePromptDisableMfa}
                        style={({ pressed }) => [
                          styles.mfaBtnOutline,
                          { borderColor: colors.dangerSoft || '#FFA8A8' },
                          pressed && styles.pressed,
                          (mfaBusy || mfaLoading || mfaStatus.unknown || (!mfaStatus.available && !totpEnabled)) && { opacity: 0.6 },
                        ]}
                      >
                        {mfaBusy ? (
                          <ActivityIndicator size="small" color={colors.danger} />
                        ) : (
                          <>
                            <FeatureIcon color={colors.danger} name="xmark.circle" size={16} />
                            <Text style={[styles.mfaBtnText, { color: colors.danger }]}>
                              ปิดการยืนยันสองชั้น
                            </Text>
                          </>
                        )}
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="เปิดใช้งานด้วย Face ID หรือ ลายนิ้วมือ"
                        disabled={mfaBusy || mfaLoading || !mfaStatus.available}
                        onPress={handleOpenEnrollModal}
                        style={({ pressed }) => [
                          styles.mfaBtnPrimary,
                          { backgroundColor: colors.primary },
                          pressed && styles.pressed,
                          (mfaBusy || mfaLoading || !mfaStatus.available) && { opacity: 0.6 },
                        ]}
                      >
                        {mfaBusy ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <>
                            <FeatureIcon color="#FFFFFF" name="lock.shield.fill" size={16} />
                            <Text style={[styles.mfaBtnText, { color: '#FFFFFF' }]}>
                              {`เปิดใช้งานด้วย ${biometricLabel}`}
                            </Text>
                          </>
                        )}
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="เปิดใช้ด้วยแอป Authenticator"
                        disabled={mfaBusy || mfaLoading || mfaStatus.unknown}
                        onPress={() => openPasswordActionModal('totp_setup')}
                        style={({ pressed }) => [
                          styles.mfaBtnOutline,
                          { borderColor: colors.line },
                          pressed && styles.pressed,
                          (mfaBusy || mfaLoading || mfaStatus.unknown) && { opacity: 0.6 },
                        ]}
                      >
                        <FeatureIcon color={colors.primary} name="qrcode" size={16} />
                        <Text style={[styles.mfaBtnText, { color: colors.primary }]}>
                          ตั้งค่าแอป Authenticator (Google / Apple / Microsoft)
                        </Text>
                      </Pressable>
                    </>
                  )}
                </View>

                <Text style={[styles.subLabel, { color: colors.inkMuted, padding: 12 }]}>
                  เมื่อล็อกอินจากเครื่องอื่นที่ยังไม่มี Passkey สามารถสแกน QR ด้วยมือถือ ใช้แอป Authenticator หรือกดอนุมัติบนแอป CampusMate เครื่องนี้ได้
                </Text>
                {mfaError ? <Text accessibilityRole="alert" style={{ color: colors.danger, padding: 12 }}>{mfaError}</Text> : null}
                {!mfaBusy && !mfaLoading && mfaStatus.unknown ? (
                  <Pressable accessibilityRole="button" onPress={refreshMfaStatus} style={{ padding: 14 }}>
                    <Text style={{ color: colors.primary }}>ตรวจสอบสถานะอีกครั้ง</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })()}
        </NativeCard>

        {/* Section 3: การจัดการบัญชีส่วนลึก (Danger Zone) */}
        <Text style={[styles.sectionLabel, { color: colors.danger, marginTop: spacing.xl }]}>
          การจัดการบัญชีส่วนลึก
        </Text>
        <NativeCard style={[styles.dangerCard, { backgroundColor: colors.card, borderColor: colors.dangerSoft }]}>
          <View style={styles.dangerHeader}>
            <FeatureIcon color={colors.danger} name="exclamationmark.triangle.fill" size={22} />
            <Text style={[styles.dangerTitle, { color: colors.danger }]}>การลบบัญชีผู้ใช้ถาวร</Text>
          </View>
          <Text style={[styles.dangerDesc, { color: colors.inkMuted }]}>
            เมื่อคุณยืนยันการลบบัญชี ข้อมูลโปรไฟล์ การจับคู่เพื่อน แชตทั้งหมด และประวัตินัดหมายจะถูกลบออกจากระบบทันทีอย่างถาวร และไม่สามารถกู้คืนได้อีกต่อไป
          </Text>

          <Pressable
            accessibilityLabel="ดำเนินการขอลบบัญชีอย่างถาวร"
            accessibilityRole="button"
            onPress={handleOpenDeleteModal}
            style={({ pressed }) => [
              styles.deleteBtn,
              { backgroundColor: colors.dangerSoft },
              pressed && styles.pressed,
            ]}
          >
            <FeatureIcon color={colors.danger} name="trash.fill" size={18} />
            <Text style={[styles.deleteBtnText, { color: colors.danger }]}>
              ขอลบบัญชีผู้ใช้ถาวร...
            </Text>
          </Pressable>
        </NativeCard>
      </ScrollView>

      {/* 2-Factor Account Deletion Modal */}
      <Modal
        animationType="fade"
        onRequestClose={() => !deleting && setModalVisible(false)}
        transparent
        visible={modalVisible}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <NativeCard style={[styles.modalCard, glass
            ? { backgroundColor: 'transparent', borderColor: 'transparent' }
            : { backgroundColor: colors.card, borderColor: colors.line }]}>
            <GlassBackground style={{ borderRadius: radius.xl || 20 }} tintColor={glassTint} />
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={styles.warningIconBadge}>
                <FeatureIcon color={colors.ink} name="trash.fill" size={26} />
              </View>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>ยืนยันการลบบัญชีถาวร</Text>
              <Text style={[styles.modalSubtitle, { color: colors.inkMuted }]}>
                เพื่อความปลอดภัย กรุณายืนยันตัวตนด้วยรหัสที่คุณตั้งไว้ และรหัส OTP ที่ได้รับทางอีเมล
              </Text>
            </View>

            {/* Error Message Notice */}
            {errorMessage ? (
              <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
                <FeatureIcon color={colors.danger} name="exclamationmark.circle.fill" size={16} />
                <Text style={[styles.errorText, { color: colors.danger }]}>{errorMessage}</Text>
              </View>
            ) : null}

            {/* Field 1: รหัสที่ตัวเองตั้ง (Account Password) */}
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.ink }]}>
                1. รหัสผ่านบัญชี (รหัสที่ตัวเองตั้ง)
              </Text>
              <View style={[styles.inputContainer, { backgroundColor: colors.surfaceRaised, borderColor: colors.line }]}>
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!deleting}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (errorMessage) setErrorMessage('');
                  }}
                  placeholder="กรอกรหัสผ่านบัญชีของคุณ"
                  placeholderTextColor={colors.inkSoft}
                  secureTextEntry={!showPassword}
                  style={[styles.textInput, { color: colors.ink }]}
                  value={password}
                />
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  style={styles.eyeBtn}
                >
                  <FeatureIcon
                    color={colors.inkSoft}
                    name={showPassword ? 'eye.slash.fill' : 'eye.fill'}
                    size={18}
                  />
                </Pressable>
              </View>
            </View>

            {/* Field 2: รหัสที่ได้รับจากอีเมล (OTP) */}
            <View style={styles.inputGroup}>
              <View style={styles.inputLabelRow}>
                <Text style={[styles.inputLabel, { color: colors.ink }]}>
                  2. รหัสยืนยันจากอีเมล ({maskEmail(email)})
                </Text>
              </View>

              <View style={styles.otpRow}>
                <View
                  style={[
                    styles.inputContainer,
                    styles.otpInputContainer,
                    { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                  ]}
                >
                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!deleting}
                    keyboardType="number-pad"
                    maxLength={6}
                    onChangeText={(text) => {
                      setOtp(text);
                      if (errorMessage) setErrorMessage('');
                    }}
                    placeholder="รหัส 6 หลัก"
                    placeholderTextColor={colors.inkSoft}
                    style={[styles.textInput, styles.otpTextInput, { color: colors.ink }]}
                    value={otp}
                  />
                </View>

                <Pressable
                  disabled={otpSending || otpCooldown > 0 || deleting}
                  onPress={handleSendOtp}
                  style={({ pressed }) => [
                    styles.sendOtpBtn,
                    { backgroundColor: otpCooldown > 0 ? colors.surfaceRaised : colors.primary },
                    pressed && styles.pressed,
                    (otpSending || otpCooldown > 0 || deleting) && { opacity: 0.7 },
                  ]}
                >
                  {otpSending ? (
                    <ActivityIndicator color={colors.onPrimary} size="small" />
                  ) : (
                    <Text
                      style={[
                        styles.sendOtpBtnText,
                        { color: otpCooldown > 0 ? colors.inkMuted : colors.onPrimary },
                      ]}
                    >
                      {otpCooldown > 0 ? `ส่งอีกครั้ง (${otpCooldown}s)` : (otpSent ? 'ส่งใหม่' : 'ส่งรหัส OTP')}
                    </Text>
                  )}
                </Pressable>
              </View>

              {otpSent ? (
                <Text style={[styles.otpHelper, { color: colors.green }]}>
                  ✓ ส่งรหัสไปยัง {maskEmail(email)} แล้ว (มีอายุ 10 นาที)
                </Text>
              ) : null}
            </View>

            {/* Modal Actions */}
            <View style={styles.modalActions}>
              <Pressable
                disabled={deleting || !password.trim() || otp.trim().length !== 6}
                onPress={handleConfirmDelete}
                style={({ pressed }) => [
                  styles.confirmDeleteBtn,
                  { backgroundColor: colors.danger },
                  pressed && styles.pressed,
                  (deleting || !password.trim() || otp.trim().length !== 6) && { opacity: 0.5 },
                ]}
              >
                {deleting ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.confirmDeleteBtnText}>ยืนยันและลบบัญชีถาวร</Text>
                )}
              </Pressable>

              <Pressable
                disabled={deleting}
                onPress={() => setModalVisible(false)}
                style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
              >
                <Text style={[styles.cancelBtnText, { color: colors.inkMuted }]}>ยกเลิก</Text>
              </Pressable>
            </View>
          </NativeCard>
        </KeyboardAvoidingView>
      </Modal>

      {/* 2FA Password Confirmation Modal */}
      <Modal
        animationType="fade"
        onRequestClose={() => !mfaBusy && setEnrollModalVisible(false)}
        transparent
        visible={enrollModalVisible}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <NativeCard
            style={[
              styles.modalCard,
              glass
                ? { backgroundColor: 'transparent', borderColor: 'transparent' }
                : { backgroundColor: colors.card, borderColor: colors.line },
            ]}
          >
            <GlassBackground style={{ borderRadius: radius.xl || 20 }} tintColor={glassTint} />
            <View style={styles.modalHeader}>
              <View style={styles.warningIconBadge}>
                <FeatureIcon
                  color={colors.ink}
                  name="lock.shield.fill"
                  size={26}
                />
              </View>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>
                {passwordPurpose === 'codes'
                  ? 'ยืนยันรหัสผ่านเพื่อสร้างรหัสสำรองใหม่'
                  : passwordPurpose === 'add_passkey'
                  ? 'เพิ่ม Passkey อุปกรณ์นี้'
                  : passwordPurpose === 'add_passkey_hybrid'
                  ? 'เพิ่ม Passkey ด้วย QR เครื่องอื่น'
                  : passwordPurpose === 'remove_passkey'
                  ? 'ยืนยันรหัสผ่านเพื่อลบ Passkey'
                  : passwordPurpose === 'totp_setup'
                  ? 'ตั้งค่าแอป Authenticator'
                  : passwordPurpose === 'totp_disable'
                  ? 'ปิดการใช้แอป Authenticator'
                  : 'ยืนยันรหัสผ่านเพื่อตั้งค่า 2FA'}
              </Text>
              <Text style={[styles.modalSubtitle, { color: colors.inkMuted }]}>
                {passwordPurpose === 'codes'
                  ? 'รหัสสำรองชุดเดิมจะใช้ไม่ได้ทันที หากเพิ่งเข้าสู่ระบบด้วย Google สามารถดำเนินการต่อโดยไม่กรอกรหัสผ่านได้'
                  : passwordPurpose === 'add_passkey_hybrid'
                  ? 'ตั้งชื่ออุปกรณ์ (ไม่บังคับ) จากนั้นระบบจะเปิดหน้าต่างสร้าง Passkey เพื่อสแกน QR ข้ามอุปกรณ์'
                  : passwordPurpose === 'remove_passkey'
                  ? `คุณกำลังจะลบ "${pendingCredTarget?.label || 'Passkey'}" ออกจากบัญชีนี้`
                  : passwordPurpose === 'totp_setup'
                  ? 'ยืนยันตัวตนก่อนสร้าง QR Code สำหรับแอป Google, Apple หรือ Microsoft Authenticator'
                  : passwordPurpose === 'totp_disable'
                  ? 'ยืนยันรหัสผ่านก่อนปิดการยืนยันด้วยแอป Authenticator'
                  : 'กรอกรหัสผ่านบัญชีเพื่อยืนยันก่อนสร้าง passkey หากเพิ่งเข้าสู่ระบบด้วย Google สามารถดำเนินการต่อโดยไม่กรอกรหัสผ่านได้'}
              </Text>
            </View>

            {enrollError ? (
              <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
                <FeatureIcon color={colors.danger} name="exclamationmark.circle.fill" size={16} />
                <Text style={[styles.errorText, { color: colors.danger }]}>{enrollError}</Text>
              </View>
            ) : null}

            {(passwordPurpose === 'enroll' || passwordPurpose === 'add_passkey' || passwordPurpose === 'add_passkey_hybrid') ? (
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.ink }]}>ชื่ออุปกรณ์ (ไม่บังคับ)</Text>
                <View
                  style={[
                    styles.inputContainer,
                    { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                  ]}
                >
                  <TextInput
                    autoCapitalize="words"
                    autoCorrect={false}
                    editable={!mfaBusy}
                    maxLength={80}
                    onChangeText={setEnrollLabel}
                    placeholder={Platform.OS === 'ios' ? 'เช่น iPhone 16, MacBook Pro, มือถือสำรอง' : 'เช่น Galaxy ของฉัน, มือถือสำรอง'}
                    placeholderTextColor={colors.inkSoft}
                    style={[styles.textInput, { color: colors.ink }]}
                    value={enrollLabel}
                  />
                </View>
              </View>
            ) : null}

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.ink }]}>รหัสผ่านบัญชี</Text>
              <View
                style={[
                  styles.inputContainer,
                  { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                ]}
              >
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!mfaBusy}
                  onChangeText={(text) => {
                    setEnrollPassword(text);
                    if (enrollError) setEnrollError('');
                  }}
                  placeholder="กรอกรหัสผ่านบัญชีของคุณ"
                  placeholderTextColor={colors.inkSoft}
                  secureTextEntry={!showEnrollPassword}
                  style={[styles.textInput, { color: colors.ink }]}
                  value={enrollPassword}
                />
                <Pressable
                  onPress={() => setShowEnrollPassword((prev) => !prev)}
                  style={styles.eyeBtn}
                >
                  <FeatureIcon
                    color={colors.inkSoft}
                    name={showEnrollPassword ? 'eye.slash.fill' : 'eye.fill'}
                    size={18}
                  />
                </Pressable>
              </View>
            </View>

            <View style={styles.modalActions}>
              <Pressable
                disabled={mfaBusy}
                onPress={handleConfirmPasswordAction}
                style={({ pressed }) => [
                  styles.confirmDeleteBtn,
                  {
                    backgroundColor:
                      passwordPurpose === 'remove_passkey' || passwordPurpose === 'totp_disable'
                        ? colors.danger
                        : colors.primary,
                  },
                  pressed && styles.pressed,
                  mfaBusy && { opacity: 0.5 },
                ]}
              >
                {mfaBusy ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.confirmDeleteBtnText}>
                    {passwordPurpose === 'codes'
                      ? 'สร้างรหัสสำรองชุดใหม่'
                      : passwordPurpose === 'add_passkey'
                      ? 'ต่อไป (เพิ่ม Passkey)'
                      : passwordPurpose === 'add_passkey_hybrid'
                      ? 'ต่อไป (เปิดหน้าต่าง QR)'
                      : passwordPurpose === 'remove_passkey'
                      ? 'ยืนยันการลบ Passkey'
                      : passwordPurpose === 'totp_setup'
                      ? 'สร้าง QR ตั้งค่า Authenticator'
                      : passwordPurpose === 'totp_disable'
                      ? 'ยืนยันปิดแอป Authenticator'
                      : Platform.OS === 'ios'
                        ? 'ต่อไป (เริ่มสแกน Face ID / ลายนิ้วมือ)'
                        : 'ต่อไป (เริ่มสแกนใบหน้า / ลายนิ้วมือ)'}
                  </Text>
                )}
              </Pressable>

              <Pressable
                disabled={mfaBusy}
                onPress={() => setEnrollModalVisible(false)}
                style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
              >
                <Text style={[styles.cancelBtnText, { color: colors.inkMuted }]}>ยกเลิก</Text>
              </Pressable>
            </View>
          </NativeCard>
        </KeyboardAvoidingView>
      </Modal>

      {/* Authenticator App (TOTP) Setup Modal */}
      <Modal
        animationType="fade"
        onRequestClose={() => {
          if (!mfaBusy) {
            setTotpSetup(null);
            setTotpConfirmCode('');
            setTotpConfirmError('');
          }
        }}
        transparent
        visible={Boolean(totpSetup)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <NativeCard
            style={[
              styles.modalCard,
              glass
                ? { backgroundColor: 'transparent', borderColor: 'transparent' }
                : { backgroundColor: colors.card, borderColor: colors.line },
            ]}
          >
            <GlassBackground style={{ borderRadius: radius.xl || 20 }} tintColor={glassTint} />
            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 540 }}>
              <View style={styles.modalHeader}>
                <Text style={[styles.modalTitle, { color: colors.ink }]}>ตั้งค่าแอป Authenticator</Text>
                <Text style={[styles.modalSubtitle, { color: colors.inkMuted }]}>
                  สแกน QR นี้ด้วย Google / Apple / Microsoft Authenticator แล้วกรอกรหัส 6 หลักที่แสดงในแอป
                </Text>
              </View>

              {totpSetup?.otpauthUrl ? (
                <View style={{ alignItems: 'center', marginBottom: 14 }}>
                  <QrCodeBox size={184} value={totpSetup.otpauthUrl} />
                </View>
              ) : null}

              {totpSetup?.secretBase32 ? (
                <View
                  style={[
                    styles.recoveryCard,
                    { backgroundColor: colors.surfaceRaised, borderColor: colors.line, marginBottom: 12 },
                  ]}
                >
                  <Text style={[styles.subLabel, { color: colors.inkMuted, marginTop: 0 }]}>
                    หรือกรอกคีย์ด้วยตนเอง:
                  </Text>
                  <Text selectable style={[styles.recoveryCodeText, { color: colors.ink }]}>
                    {totpSetup.secretBase32}
                  </Text>
                  <Pressable
                    onPress={async () => {
                      try {
                        await Clipboard.setStringAsync(totpSetup.secretBase32);
                        showToast?.('คัดลอกคีย์ Authenticator แล้ว', 'success');
                      } catch {
                        showToast?.('คัดลอกไม่สำเร็จ กรุณาคัดลอกด้วยตนเอง', 'error');
                      }
                    }}
                    style={({ pressed }) => [styles.mfaMiniBtn, { borderColor: colors.line, alignSelf: 'flex-start', marginTop: 4 }, pressed && styles.pressed]}
                  >
                    <Text style={[styles.mfaMiniBtnText, { color: colors.primary }]}>คัดลอกคีย์ตั้งค่า</Text>
                  </Pressable>
                </View>
              ) : null}

              {totpConfirmError ? (
                <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
                  <FeatureIcon color={colors.danger} name="exclamationmark.circle.fill" size={16} />
                  <Text style={[styles.errorText, { color: colors.danger }]}>{totpConfirmError}</Text>
                </View>
              ) : null}

              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.ink }]}>รหัส 6 หลักจากแอป</Text>
                <View
                  style={[
                    styles.inputContainer,
                    { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                  ]}
                >
                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!mfaBusy}
                    keyboardType="number-pad"
                    maxLength={8}
                    onChangeText={(text) => {
                      setTotpConfirmCode(text);
                      if (totpConfirmError) setTotpConfirmError('');
                    }}
                    placeholder="000000"
                    placeholderTextColor={colors.inkSoft}
                    style={[styles.textInput, styles.otpTextInput, { color: colors.ink }]}
                    value={totpConfirmCode}
                  />
                </View>
              </View>

              <View style={styles.modalActions}>
                <Pressable
                  disabled={mfaBusy || totpConfirmCode.replace(/\D/g, '').length !== 6}
                  onPress={handleConfirmTotpSetup}
                  style={({ pressed }) => [
                    styles.confirmDeleteBtn,
                    { backgroundColor: colors.primary },
                    pressed && styles.pressed,
                    (mfaBusy || totpConfirmCode.replace(/\D/g, '').length !== 6) && { opacity: 0.5 },
                  ]}
                >
                  {mfaBusy ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.confirmDeleteBtnText}>ยืนยันเปิดใช้งาน Authenticator</Text>
                  )}
                </Pressable>

                <Pressable
                  disabled={mfaBusy}
                  onPress={() => {
                    setTotpSetup(null);
                    setTotpConfirmCode('');
                    setTotpConfirmError('');
                  }}
                  style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.inkMuted }]}>ยกเลิก</Text>
                </Pressable>
              </View>
            </ScrollView>
          </NativeCard>
        </KeyboardAvoidingView>
      </Modal>

      {/* Rename Passkey Modal */}
      <Modal
        animationType="fade"
        onRequestClose={() => {
          if (!mfaBusy) {
            setRenameTarget(null);
            setRenameLabel('');
          }
        }}
        transparent
        visible={Boolean(renameTarget)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <NativeCard
            style={[
              styles.modalCard,
              glass
                ? { backgroundColor: 'transparent', borderColor: 'transparent' }
                : { backgroundColor: colors.card, borderColor: colors.line },
            ]}
          >
            <GlassBackground style={{ borderRadius: radius.xl || 20 }} tintColor={glassTint} />
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>เปลี่ยนชื่ออุปกรณ์ Passkey</Text>
              <Text style={[styles.modalSubtitle, { color: colors.inkMuted }]}>
                ตั้งชื่อเพื่อแยกแยะได้ง่ายเมื่อมี Passkey หลายอุปกรณ์ในบัญชีเดียวกัน
              </Text>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.ink }]}>ชื่ออุปกรณ์ใหม่</Text>
              <View
                style={[
                  styles.inputContainer,
                  { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                ]}
              >
                <TextInput
                  autoCapitalize="words"
                  autoCorrect={false}
                  editable={!mfaBusy}
                  maxLength={80}
                  onChangeText={setRenameLabel}
                  placeholder={Platform.OS === 'ios' ? 'เช่น iPhone ของฉัน' : 'เช่น มือถือ Android ของฉัน'}
                  placeholderTextColor={colors.inkSoft}
                  style={[styles.textInput, { color: colors.ink }]}
                  value={renameLabel}
                />
              </View>
            </View>

            <View style={styles.modalActions}>
              <Pressable
                disabled={mfaBusy || !renameLabel.trim()}
                onPress={handleConfirmRename}
                style={({ pressed }) => [
                  styles.confirmDeleteBtn,
                  { backgroundColor: colors.primary },
                  pressed && styles.pressed,
                  (mfaBusy || !renameLabel.trim()) && { opacity: 0.5 },
                ]}
              >
                {mfaBusy ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.confirmDeleteBtnText}>บันทึกชื่อใหม่</Text>
                )}
              </Pressable>

              <Pressable
                disabled={mfaBusy}
                onPress={() => {
                  setRenameTarget(null);
                  setRenameLabel('');
                }}
                style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
              >
                <Text style={[styles.cancelBtnText, { color: colors.inkMuted }]}>ยกเลิก</Text>
              </Pressable>
            </View>
          </NativeCard>
        </KeyboardAvoidingView>
      </Modal>

      {/* 2FA Recovery Codes Modal */}
      <Modal
        animationType="fade"
        onRequestClose={() => {}}
        transparent
        visible={recoveryModalVisible}
      >
        <View style={styles.modalBackdrop}>
          <NativeCard
            style={[
              styles.modalCard,
              glass
                ? { backgroundColor: 'transparent', borderColor: 'transparent' }
                : { backgroundColor: colors.card, borderColor: colors.line },
            ]}
          >
            <GlassBackground style={{ borderRadius: radius.xl || 20 }} tintColor={glassTint} />
            <View style={styles.modalHeader}>
              <View style={styles.warningIconBadge}>
                <FeatureIcon color={colors.ink} name="checkmark.shield.fill" size={26} />
              </View>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>รหัสสำรองความปลอดภัย (2FA)</Text>
              <Text style={[styles.modalSubtitle, { color: colors.inkMuted }]}>
                {`โปรดบันทึกรหัสเหล่านี้ไว้ในที่ปลอดภัย หากไม่สามารถใช้${biometricOrLabel}ได้ คุณสามารถใช้รหัส 1 ชุดต่อการเข้าสู่ระบบ 1 ครั้ง`}
              </Text>
            </View>

            <ScrollView style={{ maxHeight: 200, marginVertical: 8 }}>
              <View
                style={[
                  styles.recoveryCard,
                  { backgroundColor: colors.surfaceRaised, borderColor: colors.line },
                ]}
              >
                {recoveryCodes.map((code, idx) => (
                  <Text
                    key={idx}
                    selectable
                    style={[styles.recoveryCodeText, { color: colors.ink }]}
                  >
                    {idx + 1}. {code}
                  </Text>
                ))}
              </View>
            </ScrollView>

            <View style={styles.modalActions}>
              <Pressable
                onPress={handleCopyRecoveryCodes}
                style={({ pressed }) => [
                  styles.confirmDeleteBtn,
                  { backgroundColor: colors.primary },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.confirmDeleteBtnText}>คัดลอกรหัสทั้งหมด</Text>
              </Pressable>

              <Pressable
                onPress={() => { setRecoveryModalVisible(false); setRecoveryCodes([]); }}
                style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
              >
                <Text style={[styles.cancelBtnText, { color: colors.inkMuted }]}>เก็บรหัสไว้แล้ว</Text>
              </Pressable>
            </View>
          </NativeCard>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 56 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: spacing.sm,
    marginLeft: 4,
    marginTop: spacing.lg,
  },
  list: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 60,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowCopy: { flex: 1, minWidth: 0, marginHorizontal: 12 },
  iconWrap: { alignItems: 'center', height: 24, justifyContent: 'center', width: 24 },
  label: { fontSize: 16, fontWeight: '600' },
  subLabel: {
    fontSize: 12.5,
    fontWeight: '500',
    lineHeight: 18,
    marginTop: 2,
  },
  value: { fontSize: 14, fontWeight: '600', maxWidth: '56%', textAlign: 'right' },
  badgePill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgePillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  mfaContainer: {
    paddingBottom: 14,
  },
  mfaMethodCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 14,
  },
  mfaMethodHeader: {
    marginBottom: 6,
  },
  mfaMethodTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  mfaCredRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 8,
  },
  mfaCredTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  mfaCredActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  mfaMiniBtn: {
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  mfaMiniBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  mfaActionsRow: {
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  mfaBtnPrimary: {
    alignItems: 'center',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  mfaBtnOutline: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  mfaBtnText: {
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 19,
    textAlign: 'center',
  },
  recoveryCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginVertical: 8,
    gap: 6,
  },
  recoveryCodeText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 1,
    paddingVertical: 2,
  },
  dangerCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
  },
  dangerHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  dangerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  dangerDesc: {
    fontSize: 13,
    lineHeight: 20,
    marginBottom: spacing.lg,
  },
  deleteBtn: {
    alignItems: 'center',
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  deleteBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: { opacity: 0.75 },

  // Modal Styles
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.56)',
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    ...shadow.card,
    borderRadius: radius.xl || 20,
    borderWidth: 1,
    maxWidth: 420,
    padding: spacing.xl,
    width: '100%',
  },
  modalHeader: {
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  warningIconBadge: {
    alignItems: 'center',
    borderRadius: 24,
    height: 48,
    justifyContent: 'center',
    marginBottom: 12,
    width: 48,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
    textAlign: 'center',
  },
  errorBox: {
    alignItems: 'center',
    borderRadius: radius.md || 10,
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  inputGroup: {
    marginBottom: spacing.md,
  },
  inputLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  inputContainer: {
    alignItems: 'center',
    borderRadius: radius.md || 10,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 46,
    paddingHorizontal: 12,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    minHeight: 44,
  },
  eyeBtn: {
    padding: 6,
  },
  otpRow: {
    flexDirection: 'row',
    gap: 10,
  },
  otpInputContainer: {
    flex: 1,
  },
  otpTextInput: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 4,
    textAlign: 'center',
  },
  sendOtpBtn: {
    alignItems: 'center',
    borderRadius: radius.md || 10,
    justifyContent: 'center',
    minHeight: 46,
    minWidth: 112,
    paddingHorizontal: 12,
  },
  sendOtpBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  otpHelper: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
  },
  modalActions: {
    gap: 10,
    marginTop: spacing.lg,
  },
  confirmDeleteBtn: {
    alignItems: 'center',
    borderRadius: radius.md || 10,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.md,
  },
  confirmDeleteBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  cancelBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
