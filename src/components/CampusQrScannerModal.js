import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import jpeg from 'jpeg-js';
import jsQR from 'jsqr';
import Text, { AppTextInput as TextInput } from './AppText';
import CachedImage from './CachedImage';
import FeatureIcon from './FeatureIcon';
import { SkeletonBox } from './LikesSkeleton';
import { useTheme } from '../theme';
import { useMembership } from '../context/MembershipContext';
import { previewCampusQr, redeemCampusQr } from '../services/promoService';
import { getImageRequestUri } from '../utils/useRemoteImage';
import { extractCampusQrCandidate, formatThaiDateTime } from '../utils/qrCode';

const ScannerScroll = Platform.OS === 'web' ? ScrollView : KeyboardAwareScrollView;
const scannerScrollKeyboardProps = Platform.OS === 'web' ? {} : { bottomOffset: 36 };

const BASE64_LOOKUP = (() => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const table = new Int16Array(256).fill(-1);
  for (let i = 0; i < chars.length; i += 1) {
    table[chars.charCodeAt(i)] = i;
  }
  return table;
})();

function decodeBase64ToBytes(b64) {
  const clean = String(b64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  let len = Math.floor((clean.length * 3) / 4);
  if (clean.endsWith('==')) len -= 2;
  else if (clean.endsWith('=')) len -= 1;
  const out = new Uint8Array(Math.max(0, len));
  let ptr = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = BASE64_LOOKUP[clean.charCodeAt(i)];
    const b = BASE64_LOOKUP[clean.charCodeAt(i + 1)];
    const c = clean[i + 2] === '=' ? -1 : BASE64_LOOKUP[clean.charCodeAt(i + 2)];
    const d = clean[i + 3] === '=' ? -1 : BASE64_LOOKUP[clean.charCodeAt(i + 3)];
    if (a < 0 || b < 0) break;
    const triple = (a << 18) | (b << 12) | ((Math.max(0, c) & 63) << 6) | (Math.max(0, d) & 63);
    if (ptr < out.length) out[ptr++] = (triple >> 16) & 255;
    if (c >= 0 && ptr < out.length) out[ptr++] = (triple >> 8) & 255;
    if (d >= 0 && ptr < out.length) out[ptr++] = triple & 255;
  }
  return out;
}

function readableError(err, fallback) {
  if (!err) return fallback;
  if (typeof err === 'string' && err.trim()) return err;
  if (typeof err?.message === 'string' && err.message.trim()) return err.message;
  return fallback;
}

/**
 * In-app exclusive CampusMate QR scanner (live CameraView + 1-tap gallery QR decode + inline code input).
 */
export function CampusQrScannerBody({
  active = true,
  initialToken = null,
  onlyReferral = false,
  onSuccess,
  onDone,
  doneLabel = 'เสร็จสิ้น',
  inline = false,
}) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { refresh } = useMembership();
  const [permission, requestPermission] = useCameraPermissions();

  const [facing, setFacing] = useState('back');
  const [torch, setTorch] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [codeFocused, setCodeFocused] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [decodingImage, setDecodingImage] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [scannedToken, setScannedToken] = useState('');
  const [preview, setPreview] = useState(null);
  const [redeemed, setRedeemed] = useState(null);
  const lastScannedRef = useRef({ data: '', at: 0 });

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardVisible(false);
      setCodeFocused(false);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const resetState = useCallback(() => {
    setErrorMsg('');
    setScannedToken('');
    setPreview(null);
    setRedeemed(null);
    setManualInput('');
    setTorch(false);
    setCodeFocused(false);
    lastScannedRef.current = { data: '', at: 0 };
  }, []);

  const handleCandidate = useCallback(
    async (rawText) => {
      Keyboard.dismiss();
      const check = extractCampusQrCandidate(rawText);
      if (!check.valid) {
        setErrorMsg(check.reason || 'QR Code นี้ไม่ใช่คิวอาร์โค้ดของ CampusMate');
        return;
      }
      setVerifying(true);
      setErrorMsg('');
      setPreview(null);
      setRedeemed(null);
      try {
        const res = await previewCampusQr(check.value);
        void Haptics.selectionAsync().catch(() => {});
        setScannedToken(check.value);
        setPreview(res);
      } catch (err) {
        setErrorMsg(readableError(err, 'ไม่พบคิวอาร์โค้ดนี้ หรือโค้ดหมดอายุแล้ว'));
      } finally {
        setVerifying(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!active) {
      resetState();
      return;
    }
    if (initialToken) {
      setManualInput(initialToken);
      void handleCandidate(initialToken);
    }
  }, [active, initialToken, resetState, handleCandidate]);

  const handlePickQrImage = async () => {
    setErrorMsg('');
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 1,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      setDecodingImage(true);
      const asset = picked.assets[0];
      const widths = [1200, 860, 560, 380];
      let decodedData = null;
      for (const width of widths) {
        try {
          const manipulated = await ImageManipulator.manipulateAsync(
            asset.uri,
            [{ resize: { width } }],
            { compress: 0.94, format: ImageManipulator.SaveFormat.JPEG, base64: true },
          );
          if (!manipulated?.base64) continue;
          const bytes = decodeBase64ToBytes(manipulated.base64);
          const rawImageData = jpeg.decode(bytes, { useTArray: true });
          const qr = jsQR(rawImageData.data, rawImageData.width, rawImageData.height, {
            inversionAttempts: 'attemptBoth',
          });
          if (qr?.data) {
            decodedData = qr.data;
            break;
          }
        } catch {
          // Try next resolution scale
        }
      }
      if (!decodedData) {
        setErrorMsg('ไม่พบ QR Code ในรูปภาพนี้ ลองเลือกรูปที่เห็น QR ชัดเจนหรือกรอกรหัสด้านล่าง');
        return;
      }
      await handleCandidate(decodedData);
    } catch (err) {
      setErrorMsg(readableError(err, 'ไม่สามารถอ่านรูปภาพ QR Code ได้'));
    } finally {
      setDecodingImage(false);
    }
  };

  const handleConfirmRedeem = async () => {
    if (!scannedToken || redeeming) return;
    setRedeeming(true);
    setErrorMsg('');
    try {
      const result = await redeemCampusQr(scannedToken);
      setRedeemed(result);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      void refresh().catch(() => {});
      onSuccess?.(result);
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setErrorMsg(readableError(err, 'ไม่สามารถใช้สิทธิ์คิวอาร์โค้ดนี้ได้'));
    } finally {
      setRedeeming(false);
    }
  };

  const resetPreviewOnly = () => {
    setPreview(null);
    setScannedToken('');
    setErrorMsg('');
    lastScannedRef.current = { data: '', at: 0 };
  };

  const referrerPhoto = preview?.referrer?.photoUrl
    ? getImageRequestUri(preview.referrer.photoUrl)
    : null;
  const redeemedPhoto = redeemed?.referrer?.photoUrl
    ? getImageRequestUri(redeemed.referrer.photoUrl)
    : null;

  const bodyContent = (
    <>
      {verifying && !preview && !redeemed ? (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="กำลังตรวจสอบคิวอาร์โค้ด"
          style={[styles.resultCard, { backgroundColor: colors.card, borderColor: colors.line }]}
        >
          <SkeletonBox width={120} height={24} borderRadius={999} />
          <SkeletonBox width="65%" height={20} borderRadius={7} />
          <SkeletonBox width="100%" height={44} borderRadius={14} />
        </View>
      ) : redeemed ? (
        <View style={[styles.resultCard, { backgroundColor: colors.card, borderColor: colors.green }]}>
          <View style={styles.successCircle}>
            <FeatureIcon name="checkmark.seal.fill" size={34} color={colors.ink} />
          </View>
          <Text style={[styles.resultTitle, { color: colors.ink }]}>
            รับสิทธิ์ Plus +{redeemed.grantedDays} วันแล้ว!
          </Text>
          <Text style={[styles.resultSubtitle, { color: colors.inkMuted }]}>
            {redeemed.title}
          </Text>

          <View style={[styles.untilPill, { backgroundColor: colors.greenSoft }]}>
            <Text style={[styles.untilText, { color: colors.green }]}>
              ใช้ได้ถึง {formatThaiDateTime(redeemed.newUntilMs)}
            </Text>
          </View>

          {redeemed.referrer ? (
            <View style={[styles.friendRow, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}>
              {redeemedPhoto ? (
                <CachedImage
                  source={{ uri: redeemedPhoto }}
                  imageIdentity={`ref-done:${redeemed.referrer.uid}`}
                  contentFit="cover"
                  style={styles.avatarImg}
                />
              ) : (
                <View style={[styles.avatarFallback, { backgroundColor: colors.primarySoft }]}>
                  <Text style={[styles.avatarInitial, { color: colors.primary }]}>
                    {(redeemed.referrer.displayName || 'C').slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={styles.friendInfo}>
                <View style={styles.nameRow}>
                  <Text style={[styles.friendName, { color: colors.ink }]} numberOfLines={1}>
                    {redeemed.referrer.displayName}
                  </Text>
                  {redeemed.referrer.isFaceVerified ? (
                    <FeatureIcon name="checkmark.seal.fill" size={14} color="#0EA5E9" />
                  ) : null}
                </View>
                <Text style={[styles.friendMeta, { color: colors.inkMuted }]} numberOfLines={1}>
                  {redeemed.referrer.faculty || redeemed.referrer.university || 'ผู้แนะนำ'}
                </Text>
              </View>
            </View>
          ) : null}

          <Pressable
            onPress={() => {
              resetState();
              if (onDone) {
                onDone();
              }
            }}
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: colors.primary, opacity: pressed ? 0.9 : 1 },
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>{doneLabel}</Text>
          </Pressable>
        </View>
      ) : preview ? (
        <View style={[styles.resultCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <View style={[styles.kindPill, { backgroundColor: colors.primarySoft }]}>
            <FeatureIcon name="gift.fill" size={13} color={colors.primary} />
            <Text style={[styles.kindPillText, { color: colors.primary }]}>
              {preview.kind === 'referral' ? 'คำเชิญจากเพื่อน' : 'โปรโมชั่นพิเศษ'}
            </Text>
          </View>

          <Text style={[styles.previewTitle, { color: colors.ink }]}>{preview.title}</Text>
          {preview.kind === 'promo' && preview.description ? (
            <Text style={[styles.previewDesc, { color: colors.inkMuted }]}>
              {preview.description}
            </Text>
          ) : null}

          <View style={[styles.daysBanner, { backgroundColor: isDark ? 'rgba(245,158,11,0.16)' : '#FFFBEB', borderColor: '#F59E0B' }]}>
            <FeatureIcon name="sparkles" size={16} color="#D97706" />
            <Text style={[styles.daysBannerText, { color: isDark ? '#FCD34D' : '#92400E' }]}>
              ฟรี CampusMate Plus +{preview.plusDays} วัน
            </Text>
          </View>

          {preview.kind === 'referral' && preview.referrer ? (
            <View style={[styles.friendRow, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}>
              {referrerPhoto ? (
                <CachedImage
                  source={{ uri: referrerPhoto }}
                  imageIdentity={`ref-prev:${preview.referrer.uid}`}
                  contentFit="cover"
                  style={styles.avatarImg}
                />
              ) : (
                <View style={[styles.avatarFallback, { backgroundColor: colors.primarySoft }]}>
                  <Text style={[styles.avatarInitial, { color: colors.primary }]}>
                    {(preview.referrer.displayName || 'C').slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={styles.friendInfo}>
                <View style={styles.nameRow}>
                  <Text style={[styles.friendName, { color: colors.ink }]} numberOfLines={1}>
                    {preview.referrer.displayName}
                  </Text>
                  {preview.referrer.isFaceVerified ? (
                    <FeatureIcon name="checkmark.seal.fill" size={14} color="#0EA5E9" />
                  ) : null}
                </View>
                <Text style={[styles.friendMeta, { color: colors.inkMuted }]} numberOfLines={1}>
                  {preview.referrer.faculty || preview.referrer.university || 'เพื่อน CampusMate'}
                </Text>
              </View>
            </View>
          ) : null}

          {preview.kind === 'promo' ? (
            <View style={styles.metaGrid}>
              <View style={[styles.metaChip, { backgroundColor: colors.surfaceContainerLow }]}>
                <Text style={[styles.metaLabel, { color: colors.inkMuted }]}>รหัส</Text>
                <Text style={[styles.metaValue, { color: colors.ink }]}>{preview.code}</Text>
              </View>
              <View style={[styles.metaChip, { backgroundColor: colors.surfaceContainerLow }]}>
                <Text style={[styles.metaLabel, { color: colors.inkMuted }]}>คงเหลือ</Text>
                <Text style={[styles.metaValue, { color: colors.ink }]}>
                  {preview.remaining === null || preview.remaining === undefined
                    ? 'ไม่จำกัด'
                    : `${preview.remaining} สิทธิ์`}
                </Text>
              </View>
            </View>
          ) : null}

          {errorMsg ? (
            <View
              style={[
                styles.errorBox,
                { backgroundColor: colors.dangerSoft, borderColor: colors.danger, width: '100%' },
              ]}
            >
              <FeatureIcon name="exclamationmark.triangle.fill" size={16} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
            </View>
          ) : null}

          <View style={styles.previewActions}>
            <Pressable
              disabled={redeeming}
              onPress={resetPreviewOnly}
              style={({ pressed }) => [
                styles.secondaryBtn,
                { borderColor: colors.line, backgroundColor: colors.surfaceRaised, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>สแกนใหม่</Text>
            </Pressable>
            <Pressable
              disabled={redeeming}
              onPress={handleConfirmRedeem}
              style={({ pressed }) => [
                styles.primaryBtn,
                styles.flexBtn,
                { backgroundColor: colors.primary, opacity: pressed || redeeming ? 0.8 : 1 },
              ]}
            >
              {redeeming ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>
                  รับสิทธิ์ทันที
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      ) : (
        /* Unified Clean Scanner View: Camera + 1-Tap Photo Upload + Inline Code Row */
        <View style={styles.scannerStack}>
          <View style={styles.cameraStageWrap}>
            {permission?.granted ? (
              <View
                style={[
                  styles.cameraBox,
                  inline && styles.cameraBoxInline,
                  (keyboardVisible || codeFocused) && styles.cameraBoxCompact,
                ]}
              >
                {active ? (
                  <CameraView
                    style={StyleSheet.absoluteFill}
                    facing={facing}
                    enableTorch={torch && facing === 'back'}
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={
                      verifying || preview || redeeming || decodingImage
                        ? undefined
                        : ({ data }) => {
                            const now = Date.now();
                            const prev = lastScannedRef.current;
                            if (data && (prev.data !== data || now - prev.at > 2600)) {
                              lastScannedRef.current = { data, at: now };
                              void handleCandidate(data);
                            }
                          }
                    }
                  />
                ) : null}

                {/* Centered 4-corner reticle brackets */}
                <View pointerEvents="none" collapsable={false} style={styles.reticleOverlay}>
                  <View
                    style={[
                      styles.reticleFrame,
                      (keyboardVisible || codeFocused) && styles.reticleFrameCompact,
                    ]}
                  >
                    <View style={[styles.corner, styles.cornerTL]} />
                    <View style={[styles.corner, styles.cornerTR]} />
                    <View style={[styles.corner, styles.cornerBL]} />
                    <View style={[styles.corner, styles.cornerBR]} />
                  </View>
                </View>

                {/* Top camera controls */}
                <View style={styles.cameraControls}>
                  {facing === 'back' ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="เปิด/ปิดแฟลช"
                      onPress={() => setTorch((v) => !v)}
                      style={styles.camControlBtn}
                    >
                      <FeatureIcon
                        name={torch ? 'flashlight.on.fill' : 'flashlight.off.fill'}
                        size={18}
                        color={torch ? '#FCD34D' : '#FFFFFF'}
                      />
                    </Pressable>
                  ) : (
                    <View />
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="สลับกล้องหน้า/หลัง"
                    onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
                    style={styles.camControlBtn}
                  >
                    <FeatureIcon name="camera.rotate.fill" size={18} color="#FFFFFF" />
                  </Pressable>
                </View>

                {/* Bottom floating gallery QR picker inside camera frame */}
                <View style={styles.cameraBottomBar}>
                  <Pressable
                    disabled={decodingImage || verifying}
                    onPress={handlePickQrImage}
                    style={({ pressed }) => [
                      styles.galleryPillBtn,
                      { opacity: pressed || decodingImage ? 0.8 : 1 },
                    ]}
                  >
                    {decodingImage ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <FeatureIcon name="photo.fill" size={14} color="#FFFFFF" />
                        <Text maxFontSizeMultiplier={1.15} style={styles.galleryPillText}>
                          เลือกรูป QR
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={[styles.permissionCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
                <FeatureIcon name="camera.fill" size={26} color={colors.primary} />
                <Text style={[styles.permissionTitle, { color: colors.ink }]}>
                  เปิดกล้องเพื่อสแกน QR
                </Text>
                <View style={styles.permissionActionsRow}>
                  <Pressable
                    onPress={() => void requestPermission()}
                    style={({ pressed }) => [
                      styles.primaryBtn,
                      styles.flexBtn,
                      { backgroundColor: colors.primary, opacity: pressed ? 0.9 : 1 },
                    ]}
                  >
                    <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>
                      อนุญาตกล้อง
                    </Text>
                  </Pressable>
                  <Pressable
                    disabled={decodingImage || verifying}
                    onPress={handlePickQrImage}
                    style={({ pressed }) => [
                      styles.secondaryBtn,
                      styles.flexBtn,
                      { borderColor: colors.line, backgroundColor: colors.surfaceRaised, opacity: pressed ? 0.85 : 1 },
                    ]}
                  >
                    {decodingImage ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>
                        เลือกรูป QR
                      </Text>
                    )}
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          {/* Unified Clean Code Input Bar */}
          <View
            style={[
              styles.inlineCodeBar,
              {
                backgroundColor: colors.card,
                borderColor: codeFocused ? colors.primary : colors.line,
              },
            ]}
          >
            <FeatureIcon
              name="qrcode"
              size={17}
              color={codeFocused ? colors.primary : colors.inkMuted}
            />
            <TextInput
              value={manualInput}
              onFocus={() => setCodeFocused(true)}
              onBlur={() => setCodeFocused(false)}
              onChangeText={(txt) => {
                setManualInput(txt);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="กรอกโค้ดโปรโมชั่น / รหัสเพื่อน"
              placeholderTextColor={colors.inkSoft}
              autoCapitalize="characters"
              autoCorrect={false}
              maxFontSizeMultiplier={1.1}
              returnKeyType="done"
              onSubmitEditing={() => {
                if (manualInput.trim()) void handleCandidate(manualInput);
              }}
              style={[styles.inlineCodeInput, { color: colors.ink }]}
            />
            {manualInput.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="ล้างโค้ด"
                hitSlop={8}
                onPress={() => {
                  setManualInput('');
                  if (errorMsg) setErrorMsg('');
                }}
                style={styles.clearInputBtn}
              >
                <FeatureIcon name="xmark.circle.fill" size={17} color={colors.inkSoft} />
              </Pressable>
            ) : null}
            <Pressable
              disabled={verifying || !manualInput.trim()}
              onPress={() => void handleCandidate(manualInput)}
              style={({ pressed }) => [
                styles.inlineCodeSubmitBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: pressed || verifying || !manualInput.trim() ? 0.45 : 1,
                },
              ]}
            >
              <Text
                maxFontSizeMultiplier={1.1}
                style={[styles.inlineCodeSubmitText, { color: colors.onPrimary }]}
              >
                ตกลง
              </Text>
            </Pressable>
          </View>

          {errorMsg ? (
            <View
              style={[
                styles.errorBox,
                { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
              ]}
            >
              <FeatureIcon name="exclamationmark.triangle.fill" size={16} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
            </View>
          ) : null}
        </View>
      )}
    </>
  );

  if (inline) {
    return <View style={styles.inlineBody}>{bodyContent}</View>;
  }

  return (
    <ScannerScroll
      contentContainerStyle={[
        styles.body,
        { paddingBottom: Math.max(insets.bottom + 24, 32) },
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      {...scannerScrollKeyboardProps}
    >
      {bodyContent}
    </ScannerScroll>
  );
}

/**
 * Modal presentation wrapper for the CampusMate QR scanner (used in onboarding & profile flows).
 */
export default function CampusQrScannerModal({
  visible,
  onClose,
  initialToken = null,
  onlyReferral = false,
  title = 'สแกนคิวอาร์โค้ด CampusMate',
  onSuccess,
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={Boolean(visible)}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.root, { backgroundColor: colors.canvas }]}
      >
        <View
          style={[
            styles.header,
            {
              paddingTop: Platform.OS === 'android' ? Math.max(insets.top, 14) : 16,
              borderBottomColor: colors.line,
              backgroundColor: colors.card,
            },
          ]}
        >
          <View style={styles.headerLeft}>
            <FeatureIcon name="qrcode.viewfinder" size={20} color={colors.primary} />
            <View style={styles.headerTitles}>
              <Text style={[styles.headerTitle, { color: colors.ink }]} numberOfLines={1}>
                {title}
              </Text>
              <Text style={[styles.headerSubtitle, { color: colors.inkMuted }]} numberOfLines={1}>
                รองรับทั้งคิวอาร์เพื่อนแนะนำและโปรโมชั่น Plus
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ปิดหน้าสแกน"
            onPress={onClose}
            style={({ pressed }) => [
              styles.closeBtn,
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <FeatureIcon name="xmark" size={18} color={colors.ink} />
          </Pressable>
        </View>

        <CampusQrScannerBody
          active={Boolean(visible)}
          initialToken={initialToken}
          onlyReferral={onlyReferral}
          onSuccess={onSuccess}
          onDone={onClose}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  headerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitles: { flex: 1 },
  headerTitle: { fontSize: 16, fontWeight: '800' },
  headerSubtitle: { fontSize: 11.5, marginTop: 1 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: 14, gap: 10 },
  tabsRow: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 16,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 12,
  },
  tabBtnActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  tabLabel: { fontSize: 12.5, fontWeight: '700' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  errorText: { flex: 1, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  scannerStack: { width: '100%', gap: 10 },
  cameraStageWrap: { width: '100%' },
  inlineBody: { gap: 10 },
  cameraBox: {
    height: 304,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: '#090D16',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBoxInline: {
    height: 296,
  },
  cameraBoxCompact: {
    height: 204,
  },
  reticleOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    paddingBottom: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticleFrame: {
    width: 176,
    height: 176,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    position: 'relative',
  },
  reticleFrameCompact: {
    width: 124,
    height: 124,
    borderRadius: 20,
  },
  corner: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderColor: '#FB7185',
  },
  cornerTL: {
    top: -1,
    left: -1,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 18,
  },
  cornerTR: {
    top: -1,
    right: -1,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 18,
  },
  cornerBL: {
    bottom: -1,
    left: -1,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 18,
    borderColor: '#818CF8',
  },
  cornerBR: {
    bottom: -1,
    right: -1,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 18,
    borderColor: '#818CF8',
  },
  cameraControls: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  camControlBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(15,23,42,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBottomBar: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    alignItems: 'center',
  },
  galleryPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15,23,42,0.74)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  galleryPillText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  permissionCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
    gap: 12,
  },
  permissionActionsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
  },
  inlineCodeBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 18,
    borderWidth: 1,
    paddingLeft: 13,
    paddingRight: 6,
    paddingVertical: 6,
    minHeight: 52,
  },
  inlineCodeInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 4,
    paddingHorizontal: 2,
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '600',
  },
  clearInputBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCodeSubmitBtn: {
    minHeight: 38,
    paddingHorizontal: 15,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCodeSubmitText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '800',
  },
  panelCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 11,
    alignItems: 'center',
  },
  permissionIcon: {
    width: 62,
    height: 62,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  permissionSub: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  codeHeading: { width: '100%', fontSize: 14.5, fontWeight: '800' },
  codeInput: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    fontWeight: '700',
  },
  primaryBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '800' },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '700' },
  flexBtn: { flex: 1, width: 'auto' },
  resultCard: {
    borderRadius: 24,
    borderWidth: 1.5,
    padding: 20,
    gap: 14,
    alignItems: 'center',
  },
  successCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTitle: { fontSize: 20, fontWeight: '900', textAlign: 'center' },
  resultSubtitle: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  untilPill: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  untilText: { fontSize: 13, fontWeight: '800' },
  kindPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  kindPillText: { fontSize: 12, fontWeight: '800' },
  previewTitle: { fontSize: 19, fontWeight: '900', textAlign: 'center' },
  previewDesc: { fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
  daysBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  daysBannerText: { fontSize: 14.5, fontWeight: '800' },
  friendRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatarImg: { width: 46, height: 46, borderRadius: 23 },
  avatarFallback: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: { fontSize: 16, fontWeight: '900' },
  friendInfo: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  friendName: { fontSize: 15, fontWeight: '800', flexShrink: 1 },
  friendMeta: { fontSize: 12, marginTop: 2 },
  metaGrid: { width: '100%', flexDirection: 'row', gap: 10 },
  metaChip: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    gap: 3,
  },
  metaLabel: { fontSize: 11.5 },
  metaValue: { fontSize: 14, fontWeight: '800' },
  previewActions: { width: '100%', flexDirection: 'row', gap: 10, marginTop: 2 },
});
