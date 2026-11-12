import { Pressable } from '../components/NativePressable';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Linking, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { BottomSheet, Host, RNHostView } from '@expo/ui';
import { useNavigation } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Text from '../components/AppText';
import FeatureIcon from '../components/FeatureIcon';
import FaceVerificationModal from '../components/FaceVerificationModal';
import ChatImageEditorModal from '../components/ChatImageEditorModal';
import { useApp, useAppActions, useAppProfile } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { MAX_PROFILE_PHOTOS } from '../data/profilePhotos';
import { useTheme } from '../theme';
import { showAlert } from '../utils/appAlert';
import { compressProfileImage, validateImageSize, MAX_PROFILE_IMAGE_SIZE_MB } from '../utils/compressImage';
import { getImageRequestUri } from '../utils/useRemoteImage';
import { prefetchGalleryImage, uploadGalleryImage } from '../services/profileGalleryService';
import {
  canBypassPhotoVerification,
  galleryAfterPromotion,
  isCommittedProfilePhoto,
  isPrivilegedProfile,
  sameProfilePhoto,
} from '../utils/profilePhoto';

const isAdminProfile = (profile, user) => isPrivilegedProfile(profile, user);

const PHOTO_ROWS = Array.from({ length: Math.ceil(MAX_PROFILE_PHOTOS / 3) }, (_, row) =>
  Array.from({ length: 3 }, (_, column) => row * 3 + column).filter(index => index < MAX_PROFILE_PHOTOS));

function photoDraft(profile) {
  const avatarUri = profile?.avatarUri || null;
  const seen = [];
  return {
    avatarUri,
    gallery: (Array.isArray(profile?.gallery) ? profile.gallery : [])
      .filter((uri) => typeof uri === 'string' && uri)
      .filter((uri) => {
        if (sameProfilePhoto(uri, avatarUri) || seen.some((previous) => sameProfilePhoto(previous, uri))) return false;
        seen.push(uri);
        return true;
      })
      .slice(0, MAX_PROFILE_PHOTOS - 1),
  };
}

function normalizePhotoDraft(nextDraft) {
  const avatarUri = typeof nextDraft?.avatarUri === 'string' && nextDraft.avatarUri ? nextDraft.avatarUri : null;
  const seen = [];
  const gallery = (Array.isArray(nextDraft?.gallery) ? nextDraft.gallery : [])
    .filter((uri) => typeof uri === 'string' && uri)
    .filter((uri) => {
      if (sameProfilePhoto(uri, avatarUri) || seen.some((previous) => sameProfilePhoto(previous, uri))) return false;
      seen.push(uri);
      return true;
    })
    .slice(0, MAX_PROFILE_PHOTOS - 1);
  return { avatarUri, gallery };
}

async function resolveGalleryUploads(gallery, ownerId) {
  const entries = Array.isArray(gallery) ? gallery : [];
  return Promise.all(entries.map(async (uri) => (
    /^https:\/\//i.test(uri) ? uri : uploadGalleryImage(uri, ownerId)
  )));
}

function photoKey(draft) {
  const normalized = normalizePhotoDraft(draft);
  return JSON.stringify([normalized.avatarUri, normalized.gallery]);
}

function SortablePhotoSlot({
  index,
  uri,
  busy,
  colors,
  isDark,
  pendingMain,
  verified,
  avatarRevision,
  galleryLength,
  failed,
  attempt,
  uploading,
  processing,
  onPress,
  onRetry,
  onMove,
}) {
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const dragging = useSharedValue(false);
  const slotWidth = useSharedValue(0);
  const slotHeight = useSharedValue(0);
  const galleryIndex = index - 1;
  const canDrag = Boolean(uri && index > 0 && !busy);

  const gesture = React.useMemo(() => Gesture.Pan()
    .enabled(canDrag)
    .minPointers(1)
    .maxPointers(1)
    .activateAfterLongPress(350)
    .onStart(() => {
      dragging.set(true);
      translateX.set(0);
      translateY.set(0);
    })
    .onUpdate((event) => {
      translateX.set(event.translationX);
      translateY.set(event.translationY);
    })
    .onFinalize((event) => {
      const width = slotWidth.get();
      const height = slotHeight.get();
      if (width > 0 && height > 0 && galleryLength > 1) {
        const stepX = width + 14;
        const stepY = height + 16;
        // The avatar occupies grid slot 0. Calculate from the actual screen
        // slot, then convert the destination back to a gallery index.
        const fromColumn = index % 3;
        const fromRow = Math.floor(index / 3);
        const nextColumn = Math.max(0, Math.min(2, Math.round((fromColumn * stepX + event.translationX) / stepX)));
        const nextRow = Math.max(0, Math.round((fromRow * stepY + event.translationY) / stepY));
        const nextSlot = Math.max(1, Math.min(galleryLength, nextRow * 3 + nextColumn));
        const nextIndex = nextSlot - 1;
        if (nextIndex !== galleryIndex) scheduleOnRN(onMove, galleryIndex, nextIndex);
      }
      dragging.set(false);
      translateX.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: event.velocityX }));
      translateY.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: event.velocityY }));
    }), [canDrag, galleryIndex, galleryLength, index, onMove, slotHeight, slotWidth, translateX, translateY, dragging]);

  const animatedStyle = useAnimatedStyle(() => ({
    zIndex: dragging.get() ? 10 : 0,
    transform: [
      { translateX: translateX.get() },
      { translateY: translateY.get() },
      { scale: dragging.get() ? 1.04 : 1 },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        onLayout={({ nativeEvent: { layout } }) => {
          slotWidth.set(layout.width);
          slotHeight.set(layout.height);
        }}
        style={[styles.photoSlot, animatedStyle]}
      >
        <Pressable
          accessibilityLabel={uri ? `จัดการรูป${index === 0 ? 'โปรไฟล์หลัก' : `ที่ ${index + 1}`}` : `เพิ่มรูป${index === 0 ? 'โปรไฟล์หลัก' : `ที่ ${index + 1}`}`}
          accessibilityHint={canDrag ? 'กดค้างแล้วลากเพื่อเปลี่ยนตำแหน่งรูปภาพ' : undefined}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={onPress}
          style={({ pressed }) => [styles.photoPressable, pressed && styles.pressed]}
        >
          <View style={[styles.photoFrame, uri
            ? { backgroundColor: isDark ? '#000000' : colors.surfaceRaised }
            : [styles.emptyFrame, { backgroundColor: isDark ? colors.surfaceContainerLow : colors.card, borderColor: index === 0 ? colors.primary : (colors.outlineVariant || colors.line) }]]}
          >
            {uri ? <Image key={`${uri}:${attempt}`} onLoad={() => onRetry(false)} source={{ uri: getImageRequestUri(uri, index === 0 ? avatarRevision : undefined) }} contentFit="cover" style={StyleSheet.absoluteFill} onError={() => onRetry(true)} /> : null}
            {uri && failed ? <View style={styles.imageError}><FeatureIcon name="photo.badge.exclamationmark" size={26} color={colors.inkMuted} /><Text style={{ color: colors.inkMuted, textAlign: 'center', fontSize: 12 }}>โหลดรูปไม่สำเร็จ</Text><Pressable accessibilityRole="button" accessibilityLabel={`ลองโหลดรูปที่ ${index + 1} อีกครั้ง`} onPress={(event) => { event.stopPropagation(); onRetry(false, true); }} style={{ minHeight: 48, paddingHorizontal: 6, justifyContent: 'center' }}><Text style={{ color: colors.accentText, fontWeight: '700', textAlign: 'center' }}>ลองโหลดใหม่</Text></Pressable></View> : null}
            {!uri && !processing ? (
              <View pointerEvents="none" style={styles.emptyContent}>
                <View style={[styles.addCircle, { backgroundColor: index === 0 ? colors.primary : colors.primarySoft }]}>
                  <FeatureIcon name="plus" size={22} color={index === 0 ? colors.onPrimary : colors.accentText} />
                </View>
                <Text style={[styles.emptyLabel, { color: index === 0 ? colors.accentText : colors.inkMuted }]}>{index === 0 ? 'รูปหลัก' : 'เพิ่มรูป'}</Text>
              </View>
            ) : null}
            {(uri && uploading) || processing ? <View style={styles.uploadStatus} accessibilityLiveRegion="polite"><ActivityIndicator size="small" color="#FFFFFF" /><Text style={styles.uploadStatusText}>{uploading ? 'กำลังอัปโหลด…' : 'กำลังเตรียมรูป…'}</Text></View> : null}
            {uri && index > 0 && !uploading ? <View pointerEvents="none" style={styles.orderBadge}><Text style={styles.orderBadgeText}>{index + 1}</Text></View> : null}
            {uri && index === 0 ? (
              <View pointerEvents="none" style={styles.mainBadge}>
                {verified ? <FeatureIcon name="checkmark.seal.fill" size={12} color="#FFFFFF" /> : null}
                <Text numberOfLines={1} style={styles.mainBadgeText}>{pendingMain ? 'รอยืนยัน' : 'รูปหลัก'}</Text>
              </View>
            ) : null}
            {uri ? <View pointerEvents="none" style={styles.editBadge}><FeatureIcon name="pencil" size={14} color="#FFFFFF" /></View> : null}
          </View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

export default function ProfilePhotosScreen({ onClose }) {
  const { colors, isDark } = useTheme();
  const { profile } = useAppProfile();
  const { user } = useApp() || {};
  const { saveProfile, markFaceVerified, refetchProfile } = useAppActions();
  const isPrivileged = isPrivilegedProfile(profile, user);
  const canBypassVerification = useCallback((candidateUri) => canBypassPhotoVerification(profile, user, candidateUri), [profile, user]);
  const { showToast, showImageModeration } = useToast();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [draft, setDraft] = useState(() => photoDraft(profile));
  const [savedKey, setSavedKey] = useState(() => photoKey(photoDraft(profile)));
  const [saving, setSaving] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processingIndex, setProcessingIndex] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [sheet, setSheet] = useState(null);
  const [verificationVisible, setVerificationVisible] = useState(false);
  const [verificationCandidate, setVerificationCandidate] = useState(null);
  const [mayLeave, setMayLeave] = useState(false);
  const [failedImages, setFailedImages] = useState({});
  const [imageAttempts, setImageAttempts] = useState({});
  const [editingPhoto, setEditingPhoto] = useState(null);
  // Local photos whose upload has started but not finished.
  const [uploading, setUploading] = useState({});
  const candidateRef = useRef(null);
  const editingPhotoRef = useRef(null);
  const mountedRef = useRef(true);
  const profileIdRef = useRef(profile?.id);
  profileIdRef.current = profile?.id;
  const savingRef = useRef(false);
  const processingRef = useRef(false);
  const verificationPassedRef = useRef(false);
  const photoActionTimer = useRef(null);
  const dirty = photoKey(draft) !== savedKey;
  const busy = saving || processing || verificationVisible || Boolean(editingPhoto);
  const background = isDark ? '#15120F' : colors.canvas;
  const sourceKey = photoKey(photoDraft(profile));

  // Remote profile updates may refresh a clean editor, but never replace a draft.
  useEffect(() => {
    if (dirty || savingRef.current || processingRef.current || verificationVisible || editingPhotoRef.current) return;
    const next = photoDraft(profile);
    setDraft(next);
    setSavedKey(photoKey(next));
  }, [sourceKey, profile?.id]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; editingPhotoRef.current = null; clearTimeout(photoActionTimer.current); };
  }, []);

  useEffect(() => {
    if (mayLeave) onClose?.();
  }, [mayLeave, onClose]);

  usePreventRemove(!mayLeave && (dirty || busy), ({ data }) => {
    if (savingRef.current) {
      showToast('กำลังบันทึกรูปภาพ กรุณารอสักครู่...', 'info');
      return;
    }

    if (processingRef.current || verificationVisible || editingPhotoRef.current) {
      showAlert('ยกเลิกและออก?', 'มีการดำเนินการเกี่ยวกับรูปภาพที่ยังไม่เสร็จสิ้น ต้องการยกเลิกและออกจากหน้านี้หรือไม่?', [
        { text: 'อยู่ต่อ', style: 'cancel' },
        {
          text: 'ยกเลิกและออก',
          style: 'destructive',
          onPress: () => {
            processingRef.current = false;
            setProcessing(false);
            editingPhotoRef.current = null;
            setEditingPhoto(null);
            candidateRef.current = null;
            setVerificationCandidate(null);
            setVerificationVisible(false);
            const clean = photoDraft(profile);
            setDraft(clean);
            setSavedKey(photoKey(clean));
            navigation.dispatch(data.action);
          },
        },
      ]);
      return;
    }

    showAlert('ยังไม่ได้บันทึกรูปภาพ', 'ต้องการออกและยกเลิกการเปลี่ยนแปลงรูปภาพหรือไม่?', [
      { text: 'แก้ไขต่อ', style: 'cancel' },
      {
        text: 'ยกเลิกการเปลี่ยนแปลง',
        style: 'destructive',
        onPress: () => {
          const clean = photoDraft(profile);
          setDraft(clean);
          setSavedKey(photoKey(clean));
          navigation.dispatch(data.action);
        },
      },
    ]);
  });

  const reportSaveError = useCallback((error) => {
    const message = error?.message || 'บันทึกรูปภาพไม่สำเร็จ กรุณาลองอีกครั้ง';
    setErrorMessage(message);
    if (error?.isModerationViolation || error?.isModerationUnavailable) showImageModeration(error);
    else showToast(message, 'error');
  }, [showImageModeration, showToast]);

  const savePhotos = async (nextDraft = draft, { close = false, message } = {}) => {
    if (savingRef.current) return false;
    const normalizedDraft = normalizePhotoDraft(nextDraft);
    if (!normalizedDraft.avatarUri) {
      setErrorMessage('กรุณาเพิ่มรูปโปรไฟล์หลักก่อนบันทึก');
      showToast('กรุณาเพิ่มรูปโปรไฟล์หลักก่อนบันทึก', 'info');
      return false;
    }
    savingRef.current = true;
    setSaving(true);
    setErrorMessage('');
    try {
      const ownerId = profileIdRef.current;
      if (!ownerId) throw new Error('ไม่พบเจ้าของรูปภาพ กรุณาลองใหม่อีกครั้ง');
      const uploadedGallery = await resolveGalleryUploads(normalizedDraft.gallery, ownerId);
      if (!mountedRef.current || profileIdRef.current !== ownerId) return false;

      // Upload local avatarUri if not already a remote URL
      let uploadedAvatarUri = normalizedDraft.avatarUri;
      if (uploadedAvatarUri && !/^https?:\/\//i.test(uploadedAvatarUri)) {
        uploadedAvatarUri = await uploadGalleryImage(uploadedAvatarUri, ownerId);
      }
      if (!mountedRef.current || profileIdRef.current !== ownerId) return false;

      const committedDraft = { ...normalizedDraft, avatarUri: uploadedAvatarUri, gallery: uploadedGallery };
      // Main-photo replacement goes through verifyMainPhoto; this persists
      // gallery edits only after every local image has an owned server URL.
      const committed = await saveProfile({
        avatarUri: committedDraft.avatarUri,
        gallery: committedDraft.gallery,
        isFaceVerified: nextDraft.isFaceVerified ?? true,
      });
      if (!committed || !sameProfilePhoto(committed.avatarUri, committedDraft.avatarUri)) {
        throw new Error('เซิร์ฟเวอร์ยังไม่ยืนยันรูปใหม่ กรุณารอสักครู่แล้วลองอีกครั้ง');
      }
      const next = photoDraft(committed || committedDraft);
      setDraft(next);
      setSavedKey(photoKey(next));
      if (typeof refetchProfile === 'function') {
        refetchProfile().catch(() => {});
      }
      showToast(message || 'บันทึกรูปภาพเรียบร้อยแล้ว', 'success');
      if (close) setMayLeave(true);
      return true;
    } catch (error) {
      reportSaveError(error);
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const trackUpload = (uri, upload) => {
    setUploading((current) => ({ ...current, [uri]: true }));
    upload
      .finally(() => { if (mountedRef.current) setUploading(({ [uri]: _settled, ...rest }) => rest); })
      .catch(() => {});
    return upload;
  };

  // A moderated candidate has a unique immutable URL. Keep the published
  // main photo unchanged until the server commits its verification result.
  // The new photo shows at once and uploads while the consent screen is read.
  const verifyMainPhoto = (uri, gallery = draft.gallery) => {
    if (!uri || savingRef.current || processingRef.current) return;
    const ownerId = profile?.id;
    const upload = /^https:\/\//i.test(uri) ? Promise.resolve(uri) : trackUpload(uri, uploadGalleryImage(uri, ownerId));
    const candidate = { uri, upload, gallery: [...gallery], ownerId };
    candidateRef.current = candidate;
    upload.catch((error) => {
      if (candidateRef.current !== candidate || !mountedRef.current || profileIdRef.current !== ownerId) return;
      candidateRef.current = null;
      setVerificationVisible(false);
      setVerificationCandidate(null);
      reportSaveError(error);
    });
    setVerificationCandidate(candidate);
    verificationPassedRef.current = false;
    setVerificationVisible(true);
  };

  const showPhotoPermission = () => showAlert(
    'อนุญาตการเข้าถึงรูปภาพ',
    'เปิดสิทธิ์การเข้าถึงรูปภาพในการตั้งค่าแอป เพื่อเพิ่มรูปภาพในโปรไฟล์',
    [
      { text: 'ยกเลิก', style: 'cancel' },
      { text: 'เปิดการตั้งค่า', onPress: () => Linking.openSettings().catch(() => showToast('เปิดการตั้งค่าไม่ได้ กรุณาเปิดจากการตั้งค่าของอุปกรณ์', 'info')) },
    ],
  );

  const openPhotoEditor = async (index, sourceUri, replacement = false) => {
    if (!sourceUri || savingRef.current || processingRef.current || editingPhotoRef.current || verificationVisible) return;
    const ownerId = profile?.id;
    processingRef.current = true;
    setProcessingIndex(index);
    setProcessing(true);
    setErrorMessage('');
    try {
      let uri = sourceUri;
      // The editor's native rotate/crop tools need a local file. Fetch the
      // owner's current image revision rather than a stale same-URL preview.
      if (/^https?:\/\//i.test(uri)) {
        const target = `${FileSystem.cacheDirectory}profile_edit_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
        const response = await FileSystem.downloadAsync(getImageRequestUri(uri, index === 0 ? profile?.avatarRevision : undefined), target);
        if (response.status < 200 || response.status >= 300) throw new Error('โหลดรูปสำหรับแก้ไขไม่สำเร็จ กรุณาลองอีกครั้ง');
        uri = response.uri;
      }
      const validation = await validateImageSize(uri, null, MAX_PROFILE_IMAGE_SIZE_MB);
      if (!validation.valid) throw new Error(validation.error);
      if (!mountedRef.current || profileIdRef.current !== ownerId) return;
      const previousAvatarUri = draft?.avatarUri || profile?.avatarUri || null;
      const session = { index, uri, uris: [uri], sourceUri, replacement, ownerId, gallery: [...draft.gallery], previousAvatarUri };
      editingPhotoRef.current = session;
      setEditingPhoto(session);
    } catch (error) {
      if (mountedRef.current && profileIdRef.current === ownerId) {
        setErrorMessage(error?.message || 'เปิดตัวแก้ไขรูปภาพไม่สำเร็จ');
        showToast(error?.message || 'เปิดตัวแก้ไขรูปภาพไม่สำเร็จ', 'error');
      }
    } finally {
      processingRef.current = false;
      if (mountedRef.current) setProcessing(false);
    }
  };

  const closePhotoEditor = () => {
    processingRef.current = false;
    editingPhotoRef.current = null;
    setEditingPhoto(null);
  };

  const applyEditedPhoto = async (result) => {
    const session = editingPhotoRef.current;
    if (!session || processingRef.current || profileIdRef.current !== session.ownerId) return;
    const editedUri = Array.isArray(result) ? result[0] : result;
    if (!editedUri) throw new Error('ไม่พบรูปภาพที่แก้ไข');
    if (!session.replacement && editedUri === session.uri) { closePhotoEditor(); return; }
    processingRef.current = true;
    setProcessingIndex(session.index);
    setProcessing(true);
    try {
      const uri = await compressProfileImage(editedUri);
      if (!mountedRef.current || editingPhotoRef.current !== session || profileIdRef.current !== session.ownerId) return;
      if (session.index === 0) {
        editingPhotoRef.current = null;
        setEditingPhoto(null);
        // Dismiss the shared native editor before opening face verification.
        // Keep the parent busy, but release the lock needed by savePhotos.
        processingRef.current = false;
        await new Promise(resolve => setTimeout(resolve, 500));
        if (mountedRef.current && profileIdRef.current === session.ownerId) {
          // A replaced main photo moves into the gallery while there is room,
          // the same rule the server applies when it publishes the new one.
          const nextGallery = session.replacement
            ? galleryAfterPromotion(session.previousAvatarUri, session.gallery, uri, MAX_PROFILE_PHOTOS - 1)
            : session.gallery;
          if (canBypassVerification(uri)) {
            const uploadedUri = await uploadGalleryImage(uri, session.ownerId);
            const savedGallery = session.replacement
              ? galleryAfterPromotion(session.previousAvatarUri, session.gallery, uploadedUri, MAX_PROFILE_PHOTOS - 1)
              : session.gallery;
            await savePhotos({ avatarUri: uploadedUri, gallery: savedGallery, isFaceVerified: true }, { close: false });
          } else {
            verifyMainPhoto(uri, nextGallery);
          }
        }
      } else {
        setDraft(current => {
          const gallery = [...current.gallery];
          gallery[session.index - 1] = uri;
          return { ...current, gallery: gallery.filter(Boolean).slice(0, MAX_PROFILE_PHOTOS - 1) };
        });
        editingPhotoRef.current = null;
        setEditingPhoto(null);
        // Upload now so saving only waits for what is still in flight.
        const upload = prefetchGalleryImage(uri, session.ownerId);
        if (upload) {
          trackUpload(uri, upload).catch((error) => {
            if (!error?.isModerationViolation || !mountedRef.current || profileIdRef.current !== session.ownerId) return;
            // A blocked photo can never be saved: take it out and say why.
            setDraft((current) => ({ ...current, gallery: current.gallery.filter((item) => item !== uri) }));
            showImageModeration(error);
          });
        }
      }
    } finally {
      processingRef.current = false;
      if (mountedRef.current) setProcessing(false);
    }
  };

  const handleMainPhotoSelected = async (selectedUri, replacement = true) => {
    if (!selectedUri) return;
    const ownerId = profile?.id;
    if (!ownerId) return;
    processingRef.current = true;
    setProcessingIndex(0);
    setProcessing(true);
    setErrorMessage('');
    try {
      const uri = await compressProfileImage(selectedUri);
      if (!mountedRef.current || profileIdRef.current !== ownerId) return;

      const previousAvatarUri = draft?.avatarUri || profile?.avatarUri || null;
      const nextGallery = replacement
        ? galleryAfterPromotion(previousAvatarUri, draft.gallery, uri, MAX_PROFILE_PHOTOS - 1)
        : draft.gallery;

      if (canBypassVerification(uri)) {
        const uploadedUri = await uploadGalleryImage(uri, ownerId);
        if (!mountedRef.current || profileIdRef.current !== ownerId) return;

        const committedGallery = replacement
          ? galleryAfterPromotion(previousAvatarUri, draft.gallery, uploadedUri, MAX_PROFILE_PHOTOS - 1)
          : draft.gallery;

        await savePhotos(
          { avatarUri: uploadedUri, gallery: committedGallery, isFaceVerified: true },
          { close: false, message: 'เปลี่ยนรูปโปรไฟล์หลักเรียบร้อยแล้ว' }
        );
      } else {
        verifyMainPhoto(uri, nextGallery);
      }
    } catch (error) {
      reportSaveError(error);
    } finally {
      processingRef.current = false;
      if (mountedRef.current) {
        setProcessing(false);
        setProcessingIndex(null);
      }
    }
  };

  const handleGalleryPhotoSelected = async (index, selectedUri) => {
    if (!selectedUri) return;
    const ownerId = profile?.id;
    if (!ownerId) return;
    processingRef.current = true;
    setProcessingIndex(index);
    setProcessing(true);
    setErrorMessage('');
    try {
      const uri = await compressProfileImage(selectedUri);
      if (!mountedRef.current || profileIdRef.current !== ownerId) return;

      setDraft(current => {
        const gallery = [...current.gallery];
        gallery[index - 1] = uri;
        return { ...current, gallery: gallery.filter(Boolean).slice(0, MAX_PROFILE_PHOTOS - 1) };
      });
      showToast('เพิ่มรูปภาพแล้ว กดปุ่ม "บันทึกรูปภาพ" ด้านล่าง', 'success');

      const upload = prefetchGalleryImage(uri, ownerId);
      if (upload) {
        trackUpload(uri, upload).catch((error) => {
          if (!error?.isModerationViolation || !mountedRef.current || profileIdRef.current !== ownerId) return;
          setDraft((current) => ({ ...current, gallery: current.gallery.filter((item) => item !== uri) }));
          showImageModeration(error);
        });
      }
    } catch (error) {
      reportSaveError(error);
    } finally {
      processingRef.current = false;
      if (mountedRef.current) {
        setProcessing(false);
        setProcessingIndex(null);
      }
    }
  };

  const pickPhoto = async (index) => {
    if (savingRef.current || processingRef.current || verificationVisible) return;
    setErrorMessage('');
    let selectedUri = null;

    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          showPhotoPermission();
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: index === 0 ? [1, 1] : [2, 3],
        quality: 0.85,
        base64: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const validation = await validateImageSize(asset.uri, asset.fileSize, MAX_PROFILE_IMAGE_SIZE_MB);
      if (!validation.valid) throw new Error(validation.error);
      selectedUri = asset.uri;
    } catch (error) {
      if (/permission|denied/i.test(String(error?.code || ''))) showPhotoPermission();
      else {
        setErrorMessage(error?.message || 'เพิ่มรูปภาพไม่สำเร็จ กรุณาลองอีกครั้ง');
        showToast(error?.message || 'เพิ่มรูปภาพไม่สำเร็จ กรุณาลองอีกครั้ง', 'error');
      }
    }

    if (selectedUri) {
      if (index === 0) {
        await handleMainPhotoSelected(selectedUri, true);
      } else {
        await handleGalleryPhotoSelected(index, selectedUri);
      }
    }
  };

  // Let the native action sheet dismiss before presenting the system photo picker.
  const replacePhoto = (index) => {
    setSheet(null);
    clearTimeout(photoActionTimer.current);
    photoActionTimer.current = setTimeout(() => pickPhoto(index), 350);
  };

  const editPhoto = (index, uri) => {
    setSheet(null);
    clearTimeout(photoActionTimer.current);
    photoActionTimer.current = setTimeout(() => openPhotoEditor(index, uri), 350);
  };

  const makeMainPhoto = async (index) => {
    setSheet(null);
    const newAvatarUri = draft.gallery[index - 1];
    if (!newAvatarUri) return;
    const nextGallery = galleryAfterPromotion(draft.avatarUri, draft.gallery, newAvatarUri, MAX_PROFILE_PHOTOS - 1);
    if (canBypassVerification(newAvatarUri)) {
      // The old main photo takes the promoted photo's slot: a swap, not a loss.
      setDraft({
        avatarUri: newAvatarUri,
        gallery: nextGallery,
      });
      await savePhotos(
        { avatarUri: newAvatarUri, gallery: nextGallery, isFaceVerified: true },
        { close: false, message: 'ตั้งเป็นรูปโปรไฟล์หลักเรียบร้อยแล้ว' }
      );
    } else {
      if (Platform.OS !== 'ios') {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      // In user mode: open face verification to verify the promoted photo like before!
      verifyMainPhoto(newAvatarUri, nextGallery);
    }
  };

  const deletePhoto = (index) => {
    setSheet(null);
    if (index === 0) {
      if (!draft.gallery.length) {
        showAlert('ต้องมีรูปโปรไฟล์หลัก', 'เพิ่มรูปอื่นก่อนลบรูปหลัก หรือเลือกเปลี่ยนรูปภาพ');
        return;
      }
      showAlert('ลบรูปโปรไฟล์หลัก?', 'รูปถัดไปจะเป็นรูปหลัก และต้องยืนยันใบหน้าอีกครั้งก่อนบันทึก', [
        { text: 'ยกเลิก', style: 'cancel' },
        {
          text: 'ลบและเลือกรูปถัดไป',
          style: 'destructive',
          onPress: () => {
            const nextAvatar = draft.gallery[0];
            const nextGallery = draft.gallery.slice(1);
            setDraft({
              avatarUri: nextAvatar,
              gallery: nextGallery,
            });
            showToast('เลือกรูปถัดไปเป็นรูปหลักแล้ว กดปุ่ม "บันทึกรูปภาพ" ด้านล่าง', 'info');
          },
        },
      ]);
      return;
    }
    showAlert('ลบรูปภาพ?', 'รูปนี้จะถูกนำออกจากโปรไฟล์เมื่อกดบันทึก', [
      { text: 'ยกเลิก', style: 'cancel' },
      { text: 'ลบรูปภาพ', style: 'destructive', onPress: () => setDraft((current) => ({ ...current, gallery: current.gallery.filter((_, slot) => slot !== index - 1) })) },
    ]);
  };

  const moveGalleryPhoto = useCallback((fromIndex, requestedIndex) => {
    setDraft((current) => {
      if (fromIndex < 0 || fromIndex >= current.gallery.length) return current;
      const gallery = [...current.gallery];
      const [moved] = gallery.splice(fromIndex, 1);
      const targetIndex = Math.max(0, Math.min(requestedIndex, gallery.length));
      gallery.splice(targetIndex, 0, moved);
      return {
        ...current,
        gallery: gallery.filter((uri) => typeof uri === 'string' && uri).slice(0, MAX_PROFILE_PHOTOS - 1)
      };
    });
    showToast('เปลี่ยนตำแหน่งรูปแล้ว กดปุ่ม "บันทึกรูปภาพ" ด้านล่าง', 'success');
  }, [showToast]);

  const showTips = () => showAlert(
    'เลือกรูปที่เป็นตัวคุณ',
    '• ใช้รูปที่เห็นใบหน้าชัดเจนในแสงธรรมชาติสำหรับรูปหลัก\n• เพิ่มรูปกิจกรรมที่ชอบ เพื่อให้เพื่อนใหม่รู้จักคุณได้มากขึ้น\n• เลือกรูปของตัวเอง หลีกเลี่ยงรูปหมู่ที่แยกไม่ออกว่าเป็นใคร\n• เพิ่มได้สูงสุด 6 รูป รูปหลักต้องผ่านการยืนยันใบหน้า',
    [{ text: 'เข้าใจแล้ว' }]
  );

  const openActionSheet = (index) => {
    const isMain = index === 0;
    const uri = isMain ? draft.avatarUri : draft.gallery[index - 1];
    if (!uri) {
      pickPhoto(index);
      return;
    }

    if (Platform.OS === 'ios') {
      const options = isMain
        ? ['แก้ไขรูปภาพ', 'เปลี่ยนรูปภาพ', 'ลบรูปภาพ', 'ยกเลิก']
        : ['แก้ไขรูปภาพ', 'เปลี่ยนรูปภาพ', 'ตั้งเป็นรูปหลัก', 'ลบรูปภาพ', 'ยกเลิก'];
      const cancelButtonIndex = isMain ? 3 : 4;
      const destructiveButtonIndex = isMain ? 2 : 3;

      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: isMain ? 'รูปโปรไฟล์หลัก' : `รูปที่ ${index + 1}`,
          options,
          cancelButtonIndex,
          destructiveButtonIndex,
        },
        (buttonIndex) => {
          if (buttonIndex === 0) {
            openPhotoEditor(index, uri);
          } else if (buttonIndex === 1) {
            pickPhoto(index);
          } else if (!isMain && buttonIndex === 2) {
            makeMainPhoto(index);
          } else if ((isMain && buttonIndex === 2) || (!isMain && buttonIndex === 3)) {
            deletePhoto(index);
          }
        }
      );
    } else {
      setSheet(index);
    }
  };

  const selectedIndex = typeof sheet === 'number' ? sheet : null;
  const selectedUri = selectedIndex === 0 ? draft.avatarUri : draft.gallery[(selectedIndex ?? 0) - 1];
  const sheetWidth = Math.max(1, Math.min(width - 48, 560));
  const actionStyle = [styles.action, { borderColor: colors.line }];
  const confirmPhotos = () => {
    if (!dirty) { setMayLeave(true); return; }
    if (!sameProfilePhoto(draft.avatarUri, profile?.avatarUri)) {
      if (canBypassVerification(draft.avatarUri)) {
        return savePhotos({ ...draft, isFaceVerified: true }, { close: true });
      }
      return verifyMainPhoto(draft.avatarUri, draft.gallery);
    }
    return savePhotos(draft, { close: true });
  };

  const photoCount = (draft.avatarUri ? 1 : 0) + draft.gallery.length;
  const confirmRef = useRef(confirmPhotos);
  useEffect(() => { confirmRef.current = confirmPhotos; });
  useEffect(() => {
    navigation.setOptions?.({
      headerRight: () => (
        <Pressable
          accessibilityLabel={saving ? 'กำลังบันทึกรูปภาพ' : dirty ? 'บันทึกรูปภาพ' : 'เสร็จสิ้น กลับไปโปรไฟล์'}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy: saving }}
          disabled={busy}
          hitSlop={6}
          onPress={() => confirmRef.current?.()}
          style={({ pressed }) => [styles.headerAction, (pressed || busy) && styles.pressed]}
        >
          {saving ? <ActivityIndicator size="small" color={colors.accentText} /> : (
            <Text style={[styles.headerActionText, { color: colors.accentText }]}>{dirty ? 'บันทึก' : 'เสร็จ'}</Text>
          )}
        </Pressable>
      ),
    });
  }, [navigation, busy, dirty, saving, colors.accentText]);

  return (
    <View style={[styles.container, { backgroundColor: background }]}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom + 28, 48) }]}>
        <View style={[styles.statusCard, { backgroundColor: colors.card, borderColor: colors.line, borderWidth: isDark ? 0 : StyleSheet.hairlineWidth }]}>
          <View style={styles.statusTop}>
            <Text style={[styles.statusCount, { color: colors.ink }]}>{photoCount}<Text style={[styles.statusTotal, { color: colors.inkMuted }]}>/{MAX_PROFILE_PHOTOS} รูป</Text></Text>
            {dirty ? (
              <View style={[styles.statusChip, { backgroundColor: colors.amberSoft }]}>
                <Text style={[styles.statusChipText, { color: colors.ink }]}>ยังไม่ได้บันทึก</Text>
              </View>
            ) : null}
          </View>
          <View
            accessibilityLabel={`มีรูป ${photoCount} จาก ${MAX_PROFILE_PHOTOS} รูป`}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: MAX_PROFILE_PHOTOS, now: photoCount }}
            style={styles.meter}
          >
            {Array.from({ length: MAX_PROFILE_PHOTOS }, (_, slot) => (
              <View key={slot} style={[styles.meterSegment, { backgroundColor: slot < photoCount ? colors.primary : colors.surfaceRaised }]} />
            ))}
          </View>
          <Text style={[styles.statusHint, { color: colors.inkMuted }]}>
            {isPrivileged ? 'รูปแรกคือรูปหลัก' : 'รูปแรกคือรูปหลักและต้องยืนยันใบหน้า'} · กดค้างที่รูปอื่นแล้วลากเพื่อจัดเรียง
          </Text>
        </View>
        {errorMessage ? <Text selectable style={[styles.error, { color: colors.danger }]}>{errorMessage}</Text> : null}
        <View style={styles.grid}>
          {PHOTO_ROWS.map((row, rowIndex) => <View key={rowIndex} style={styles.photoRow}>
          {row.map(index => {
            // A new main photo shows while it waits for face verification.
            const pendingMain = index === 0 && verificationCandidate?.uri ? verificationCandidate.uri : null;
            const uri = index === 0 ? pendingMain || draft.avatarUri : draft.gallery[index - 1];
            return (
              <SortablePhotoSlot
                key={index}
                index={index}
                uri={uri}
                busy={busy}
                colors={colors}
                isDark={isDark}
                pendingMain={pendingMain}
                verified={index === 0 && !pendingMain && (profile?.isFaceVerified === true || isPrivileged) && sameProfilePhoto(uri, profile?.avatarUri)}
                avatarRevision={profile?.avatarRevision}
                galleryLength={draft.gallery.length}
                failed={Boolean(uri && failedImages[uri])}
                attempt={imageAttempts[uri] || 0}
                uploading={Boolean(uri && uploading[uri])}
                processing={processing && processingIndex === index}
                onPress={() => uri ? openActionSheet(index) : pickPhoto(index)}
                onRetry={(failed, retry = false) => {
                  if (!uri) return;
                  setFailedImages(current => ({ ...current, [uri]: failed }));
                  if (retry) setImageAttempts(current => ({ ...current, [uri]: (current[uri] || 0) + 1 }));
                }}
                onMove={moveGalleryPhoto}
              />
            );
          })}
          </View>)}
        </View>
        <Pressable
          accessibilityHint="เปิดเคล็ดลับการเลือกรูปโปรไฟล์"
          accessibilityRole="button"
          onPress={() => Platform.OS === 'ios' ? showTips() : setSheet('tips')}
          style={({ pressed }) => [styles.tipsCard, { backgroundColor: colors.card, borderColor: colors.line, borderWidth: isDark ? 0 : StyleSheet.hairlineWidth }, pressed && styles.pressed]}
        >
          <View style={[styles.tipsIcon, { backgroundColor: colors.amberSoft }]}>
            <FeatureIcon name="lightbulb.fill" size={18} color={colors.amber} />
          </View>
          <View style={styles.tipsCopy}>
            <Text style={[styles.tipsTitle, { color: colors.ink }]}>โดดเด่นด้วยเคล็ดลับเลือกรูป</Text>
            <Text style={[styles.tipsSubtitle, { color: colors.inkMuted }]}>รูปหน้าชัด แสงธรรมชาติ และรูปกิจกรรมที่ชอบ</Text>
          </View>
          <FeatureIcon name="chevron.right" size={14} color={colors.inkSoft} />
        </Pressable>
      </ScrollView>
      {dirty ? (
        <View style={[styles.bottomSaveBar, { backgroundColor: isDark ? 'rgba(21, 18, 15, 0.96)' : 'rgba(255, 255, 255, 0.96)', borderTopColor: colors.line, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Pressable
            accessibilityLabel="บันทึกรูปภาพทั้งหมด"
            disabled={busy}
            onPress={() => confirmRef.current?.()}
            style={({ pressed }) => [
              styles.bottomSaveBtn,
              { backgroundColor: colors.primary },
              (pressed || busy) && styles.pressed,
            ]}
          >
            {saving ? (
              <ActivityIndicator color={colors.onPrimary} size="small" />
            ) : (
              <>
                <FeatureIcon color={colors.onPrimary} name="checkmark" size={18} />
                <Text style={[styles.bottomSaveBtnText, { color: colors.onPrimary }]}>
                  บันทึกรูปภาพโปรไฟล์ ({photoCount}/{MAX_PROFILE_PHOTOS})
                </Text>
              </>
            )}
          </Pressable>
        </View>
      ) : null}
      {Platform.OS !== 'ios' ? (
        <Host colorScheme={isDark ? 'dark' : 'light'} style={styles.sheetHost}>
          <BottomSheet isPresented={sheet !== null} onDismiss={() => setSheet(null)} containerColor={background} contentPadding={16}>
            <RNHostView matchContents>
              <View style={{ width: sheetWidth, paddingBottom: 16 }}>
                {sheet === 'tips' ? (
                  <>
                    <Text accessibilityRole="header" style={[styles.sheetTitle, { color: colors.ink }]}>เลือกรูปที่เป็นตัวคุณ</Text>
                    <Text style={[styles.tipsText, { color: colors.inkMuted }]}>ใช้รูปที่เห็นใบหน้าชัดเจนในแสงธรรมชาติสำหรับรูปหลัก และเพิ่มรูปกิจกรรมที่ชอบ เพื่อให้เพื่อนใหม่รู้จักคุณได้มากขึ้น</Text>
                    <Text style={[styles.tipsText, { color: colors.inkMuted }]}>เลือกรูปของตัวเอง หลีกเลี่ยงรูปหมู่ที่แยกไม่ออกว่าเป็นใคร และไม่ใส่ข้อมูลส่วนตัวลงในรูปภาพ</Text>
                    <Text style={[styles.tipsText, { color: colors.inkMuted }]}>เพิ่มได้สูงสุด {MAX_PROFILE_PHOTOS} รูป รูปหลักต้องผ่านการยืนยันใบหน้า และรูปทั้งหมดจะผ่านการตรวจสอบก่อนแสดงในโปรไฟล์</Text>
                    <Pressable accessibilityRole="button" onPress={() => setSheet(null)} style={[styles.sheetClose, { backgroundColor: colors.surfaceRaised }]}><Text style={{ color: colors.ink, fontSize: 17 }}>เข้าใจแล้ว</Text></Pressable>
                  </>
                ) : selectedIndex !== null && selectedUri ? (
                  <>
                    <Text accessibilityRole="header" style={[styles.sheetTitle, { color: colors.ink }]}>{selectedIndex === 0 ? 'รูปโปรไฟล์หลัก' : `รูปที่ ${selectedIndex + 1}`}</Text>
                    <Pressable accessibilityRole="button" onPress={() => editPhoto(selectedIndex, selectedUri)} style={actionStyle}><FeatureIcon name="slider.horizontal.3" color={colors.ink} size={22} /><Text style={[styles.actionText, { color: colors.ink }]}>แก้ไขรูปภาพ</Text></Pressable>
                    <Pressable accessibilityRole="button" onPress={() => replacePhoto(selectedIndex)} style={actionStyle}><FeatureIcon name="pencil" color={colors.ink} size={22} /><Text style={[styles.actionText, { color: colors.ink }]}>เปลี่ยนรูปภาพ</Text></Pressable>
                    {selectedIndex > 0 ? <Pressable accessibilityRole="button" onPress={() => makeMainPhoto(selectedIndex)} style={actionStyle}><FeatureIcon name="person.crop.square.fill" color={colors.ink} size={22} /><Text style={[styles.actionText, { color: colors.ink }]}>ตั้งเป็นรูปหลัก</Text></Pressable> : null}
                    <Pressable accessibilityRole="button" onPress={() => deletePhoto(selectedIndex)} style={actionStyle}><FeatureIcon name="trash" color={colors.danger} size={22} /><Text style={[styles.actionText, { color: colors.danger }]}>ลบรูปภาพ</Text></Pressable>
                    <Pressable accessibilityRole="button" onPress={() => setSheet(null)} style={[styles.sheetClose, { backgroundColor: colors.surfaceRaised }]}><Text style={{ color: colors.ink, fontSize: 17 }}>ยกเลิก</Text></Pressable>
                  </>
                ) : <View />}
              </View>
            </RNHostView>
          </BottomSheet>
        </Host>
      ) : null}
      {editingPhoto ? <ChatImageEditorModal
        visible imageUri={editingPhoto.uri} imageUris={editingPhoto.uris}
        confirmLabel="ใช้รูปนี้" showCaption={false}
        onSend={applyEditedPhoto} onClose={closePhotoEditor}
      /> : null}
      <FaceVerificationModal
        avatarUri={verificationCandidate?.uri || draft.avatarUri}
        candidateAvatarUri={verificationCandidate?.upload || verificationCandidate?.uri}
        visible={verificationVisible}
        onClose={() => {
          candidateRef.current = null;
          setVerificationVisible(false);
          setVerificationCandidate(null);
          if (!verificationPassedRef.current && !canBypassVerification(draft.avatarUri)) {
            showToast('ยังไม่ได้เปลี่ยนรูปหลัก ต้องยืนยันรูปใหม่ให้ผ่านก่อน', 'info');
          }
        }}
        onSuccess={async () => {
          const candidate = verificationCandidate || candidateRef.current;
          if (!candidate || profileIdRef.current !== candidate.ownerId) return;
          try {
            // Verification started from the uploaded copy, so this has settled.
            const uploadedUri = await candidate.upload;
            const committed = await markFaceVerified?.(uploadedUri);
            if (!mountedRef.current || profileIdRef.current !== candidate.ownerId) return;
            if (!isCommittedProfilePhoto(committed, uploadedUri)) throw new Error('ยังบันทึกรูปใหม่ไม่สำเร็จ กรุณาลองอีกครั้ง');
            verificationPassedRef.current = true;
            candidateRef.current = null;
            setVerificationVisible(false);
            setVerificationCandidate(null);
            const verifiedDraft = {
              avatarUri: committed.avatarUri,
              gallery: candidate.gallery,
              isFaceVerified: true,
            };
            // Make the committed avatar visible immediately and keep it in the
            // draft if the gallery save needs a retry.
            setDraft(verifiedDraft);
            setSavedKey(photoKey(verifiedDraft));
            if (typeof refetchProfile === 'function') {
              refetchProfile().catch(() => {});
            }
            await savePhotos(
              verifiedDraft,
              { close: true, message: 'ยืนยันใบหน้าและบันทึกรูปภาพเรียบร้อยแล้ว' }
            );
          } catch (err) {
            console.warn('[ProfilePhotosScreen] onSuccess verification error:', err);
            throw err;
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerAction: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 48, paddingHorizontal: 12 },
  headerActionText: { fontSize: 17, fontWeight: '700' },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 8, gap: 16 },
  statusCard: { borderRadius: 22, borderCurve: 'continuous', padding: 16, gap: 10 },
  statusTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  statusCount: { fontSize: 22, fontWeight: '800' },
  statusTotal: { fontSize: 15, fontWeight: '600' },
  statusChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  statusChipText: { fontSize: 12, fontWeight: '700' },
  meter: { flexDirection: 'row', gap: 4 },
  meterSegment: { flex: 1, height: 6, borderRadius: 3 },
  statusHint: { fontSize: 13, lineHeight: 19 },
  tipsCard: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, borderRadius: 22, borderCurve: 'continuous', paddingHorizontal: 16, paddingVertical: 12 },
  tipsIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tipsCopy: { flex: 1, gap: 2 },
  tipsTitle: { fontSize: 15, fontWeight: '700' },
  tipsSubtitle: { fontSize: 13, lineHeight: 18 },
  grid: { rowGap: 16, paddingTop: 4 },
  photoRow: { flexDirection: 'row', columnGap: 14 },
  photoSlot: { position: 'relative', flex: 1, minWidth: 0, aspectRatio: 2 / 3 },
  photoPressable: { width: '100%', height: '100%' },
  photoFrame: { width: '100%', height: '100%', borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden' },
  emptyFrame: { borderStyle: 'dashed', borderWidth: 1.5 },
  emptyContent: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  addCircle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emptyLabel: { fontSize: 13, fontWeight: '600' },
  orderBadge: { position: 'absolute', left: 7, top: 7, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  orderBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  editBadge: { position: 'absolute', right: 7, bottom: 7, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  mainBadge: { position: 'absolute', left: 7, bottom: 7, maxWidth: '72%', flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  mainBadgeText: { flexShrink: 1, color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  uploadBadge: { position: 'absolute', left: 7, top: 7, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  imageError: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 8, gap: 6 },
  tipsLink: { alignSelf: 'flex-start', paddingVertical: 18, minHeight: 44 },
  error: { fontSize: 14, paddingBottom: 16 },
  reorderHint: { fontSize: 13, textAlign: 'center', paddingTop: 18 },
  uploadStatus: { position: 'absolute', left: 5, right: 5, top: 6, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', gap: 4 },
  uploadStatusText: { fontSize: 11, color: '#FFF', textAlign: 'center' },
  processing: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sheetHost: { position: 'absolute' },
  sheetTitle: { fontSize: 22, fontWeight: '600', paddingBottom: 16 },
  tipsText: { fontSize: 16, paddingBottom: 16 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  actionText: { flex: 1, fontSize: 17 },
  sheetClose: { alignItems: 'center', justifyContent: 'center', minHeight: 50, borderRadius: 25, paddingHorizontal: 20, paddingVertical: 10, marginTop: 16 },
  pressed: { opacity: 0.55 },
  bottomSaveBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
  },
  bottomSaveBtn: {
    height: 52,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    elevation: 3,
  },
  bottomSaveBtnText: {
    fontSize: 16,
    fontWeight: '700',
  },
});
