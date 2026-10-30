import { useChatImageOutbox } from '../context/ChatImageOutboxContext';
import ChatImageUploadBubble from '../components/ChatImageUploadBubble';
import { Pressable } from '../components/NativePressable';
import { useChatPresence } from '../context/ChatPresenceContext';
import { Button, Text } from '../components/NativeTypography';
import { font } from '../components/brandFont';
import { useNativePalette } from '../theme';
import { randomUUID } from 'expo-crypto';
import { stageVideoUpgrade, cancelVideoUpgrade, resumeVideoUpgrades } from '../services/videoUpgradeService';
import { exportChatVideo, discardVideoExport } from '../services/videoProcessingService';
import ChatVideoBubble from '../components/ChatVideoBubble';
import ChatVideoComposer from '../components/ChatVideoComposer';
import ChatCameraModal from '../components/ChatCameraModal';
import ChatMediaComposer from '../components/ChatMediaComposer';
import ChatProtectedImageBubble from '../components/ChatProtectedImageBubble';
import ChatAttachmentMenu from '../components/ChatAttachmentMenu';
import CallMessageBubble from '../components/CallMessageBubble';
import ChatGiphyPickerSheet from '../components/ChatGiphyPickerSheet';
import SpotifyTrackSearchSheet from '../components/SpotifyTrackSearchSheet';
import TrackPreviewButton from '../components/TrackPreviewButton';
import TrackShareCard from '../components/TrackShareCard';
import { stopActiveTrackPlayback } from '../utils/trackPlayback';
import { chatImageSize, chatTrackWidth, isGifMessage, isChatMediaPlaceholder } from '../utils/chatMediaLayout';
import { pickChatVideo } from '../services/chatVideoService';
import { isProtectedMedia, validateChatVideo } from '../utils/chatVideoPolicy';
import { usePeerMediaView } from '../hooks/usePeerMediaView';
import ReplyPreview from '../components/ReplyPreview';
import { canUseLiquidGlass } from '../components/LiquidGlassView';
import { withAlpha } from '../components/LiquidGlassSurface';
import { LinearGradient } from 'expo-linear-gradient';
import MessageTimeSwipeArea from '../components/MessageTimeSwipeArea';
import { createReplySnapshot, resolveMessageReply } from '../utils/messageReply';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ActionSheetIOS, Animated, AppState, Image as RNImage, Keyboard, Linking, Modal, Platform, useColorScheme, View, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Button as SwiftButton, ContentUnavailableView, ContextMenu, ControlGroup, Divider, Host, RNHostView, HStack, Image, List, Menu, ProgressView, ScrollView, Section, Spacer, SwipeActions, TextField, useNativeState, VStack, ZStack } from '@expo/ui/swift-ui';
import { accessibilityLabel, aspectRatio, background, buttonBorderShape, buttonStyle, clipShape, clipped, contentShape, controlSize, cornerRadius, defaultScrollAnchor, disabled, fixedSize, foregroundStyle, frame, glassEffect, id, labelStyle, layoutPriority, lineLimit, listRowBackground, listRowInsets, listRowSeparator, listStyle, menuIndicator, menuStyle, multilineTextAlignment, offset, onTapGesture, onGeometryChange, onLongPressGesture, onSubmit, opacity, padding, resizable, rotationEffect, scaleEffect, scrollDismissesKeyboard, scrollIndicators, scrollPosition, scrollTargetLayout, scrollContentBackground, shadow, shapes, textFieldStyle, tint, zIndex } from '@expo/ui/swift-ui/modifiers';
import { router, useIsPreview, useLocalSearchParams } from 'expo-router';
import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter } from 'firebase/firestore';
import { requireFirebase } from '../services/dbService';
import { secureDiscoveryConfigured, subscribeSecureProfile } from '../services/secureDiscoveryService';
import { decryptConversationMessageList, fetchRustConversationMessages, mergeProfileRecords, subscribeToRustConversationMessages, toSafePublicProfile } from '../services/firestoreService';
import { RUST_BACKEND } from '../services/rust/backend';
import {
  ensureConversationEncryption,
  getConversationKey,
  getOrCreateEncryptionIdentity,
  hasCurrentDeviceEnvelope,
  isValidConversationEncryption,
  getOrFetchConversationKey,
  peekCachedConversationKey,
} from '../services/chatEncryptionService';
import { useDecryptedMedia } from '../hooks/useDecryptedMedia';
import { useAppActions, useAppConversations, useAppFeed, useAppProfile } from '../context/AppContext';
import { useCall } from '../context/CallContext';
import { isSpotifyFeatureAllowed } from '../utils/featureFlags';
import { useConfirm } from '../context/ConfirmContext';
import { useRemoteImage } from '../utils/useRemoteImage';
import { formatReadableDate } from '../utils/formatters';
import { canCancelMeetup, isMeetupExpired } from '../utils/meetupTime';
import { getMessageReactionSummary, recordReactionUsage, useQuickReactions } from '../utils/messageReactions';
import InstagramMessageOverlay, { DEFAULT_MESSAGE_REACTION, EmojiReactionPickerSheet } from '../components/InstagramMessageOverlay';
import MessageContextMenu, { NATIVE_MENU_AVAILABLE } from '../components/MessageContextMenu.ios';
import ReactionDetailsModal from '../components/ReactionDetailsModal';
import ChatMediaPickerSheet, { MEDIA_PICKER_COLLAPSED_HEIGHT } from '../components/ChatMediaPickerSheet';
import DecryptedChatImage from '../components/DecryptedChatImage';
import ChatImageViewerModal from '../components/ChatImageViewerModal';
import ChatImageEditorModal from '../components/ChatImageEditorModal';
import ReportModal from '../components/ReportModal';
import ChatSettingsSheet from '../components/ChatSettingsSheet';
import AnalyticsManager from '../services/analyticsManager';
import { showInAppNotification } from '../components/InAppNotificationBanner';
import {
  getChatImageBubbleSize,
  measureImageAspectRatio,
  getCachedAspectRatio,
  getPastedImageFromClipboard,
  extractFirstImageUrl,
  hasSeenStackFlipHint,
  setStackFlipHintSeen,
  saveImageToGallery,
} from '../utils/chatImageUtils';
import { setActiveConversation } from '../services/notificationService';
import {
  cancelAudioRecording,
  ensureAudioPlaybackMode,
  formatAudioDuration,
  getRecordingStatus,
  meteringToLevel,
  pickChatImage,
  pickChatImages,
  startAudioRecording,
  stopAudioRecording,
  takeChatPhoto,
  uploadChatMedia,
  verifyImageSafety,
  preCacheDecryptedMedia,
  getDecryptedMediaUri,
  getSyncCachedMediaUri,
} from '../services/chatMediaService';
import { showAlert } from '../utils/appAlert';

const DOUBLE_TAP_WINDOW_MS = 320;
// Resolved once: Liquid Glass availability does not change at runtime.
const LIQUID_GLASS_SUPPORTED = canUseLiquidGlass();
// Compact slot sizes for input bar accessory icons (mic, camera)
const COMPOSER_ICON_SIZE = 34;
const COMPOSER_ICON_GAP = 2;
const COMPOSER_ACCESSORY_WIDTH = 72;
// Keep the context menu responsive while retaining a deliberate press-and-hold
// gesture (Android uses the same ~220ms threshold).
const LONG_PRESS_DURATION_SECONDS = 0.22;
const MESSAGE_TIME_REVEAL_THRESHOLD = 28;
const MESSAGE_TIME_REVEAL_DURATION_MS = 1800;
const POPULAR_CHAT_EMOJIS = ['😊', '😂', '🥰', '👍', '❤️', '🔥', '🎉', '🥺', '✨', '🙏', '😍', '🤣', '😎', '🙌', '💯', '🥳', '😉', '👋', '😭', '💖'];

const avatarShape = shapes.circle();
const messageShape = shapes.roundedRectangle({ cornerRadius: 16, roundedCornerStyle: 'continuous' });
const imageBubbleShape = shapes.roundedRectangle({ cornerRadius: 18, roundedCornerStyle: 'continuous' });

const TOTAL_WAVE_BARS = 18;
const MIN_BAR_HEIGHT = 4;
const MAX_BAR_HEIGHT = 24;

function getWaveformBars(levels, isRecording) {
  const result = [];
  const len = (levels || []).length;
  for (let i = 0; i < TOTAL_WAVE_BARS; i++) {
    let norm = 0.2;
    if (len > 0) {
      const index = Math.max(0, len - TOTAL_WAVE_BARS + i);
      if (index >= 0 && index < len) {
        norm = levels[index];
      } else {
        norm = 0.15 + Math.sin((i / TOTAL_WAVE_BARS) * Math.PI) * 0.2;
      }
    } else if (isRecording) {
      norm = 0.18 + Math.abs(Math.sin((i + Date.now() / 200) * 0.5)) * 0.25;
    } else {
      const pattern = [0.25, 0.4, 0.7, 0.5, 0.85, 0.45, 0.6, 0.9, 0.65, 0.4, 0.75, 0.55, 0.35, 0.6, 0.8, 0.45, 0.7, 0.5];
      norm = pattern[i % pattern.length];
    }
    const barHeight = Math.round(MIN_BAR_HEIGHT + norm * (MAX_BAR_HEIGHT - MIN_BAR_HEIGHT));
    result.push(Math.max(MIN_BAR_HEIGHT, Math.min(MAX_BAR_HEIGHT, barHeight)));
  }
  return result;
}

function usePalette() {
  const palette = useNativePalette();
  return { ...palette, raised: palette.surfaceRaised, accentSoft: palette.primarySoft, incoming: palette.card };
}

function toDate(timestamp) {
  if (!timestamp) return null;
  if (timestamp instanceof Date) return isNaN(timestamp.getTime()) ? null : timestamp;
  if (typeof timestamp === 'number') {
    const ms = timestamp < 1e11 ? timestamp * 1000 : timestamp;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof timestamp.toDate === 'function') {
    try {
      const d = timestamp.toDate();
      return isNaN(d.getTime()) ? null : d;
    } catch {
      return null;
    }
  }
  if (typeof timestamp.seconds === 'number') {
    const d = new Date(timestamp.seconds * 1000 + (timestamp.nanoseconds ? timestamp.nanoseconds / 1e6 : 0));
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof timestamp._seconds === 'number') {
    const d = new Date(timestamp._seconds * 1000 + (timestamp._nanoseconds ? timestamp._nanoseconds / 1e6 : 0));
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof timestamp === 'string') {
    const parsed = Date.parse(timestamp);
    if (!isNaN(parsed)) {
      return new Date(parsed);
    }
    const timeMatch = timestamp.match(/^(\d{1,2}):(\d{2})$/);
    if (timeMatch) {
      const d = new Date();
      d.setHours(parseInt(timeMatch[1], 10), parseInt(timeMatch[2], 10), 0, 0);
      return d;
    }
  }
  return null;
}

function messageDate(message) {
  return toDate(message.createdAt || message.time);
}

function messageTimestamp(message) {
  return message?.createdAt || message?.time || message?.timestamp;
}

function preferCachedDecryption(messages, cachedMessages) {
  if (!Array.isArray(cachedMessages) || cachedMessages.length === 0) return messages;
  const cachedById = new Map();
  cachedMessages.forEach((message) => {
    if (message?.id) cachedById.set(message.id, message);
  });
  return messages.map((message) => {
    if (!message?.id || !message.decryptionFailed) return message;
    const cached = cachedById.get(message.id);
    if (!cached || cached.decryptionFailed || !cached.text) return message;
    return {
      ...message,
      text: cached.text,
      mediaUrl: cached.mediaUrl || message.mediaUrl,
      mediaUrls: cached.mediaUrls || message.mediaUrls,
      mediaType: cached.mediaType || message.mediaType,
      audioDuration: cached.audioDuration ?? message.audioDuration,
      decryptionFailed: false,
    };
  });
}

function formatRelativeTime(timestamp) {
  const date = toDate(timestamp);
  if (!date) return '';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  if (isNaN(diffMs)) return '';

  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffSec < 60) {
    return 'สักครู่';
  }
  if (diffMin < 60) {
    return `${diffMin} นาทีที่แล้ว`;
  }
  if (diffHour < 24) {
    return `${diffHour} ชั่วโมงที่แล้ว`;
  }
  if (diffDay === 1) {
    return '1 วันที่แล้ว';
  }
  if (diffDay < 7) {
    return `${diffDay} วันที่แล้ว`;
  }
  if (diffDay < 30) {
    const weeks = Math.floor(diffDay / 7);
    return `${weeks} สัปดาห์ที่แล้ว`;
  }
  const months = Math.floor(diffDay / 30);
  if (months < 12) {
    return `${months || 1} เดือนที่แล้ว`;
  }
  return `${Math.floor(months / 12) || 1} ปีที่แล้ว`;
}

function formatStatusTime(item, mine, isLatest, otherReadAt, otherUnread, showAllMessageTimes = false, mediaViewedAt) {
  const sentDate = messageDate(item);
  if (!sentDate) return '';
  const sentTime = sentDate.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
  const editedSuffix = (item.isEdited || item.editedAt) ? ' · แก้ไขแล้ว' : '';

  if (mine && item.sendStatus === 'failed') return 'ส่งไม่สำเร็จ · แตะเพื่อลองใหม่';
  if (mine && isLatest) {
    if (item.sendStatus === 'queued') return 'รอเชื่อมต่อเพื่อส่ง';
    if (item.pendingSync) {
      return 'กำลังส่ง...';
    }
    if (isProtectedMedia(item)) {
      const viewedDate = toDate(mediaViewedAt);
      if (viewedDate) {
        const viewedTime = viewedDate.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
        return `เปิดดูแล้วเมื่อ ${viewedTime}${editedSuffix}`;
      }
      return `ส่งแล้วเมื่อ ${sentTime}${editedSuffix}`;
    }
    const readDate = toDate(otherReadAt);
    const isReadByOther = Boolean(
      (readDate && sentDate && readDate.getTime() >= sentDate.getTime())
      || (typeof otherUnread === 'number' && otherUnread === 0 && otherReadAt)
    );

    if (isReadByOther) {
      const readTime = readDate ? readDate.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false }) : sentTime;
      return `อ่านแล้วเมื่อ ${readTime}${editedSuffix}`;
    }

    return `ส่งแล้วเมื่อ ${sentTime}${editedSuffix}`;
  }

  if (showAllMessageTimes) {
    return `${sentTime}${editedSuffix}`;
  }

  if (item.isEdited || item.editedAt) {
    return 'แก้ไขแล้ว';
  }

  return '';
}

function isSameDay(messageA, messageB) {
  const dateA = messageDate(messageA);
  const dateB = messageDate(messageB);
  if (!dateA || !dateB) return false;
  return dateA.toDateString() === dateB.toDateString();
}

function formatDay(message) {
  const date = messageDate(message);
  return date ? date.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
}

export default function ChatRoomScreen() {
  // Always read insets, including the initial render before the room arrives.
  const insets = useSafeAreaInsets();
  const { confirm } = useConfirm();
  const { chatId, entryAnimation } = useLocalSearchParams();
  const { allConversations, conversations } = useAppConversations();
  const { acceptedIncomingLikes, availableProfiles, matchedProfileIds, outgoingLikes } = useAppFeed();
  const { profile } = useAppProfile();
  const canUseSpotify = React.useMemo(() => isSpotifyFeatureAllowed(null, profile), [profile]);
  const {
    deleteMessageForMeInChat,
    getMeetupStats,
    markAsRead,
    reactToMessageInChat,
    removeConversation,
    blockUser,
    reportContent,
    sendMessage,
    cacheConversationMessages,
    editMessageInChat,
    toggleMeetupAcceptanceInChat,
    unsendMessageInChat,
    updateChatSettingsInChat,
  } = useAppActions();
  const { activeCall, canCall, startVoiceCall, startVideoCall, acceptCall } = useCall();
  const palette = usePalette();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const currentUserId = profile?.id;
  const normalizedChatId = Array.isArray(chatId) ? chatId[0] : chatId;
  const isPopupEntry = entryAnimation === 'popup';
  const chatEntryProgress = useRef(new Animated.Value(isPopupEntry ? 0 : 1)).current;
  const chatEntryScale = chatEntryProgress.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] });
  const chatEntryTranslateY = chatEntryProgress.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });

  useEffect(() => {
    if (!isPopupEntry) return undefined;
    const animation = Animated.spring(chatEntryProgress, {
      damping: 15,
      mass: 0.8,
      stiffness: 220,
      toValue: 1,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [chatEntryProgress, isPopupEntry]);

  const chat = useMemo(
    () => conversations.find((conversation) => conversation.id === normalizedChatId)
      || (allConversations || []).find((conversation) => conversation.id === normalizedChatId)
      || null,
    [allConversations, conversations, normalizedChatId]
  );
  const markedReadRef = useRef(null);
  const presence = useChatPresence(normalizedChatId);

  useEffect(() => {
    if (normalizedChatId) {
      setActiveConversation(normalizedChatId);
    }
    return () => {
      setActiveConversation(null);
    };
  }, [normalizedChatId]);

  const activeUnreadCount = chat?.unreadCounts?.[currentUserId] || 0;

  const myChatSettings = chat?.participantSettings?.[currentUserId] || chat?.mySettings || {};
  const showPinnedMeetup = myChatSettings.showPinnedMeetup !== false;
  const isMuted = Boolean(myChatSettings.isMuted);
  const isMarkedUnread = myChatSettings.markedUnread === true;

  const [actionMessage, setActionMessage] = useState(null);
  const [nativeReactionMessage, setNativeReactionMessage] = useState(null);
  const handleMoreReactions = useCallback(item => setNativeReactionMessage(item), []);
  const [replyingTo, setReplyingTo] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [reactionDetailsMessage, setReactionDetailsMessage] = useState(null);

  const handleShowReactionDetails = useCallback((item) => {
    if (getMessageReactionSummary(item?.reactions).count > 0) setReactionDetailsMessage(item);
  }, []);

  const handleOpenReactionProfile = useCallback((userId) => {
    setReactionDetailsMessage(null);
    if (!userId) return;
    if (userId === currentUserId) {
      router.push('/profile');
      return;
    }
    router.push({
      pathname: '/discover-profile',
      params: { profileId: userId, id: userId, viewOnly: 'true' },
    });
  }, [currentUserId]);

  const reactionProfiles = useMemo(() => {
    const participantProfile = chat?.participantProfiles?.[currentUserId] || {};
    if (!currentUserId || !profile) return chat?.participantProfiles || {};
    return {
      ...(chat?.participantProfiles || {}),
      [currentUserId]: {
        ...participantProfile,
        id: currentUserId,
        name: profile.name || profile.nickname || participantProfile.name,
        nickname: profile.nickname || participantProfile.nickname,
        avatar: profile.avatar ?? participantProfile.avatar,
        avatarColor: profile.avatarColor ?? participantProfile.avatarColor,
        avatarUri: profile.avatarUri ?? participantProfile.avatarUri,
        updatedAt: profile.updatedAt ?? participantProfile.updatedAt,
      },
    };
  }, [chat?.participantProfiles, currentUserId, profile]);

  const handleTogglePinnedMeetup = async (nextValue) => {
    if (!chat?.id) return;
    try {
      await updateChatSettingsInChat(chat.id, { showPinnedMeetup: nextValue });
    } catch (e) {
      console.error('Update chat settings error:', e);
    }
  };

  const handleToggleMute = async (nextValue) => {
    if (!chat?.id) return;
    try {
      await updateChatSettingsInChat(chat.id, { isMuted: nextValue });
    } catch (e) {
      console.error('Update mute setting error:', e);
    }
  };

  const handleSelectMessage = useCallback((item) => {
    setActionMessage(item);
  }, []);

  const handleReact = useCallback(async (item, emoji) => {
    if (!chat?.id || !item?.id || !emoji) return;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (_) {}
    setActionMessage(null);
    try {
      await reactToMessageInChat(chat.id, item.id, emoji);
    } catch (e) {
      console.error('react message error:', e);
    }
  }, [chat?.id, reactToMessageInChat]);

  const handleQuickReact = useCallback((item) => {
    handleReact(item, DEFAULT_MESSAGE_REACTION);
  }, [handleReact]);

  const handleReply = useCallback((item) => {
    setActionMessage(null);
    setReplyingTo(item);
  }, []);

  const handleEdit = useCallback(async (item) => {
    setActionMessage(null);
    if (!item?.id || !item?.text) return;
    const msgDate = toDate(item.createdAt || item.time);
    if (!msgDate || (Date.now() - msgDate.getTime() > 5 * 60 * 1000)) {
      showAlert('ไม่สามารถแก้ไขได้', 'ข้อความนี้ถูกส่งเกิน 5 นาทีแล้ว', { tone: 'warning' });
      return;
    }
    setReplyingTo(null);
    setEditingMessage(item);
    messageState.set(item.text);
    setHasText(true);
    await runTextFieldCommand('setText', item.text);
    await runTextFieldCommand('focus');
  }, [messageState, runTextFieldCommand, showAlert]);

  const handleCancelEdit = useCallback(async () => {
    setEditingMessage(null);
    messageState.set('');
    setHasText(false);
    await runTextFieldCommand('clear');
  }, [messageState, runTextFieldCommand]);

  const [videoDraft, setVideoDraft] = useState(null);
  const handlePickVideo = async () => {
    try { const asset = await pickChatVideo(); if (asset) setMediaComposerDraft({ ...asset, type: 'video' }); }
    catch (error) { showAlert('เลือกวิดีโอไม่สำเร็จ', error.message, { tone: 'danger' }); }
  };
  const handleForward = useCallback(async (item, targetConversationId) => {
    setActionMessage(null);
    if (item?.mediaType === 'video') {
      showAlert('ไม่สามารถส่งต่อวิดีโอ', 'กรุณาเลือกวิดีโอจากเครื่องเพื่อส่งใหม่', { tone: 'danger' });
      return;
    }
    if ((!item?.text && !item?.mediaUrl) || !targetConversationId) return;
    try {
      const forwardOptions = {
        forwarded: true,
        forwardedFrom: { conversationId: chat?.id, messageId: item.id },
      };

      if (item.mediaUrl) {
        const mediaType = item.mediaType || (item.text === '[ข้อความเสียง]' ? 'audio' : 'image');
        forwardOptions.mediaType = mediaType;
        if (typeof item.audioDuration === 'number') {
          forwardOptions.audioDuration = item.audioDuration;
        }

        try {
          const currentKey = await getOrFetchConversationKey(chat?.id, currentUserId).catch(() => null);
          const localUri = await getDecryptedMediaUri(item.mediaUrl, {
            conversationKey: currentKey,
            mediaType,
          });

          if (localUri) {
            const targetKey = await getOrFetchConversationKey(targetConversationId, currentUserId).catch(() => null);
            const newDownloadUrl = await uploadChatMedia(localUri, {
              conversationId: targetConversationId,
              mediaType,
              conversationKey: targetKey,
            });
            forwardOptions.mediaUrl = newDownloadUrl;
            preCacheDecryptedMedia(newDownloadUrl, localUri, { conversationKey: targetKey, mediaType });
          } else {
            forwardOptions.mediaUrl = item.mediaUrl;
          }
        } catch (mediaErr) {
          console.warn('[handleForward] Media forward re-upload error, using original URL:', mediaErr);
          forwardOptions.mediaUrl = item.mediaUrl;
        }
      }

      const messageText = item.text || (item.mediaType === 'audio' ? '[ข้อความเสียง]' : '[รูปภาพ]');
      await sendMessage(targetConversationId, messageText, forwardOptions);
      showAlert('ส่งต่อแล้ว', 'ส่งข้อความไปยังห้องสนทนาที่เลือกเรียบร้อย', { tone: 'success' });
    } catch (error) {
      showAlert('ส่งต่อไม่สำเร็จ', error?.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
    }
  }, [chat?.id, currentUserId, sendMessage]);

  const handleCopyMessage = useCallback(async (item) => {
    if (!item?.text) return;
    try {
      await Clipboard.setStringAsync(item.text);
      showInAppNotification({
        title: 'คัดลอกข้อความแล้ว',
        message: 'คัดลอกข้อความลงในคลิปบอร์ดแล้ว',
        tone: 'success',
      });
    } catch (e) {
      console.error('Copy message error:', e);
    }
  }, []);

  const handleSaveImage = useCallback(async (item) => {
    const rawUrl = item?.mediaUrl || (Array.isArray(item?.mediaUrls) ? item?.mediaUrls[0] : null);
    if (!rawUrl) return;
    try {
      let imageToSave = getSyncCachedMediaUri(rawUrl, 'image');
      if (!imageToSave) {
        const currentKey = await getOrFetchConversationKey(chat?.id, currentUserId).catch(() => null);
        imageToSave = await getDecryptedMediaUri(rawUrl, {
          conversationId: chat?.id,
          currentUserId,
          mediaType: 'image',
          conversationKey: currentKey,
        }).catch(() => rawUrl);
      }
      const res = await saveImageToGallery(imageToSave || rawUrl);
      if (res?.success) {
        showInAppNotification({
          title: 'บันทึกรูปภาพแล้ว',
          message: 'บันทึกรูปภาพลงในอัลบั้มรูปภาพของคุณเรียบร้อยแล้ว',
          tone: 'success',
        });
      } else {
        showAlert('บันทึกรูปไม่สำเร็จ', 'กรุณารอให้รูปโหลดเสร็จแล้วลองอีกครั้ง', { tone: 'danger' });
      }
    } catch (e) {
      console.error('Save image error:', e);
    }
  }, [chat?.id, currentUserId]);

  const handleOpenForwardMenu = useCallback((item, targetConversationId) => {
    if (targetConversationId) { void handleForward(item, targetConversationId); return; }
    const otherConvs = (conversations || []).filter((c) => c.id !== chat?.id);
    if (otherConvs.length === 0) {
      showAlert('ไม่มีห้องสนทนาอื่น', 'ไม่พบห้องสนทนาอื่นที่สามารถส่งต่อได้', { tone: 'info' });
      return;
    }
    const options = [...otherConvs.map((c) => c.name || 'แชต'), 'ยกเลิก'];
    const cancelIndex = options.length - 1;
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: 'ส่งต่อไปยัง',
        options,
        cancelButtonIndex: cancelIndex,
      },
      (buttonIndex) => {
        if (buttonIndex !== cancelIndex && otherConvs[buttonIndex]) {
          void handleForward(item, otherConvs[buttonIndex].id);
        }
      }
    );
  }, [chat?.id, conversations, handleForward]);

  const forwardTargets = useMemo(() => {
    return (conversations || [])
      .filter((c) => c.id !== chat?.id)
      .slice(0, 5)
      .map((c) => ({ id: c.id, name: c.name || 'แชต' }));
  }, [chat?.id, conversations]);

  const isPreview = useIsPreview?.();

  useEffect(() => {
    if (isPreview) return;
    if ((!activeUnreadCount && !isMarkedUnread) || !chat?.id) {
      markedReadRef.current = null;
      return;
    }
    const readKey = `${chat.id}:${activeUnreadCount}:${isMarkedUnread ? 'marked' : 'unmarked'}`;
    if (markedReadRef.current === readKey) return;
    markedReadRef.current = readKey;
    Promise.resolve(markAsRead(chat.id)).catch(() => {
      if (markedReadRef.current === readKey) markedReadRef.current = null;
    });
  }, [chat?.id, activeUnreadCount, isMarkedUnread, markAsRead]);

  const onBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/chat');
    }
  };

  const messageState = useNativeState('');
  const [hasText, setHasText] = useState(false);
  const [showQuickEmoji, setShowQuickEmoji] = useState(false);
  const configuredQuickReactions = useQuickReactions();
  const emojiPanelEmojis = useMemo(() => Array.from(new Set([
    ...(configuredQuickReactions || []),
    ...POPULAR_CHAT_EMOJIS,
  ])), [configuredQuickReactions]);
  const initialLatestId = useMemo(() => {
    const list = Array.isArray(chat?.messages) ? chat.messages : [];
    return list.length > 0 ? String(list[list.length - 1]?.id || '') : 'chat-bottom-spacer';
  }, [chat?.id]);
  const scrollTarget = useNativeState(initialLatestId || 'chat-bottom-spacer');
  const textFieldRef = useRef(null);
  const sendingRef = useRef(false);
  // TextField ref commands reject when the native view is not registered yet or
  // was swapped out (first render, room change, voice-recording composer).
  // `messageState` already owns the text, so a dropped command is harmless and
  // must not surface as an unhandled promise rejection.
  const runTextFieldCommand = useCallback(async (command, ...args) => {
    const field = textFieldRef.current;
    if (!field || typeof field[command] !== 'function') return;
    try {
      const maybePromise = field[command](...args);
      if (maybePromise && typeof maybePromise.then === 'function') {
        await maybePromise.catch(() => {});
      }
    } catch (_) {
      // Discard errors from recycled or unmounted TextFieldView tags
    }
  }, []);

  const handleScrollToMessage = useCallback((targetId) => {
    if (!targetId) return;
    try {
      if (scrollTarget && typeof scrollTarget.set === 'function') {
        scrollTarget.set(targetId);
      }
    } catch (_) {}
  }, [scrollTarget]);

  const handleInsertEmoji = useCallback((emoji) => {
    try {
      void recordReactionUsage(emoji);
      const current = (messageState.get() || '') + emoji;
      messageState.set(current);
      setHasText(Boolean(current && current.trim().length > 0));
      runTextFieldCommand('setText', current).catch(() => {});
    } catch (_) {}
  }, [messageState, runTextFieldCommand]);
  const otherUserId = chat?.profileId || chat?.participants?.find((participantId) => participantId !== currentUserId);
  const partnerAvatar = chat?.avatarUri || chat?.avatar;
  const partnerAvatarUri = typeof partnerAvatar === 'string'
    && (partnerAvatar.startsWith('http') || partnerAvatar.startsWith('file://') || partnerAvatar.startsWith('data:'))
    ? partnerAvatar
    : null;
  const resolvedPartnerAvatar = useRemoteImage(
    partnerAvatarUri,
    chat?.participantProfiles?.[otherUserId]?.avatarRevision,
    otherUserId
  );
  const otherReadAt = chat?.readReceipts?.[otherUserId] || null;
  const isReadByOther = (chat?.unreadCounts?.[otherUserId] || 0) === 0;

  const [directMessages, setDirectMessages] = useState(null);
  const [directMessagesRoomId, setDirectMessagesRoomId] = useState(normalizedChatId);
  const decryptedMessageCacheRef = useRef(new Map());
  const lastCachedMessagesSigRef = useRef('');
  const [olderMessages, setOlderMessages] = useState([]);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const oldestDocRef = useRef(null);
  const historyClearedAtRef = useRef(chat?.historyClearedAt?.[currentUserId] || null);
  historyClearedAtRef.current = chat?.historyClearedAt?.[currentUserId] || null;

  if (directMessagesRoomId !== normalizedChatId) {
    setDirectMessagesRoomId(normalizedChatId);
    setDirectMessages(null);
    decryptedMessageCacheRef.current = new Map();
    lastCachedMessagesSigRef.current = '';
    setOlderMessages([]);
    setIsLoadingOlder(false);
    setHasMoreOlder(false);
    oldestDocRef.current = null;
  }

  const scopedDirectMessages = directMessagesRoomId === normalizedChatId ? directMessages : null;
  const scopedOlderMessages = directMessagesRoomId === normalizedChatId ? olderMessages : [];

  useEffect(() => {
    if (!normalizedChatId) {
      setDirectMessages(null);
      return undefined;
    }

    let isSubscribed = true;
    let unsubscribe = () => {};
    let latestRawDocs = null;
    let key = currentUserId
      ? peekCachedConversationKey(normalizedChatId, currentUserId)
      : null;

    const applyDecrypted = (rawDocs, currentKey) => {
      const previousById = decryptedMessageCacheRef.current;
      const nextById = new Map();
      const decryptedList = rawDocs.map((doc) => {
        const stamp = [
          currentKey ? 'key-ready' : 'key-pending',
          toDate(doc.createdAt)?.getTime() || 0, doc.pendingSync || '', doc.sendStatus || '',
          doc.ciphertext || '',
          doc.nonce || '',
          JSON.stringify(doc.reactions || {}),
          JSON.stringify(doc.hiddenFor || []),
          doc.isDeleted || '',
          doc.unsent || '',
        ].join(':');
        const cached = previousById.get(doc.id);
        if (cached?.stamp === stamp) {
          nextById.set(doc.id, cached);
          return cached.message;
        }
        const decodedList = decryptConversationMessageList(
          normalizedChatId,
          [doc],
          currentKey,
          currentUserId,
          historyClearedAtRef.current
        );
        if (!decodedList.length) return null;
        const decoded = decodedList[0];
        const entry = { stamp, message: decoded };
        nextById.set(doc.id, entry);
        return decoded;
      }).filter(Boolean);
      decryptedMessageCacheRef.current = nextById;
      if (isSubscribed) setDirectMessages(decryptedList);
    };

    if (RUST_BACKEND) {
      unsubscribe = subscribeToRustConversationMessages(normalizedChatId, (page) => {
        if (!isSubscribed) return;
        setHasMoreOlder(page.hasMore);
        oldestDocRef.current = page.beforeSequence ? { beforeSequence: page.beforeSequence } : null;
        latestRawDocs = page.messages;
        try { applyDecrypted(page.messages, key); } catch (err) {
          console.warn('ChatRoom direct messages decrypt error:', err?.message || err);
          if (isSubscribed) setDirectMessages([]);
        }
      }, (error) => {
        console.warn('ChatRoom direct messages listener error:', error?.message || error);
        if (isSubscribed) setDirectMessages((prev) => prev ?? []);
      });
    } else try {
      const { db } = requireFirebase();
      const messagesRef = collection(db, 'conversations', normalizedChatId, 'messages');
      const messagesQuery = query(
        messagesRef,
        orderBy('createdAt', 'desc'),
        limit(40)
      );
      unsubscribe = onSnapshot(
        messagesQuery,
        (snapshot) => {
          try {
            if (snapshot.empty && snapshot.metadata?.fromCache) return;
            if (snapshot.docs.length >= 40) {
              setHasMoreOlder(true);
              oldestDocRef.current = snapshot.docs[snapshot.docs.length - 1];
            } else {
              setHasMoreOlder(false);
              oldestDocRef.current = snapshot.docs[snapshot.docs.length - 1] || null;
            }
            const rawDocs = snapshot.docs.map((docSnap) => ({
              id: docSnap.id,
              ...docSnap.data(),
            })).reverse();
            latestRawDocs = rawDocs;
            applyDecrypted(rawDocs, key);
          } catch (err) {
            console.warn('ChatRoom direct messages decrypt error (iOS):', err?.message || err);
            if (isSubscribed) setDirectMessages([]);
          }
        },
        (error) => {
          console.warn('ChatRoom direct messages listener error (iOS):', error?.message || error);
          if (isSubscribed) setDirectMessages((prev) => prev ?? []);
        }
      );
    } catch (err) {
      console.warn('ChatRoom direct listener setup failed (iOS):', err?.message || err);
      if (isSubscribed) setDirectMessages((prev) => prev ?? []);
    }

    if (currentUserId) {
      getOrFetchConversationKey(normalizedChatId, currentUserId)
        .then((fetchedKey) => {
          if (!isSubscribed || !fetchedKey) return;
          key = fetchedKey;
          if (latestRawDocs) applyDecrypted(latestRawDocs, key);
        })
        .catch(() => {});
    }

    return () => {
      isSubscribed = false;
      unsubscribe();
    };
  }, [normalizedChatId, currentUserId]);

  const loadOlderMessages = useCallback(async () => {
    if (isLoadingOlder || !hasMoreOlder || !oldestDocRef.current || !normalizedChatId) return;
    setIsLoadingOlder(true);
    if (RUST_BACKEND) {
      try {
        const page = await fetchRustConversationMessages(normalizedChatId, { beforeSequence: oldestDocRef.current.beforeSequence, limit: 30 });
        oldestDocRef.current = page.beforeSequence ? { beforeSequence: page.beforeSequence } : null;
        if (!page.hasMore || !page.messages.length) setHasMoreOlder(false);
        const currentKey = await getOrFetchConversationKey(normalizedChatId, currentUserId).catch(() => null);
        const historyCutoff = chat?.historyClearedAt?.[currentUserId] || null;
        const decrypted = decryptConversationMessageList(normalizedChatId, page.messages, currentKey, currentUserId, historyCutoff);
        setOlderMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          return [...decrypted.filter((m) => !existingIds.has(m.id)), ...prev];
        });
      } catch (err) {
        console.warn('Failed to load older messages:', err);
      } finally {
        setIsLoadingOlder(false);
      }
      return;
    }
    try {
      const { db } = requireFirebase();
      const olderQuery = query(
        collection(db, 'conversations', normalizedChatId, 'messages'),
        orderBy('createdAt', 'desc'),
        startAfter(oldestDocRef.current),
        limit(30)
      );
      const snap = await getDocs(olderQuery);
      if (!snap.empty) {
        oldestDocRef.current = snap.docs[snap.docs.length - 1];
        if (snap.docs.length < 30) {
          setHasMoreOlder(false);
        }
        const rawDocs = snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse();
        const currentKey = await getOrFetchConversationKey(normalizedChatId, currentUserId).catch(() => null);
        const historyCutoff = chat?.historyClearedAt?.[currentUserId] || null;
        const decrypted = decryptConversationMessageList(
          normalizedChatId,
          rawDocs,
          currentKey,
          currentUserId,
          historyCutoff
        );
        setOlderMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const newBatch = decrypted.filter((m) => !existingIds.has(m.id));
          return [...newBatch, ...prev];
        });
      } else {
        setHasMoreOlder(false);
      }
    } catch (err) {
      console.warn('Failed to load older messages (iOS):', err);
    } finally {
      setIsLoadingOlder(false);
    }
  }, [chat?.historyClearedAt, currentUserId, hasMoreOlder, isLoadingOlder, normalizedChatId]);

  const [localPendingMediaMessages, setLocalPendingMediaMessages] = useState([]);
  const { messages: imageUploadMessages, enqueue: enqueueImages } = useChatImageOutbox(normalizedChatId);

  const effectiveMessages = useMemo(() => {
    const cachedMessages = Array.isArray(chat?.messages) ? chat.messages : [];
    const liveMessages = scopedDirectMessages !== null
      ? preferCachedDecryption([...scopedOlderMessages, ...scopedDirectMessages], cachedMessages)
      : cachedMessages;
    const base = liveMessages;
    const baseIds = new Set(base.map((b) => b?.id).filter(Boolean));
    const baseMediaUrls = new Set(base.map((b) => b?.mediaUrl).filter(Boolean));
    const pendingOptimistic = cachedMessages.filter(
      (m) => !baseIds.has(m.id) && !(m.mediaUrl && baseMediaUrls.has(m.mediaUrl)) && (m?.pendingSync || m?.senderId === currentUserId)
    );
    const pendingLocalMedia = localPendingMediaMessages.filter(
      (m) => !baseIds.has(m.id) && !(m.mediaUrl && baseMediaUrls.has(m.mediaUrl))
    );
    const confirmedIds = new Set(base.filter(message => !message.pendingSync).map(message => message.id));
    const pendingImages = imageUploadMessages.filter(message => !confirmedIds.has(message.id));
    const pendingImageIds = new Set(pendingImages.map(message => message.id));
    const combined = [...base.filter(message => !pendingImageIds.has(message.id)), ...pendingImages,
      ...pendingOptimistic.filter(message => !pendingImageIds.has(message.id)), ...pendingLocalMedia];
    const seenIds = new Set();
    const uniqueMessages = [];
    for (const msg of combined) {
      if (msg?.id && !seenIds.has(msg.id)) {
        seenIds.add(msg.id);
        uniqueMessages.push(msg);
      }
    }
    return uniqueMessages.sort(
      (a, b) => (toDate(messageTimestamp(a))?.getTime() || 0) - (toDate(messageTimestamp(b))?.getTime() || 0)
    );
  }, [chat?.messages, currentUserId, imageUploadMessages, localPendingMediaMessages, scopedDirectMessages, scopedOlderMessages]);

  const handleUnsend = useCallback(async (item) => {
    if (!chat?.id || !item?.id) return;
    setActionMessage(null);
    setDirectMessages((prev) => (Array.isArray(prev) ? prev.filter((m) => m.id !== item.id) : prev));
    setOlderMessages((prev) => (Array.isArray(prev) ? prev.filter((m) => m.id !== item.id) : prev));
    setLocalPendingMediaMessages((prev) => (Array.isArray(prev) ? prev.filter((m) => m.id !== item.id) : prev));
    decryptedMessageCacheRef.current?.delete?.(item.id);
    if (editingMessage?.id === item.id) {
      handleCancelEdit();
    }
    if (replyingTo?.id === item.id) {
      setReplyingTo(null);
    }
    try {
      await unsendMessageInChat(chat.id, item.id);
    } catch (error) {
      console.error('unsend message error:', error);
    }
  }, [chat?.id, editingMessage?.id, handleCancelEdit, replyingTo?.id, unsendMessageInChat]);

  const handleDeleteForMe = useCallback(async (item) => {
    if (!chat?.id || !item?.id) return;
    setActionMessage(null);
    const ok = await confirm({
      title: 'ลบสำหรับคุณ?',
      body: 'อีกฝ่ายจะยังเห็นข้อความนี้ตามปกติ',
      confirmLabel: 'ลบ',
      icon: 'trash.fill',
    });
    if (!ok) return;
    setDirectMessages((prev) => (Array.isArray(prev) ? prev.filter((m) => m.id !== item.id) : prev));
    setOlderMessages((prev) => (Array.isArray(prev) ? prev.filter((m) => m.id !== item.id) : prev));
    setLocalPendingMediaMessages((prev) => (Array.isArray(prev) ? prev.filter((m) => m.id !== item.id) : prev));
    decryptedMessageCacheRef.current?.delete?.(item.id);
    if (editingMessage?.id === item.id) {
      handleCancelEdit();
    }
    if (replyingTo?.id === item.id) {
      setReplyingTo(null);
    }
    try {
      await deleteMessageForMeInChat(chat.id, item.id);
    } catch (error) {
      console.error('delete message error:', error);
    }
  }, [chat?.id, confirm, deleteMessageForMeInChat, editingMessage?.id, handleCancelEdit, replyingTo?.id]);

  useEffect(() => {
    if (!normalizedChatId || scopedDirectMessages === null || !cacheConversationMessages) return undefined;
    const liveMessages = [...scopedOlderMessages, ...scopedDirectMessages];
    const lastMessage = liveMessages[liveMessages.length - 1];
    const signature = `${normalizedChatId}:${liveMessages.length}:${lastMessage?.id || ''}:${lastMessage?.text || ''}`;
    if (signature === lastCachedMessagesSigRef.current) return undefined;
    const timer = setTimeout(() => {
      lastCachedMessagesSigRef.current = signature;
      cacheConversationMessages(normalizedChatId, liveMessages);
    }, 800);
    return () => clearTimeout(timer);
  }, [cacheConversationMessages, normalizedChatId, scopedDirectMessages, scopedOlderMessages]);

  const latestMessageId = effectiveMessages[effectiveMessages.length - 1]?.id || null;

  const [partnerProfileDirect, setPartnerProfileDirect] = React.useState(null);
  const [isBannerExpanded, setIsBannerExpanded] = React.useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = React.useState(false);
  const [showAllMessageTimes, setShowAllMessageTimes] = React.useState(false);
  const [previewImageUrl, setPreviewImageUrl] = React.useState(null);
  const [previewImages, setPreviewImages] = React.useState([]);
  const [previewIndex, setPreviewIndex] = React.useState(0);
  const [editingMedia, setEditingMedia] = React.useState(null);
  const [editingMediaUris, setEditingMediaUris] = React.useState([]);
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const [mediaComposerDraft, setMediaComposerDraft] = React.useState(null);

  const openMediaComposerDraft = useCallback((draft) => {
    setMediaComposerDraft(draft);
    if (!draft || draft.type === 'video' || !chat?.id || !currentUserId) return;
    getOrFetchConversationKey(chat.id, currentUserId).catch(() => {});
    const uris = draft.uris?.length ? draft.uris : (draft.uri ? [draft.uri] : []);
    for (const uri of uris) {
      if (uri) verifyImageSafety(uri).catch(() => {});
    }
  }, [chat?.id, currentUserId]);
  const isInputFocusedRef = useRef(false);
  const wasFocusedBeforeAttachmentRef = useRef(false);

  const handleTextFieldFocusChange = useCallback((focused) => {
    if (typeof isInputFocusedRef !== 'undefined') {
      isInputFocusedRef.current = focused;
    }
    if (focused) {
      if (typeof wasFocusedBeforeAttachmentRef !== 'undefined') {
        wasFocusedBeforeAttachmentRef.current = true;
      }
      setShowQuickEmoji(false);
      setIsMediaPickerOpen(false);
    }
  }, []);

  const restoreTextFieldFocus = useCallback(() => {
    const shouldRestore = typeof wasFocusedBeforeAttachmentRef !== 'undefined'
      ? wasFocusedBeforeAttachmentRef.current
      : false;
    if (shouldRestore) {
      if (typeof wasFocusedBeforeAttachmentRef !== 'undefined') {
        wasFocusedBeforeAttachmentRef.current = false;
      }
      setTimeout(() => {
        void runTextFieldCommand('focus');
      }, 120);
    }
  }, [runTextFieldCommand]);

  const handleTextFieldChange = useCallback((val) => {
    const trimmed = (val || '').trim();
    if (trimmed.startsWith('data:image/')) {
      runTextFieldCommand('clear').catch(() => {});
      messageState.set('');
      setHasText(false);
      setEditingMedia(trimmed);
      setEditingMediaUris([trimmed]);
      return;
    }
    const firstImgUrl = extractFirstImageUrl(trimmed);
    if (firstImgUrl && (trimmed === firstImgUrl || trimmed.length <= firstImgUrl.length + 6)) {
      runTextFieldCommand('clear').catch(() => {});
      messageState.set('');
      setHasText(false);
      setEditingMedia(firstImgUrl);
      setEditingMediaUris([firstImgUrl]);
      return;
    }
    setHasText(Boolean(val && val.trim().length > 0));
  }, [messageState, runTextFieldCommand]);


  const handlePasteClipboardImage = useCallback(async () => {
    try {
      const uri = await getPastedImageFromClipboard();
      if (uri) {
        // The clipboard helper returns a single image; open it straight in the media editor.
        openMediaComposerDraft({ uri, uris: [uri], type: 'image', edit: true });
        setEditingMediaUris([uri]);
      } else {
        showAlert('คลิปบอร์ด', 'ไม่พบรูปภาพหรือลิงก์รูปภาพที่คัดลอกมา', { tone: 'info' });
      }
    } catch (err) {
      showAlert('ไม่สามารถวางรูปได้', err?.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
    }
  }, []);

  const handlePreviewImage = useCallback((url, allUrls) => {
    if (Array.isArray(allUrls) && allUrls.length > 0) {
      setPreviewImages(allUrls);
      const idx = allUrls.indexOf(url);
      const safeIdx = idx >= 0 ? idx : 0;
      setPreviewIndex(safeIdx);
      setPreviewImageUrl(allUrls[safeIdx] || url);
    } else if (url) {
      setPreviewImages([url]);
      setPreviewIndex(0);
      setPreviewImageUrl(url);
    }
  }, []);
  const allMessageTimesTimerRef = useRef(null);
  const [messageListHeight, setMessageListHeight] = useState(0);
  const handleMessageListGeometry = useCallback(({ height }) => setMessageListHeight(height), []);
  const [tick, setTick] = React.useState(0);

  const revealAllMessageTimes = useCallback(() => {
    setShowAllMessageTimes(true);
    if (allMessageTimesTimerRef.current) clearTimeout(allMessageTimesTimerRef.current);
    allMessageTimesTimerRef.current = setTimeout(() => {
      setShowAllMessageTimes(false);
      allMessageTimesTimerRef.current = null;
    }, MESSAGE_TIME_REVEAL_DURATION_MS);
  }, []);

  const isMatchActive = useMemo(() => {
    if (!otherUserId) return true;
    if (chat?.id && !chat.isHidden) return true;
    if (matchedProfileIds?.includes(otherUserId)) return true;
    const isIncoming = (acceptedIncomingLikes || []).some((like) => like.id === otherUserId);
    const isOutgoing = (outgoingLikes || []).some((like) => like.id === otherUserId && like.status === 'accepted');
    return isIncoming || isOutgoing;
  }, [acceptedIncomingLikes, chat?.id, chat?.isHidden, matchedProfileIds, otherUserId, outgoingLikes]);

  const handleOpenPartnerProfile = useCallback(() => {
    if (otherUserId) {
      router.push({
        pathname: '/discover-profile',
        params: { profileId: otherUserId, id: otherUserId, viewOnly: 'true' },
      });
    }
  }, [otherUserId]);

  const handleRemoveConversation = async () => {
    setIsSettingsOpen(false);
    const ok = await confirm({
      title: 'ยกเลิกการจับคู่และลบห้องสนทนา?',
      body: `การจับคู่และห้องสนทนากับ ${chat?.name || 'เพื่อน'} จะถูกนำออกจากรายการของคุณ`,
      confirmLabel: 'ลบห้องสนทนา',
      icon: 'trash.fill',
    });
    if (!ok) return;
    try {
      await removeConversation(chat?.id, otherUserId);
      router.replace('/chat');
    } catch (error) {
      console.error('removeConversation error:', error);
    }
  };

  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState({
    reportedUserId: null,
    messageId: null,
    mediaUrl: null,
    messageText: null,
    isMessageReport: false,
  });

  const handleOpenReportUser = useCallback(() => {
    setIsSettingsOpen(false);
    setReportTarget({
      reportedUserId: otherUserId,
      messageId: null,
      mediaUrl: null,
      messageText: null,
      isMessageReport: false,
    });
    setIsReportModalOpen(true);
  }, [otherUserId]);

  const handleOpenReportMessage = useCallback((item) => {
    setActionMessage(null);
    setReportTarget({
      reportedUserId: otherUserId,
      messageId: item?.id,
      mediaUrl: item?.mediaUrl || null,
      messageText: item?.text || null,
      isMessageReport: true,
    });
    setIsReportModalOpen(true);
  }, [otherUserId]);

  const handleBlockUserAction = useCallback(async () => {
    setIsSettingsOpen(false);
    const ok = await confirm({
      title: `บล็อก ${chat?.name || 'ผู้ใช้นี้'}?`,
      body: 'คุณจะไม่เห็นข้อความและการจับคู่กับผู้ใช้นี้อีกต่อไป และผู้ใช้นี้จะไม่สามารถส่งข้อความหาคุณได้',
      confirmLabel: 'บล็อกผู้ใช้',
      icon: 'person.fill.xmark',
    });
    if (!ok) return;
    try {
      await blockUser(otherUserId, chat?.id);
      showAlert('บล็อกผู้ใช้เรียบร้อยแล้ว', undefined, { tone: 'success' });
      router.replace('/chat');
    } catch (err) {
      showAlert('บล็อกไม่สำเร็จ', err?.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
    }
  }, [blockUser, chat?.id, chat?.name, confirm, otherUserId]);

  const handleSubmitReport = useCallback(async ({ reason, details }) => {
    if (!reportTarget.reportedUserId && !otherUserId) return;
    await reportContent({
      reportedUserId: reportTarget.reportedUserId || otherUserId,
      conversationId: chat?.id,
      messageId: reportTarget.messageId,
      mediaUrl: reportTarget.mediaUrl,
      messageText: reportTarget.messageText,
      reason,
      details,
    });

    if (reportTarget.messageId && chat?.id) {
      deleteMessageForMeInChat(chat.id, reportTarget.messageId);
    }
  }, [chat?.id, deleteMessageForMeInChat, otherUserId, reportContent, reportTarget]);

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setPartnerProfileDirect(null);
    if (!otherUserId) return;
    if (secureDiscoveryConfigured()) return subscribeSecureProfile(otherUserId, setPartnerProfileDirect,
      (reason) => console.warn('Partner profile lookup failed:', reason?.code || 'unavailable'));
    try {
      const { db } = requireFirebase();
      const unsub = onSnapshot(doc(db, 'profiles', otherUserId), (snap) => {
        if (snap.exists()) {
          setPartnerProfileDirect(toSafePublicProfile(snap.id, snap.data()));
        } else {
          setPartnerProfileDirect(null);
        }
      }, (error) => {
        console.warn('Realtime partner profile lookup error:', error?.message || error);
      });
      return () => unsub();
    } catch (e) {
      console.warn('Realtime partner profile lookup failed:', e);
    }
  }, [otherUserId]);

  const partnerProfile = useMemo(
    () => mergeProfileRecords(
      partnerProfileDirect,
      chat?.participantProfiles?.[otherUserId],
      availableProfiles.find((p) => p.id === otherUserId)
    ),
    [partnerProfileDirect, chat?.participantProfiles, availableProfiles, otherUserId]
  );
  const partnerMeetup = partnerProfile?.meetup
    || partnerProfile?.selectedMeetup
    || chat?.participantProfiles?.[otherUserId]?.meetup
    || chat?.meetup
    || null;

  const targetHostId = partnerProfile?.id || otherUserId;
  const meetupStats = useMemo(
    () => (partnerProfile && partnerMeetup ? getMeetupStats({ ...partnerProfile, meetup: partnerMeetup, id: targetHostId }) : null),
    [partnerProfile, partnerMeetup, targetHostId, getMeetupStats]
  );
  const isAcceptedByMe = Array.isArray(chat?.meetupAcceptedUsers)
    ? chat.meetupAcceptedUsers.includes(currentUserId)
    : false;

  const handleToggleAcceptMeetup = async () => {
    if (!chat?.id || !otherUserId || !partnerMeetup) return;
    if (!isAcceptedByMe && isMeetupExpired(partnerMeetup)) {
      showAlert('ไม่สามารถตอบรับได้', 'นัดหมายนี้เลยกำหนดเวลาแล้ว ไม่สามารถตอบรับได้', { tone: 'warning' });
      return;
    }
    if (isAcceptedByMe) {
      const cancelCheck = canCancelMeetup(partnerMeetup);
      if (!cancelCheck.allowed) {
        showAlert('ไม่สามารถยกเลิกได้', cancelCheck.reason || 'ไม่อนุญาตให้ยกเลิกก่อนวันนัดจริง 1 วัน', { tone: 'warning' });
        return;
      }
    }
    try {
      await toggleMeetupAcceptanceInChat(chat.id, targetHostId, partnerMeetup.name || 'จุดนัดพบ', partnerMeetup);
    } catch (e) {
      console.warn('toggle meetup acceptance warning:', e?.message || e);
      showAlert('เกิดข้อผิดพลาด', e?.message || 'ไม่สามารถดำเนินการได้', { tone: 'danger' });
    }
  };

  const scrollToLatest = useCallback((targetOverride = null) => {
    try {
      const targetId = targetOverride || latestMessageId || 'chat-bottom-spacer';
      if (!targetId || !scrollTarget || typeof scrollTarget.set !== 'function') return;
      const nextId = String(targetId);
      if (scrollTarget.value === nextId) {
        const alternateId = nextId === 'chat-bottom-spacer' && latestMessageId
          ? String(latestMessageId)
          : 'chat-bottom-spacer';
        scrollTarget.set(alternateId);
        setTimeout(() => {
          try {
            if (scrollTarget && typeof scrollTarget.set === 'function') {
              scrollTarget.set(nextId);
            }
          } catch (_) {}
        }, 30);
      } else {
        scrollTarget.set(nextId);
      }
    } catch (_) {}
  }, [latestMessageId, scrollTarget]);

  const didInitialScrollRef = useRef(false);
  useEffect(() => {
    didInitialScrollRef.current = false;
  }, [chat?.id]);

  useEffect(() => {
    if (!latestMessageId || effectiveMessages.length === 0) return undefined;

    scrollToLatest();

    if (!didInitialScrollRef.current) {
      didInitialScrollRef.current = true;
      const t0 = requestAnimationFrame(() => scrollToLatest());
      const t1 = setTimeout(() => scrollToLatest(), 50);
      const t2 = setTimeout(() => scrollToLatest(), 150);
      const t3 = setTimeout(() => scrollToLatest(), 300);
      return () => {
        cancelAnimationFrame(t0);
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    }
    return undefined;
  }, [effectiveMessages.length, latestMessageId, scrollToLatest]);

  useEffect(() => {
    try {
      if (messageState && typeof messageState.set === 'function') {
        messageState.set('');
      }
    } catch (_) {}
    setReplyingTo(null);
    setEditingMessage(null);
    setShowAllMessageTimes(false);
    if (allMessageTimesTimerRef.current) {
      clearTimeout(allMessageTimesTimerRef.current);
      allMessageTimesTimerRef.current = null;
    }
    runTextFieldCommand('clear').catch(() => {});
  }, [chat?.id]);

  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);
  const [isGiphyPickerOpen, setIsGiphyPickerOpen] = useState(false);
  const [isSpotifyPickerOpen, setIsSpotifyPickerOpen] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordedAudio, setRecordedAudio] = useState(null);
  const isStopping = !isRecordingAudio && Boolean(recordedAudio?.stopping);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingLevels, setRecordingLevels] = useState([]);
  const recordingTimerRef = useRef(null);
  const recordingMeterIntervalRef = useRef(null);

  const previewPlayer = useAudioPlayer(recordedAudio?.uri ? { uri: recordedAudio.uri } : null);
  const previewStatus = useAudioPlayerStatus(previewPlayer);
  const isPreviewPlaying = Boolean(previewStatus?.playing);
  const previewCurrentTime = previewStatus?.currentTime || 0;
  const previewDuration = previewStatus?.duration || recordedAudio?.duration || 0;
  const previewProgress = previewDuration > 0 ? Math.min(Math.max(previewCurrentTime / previewDuration, 0), 1) : 0;
  const waveformBars = useMemo(() => getWaveformBars(recordingLevels, isRecordingAudio), [recordingLevels, isRecordingAudio]);

  useEffect(() => () => {
    if (allMessageTimesTimerRef.current) clearTimeout(allMessageTimesTimerRef.current);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (recordingMeterIntervalRef.current) clearInterval(recordingMeterIntervalRef.current);
    cancelAudioRecording();
  }, []);

  const handleOpenAttachment = useCallback((target) => {
    if (typeof wasFocusedBeforeAttachmentRef !== 'undefined') {
      const wasTyping = Boolean((typeof isInputFocusedRef !== 'undefined' && isInputFocusedRef.current) || wasFocusedBeforeAttachmentRef.current);
      wasFocusedBeforeAttachmentRef.current = wasTyping;
      if (typeof isInputFocusedRef !== 'undefined') {
        isInputFocusedRef.current = false;
      }
    }
    Keyboard.dismiss();
    void runTextFieldCommand('blur');
    setShowQuickEmoji(false);
    setIsMediaPickerOpen(target === 'photos');
    setIsGiphyPickerOpen(target === 'gif');
    if (target === 'music' && canUseSpotify) {
      stopActiveTrackPlayback();
      setIsSpotifyPickerOpen(true);
    } else {
      setIsSpotifyPickerOpen(false);
    }
    if (target === 'camera') setCameraOpen(true);
  }, [canUseSpotify, runTextFieldCommand]);

  const handleSendGif = useCallback(
    async (gif) => {
      if (!gif?.url || !chat?.id) return;
      if (typeof wasFocusedBeforeAttachmentRef !== 'undefined') {
        wasFocusedBeforeAttachmentRef.current = false;
      }
      setIsGiphyPickerOpen(false);
      const replySnapshot = replyingTo;
      setReplyingTo(null);

      const tempId = `temp-gif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const optimisticMessage = {
        id: tempId,
        sender: 'me',
        senderId: currentUserId,
        text: '[GIF]',
        createdAt: Date.now(),
        time: Date.now(),
        mediaType: 'image',
        mediaUrl: gif.url,
        pendingSync: true,
        replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
      };

      setLocalPendingMediaMessages((prev) => [...prev, optimisticMessage]);
      scrollToLatest();

      try {
        await sendMessage(chat.id, '[GIF]', {
          mediaType: 'image',
          mediaUrl: gif.url,
          clientMessageId: tempId,
          replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
        });
        scrollToLatest();
      } catch (err) {
        showAlert('ส่ง GIF ไม่สำเร็จ', err?.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
      } finally {
        setLocalPendingMediaMessages((prev) => prev.filter((m) => m.id !== tempId));
      }
    },
    [chat?.id, currentUserId, replyingTo, scrollToLatest, sendMessage]
  );

  const handleSendTrack = useCallback(
    async (track) => {
      if (!track?.id || !chat?.id) return;
      if (typeof wasFocusedBeforeAttachmentRef !== 'undefined') {
        wasFocusedBeforeAttachmentRef.current = false;
      }
      setIsSpotifyPickerOpen(false);
      const replySnapshot = replyingTo;
      setReplyingTo(null);

      const trackName = String(track.name || 'Spotify').slice(0, 200);
      const plaintext = `🎵 ${trackName}`.slice(0, 1000);
      const tempId = `temp-track-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const trackFields = {
        mediaType: 'track',
        trackId: String(track.id).slice(0, 64),
        trackName,
        artists: String(track.artists || '').slice(0, 200),
        albumArt: typeof track.albumArt === 'string' ? track.albumArt.slice(0, 2000) : '',
        ...(typeof track.previewUrl === 'string' && track.previewUrl
          ? { previewUrl: track.previewUrl.slice(0, 2000) }
          : {}),
        externalUrl: typeof track.externalUrl === 'string' && track.externalUrl
          ? track.externalUrl.slice(0, 500)
          : `https://open.spotify.com/track/${track.id}`,
        ...(Number.isFinite(Number(track.previewStartMs))
          ? { previewStartMs: Math.max(0, Math.round(Number(track.previewStartMs))) }
          : {}),
        ...(Number.isFinite(Number(track.previewEndMs))
          ? { previewEndMs: Math.max(0, Math.round(Number(track.previewEndMs))) }
          : {}),
      };

      setLocalPendingMediaMessages((prev) => [...prev, {
        id: tempId,
        sender: 'me',
        senderId: currentUserId,
        text: plaintext,
        createdAt: Date.now(),
        time: Date.now(),
        ...trackFields,
        pendingSync: true,
        replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
      }]);
      scrollToLatest();

      try {
        await sendMessage(chat.id, plaintext, {
          ...trackFields,
          clientMessageId: tempId,
          replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
        });
        scrollToLatest();
      } catch (err) {
        showAlert('ส่งเพลงไม่สำเร็จ', err?.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
      } finally {
        setLocalPendingMediaMessages((prev) => prev.filter((m) => m.id !== tempId));
      }
    },
    [chat?.id, currentUserId, replyingTo, scrollToLatest, sendMessage]
  );

  const handleStartRecording = useCallback(async () => {
    try {
      if (recordedAudio) {
        setRecordedAudio(null);
      }
      setRecordingLevels([]);
      await startAudioRecording();
      setIsRecordingAudio(true);
      setRecordingSeconds(0);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
      if (recordingMeterIntervalRef.current) clearInterval(recordingMeterIntervalRef.current);
      recordingMeterIntervalRef.current = setInterval(() => {
        const status = getRecordingStatus();
        if (status) {
          const level = meteringToLevel(status.metering);
          setRecordingLevels((prev) => {
            const next = [...prev, level];
            return next.length > 30 ? next.slice(-30) : next;
          });
        }
      }, 80);
    } catch (err) {
      showAlert('ไม่สามารถบันทึกเสียงได้', err.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
    }
  }, [recordedAudio]);

  const handleStopToPreview = useCallback(async () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (recordingMeterIntervalRef.current) clearInterval(recordingMeterIntervalRef.current);
    const duration = recordingSeconds;
    const levelsSnapshot = recordingLevels;
    // Set placeholder immediately so voice bar stays visible during async stop
    setIsRecordingAudio(false);
    setRecordedAudio({ uri: null, duration, levels: levelsSnapshot, stopping: true });
    try {
      const res = await stopAudioRecording();
      if (!res?.uri) {
        setRecordedAudio(null);
        setRecordingSeconds(0);
        return;
      }
      const actualDuration = Math.max(duration, Math.round(res.duration || 0));
      if (actualDuration < 1) {
        showAlert('เสียงสั้นเกินไป', 'กรุณาบันทึกเสียงอย่างน้อย 1 วินาที', { tone: 'warning' });
        setRecordedAudio(null);
        setRecordingSeconds(0);
        return;
      }
      setRecordedAudio({
        uri: res.uri,
        duration: actualDuration,
        levels: levelsSnapshot,
      });
    } catch (err) {
      showAlert('ไม่สามารถหยุดการบันทึกได้', err.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
      setRecordedAudio(null);
    }
  }, [recordingLevels, recordingSeconds]);

  const handleTogglePreviewPlay = useCallback(async () => {
    if (!previewPlayer) return;
    try {
      await ensureAudioPlaybackMode();
      if (isPreviewPlaying) {
        previewPlayer.pause();
      } else {
        if (previewProgress >= 0.99) {
          previewPlayer.seekTo(0);
        }
        previewPlayer.play();
      }
    } catch (e) {
      console.warn('Preview play error:', e);
    }
  }, [isPreviewPlaying, previewPlayer, previewProgress]);

  const handleCancelRecording = useCallback(() => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (recordingMeterIntervalRef.current) clearInterval(recordingMeterIntervalRef.current);
    setIsRecordingAudio(false);
    setRecordedAudio(null);
    setRecordingSeconds(0);
    setRecordingLevels([]);
    if (previewPlayer && isPreviewPlaying) {
      try { previewPlayer.pause(); } catch {}
    }
    cancelAudioRecording();
  }, [previewPlayer, isPreviewPlaying]);

  const handleSendRecording = useCallback(async () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (recordingMeterIntervalRef.current) clearInterval(recordingMeterIntervalRef.current);
    if (previewPlayer && isPreviewPlaying) {
      try { previewPlayer.pause(); } catch {}
    }

    let audioUri = recordedAudio?.uri;
    let duration = recordedAudio?.duration || recordingSeconds;

    if (isRecordingAudio) {
      setIsRecordingAudio(false);
      const res = await stopAudioRecording();
      if (res?.uri) {
        audioUri = res.uri;
        duration = Math.max(duration, Math.round(res.duration || 0));
      }
    }

    setRecordedAudio(null);
    setRecordingSeconds(0);
    setRecordingLevels([]);

    if (!audioUri || !chat?.id) return;
    if (duration < 1) {
      showAlert('เสียงสั้นเกินไป', 'กรุณาบันทึกเสียงอย่างน้อย 1 วินาที', { tone: 'warning' });
      return;
    }

    const replySnapshot = createReplySnapshot(replyingTo);
    setReplyingTo(null);
    // Optimistic: show voice message immediately in chat with local URI
    const tempId = `temp-audio-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimisticAudio = {
      id: tempId,
      sender: 'me',
      senderId: currentUserId,
      text: '[ข้อความเสียง]',
      createdAt: Date.now(),
      time: Date.now(),
      mediaType: 'audio',
      mediaUrl: audioUri,
      audioDuration: duration,
      isUploading: true,
      pendingSync: true,
      replyTo: replySnapshot,
    };
    setLocalPendingMediaMessages((prev) => [...prev, optimisticAudio]);
    setTimeout(() => scrollToLatest(), 50);

    try {
      const conversationKey = await getOrFetchConversationKey(chat.id, currentUserId);
      const downloadUrl = await uploadChatMedia(audioUri, {
        conversationId: chat.id,
        mediaType: 'audio',
        extension: 'm4a',
        conversationKey,
      });
      preCacheDecryptedMedia(downloadUrl, audioUri, { conversationKey, mediaType: 'audio' });
      await sendMessage(chat.id, '[ข้อความเสียง]', {
        mediaType: 'audio',
        mediaUrl: downloadUrl,
        audioDuration: duration,
        clientMessageId: tempId,
        replyTo: replySnapshot,
      });
      setTimeout(scrollToLatest, 60);
    } catch (err) {
      showAlert('ส่งข้อความเสียงไม่สำเร็จ', err.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
    } finally {
      setLocalPendingMediaMessages((prev) => prev.filter((m) => m.id !== tempId));
    }
  }, [chat?.id, currentUserId, isPreviewPlaying, isRecordingAudio, previewPlayer, recordedAudio, recordingSeconds, replyingTo, scrollToLatest, sendMessage]);

  const handleSendVideo = useCallback(async (asset, mode, caption = '') => {
    if (!chat?.id || !currentUserId) throw new Error('ห้องแชตยังไม่พร้อมส่งวิดีโอ');
    if (typeof wasFocusedBeforeAttachmentRef !== 'undefined') {
      wasFocusedBeforeAttachmentRef.current = false;
    }
    if (!asset.needsExport) validateChatVideo(asset, mode);
    const replySnapshot = createReplySnapshot(replyingTo);
    setReplyingTo(null);
    const messageId = randomUUID();
    const messageText = (caption || '').trim() || '[วิดีโอ]';
    const clipDuration = Number.isFinite(asset.videoEdit?.endMs) && Number.isFinite(asset.videoEdit?.startMs)
      ? Math.max(1, asset.videoEdit.endMs - asset.videoEdit.startMs)
      : asset.duration;
    const optimisticVideo = {
      id: messageId,
      sender: 'me',
      senderId: currentUserId,
      text: messageText,
      createdAt: Date.now(),
      time: Date.now(),
      mediaType: 'video',
      mediaUrl: asset.uri,
      videoMode: mode,
      videoDuration: clipDuration,
      videoStartMs: asset.videoEdit?.startMs,
      videoEndMs: asset.videoEdit?.endMs,
      isUploading: true,
      pendingSync: true,
      replyTo: replySnapshot,
    };
    setLocalPendingMediaMessages((prev) => [...prev, optimisticVideo]);
    setTimeout(() => scrollToLatest(), 50);

    let exported;
    try {
      const conversationKeyPromise = getOrFetchConversationKey(chat.id, currentUserId);
      let uploadAsset = asset;
      if (asset.needsExport && asset.videoEdit) {
        exported = await exportChatVideo({ ...asset, duration: asset.duration }, asset.videoEdit, 'medium');
        uploadAsset = { ...asset, ...exported };
      }
      validateChatVideo(uploadAsset, mode);
      const conversationKey = await conversationKeyPromise;
      const mediaUrl = await uploadChatMedia(uploadAsset.uri, {
        conversationId: chat.id, mediaType: 'video', extension: 'mp4', conversationKey, videoDuration: uploadAsset.duration,
      });
      const sent = await sendMessage(chat.id, messageText, {
        clientMessageId: messageId,
        mediaType: 'video',
        mediaUrl,
        videoMode: mode,
        videoDuration: uploadAsset.duration,
        videoStartMs: 0,
        videoEndMs: uploadAsset.duration,
        replyTo: replySnapshot,
      });
      if (!sent) throw new Error('ไม่สามารถส่งวิดีโอได้');
      if (asset.upgradeSource) {
        void stageVideoUpgrade({
          userId: currentUserId,
          conversationId: chat.id,
          messageId,
          asset: asset.upgradeSource,
          edit: asset.videoEdit,
          mode,
        }).then(() => resumeVideoUpgrades(currentUserId)).catch((upgradeError) => {
          console.warn('[VideoUpgrade] Unable to stage clearer rendition:', upgradeError?.message || upgradeError);
        });
      }
    } catch (error) {
      await cancelVideoUpgrade(currentUserId, messageId);
      throw error;
    } finally {
      await discardVideoExport(exported);
      setLocalPendingMediaMessages((prev) => prev.filter((m) => m.id !== messageId));
    }
  }, [chat?.id, currentUserId, replyingTo, scrollToLatest, sendMessage]);

  const handleSendImage = useCallback(async (imageUri, captionText, viewMode = 'chat') => {
    const uris = Array.isArray(imageUri) ? imageUri.filter(Boolean) : (imageUri ? [imageUri] : []);
    if (!uris.length || !chat?.id) return;
    try {
      enqueueImages(chat.id, uris, captionText, viewMode, createReplySnapshot(replyingTo));
      wasFocusedBeforeAttachmentRef.current = false;
      setIsMediaPickerOpen(false);
      setReplyingTo(null);
      setTimeout(() => scrollToLatest(), 50);
    } catch (error) {
      showAlert('ส่งรูปภาพไม่สำเร็จ', error.message || 'กรุณาลองอีกครั้ง', { tone: 'danger' });
    }
  }, [chat?.id, enqueueImages, replyingTo, scrollToLatest]);

  const handleOpenCamera = useCallback(async () => {
    setCameraOpen(true);
  }, []);

  const handleSend = useCallback(async () => {
    const trimmed = (messageState.get() || '').trim();
    if (!trimmed || sendingRef.current || !chat?.id || !isMatchActive) return;

    if (editingMessage) {
      const editTarget = editingMessage;
      const msgDate = toDate(editTarget.createdAt || editTarget.time);
      if (!msgDate || (Date.now() - msgDate.getTime() > 5 * 60 * 1000)) {
        showAlert('ไม่สามารถแก้ไขได้', 'ข้อความนี้ถูกส่งเกิน 5 นาทีแล้ว', { tone: 'warning' });
        await handleCancelEdit();
        return;
      }
      if (trimmed === editTarget.text) {
        await handleCancelEdit();
        return;
      }
      sendingRef.current = true;
      try {
        await handleCancelEdit();
        await editMessageInChat(chat.id, editTarget.id, trimmed);
      } catch (error) {
        console.error('edit message error:', error);
        showAlert('แก้ไขข้อความไม่สำเร็จ', error?.message || 'เกิดข้อผิดพลาดในการแก้ไขข้อความ', { tone: 'danger' });
      } finally {
        sendingRef.current = false;
      }
      return;
    }

    if (typeof wasFocusedBeforeAttachmentRef !== 'undefined') {
      wasFocusedBeforeAttachmentRef.current = false;
    }
    sendingRef.current = true;
    messageState.set('');
    setHasText(false);
    const replySnapshot = replyingTo;
    setReplyingTo(null);
    scrollToLatest();
    try {
      await runTextFieldCommand('clear');
      await sendMessage(chat.id, trimmed, replySnapshot ? {
        replyTo: createReplySnapshot(replySnapshot),
      } : {});
      AnalyticsManager.track('chat_message_sent', {
        encryption: 'E2EE_nacl',
        recipient: '[MASKED_PII]',
        has_reply: Boolean(replySnapshot),
      });
      setTimeout(scrollToLatest, 60);
      setTimeout(scrollToLatest, 200);
    } catch (error) {
      messageState.set(trimmed);
      setHasText(true);
      setReplyingTo(replySnapshot);
      await runTextFieldCommand('setText', trimmed);
      if (error?.code === 'E2EE_KEY_MISSING' || error?.code === 'E2EE_KEY_UNAVAILABLE') {
        showAlert('ยังส่งไม่สำเร็จ', error.message || 'กำลังเชื่อมกุญแจเข้ารหัส ลองส่งอีกครั้งได้เลย', { tone: 'warning' });
      }
    } finally {
      sendingRef.current = false;
    }
  }, [chat?.id, editMessageInChat, editingMessage, handleCancelEdit, isMatchActive, messageState, replyingTo, runTextFieldCommand, scrollToLatest, sendMessage, showAlert]);

  // Keep the native modifier objects stable for the lifetime of the field.
  // Recreating the submit modifier while typing or selecting a reply can make
  // SwiftUI rebuild the hosted TextField and drop the first responder.
  const handleSendRef = useRef(handleSend);
  handleSendRef.current = handleSend;
  const textFieldModifiers = useMemo(
    () => [
      textFieldStyle('plain'),
      font({ size: 16 }),
      lineLimit({ min: 1, max: 4 }),
      frame({ maxWidth: Infinity, minHeight: 36 }),
      onSubmit(() => handleSendRef.current?.()),
    ],
    []
  );

  // Keep the SwiftUI child tree stable while typing, opening settings, or
  // changing other local state. List owns the native rows; this memo also
  // avoids rebuilding every message element on each parent render.
  const messageRows = useMemo(() => {
    const sourceMessages = isPreview ? effectiveMessages.slice(-10) : effectiveMessages;
    const messagesById = new Map(sourceMessages.map(message => [message.id, message]));
    const messages = sourceMessages.map(message => resolveMessageReply(message, messagesById));
    if (!messages.length) return null;
    const otherUnread = chat?.unreadCounts?.[otherUserId];
    return messages.map((item, index) => (
      <MessageSwipeRow
        avatarColor={chat?.avatarColor}
        avatarEmoji={chat?.avatar}
        avatarUri={resolvedPartnerAvatar}
        conversationId={chat?.id}
        currentUserId={currentUserId}
        isLatest={index === messages.length - 1}
        isPreview={isPreview}
        item={item}
        key={item.id}
        onCallPress={(type) => {
          if (type === 'video') startVideoCall(chat, chat?.id);
          else startVoiceCall(chat, chat?.id);
        }}
        onCopyMessage={handleCopyMessage}
        onEditMessage={handleEdit}
        onMoreReactions={handleMoreReactions}
        quickReactions={configuredQuickReactions}
        forwardTargets={forwardTargets}
        onDeleteMessage={handleDeleteForMe}
        onForwardMessage={handleOpenForwardMenu}
        onOpenProfile={handleOpenPartnerProfile}
        onPreviewImage={handlePreviewImage}
        onQuickReact={handleQuickReact}
        onReact={handleReact}
        onReply={handleReply}
        onReportMessage={handleOpenReportMessage}
        onSaveImage={handleSaveImage}
        onScrollToMessage={handleScrollToMessage}
        onSelectMessage={handleSelectMessage}
        onShowReactionDetails={handleShowReactionDetails}
        onUnsendMessage={handleUnsend}
        otherUnread={otherUnread}
        previousItem={messages[index - 1]}
        readAt={otherReadAt}
        otherUserId={otherUserId}
        showAllMessageTimes={showAllMessageTimes}
        tick={0}
      />
    ));
  }, [
    acceptCall,
    activeCall,
    chat,
    currentUserId,
    chat?.avatar,
    chat?.avatarColor,
    chat?.unreadCounts,
    effectiveMessages,
    handleCopyMessage,
    handleEdit,
    handleMoreReactions,
    configuredQuickReactions,
    forwardTargets,
    handleDeleteForMe,
    handleOpenForwardMenu,
    handleOpenPartnerProfile,
    handleOpenReportMessage,
    handlePreviewImage,
    handleQuickReact,
    handleReact,
    handleReply,
    handleSaveImage,
    handleScrollToMessage,
    handleSelectMessage,
    handleShowReactionDetails,
    handleUnsend,
    isPreview,
    otherReadAt,
    otherUserId,
    resolvedPartnerAvatar,
    showAllMessageTimes,
    startVideoCall,
    startVoiceCall,
  ]);

  // Only the newest row shows a ticking relative time, so refresh that single
  // element instead of rebuilding every row's element tree on each tick.
  const renderedMessageRows = useMemo(() => {
    if (!messageRows || !tick) return messageRows;
    const rows = messageRows.slice();
    const lastIndex = rows.length - 1;
    rows[lastIndex] = React.cloneElement(rows[lastIndex], { tick });
    return rows;
  }, [messageRows, tick]);

  // Uniform 44x44 circular button modifiers for header controls (Back, Call Menu, Settings)
  const headerCircleButtonModifiers = useMemo(() => [
    buttonStyle('glass'),
    buttonBorderShape('circle'),
    frame({ width: 44, height: 44 }),
    tint(palette.text),
    ...(!LIQUID_GLASS_SUPPORTED ? [
      background(isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.06)', shapes.circle()),
    ] : []),
  ], [isDark, palette.text]);

  if (!chat) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.background }}>
        {!isPreview && (
          <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20 }}>
            <Host colorScheme={colorScheme} seedColor={palette.accent} style={{ width: '100%' }}>
              <HStack alignment="center" spacing={12} modifiers={[padding({ top: 58, bottom: 12, horizontal: 16 }), frame({ maxWidth: Infinity })]}>
                <Button label="ย้อนกลับ" onPress={onBack} systemImage="chevron.left" modifiers={[buttonStyle('glass'), buttonBorderShape('circle'), controlSize('large'), labelStyle('iconOnly')]} />
                <VStack alignment="leading" spacing={2}>
                  <Text modifiers={[font({ textStyle: 'headline', weight: 'bold', design: 'rounded' }), foregroundStyle(palette.text)]}>ไม่พบห้องสนทนา</Text>
                </VStack>
              </HStack>
            </Host>
          </View>
        )}
        <Host colorScheme={colorScheme} seedColor={palette.accent} style={{ flex: 1 }}>
          <VStack spacing={12} modifiers={[padding({ top: isPreview ? 40 : 180, horizontal: 24 }), frame({ maxWidth: Infinity })]}>
            <Image color={palette.secondary} size={48} systemName="bubble.left.and.exclamationmark.bubble.right" />
            <Text modifiers={[font({ size: 18, weight: 'bold' }), foregroundStyle(palette.text), multilineTextAlignment('center')]}>ไม่พบห้องสนทนา</Text>
            <Text modifiers={[font({ size: 14, weight: 'regular' }), foregroundStyle(palette.secondary), multilineTextAlignment('center')]}>ห้องสนทนานี้อาจถูกลบหรือไม่มีอยู่แล้ว</Text>
          </VStack>
        </Host>
      </View>
    );
  }

  const composerAccessoryWidth = COMPOSER_ACCESSORY_WIDTH;
  const safeTop = Math.max(insets.top, 44);
  const baseHeaderHeight = 56 + safeTop;
  const shouldShowMeetupBanner = Boolean(partnerMeetup && showPinnedMeetup);
  const topHostHeight = shouldShowMeetupBanner
    ? (isBannerExpanded ? baseHeaderHeight + 174 : baseHeaderHeight + 62)
    : baseHeaderHeight;

  return (
    <Animated.View
      style={[
        { flex: 1, backgroundColor: palette.background },
        isPopupEntry && {
          opacity: chatEntryProgress,
          transform: [{ translateY: chatEntryTranslateY }, { scale: chatEntryScale }],
        },
      ]}
    >
      <View
        style={{ flex: 1, backgroundColor: palette.background }}
      >
      {!isPreview && (
        <MessageTimeSwipeArea onReveal={revealAllMessageTimes} style={{ top: topHostHeight, bottom: undefined, height: Math.max(0, messageListHeight - topHostHeight) }} />
      )}
      {/* Pinned header over a soft colour fade (no blur slab under the status bar) + meetup banner */}
      {!isPreview && (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: topHostHeight + 18, zIndex: 20 }}>
          <LinearGradient
            pointerEvents="none"
            colors={[
              palette.background,
              withAlpha(palette.background, 0.85),
              'transparent',
            ]}
            locations={[0, 0.65, 1]}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: topHostHeight + 18 }}
          />

          <Host colorScheme={colorScheme} seedColor={palette.accent} style={{ width: '100%', height: topHostHeight }}>
            <VStack spacing={6} modifiers={[padding({ top: safeTop + 4, bottom: 4, horizontal: 12 }), frame({ maxWidth: Infinity })]}>
              {/* Header row: uniform 44x44 circular buttons for back, call menu and settings */}
              <HStack alignment="center" spacing={8} modifiers={[padding({ horizontal: 2 }), frame({ maxWidth: Infinity })]}>
                <SwiftButton
                  onPress={onBack}
                  modifiers={[
                    accessibilityLabel('ย้อนกลับ'),
                    ...headerCircleButtonModifiers,
                  ]}
                >
                  <Image
                    color={palette.text}
                    size={20}
                    systemName="chevron.left"
                    modifiers={[frame({ width: 20, height: 20 })]}
                  />
                </SwiftButton>
                <Button
                  onPress={handleOpenPartnerProfile}
                  modifiers={[buttonStyle('plain'), frame({ maxWidth: Infinity, alignment: 'leading' })]}
                >
                  <HStack alignment="center" spacing={10} modifiers={[frame({ maxWidth: Infinity, alignment: 'leading' })]}>
                    <ResolvedProfileAvatar avatarColor={chat.avatarColor} emoji={chat.avatar} size={42} uri={resolvedPartnerAvatar} />
                    <VStack alignment="leading" spacing={2} modifiers={[frame({ maxWidth: Infinity, alignment: 'leading' })]}>
                      <Text modifiers={[font({ textStyle: 'headline', weight: 'bold', design: 'rounded' }), foregroundStyle(palette.text), lineLimit(1)]}>{chat.name}</Text>
                      <Text modifiers={[font({ textStyle: 'caption', weight: 'medium' }), foregroundStyle(presence.isOnline ? '#27976A' : palette.secondary), lineLimit(1)]}>{presence.label || chat.subtitle || 'เพื่อนใน CampusMate'}</Text>
                    </VStack>
                  </HStack>
                </Button>
                {/* No Spacer: it split the slack with the profile button and squeezed the name. */}
                {activeCall && activeCall.conversationId === chat?.id && (activeCall.status === 'calling' || activeCall.status === 'ringing') && activeCall.callerId !== currentUserId ? (
                  <Button
                    label="เข้าร่วม"
                    onPress={() => acceptCall()}
                    systemImage="phone.fill"
                    modifiers={[buttonStyle('glassProminent'), buttonBorderShape('capsule'), controlSize('small'), tint('#18A878')]}
                  />
                ) : null}
                {canCall ? (
                  <Menu
                    label={
                      <Image
                        color={palette.text}
                        size={20}
                        systemName="video.fill"
                        modifiers={[frame({ width: 20, height: 20 })]}
                      />
                    }
                    modifiers={[
                      menuStyle('button'),
                      menuIndicator('hidden'),
                      accessibilityLabel('โทรหรือวิดีโอคอล'),
                      ...headerCircleButtonModifiers,
                    ]}
                  >
                    <SwiftButton
                      label="วิดีโอคอล"
                      onPress={() => startVideoCall(chat, chat?.id)}
                      systemImage="video.fill"
                    />
                    <SwiftButton
                      label="โทรด้วยเสียง"
                      onPress={() => startVoiceCall(chat, chat?.id)}
                      systemImage="phone.fill"
                    />
                  </Menu>
                ) : null}
                <SwiftButton
                  onPress={() => setIsSettingsOpen(true)}
                  modifiers={[
                    accessibilityLabel('ตั้งค่าแชต'),
                    ...headerCircleButtonModifiers,
                  ]}
                >
                  <Image
                    color={palette.text}
                    size={20}
                    systemName="ellipsis"
                    modifiers={[frame({ width: 20, height: 20 })]}
                  />
                </SwiftButton>
              </HStack>

              {/* Pinned Meetup Banner (Sits directly underneath header) */}
              {shouldShowMeetupBanner && (
                <ChatMeetupBanner
                  encryptionPending={chat.encryptionPending}
                  isAcceptedByMe={isAcceptedByMe}
                  isExpanded={isBannerExpanded}
                  meetup={partnerMeetup}
                  onToggleAccept={handleToggleAcceptMeetup}
                  onToggleExpand={() => setIsBannerExpanded((curr) => !curr)}
                  palette={palette}
                  stats={meetupStats}
                />
              )}
            </VStack>
          </Host>
        </View>
      )}

      <Host colorScheme={colorScheme} seedColor={palette.accent} style={{ flex: 1 }}>
        <VStack spacing={0} modifiers={[frame({ maxWidth: Infinity, maxHeight: Infinity })]}>
          <ScrollView
            modifiers={[
              onGeometryChange(handleMessageListGeometry),
              background(palette.background),
              scrollIndicators('never', 'vertical'),
              scrollDismissesKeyboard('interactively'),
              defaultScrollAnchor('bottom'),
              scrollPosition(scrollTarget, { anchor: 'bottom' }),
            ]}
          >
            <VStack
              spacing={8}
              modifiers={[
                scrollTargetLayout(),
                padding({
                  top: isPreview ? 12 : topHostHeight + 24,
                  bottom: isPreview ? 12 : 24,
                  horizontal: 14,
                }),
                frame({ maxWidth: Infinity }),
              ]}
            >
              {!isPreview && hasMoreOlder ? (
                <Button
                  label={isLoadingOlder ? 'กำลังโหลดข้อความ...' : 'โหลดข้อความก่อนหน้า'}
                  onPress={loadOlderMessages}
                  systemImage={isLoadingOlder ? 'arrow.triangle.2.circlepath' : 'arrow.up.circle'}
                  modifiers={[
                    buttonStyle('plain'),
                    font({ textStyle: 'caption', weight: 'medium' }),
                    foregroundStyle(palette.accent),
                    disabled(isLoadingOlder),
                  ]}
                />
              ) : null}
              {!isPreview && (
                <HStack
                  spacing={8}
                  modifiers={[
                    padding({ horizontal: 12, vertical: 6 }),
                    background(
                      chat.encryptionPending ? 'rgba(255,149,0,0.12)' : 'rgba(156, 163, 175, 0.12)',
                      shapes.roundedRectangle({ cornerRadius: 14, roundedCornerStyle: 'continuous' })
                    ),
                  ]}
                >
                  <Image color={chat.encryptionPending ? '#A15C00' : '#9CA3AF'} size={13} systemName="lock.shield.fill" />
                  <Text
                    modifiers={[
                      font({ size: 12, weight: 'medium' }),
                      foregroundStyle(chat.encryptionPending ? '#A15C00' : '#9CA3AF'),
                      lineLimit(2),
                    ]}
                  >
                    {chat.encryptionPending
                      ? 'กำลังเตรียมความปลอดภัยให้แชตนี้ ส่งข้อความได้เลย'
                      : 'แชตนี้เข้ารหัสแบบต้นทางถึงปลายทาง'}
                  </Text>
                </HStack>
              )}
              {renderedMessageRows ? (
                renderedMessageRows
              ) : scopedDirectMessages === null ? (
                <VStack
                  spacing={12}
                  modifiers={[
                    padding({ vertical: 40, horizontal: 24 }),
                    frame({ maxWidth: Infinity }),
                  ]}
                >
                  <ProgressView modifiers={[tint(palette.accent)]} />
                  <Text
                    modifiers={[
                      font({ size: 14, weight: 'regular' }),
                      foregroundStyle(palette.secondary),
                      multilineTextAlignment('center'),
                    ]}
                  >
                    กำลังโหลดข้อความ…
                  </Text>
                </VStack>
              ) : (
                <VStack
                  spacing={12}
                  modifiers={[
                    padding({ vertical: 40, horizontal: 24 }),
                    frame({ maxWidth: Infinity }),
                  ]}
                >
                  <Image color={palette.secondary} size={44} systemName="hand.wave.fill" />
                  <Text
                    modifiers={[
                      font({ size: 18, weight: 'bold' }),
                      foregroundStyle(palette.text),
                      multilineTextAlignment('center'),
                    ]}
                  >
                    เริ่มทักทายได้เลย
                  </Text>
                  <Text
                    modifiers={[
                      font({ size: 14, weight: 'regular' }),
                      foregroundStyle(palette.secondary),
                      multilineTextAlignment('center'),
                    ]}
                  >
                    ส่งข้อความแรกเพื่อเริ่มทำความรู้จักกัน
                  </Text>
                </VStack>
              )}
              {renderedMessageRows ? (
                <VStack
                  key="chat-bottom-spacer"
                  modifiers={[
                    id('chat-bottom-spacer'),
                    frame({ height: 12 }),
                  ]}
                />
              ) : null}
            </VStack>
          </ScrollView>

          {!isPreview && replyingTo ? (
            <HStack spacing={10} modifiers={[padding({ top: 8, horizontal: 18 }), frame({ maxWidth: Infinity }), background(palette.background)]}>
              <VStack alignment="leading" spacing={2} modifiers={[padding({ leading: 9 }), frame({ maxWidth: Infinity, alignment: 'leading' })]}>
                <Text modifiers={[font({ textStyle: 'caption', weight: 'bold' }), foregroundStyle(palette.accent)]}>ตอบกลับข้อความ</Text>
                <ReplyPreview reply={replyingTo} conversationId={chat?.id} currentUserId={currentUserId} color={palette.secondary} />
              </VStack>
              <Button label="ยกเลิกการตอบกลับ" onPress={() => setReplyingTo(null)} systemImage="xmark" modifiers={[buttonStyle('glass'), buttonBorderShape('circle'), controlSize('small'), labelStyle('iconOnly')]} />
            </HStack>
          ) : null}

          {!isPreview && editingMessage ? (
            <HStack spacing={10} modifiers={[padding({ top: 8, horizontal: 18 }), frame({ maxWidth: Infinity }), background(palette.background)]}>
              <VStack alignment="leading" spacing={2} modifiers={[padding({ leading: 9 }), frame({ maxWidth: Infinity, alignment: 'leading' })]}>
                <HStack spacing={5} alignment="center">
                  <Image systemName="pencil" modifiers={[font({ size: 12 }), foregroundStyle(palette.accent)]} />
                  <Text modifiers={[font({ textStyle: 'caption', weight: 'bold' }), foregroundStyle(palette.accent)]}>แก้ไขข้อความ</Text>
                </HStack>
                <Text numberOfLines={1} modifiers={[font({ textStyle: 'caption2' }), foregroundStyle(palette.secondary)]}>{editingMessage.text}</Text>
              </VStack>
              <Button label="ยกเลิกการแก้ไข" onPress={handleCancelEdit} systemImage="xmark" modifiers={[buttonStyle('glass'), buttonBorderShape('circle'), controlSize('small'), labelStyle('iconOnly')]} />
            </HStack>
          ) : null}

          {!isPreview && (!isMatchActive ? (
            <HStack spacing={8} modifiers={[padding({ vertical: 14, horizontal: 16 }), frame({ maxWidth: Infinity }), background(palette.background)]}>
              <Text modifiers={[font({ textStyle: 'subheadline', weight: 'medium' }), foregroundStyle(palette.secondary), frame({ maxWidth: Infinity, alignment: 'center' })]}>
                การจับคู่สิ้นสุดลงแล้ว คุณไม่สามารถส่งข้อความได้อีกต่อไป
              </Text>
            </HStack>
          ) : (isRecordingAudio || recordedAudio) ? (
            <HStack spacing={8} alignment="center" modifiers={[padding({ top: 8, bottom: isMediaPickerOpen ? 6 : 16, horizontal: 12 }), frame({ maxWidth: Infinity }), background(palette.background)]}>
              <Button
                label="ยกเลิกการบันทึกเสียง"
                onPress={handleCancelRecording}
                systemImage="xmark"
                modifiers={[
                  buttonStyle('plain'),
                  labelStyle('iconOnly'),
                  foregroundStyle('#FFFFFF'),
                  frame({ width: 40, height: 40 }),
                  background('#3B5AFE', shapes.circle()),
                ]}
              />

              <HStack
                spacing={6}
                alignment="center"
                modifiers={[
                  padding({ horizontal: 8 }),
                  frame({ maxWidth: Infinity, height: 44 }),
                  background('#3B5AFE', shapes.capsule()),
                ]}
              >
                <Button
                  label={isRecordingAudio ? 'หยุดบันทึกเสียงเพื่อฟังตัวอย่าง' : isStopping ? 'กำลังประมวลผล…' : isPreviewPlaying ? 'หยุดเล่น' : 'ฟังตัวอย่างเสียง'}
                  onPress={isRecordingAudio ? handleStopToPreview : handleTogglePreviewPlay}
                  systemImage={isRecordingAudio ? 'square.fill' : isStopping ? 'ellipsis' : isPreviewPlaying ? 'pause.fill' : 'play.fill'}
                  modifiers={[
                    buttonStyle('plain'),
                    labelStyle('iconOnly'),
                    foregroundStyle(isDark ? '#FFFFFF' : '#3B5AFE'),
                    frame({ width: 32, height: 32 }),
                    background(isDark ? 'rgba(255, 255, 255, 0.22)' : '#FFFFFF', shapes.circle()),
                    disabled(isStopping),
                  ]}
                />

                <HStack spacing={3} alignment="center" modifiers={[frame({ maxWidth: Infinity, height: 28, alignment: 'center' })]}>
                  {waveformBars.map((barHeight, idx) => {
                    const barProgress = (idx + 1) / TOTAL_WAVE_BARS;
                    const isFilled = isRecordingAudio || (isPreviewPlaying && previewProgress >= barProgress) || (!isPreviewPlaying && previewProgress >= barProgress && previewProgress > 0);
                    return (
                      <VStack
                        key={idx}
                        modifiers={[
                          frame({ width: 3, height: barHeight }),
                          background(
                            isFilled ? '#FFFFFF' : 'rgba(255, 255, 255, 0.45)',
                            shapes.roundedRectangle({ cornerRadius: 1.5 })
                          ),
                        ]}
                      />
                    );
                  })}
                </HStack>

                <Text
                  modifiers={[
                    padding({ horizontal: 9, vertical: 4 }),
                    background(isDark ? 'rgba(255, 255, 255, 0.22)' : '#FFFFFF', shapes.capsule()),
                    font({ size: 12, weight: 'bold' }),
                    foregroundStyle(isDark ? '#FFFFFF' : '#3B5AFE'),
                  ]}
                >
                  {formatAudioDuration(isRecordingAudio ? recordingSeconds : (recordedAudio?.duration || recordingSeconds))}
                </Text>
              </HStack>

              <Button
                label="ส่งข้อความเสียง"
                onPress={handleSendRecording}
                systemImage="paperplane.fill"
                modifiers={[
                  buttonStyle('plain'),
                  labelStyle('iconOnly'),
                  foregroundStyle('#FFFFFF'),
                  frame({ width: 40, height: 40 }),
                  background('#3B5AFE', shapes.circle()),
                  disabled(isStopping),
                ]}
              />
            </HStack>
          ) : (
            <VStack spacing={4} modifiers={[frame({ maxWidth: Infinity }), background(palette.background)]}>
              {showQuickEmoji ? (
                <ScrollView
                  axes="horizontal"
                  showsIndicators={false}
                  modifiers={[
                    frame({ height: 44, maxWidth: Infinity }),
                    background(palette.background),
                    padding({ horizontal: 8 }),
                  ]}
                >
                  <HStack spacing={10} alignment="center" modifiers={[padding({ horizontal: 6, vertical: 4 })]}>
                    {emojiPanelEmojis.map((emoji) => (
                      <Button
                        key={emoji}
                        label={emoji}
                        onPress={() => handleInsertEmoji(emoji)}
                        modifiers={[buttonStyle('plain'), font({ size: 22 })]}
                      />
                    ))}
                  </HStack>
                </ScrollView>
              ) : null}

              <HStack spacing={10} modifiers={[padding({ top: 4, bottom: isMediaPickerOpen ? 6 : 8, horizontal: 16 }), frame({ maxWidth: Infinity }), background(palette.background)]}>
                {/* iOS 26: the input bar floats over the conversation as Liquid Glass (as in Messages); older iOS keeps the filled pill. */}
                <HStack spacing={6} alignment="center" modifiers={[padding({ horizontal: 8, vertical: 5 }), frame({ maxWidth: Infinity, minHeight: 44, maxHeight: 110 }), fixedSize({ horizontal: false, vertical: true }), LIQUID_GLASS_SUPPORTED
                  ? glassEffect({ glass: { variant: 'regular', interactive: false }, shape: 'roundedRectangle', cornerRadius: 22 })
                  : background(palette.surface, shapes.roundedRectangle({ cornerRadius: 22, roundedCornerStyle: 'continuous' }))]}>
                  <ChatAttachmentMenu
                    color={palette.text}
                    colorScheme={colorScheme}
                    onPhotos={() => handleOpenAttachment('photos')}
                    onCamera={() => handleOpenAttachment('camera')}
                    onGif={() => handleOpenAttachment('gif')}
                    onMusic={canUseSpotify ? () => handleOpenAttachment('music') : undefined}
                  />
                  <TextField
                    axis="vertical"
                    modifiers={textFieldModifiers}
                    maxLength={1000}
                    onFocusChange={handleTextFieldFocusChange}
                    onTextChange={handleTextFieldChange}
                    placeholder="พิมพ์ข้อความ..."
                    ref={textFieldRef}
                    text={messageState}
                  />
                  {/* Compact accessory slot for mic and camera */}
                  <ZStack alignment="trailing" modifiers={[frame({ width: hasText ? 34 : composerAccessoryWidth, height: 34 }), layoutPriority(1)]}>
                    <HStack
                      spacing={COMPOSER_ICON_GAP}
                      alignment="center"
                      modifiers={[
                        opacity(hasText ? 0 : 1),
                        disabled(Boolean(hasText)),
                        frame({ width: hasText ? 0 : composerAccessoryWidth, height: 34 }),
                      ]}
                    >
                      <Button
                        label="ส่งข้อความเสียง"
                        onPress={handleStartRecording}
                        systemImage="mic"
                        modifiers={[buttonStyle('plain'), labelStyle('iconOnly'), frame({ width: COMPOSER_ICON_SIZE, height: COMPOSER_ICON_SIZE }), foregroundStyle(palette.text)]}
                      />
                      <Button
                        label="เปิดกล้อง"
                        onPress={handleOpenCamera}
                        systemImage="camera.fill"
                        modifiers={[buttonStyle('plain'), labelStyle('iconOnly'), frame({ width: COMPOSER_ICON_SIZE, height: COMPOSER_ICON_SIZE }), foregroundStyle(palette.text)]}
                      />
                    </HStack>
                    <SwiftButton
                      label={editingMessage ? "บันทึกการแก้ไข" : "ส่งข้อความ"}
                      onPress={handleSend}
                      systemImage={editingMessage ? "checkmark.circle.fill" : "paperplane.fill"}
                      modifiers={[
                        opacity(hasText ? 1 : 0),
                        disabled(!hasText),
                        buttonStyle('glassProminent'),
                        buttonBorderShape('circle'),
                        controlSize('small'),
                        labelStyle('iconOnly'),
                        frame({ width: 34, height: 34 }),
                        layoutPriority(1),
                        tint(editingMessage ? '#10B981' : '#2563EB'),
                      ]}
                    />
                  </ZStack>
                </HStack>
              </HStack>
            </VStack>
          ))}
        </VStack>
      </Host>
      </View>

      {cameraOpen && <ChatCameraModal recipientName={chat?.name} recipientAvatar={resolvedPartnerAvatar}
        onClose={() => { setCameraOpen(false); restoreTextFieldFocus(); }} onCapture={(asset) => { setCameraOpen(false); openMediaComposerDraft(asset); }} />}
      {mediaComposerDraft && <ChatMediaComposer asset={mediaComposerDraft} recipientName={chat?.name} recipientAvatar={resolvedPartnerAvatar}
        onClose={() => { setMediaComposerDraft(null); restoreTextFieldFocus(); }}
        onSend={(asset, mode) => {
          if (typeof wasFocusedBeforeAttachmentRef !== 'undefined') {
            wasFocusedBeforeAttachmentRef.current = false;
          }
          asset.type === 'video'
            ? handleSendVideo(asset, mode, asset.caption)
            : handleSendImage(asset.uris || asset.uri, asset.caption, mode);
        }} />}
      {videoDraft && <ChatVideoComposer asset={videoDraft} onSend={handleSendVideo} onClose={() => { setVideoDraft(null); restoreTextFieldFocus(); }} />}
      {isMediaPickerOpen ? (
        <View style={{ height: MEDIA_PICKER_COLLAPSED_HEIGHT + (insets.bottom || 0) }} />
      ) : null}
      {isMediaPickerOpen && (
        <ChatMediaPickerSheet
            overlay
            onSelectVideo={handlePickVideo}
          colors={{
            card: palette.surface,
            line: palette.line || 'rgba(255, 255, 255, 0.08)',
            ink: palette.text,
            inkSoft: palette.secondary || '#64748B',
            primary: '#3B5AFE',
            bg: palette.background,
          }}
          isOpen={isMediaPickerOpen}
          onClose={() => {
            setIsMediaPickerOpen(false);
            restoreTextFieldFocus();
          }}
          onOpenEditor={(uri, uris) => {
            openMediaComposerDraft({ uri, uris: uris?.length ? uris : [uri], type: 'image', edit: true });
            setEditingMediaUris(uris?.length ? uris : [uri]);
            setIsMediaPickerOpen(false);
          }}
          onSelectPhoto={(photoUri) => {
            if (photoUri) {
              setIsMediaPickerOpen(false);
              openMediaComposerDraft({ uri: Array.isArray(photoUri) ? photoUri[0] : photoUri, uris: Array.isArray(photoUri) ? photoUri : [photoUri], type: 'image' });
            }
          }}
          onSelectMedia={(selected) => {
            const list = Array.isArray(selected) ? selected : [selected];
            const first = list[0];
            if (!first?.uri) return;
            setIsMediaPickerOpen(false);
            openMediaComposerDraft({
              ...first,
              type: first.type || (first.mediaType === 'video' ? 'video' : 'image'),
              uri: first.uri,
              uris: list.map((entry) => entry.uri).filter(Boolean),
            });
          }}
          onSelectCamera={() => { setIsMediaPickerOpen(false); setCameraOpen(true); }}
          onSelectLibrary={async () => {
            try {
              const res = await pickChatImages();
              if (res?.length > 0) {
                const uris = res.map((r) => r.uri);
                openMediaComposerDraft({ uri: uris[0], uris, type: 'image' });
                setIsMediaPickerOpen(false);
              }
            } catch (err) {
              showAlert('ไม่สามารถเปิดคลังภาพได้', err.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
            }
          }}
        />
      )}
      {isGiphyPickerOpen ? (
        <ChatGiphyPickerSheet
          colors={{
            card: palette.surface,
            canvas: palette.background,
            line: palette.line || 'rgba(255, 255, 255, 0.08)',
            ink: palette.text,
            inkMuted: palette.secondary || '#64748B',
            inkSoft: palette.tertiary || '#8895A7',
            primary: palette.accent || '#3B5AFE',
            primarySoft: palette.accentSoft || 'rgba(59, 90, 254, 0.12)',
            onPrimary: '#FFFFFF',
          }}
          isDark={isDark}
          isOpen={isGiphyPickerOpen}
          onClose={() => {
            setIsGiphyPickerOpen(false);
            restoreTextFieldFocus();
          }}
          onSelectGif={handleSendGif}
          onSelectEmoji={(emoji) => {
            const next = `${messageState.get?.() || ''}${emoji}`;
            messageState.set?.(next);
            setHasText(Boolean(next.trim()));
            void runTextFieldCommand('setText', next);
          }}
        />
      ) : null}
      {isSpotifyPickerOpen ? (
        <SpotifyTrackSearchSheet
          onClose={() => {
            setIsSpotifyPickerOpen(false);
            restoreTextFieldFocus();
          }}
          onSelect={handleSendTrack}
          title="ส่งเพลง Spotify"
          visible
        />
      ) : null}

      <ChatSettingsSheet
        chat={chat}
        colorScheme={colorScheme}
        isMuted={isMuted}
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onNavigateMeetup={() => {
          setIsSettingsOpen(false);
          router.push('/meetup');
        }}
        onNavigateProfile={() => {
          setIsSettingsOpen(false);
          if (otherUserId) {
            router.push({
              pathname: '/discover-profile',
              params: { profileId: otherUserId, id: otherUserId, viewOnly: 'true' },
            });
          }
        }}
        onRemoveConversation={handleRemoveConversation}
        onBlockUser={handleBlockUserAction}
        onReportUser={handleOpenReportUser}
        onToggleMute={handleToggleMute}
        onTogglePinnedMeetup={handleTogglePinnedMeetup}
        palette={palette}
        partnerMeetup={partnerMeetup}
        showPinnedMeetup={showPinnedMeetup}
      />

      {nativeReactionMessage ? <Modal transparent visible animationType="fade" onRequestClose={() => setNativeReactionMessage(null)}>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.32)' }}>
      <EmojiReactionPickerSheet
        accent={palette.accent}
        isDark={isDark}
        isOpen
        quickReactions={configuredQuickReactions}
        selectedReaction={nativeReactionMessage.reactions?.[currentUserId]}
        onClose={() => setNativeReactionMessage(null)}
        onSelect={emoji => {
          const target = nativeReactionMessage;
          setNativeReactionMessage(null);
          void recordReactionUsage(emoji);
          void handleReact(target, emoji);
        }}
      />
      </GestureHandlerRootView>
      </Modal> : null}
      <InstagramMessageOverlay
        conversations={conversations}
        currentConversationId={chat.id}
        currentUserId={currentUserId}
        isOpen={Boolean(actionMessage)}
        item={actionMessage}
        onClose={() => setActionMessage(null)}
        onDelete={handleDeleteForMe}
        onEdit={handleEdit}
        onForward={handleForward}
        onReact={handleReact}
        onReply={handleReply}
        onReport={handleOpenReportMessage}
        onUnsend={handleUnsend}
        palette={palette}
      />
      <ReportModal
        colors={palette}
        isMessageReport={reportTarget.isMessageReport}
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        onSubmit={handleSubmitReport}
        targetName={chat?.name || 'ผู้ใช้นี้'}
      />
      <ReactionDetailsModal
        currentUserId={currentUserId}
        item={reactionDetailsMessage}
        onClose={() => setReactionDetailsMessage(null)}
        onOpenProfile={handleOpenReactionProfile}
        profiles={reactionProfiles}
        visible={Boolean(reactionDetailsMessage)}
      />

      {/* Fullscreen Interactive Image Preview Modal */}
      <ChatImageViewerModal
        conversationId={chat?.id}
        currentUserId={currentUserId}
        images={previewImages.length > 0 ? previewImages : (previewImageUrl ? [previewImageUrl] : [])}
        initialIndex={previewIndex}
        onClose={() => {
          setPreviewImageUrl(null);
          setPreviewImages([]);
        }}
        onSendMessage={async (text) => {
          if (chat?.id && text) {
            await sendMessage(chat.id, text);
          }
        }}
        partnerName={chat?.name}
        visible={Boolean(previewImageUrl)}
      />

      {/* Fullscreen Photo Editor Modal Before Sending */}
      <ChatImageEditorModal
        colors={{
          card: palette.surface,
          line: palette.line || 'rgba(255, 255, 255, 0.08)',
          ink: palette.text,
          inkSoft: palette.secondary || '#64748B',
          primary: '#3B5AFE',
          bg: palette.background,
        }}
        imageUri={editingMedia}
        imageUris={editingMediaUris}
        onClose={() => {
          setEditingMedia(null);
          setEditingMediaUris([]);
        }}
        onSend={(finalUris, caption) => {
          setEditingMedia(null);
          setEditingMediaUris([]);
          void handleSendImage(finalUris, caption);
        }}
        visible={Boolean(editingMedia)}
      />
    </Animated.View>
  );
}


const IosVoiceBubble = React.memo(function IosVoiceBubble({
  audioDuration = 0,
  audioUrl,
  conversationId,
  handleLongPress,
  messageShape,
  mine,
  palette,
}) {
  const { uri: decryptedAudioUri } = useDecryptedMedia(audioUrl, {
    conversationId,
    mediaType: 'audio',
  });
  const effectiveAudioUrl = decryptedAudioUri || (audioUrl && !audioUrl.includes('.enc') ? audioUrl : null);
  const sourceRef = useRef(null);
  if (effectiveAudioUrl && sourceRef.current?.uri !== effectiveAudioUrl) {
    sourceRef.current = { uri: effectiveAudioUrl };
  } else if (!effectiveAudioUrl) {
    sourceRef.current = null;
  }
  const player = useAudioPlayer(sourceRef.current);
  const status = useAudioPlayerStatus(player);

  const isPlaying = Boolean(status?.playing);
  const currentTime = status?.currentTime || 0;
  const totalDuration = status?.duration || audioDuration || 0;
  const progress = totalDuration > 0 ? Math.min(Math.max(currentTime / totalDuration, 0), 1) : 0;

  const handleTogglePlay = useCallback(async () => {
    if (!player) return;
    try {
      await ensureAudioPlaybackMode();
      if (isPlaying) {
        player.pause();
      } else {
        if (progress >= 0.98) {
          player.seekTo(0);
        }
        player.play();
      }
    } catch (err) {
      console.warn('[IosVoiceBubble] playback error:', err);
    }
  }, [isPlaying, player, progress]);

  const displayedTime = isPlaying && currentTime > 0
    ? formatAudioDuration(currentTime)
    : formatAudioDuration(totalDuration);

  const activeColor = mine ? palette.white : palette.accent;
  const inactiveColor = mine ? 'rgba(255,255,255,0.4)' : (palette.line || 'rgba(0,0,0,0.12)');
  const textColor = mine ? palette.white : palette.text;
  const playCircleBg = mine ? 'rgba(255,255,255,0.22)' : (palette.accentSoft || 'rgba(59,90,254,0.12)');

  return (
    <HStack
      alignment="center"
      spacing={10}
      modifiers={[
        padding({ horizontal: 12, vertical: 8 }),
        background(mine ? palette.accent : palette.incoming, messageShape),
        onTapGesture(handleTogglePlay),
        ...(handleLongPress ? [onLongPressGesture(handleLongPress, LONG_PRESS_DURATION_SECONDS)] : []),
      ]}
    >
      <VStack
        alignment="center"
        modifiers={[
          frame({ width: 36, height: 36 }),
          background(playCircleBg, shapes.circle()),
        ]}
      >
        <Image
          color={activeColor}
          size={16}
          systemName={isPlaying ? 'pause.fill' : 'play.fill'}
        />
      </VStack>

      <VStack alignment="leading" spacing={4} modifiers={[frame({ minWidth: 130 })]}>
        <HStack alignment="center" spacing={2.5}>
          {[8, 14, 22, 16, 26, 12, 18, 28, 20, 14, 24, 18, 10, 16, 22, 12].map((h, i) => {
            const barProgress = (i + 1) / 16;
            const isFilled = progress >= barProgress;
            return (
              <VStack
                key={i}
                modifiers={[
                  frame({ width: 3, height: h }),
                  background(
                    isFilled ? activeColor : inactiveColor,
                    shapes.roundedRectangle({ cornerRadius: 1.5 })
                  ),
                ]}
              />
            );
          })}
        </HStack>

        <HStack alignment="center" spacing={4}>
          <Text
            modifiers={[
              font({ textStyle: 'caption2', weight: 'medium' }),
              foregroundStyle(textColor),
            ]}
          >
            {displayedTime}
          </Text>
          <Spacer />
          <Image
            color={mine ? 'rgba(255,255,255,0.7)' : (palette.secondary || '#64748B')}
            size={11}
            systemName="mic"
          />
        </HStack>
      </VStack>
    </HStack>
  );
});

const IosImageBubble = React.memo(function IosImageBubble({
  conversationId,
  currentUserId,
  handleLongPress,
  isUploading = false,
  mediaUrl,
  onPreviewImage,
}) {
  const { width: mediaWindowWidth } = useWindowDimensions();
  const { uri, loading } = useDecryptedMedia(mediaUrl, {
    conversationId,
    currentUserId,
    mediaType: 'image',
  });
  const isDirectImage = Boolean(
    mediaUrl && (
      mediaUrl.startsWith('file://') ||
      mediaUrl.startsWith('content://') ||
      mediaUrl.startsWith('data:') ||
      mediaUrl.startsWith('ph://') ||
      mediaUrl.startsWith('assets-library://') ||
      !mediaUrl.includes('.enc')
    )
  );
  const displayUri = uri || (isDirectImage ? mediaUrl : null);

  const [bubbleSize, setBubbleSize] = useState(() => {
    const cachedRatio = getCachedAspectRatio(displayUri || mediaUrl);
    return getChatImageBubbleSize(cachedRatio || 1);
  });

  useEffect(() => {
    const target = displayUri || mediaUrl;
    if (!target) return;
    const cachedRatio = getCachedAspectRatio(target);
    if (cachedRatio) {
      setBubbleSize(getChatImageBubbleSize(cachedRatio));
      return;
    }
    measureImageAspectRatio(target, (ratio) => {
      setBubbleSize(getChatImageBubbleSize(ratio));
    });
  }, [displayUri, mediaUrl]);

  const renderSize = chatImageSize(mediaWindowWidth, bubbleSize.width / bubbleSize.height);
  const imageGeoRef = useRef(null);
  const onImageLongPress = useCallback(() => {
    handleLongPress?.(null, {
      imageSize: renderSize,
      mediaUrl: displayUri || mediaUrl,
      layout: imageGeoRef.current,
    });
  }, [handleLongPress, renderSize, displayUri, mediaUrl]);

  if (loading && !displayUri) {
    return (
      <VStack
        alignment="center"
        spacing={8}
        modifiers={[
          frame({ width: renderSize.width, height: renderSize.height }),
          background('rgba(255, 255, 255, 0.05)', imageBubbleShape),
          clipShape('roundedRectangle', 18),
          cornerRadius(18),
        ]}
      >
        <ProgressView modifiers={[tint('#3B5AFE')]} />
      </VStack>
    );
  }

  if (!displayUri && !loading && !isUploading) {
    return (
      <VStack
        alignment="center"
        spacing={6}
        modifiers={[
          padding({ horizontal: 16, vertical: 20 }),
          frame({ width: renderSize.width, height: 140 }),
          background('rgba(255, 255, 255, 0.05)', imageBubbleShape),
          clipShape('roundedRectangle', 18),
          cornerRadius(18),
        ]}
      >
        <Image color="#98A2B3" size={24} systemName="photo.badge.exclamationmark" />
        <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle('#98A2B3'), multilineTextAlignment('center')]}>
          รูปภาพหมดอายุหรือไม่สามารถเข้าถึงได้
        </Text>
      </VStack>
    );
  }

  return (
    <ZStack
      alignment="center"
      modifiers={[
        frame({ width: renderSize.width, height: renderSize.height }),
        clipShape('roundedRectangle', 18),
        cornerRadius(18),
        shadow({ radius: 3, x: 0, y: 1, color: 'rgba(0, 0, 0, 0.12)' }),
        onGeometryChange((geo) => {
          imageGeoRef.current = geo;
        }),
        onTapGesture(() => {
          if (!isUploading) {
            onPreviewImage?.(displayUri || mediaUrl);
          }
        }),
        ...(handleLongPress ? [onLongPressGesture(onImageLongPress, LONG_PRESS_DURATION_SECONDS)] : []),
      ]}
    >
      {displayUri ? (
        <Image
          uiImage={displayUri}
          modifiers={[
            resizable(),
            aspectRatio({ contentMode: 'fill' }),
            frame({ width: renderSize.width, height: renderSize.height }),
            clipShape('roundedRectangle', 18),
            cornerRadius(18),
          ]}
        />
      ) : null}

      {isUploading ? (
        <VStack
          alignment="center"
          spacing={6}
          modifiers={[
            frame({ width: renderSize.width, height: renderSize.height }),
            background('rgba(0, 0, 0, 0.55)', imageBubbleShape),
            clipShape('roundedRectangle', 18),
            cornerRadius(18),
          ]}
        >
          <ProgressView modifiers={[tint('#FFFFFF')]} />
          <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#FFFFFF')]}>
            กำลังส่งรูปภาพ...
          </Text>
        </VStack>
      ) : null}
    </ZStack>
  );
});

const IosCardLayer = React.memo(function IosCardLayer({
  conversationId,
  currentUserId,
  height = 180,
  mediaUrl,
  overlayColor,
  width = 230,
}) {
  const { uri, loading } = useDecryptedMedia(mediaUrl, {
    conversationId,
    currentUserId,
    mediaType: 'image',
  });
  const isLocal = Boolean(
    mediaUrl && (
      mediaUrl.startsWith('file://') ||
      mediaUrl.startsWith('content://') ||
      mediaUrl.startsWith('data:') ||
      mediaUrl.startsWith('ph://') ||
      mediaUrl.startsWith('assets-library://')
    )
  );
  const displayUri = uri || (isLocal ? mediaUrl : null);

  return (
    <ZStack
      alignment="center"
      modifiers={[
        frame({ width, height }),
        clipShape('roundedRectangle', 18),
        cornerRadius(18),
      ]}
    >
      {displayUri ? (
        <Image
          uiImage={displayUri}
          modifiers={[
            resizable(),
            aspectRatio({ contentMode: 'fill' }),
            frame({ width, height }),
            clipShape('roundedRectangle', 18),
            cornerRadius(18),
          ]}
        />
      ) : (
        <VStack
          alignment="center"
          spacing={4}
          modifiers={[
            frame({ width, height }),
            background('rgba(255, 255, 255, 0.08)', shapes.roundedRectangle({ cornerRadius: 18 })),
            clipShape('roundedRectangle', 18),
            cornerRadius(18),
          ]}
        >
          {loading ? (
            <ProgressView modifiers={[tint('#3B5AFE')]} />
          ) : (
            <Image color="#98A2B3" size={24} systemName="photo" />
          )}
        </VStack>
      )}
      {overlayColor ? (
        <VStack
          modifiers={[
            frame({ width, height }),
            background(overlayColor, shapes.roundedRectangle({ cornerRadius: 18 })),
            clipShape('roundedRectangle', 18),
            cornerRadius(18),
          ]}
        />
      ) : null}
    </ZStack>
  );
});

const IosStackedImageCards = React.memo(function IosStackedImageCards({
  conversationId,
  currentUserId,
  handleLongPress,
  isUploading = false,
  mediaUrls = [],
  mine = false,
  onPreviewImage,
}) {
  const { width: stackWindowWidth } = useWindowDimensions();
  const [activeIndex, setActiveIndex] = useState(0);
  const [showFlipHint, setShowFlipHint] = useState(false);
  const total = Array.isArray(mediaUrls) ? mediaUrls.length : 0;

  useEffect(() => {
    let active = true;
    hasSeenStackFlipHint().then((seen) => {
      if (active && !seen) {
        setShowFlipHint(true);
        setStackFlipHintSeen();
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const [bubbleSize, setBubbleSize] = useState(() => {
    const cachedRatio = getCachedAspectRatio(mediaUrls?.[0]);
    return getChatImageBubbleSize(cachedRatio || 1);
  });

  useEffect(() => {
    const target = mediaUrls?.[activeIndex] || mediaUrls?.[0];
    if (!target) return;
    const cachedRatio = getCachedAspectRatio(target);
    if (cachedRatio) {
      setBubbleSize(getChatImageBubbleSize(cachedRatio));
      return;
    }
    measureImageAspectRatio(target, (ratio) => {
      setBubbleSize(getChatImageBubbleSize(ratio));
    });
  }, [mediaUrls, activeIndex]);

  if (total <= 1) {
    return (
      <IosImageBubble
        conversationId={conversationId}
        currentUserId={currentUserId}
        handleLongPress={handleLongPress}
        isUploading={isUploading}
        mediaUrl={mediaUrls?.[0]}
        onPreviewImage={(url) => onPreviewImage?.(url, mediaUrls)}
      />
    );
  }

  const nextIndex1 = (activeIndex + 1) % total;
  const nextIndex2 = (activeIndex + 2) % total;

  const { width: cardWidth, height: cardHeight } = chatImageSize(stackWindowWidth, bubbleSize.width / bubbleSize.height);
  const deckWidth = cardWidth + 12;
  const deckHeight = cardHeight + 12;
  const bottomBarWidth = Math.max(140, cardWidth - 16);
  const stackGeoRef = useRef(null);

  const onStackLongPress = useCallback(() => {
    handleLongPress?.(null, {
      imageSize: { width: deckWidth, height: deckHeight },
      mediaUrls,
      layout: stackGeoRef.current,
    });
  }, [handleLongPress, deckWidth, deckHeight, mediaUrls]);

  return (
    <ZStack
      alignment="center"
      modifiers={[
        frame({ width: deckWidth, height: deckHeight }),
        padding({ horizontal: 6, vertical: 6 }),
        onGeometryChange((geo) => {
          stackGeoRef.current = geo;
        }),
      ]}
    >
      {/* Layer 3: Deepest card (shown if 3 or more photos) */}
      {total >= 3 ? (
        <VStack
          modifiers={[
            rotationEffect(mine ? -5.5 : 5.5),
            offset({ x: mine ? -8 : 8, y: 3 }),
            scaleEffect(0.92),
            opacity(0.75),
            shadow({ radius: 3, x: 0, y: 2, color: 'rgba(0, 0, 0, 0.25)' }),
          ]}
        >
          <IosCardLayer
            conversationId={conversationId}
            currentUserId={currentUserId}
            height={cardHeight}
            mediaUrl={mediaUrls[nextIndex2]}
            overlayColor="rgba(0, 0, 0, 0.28)"
            width={cardWidth}
          />
        </VStack>
      ) : null}

      {/* Layer 2: Middle card (shown if 2 or more photos) */}
      {total >= 2 ? (
        <VStack
          modifiers={[
            rotationEffect(mine ? 3.5 : -3.5),
            offset({ x: mine ? 6 : -6, y: 1.5 }),
            scaleEffect(0.96),
            opacity(0.88),
            shadow({ radius: 4, x: 0, y: 2, color: 'rgba(0, 0, 0, 0.22)' }),
          ]}
        >
          <IosCardLayer
            conversationId={conversationId}
            currentUserId={currentUserId}
            height={cardHeight}
            mediaUrl={mediaUrls[nextIndex1]}
            overlayColor="rgba(0, 0, 0, 0.14)"
            width={cardWidth}
          />
        </VStack>
      ) : null}

      {/* Layer 1: Front Active Card */}
      <ZStack
        alignment="center"
        modifiers={[
          frame({ width: cardWidth, height: cardHeight }),
          clipShape('roundedRectangle', 18),
          cornerRadius(18),
          shadow({ radius: 6, x: 0, y: 3, color: 'rgba(0, 0, 0, 0.30)' }),
          onTapGesture(() => {
            if (!isUploading) {
              if (showFlipHint) {
                setShowFlipHint(false);
                setStackFlipHintSeen();
              }
              setActiveIndex((prev) => (prev + 1) % total);
            }
          }),
          ...(handleLongPress ? [onLongPressGesture(onStackLongPress, LONG_PRESS_DURATION_SECONDS)] : []),
        ]}
      >
        <IosCardLayer
          conversationId={conversationId}
          currentUserId={currentUserId}
          height={cardHeight}
          mediaUrl={mediaUrls[activeIndex]}
          width={cardWidth}
        />

        {/* Top-right glass pill counter badge */}
        <VStack
          alignment="trailing"
          modifiers={[
            frame({ width: cardWidth, height: cardHeight, alignment: 'topTrailing' }),
            padding({ top: 8, trailing: 8 }),
          ]}
        >
          <HStack
            alignment="center"
            spacing={4}
            modifiers={[
              padding({ horizontal: 8, vertical: 4 }),
              background('rgba(0, 0, 0, 0.62)', shapes.capsule()),
              shadow({ radius: 3, x: 0, y: 1, color: 'rgba(0, 0, 0, 0.3)' }),
            ]}
          >
            <Image color="#FFFFFF" size={10} systemName="square.stack.fill" />
            <Text modifiers={[font({ size: 11, weight: 'bold' }), foregroundStyle('#FFFFFF')]}>
              {`${activeIndex + 1}/${total}`}
            </Text>
          </HStack>
        </VStack>

        {/* Bottom bar with hint and expand button */}
        <VStack
          modifiers={[
            frame({ width: cardWidth, height: cardHeight, alignment: 'bottom' }),
            padding({ bottom: 8, leading: 8, trailing: 8 }),
          ]}
        >
          <HStack alignment="center" modifiers={[frame({ width: bottomBarWidth })]}>
            {showFlipHint ? (
              <HStack
                alignment="center"
                spacing={3}
                modifiers={[
                  padding({ horizontal: 6, vertical: 3 }),
                  background('rgba(0, 0, 0, 0.50)', shapes.capsule()),
                ]}
              >
                <Image color="rgba(255, 255, 255, 0.85)" size={9} systemName="hand.tap.fill" />
                <Text modifiers={[font({ size: 9, weight: 'medium' }), foregroundStyle('rgba(255, 255, 255, 0.90)')]}>
                  แตะเพื่อเลื่อน
                </Text>
              </HStack>
            ) : null}
            <Spacer />
            {!isUploading ? (
              <Button
                label="ขยายภาพ"
                onPress={() => onPreviewImage?.(mediaUrls[activeIndex], mediaUrls)}
                systemImage="arrow.up.left.and.arrow.down.right"
                modifiers={[
                  buttonStyle('plain'),
                  labelStyle('iconOnly'),
                  foregroundStyle('#FFFFFF'),
                  frame({ width: 28, height: 28 }),
                  background('rgba(0, 0, 0, 0.58)', shapes.circle()),
                  shadow({ radius: 3, x: 0, y: 1, color: 'rgba(0, 0, 0, 0.25)' }),
                ]}
              />
            ) : null}
          </HStack>
        </VStack>

        {/* Uploading Overlay */}
        {isUploading ? (
          <VStack
            alignment="center"
            spacing={6}
            modifiers={[
              frame({ width: cardWidth, height: cardHeight }),
              background('rgba(0, 0, 0, 0.55)', imageBubbleShape),
              clipShape('roundedRectangle', 18),
              cornerRadius(18),
            ]}
          >
            <ProgressView modifiers={[tint('#FFFFFF')]} />
            <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#FFFFFF')]}>
              กำลังส่งรูปภาพ...
            </Text>
          </VStack>
        ) : null}
      </ZStack>
    </ZStack>
  );
});

const NATIVE_MESSAGE_CONTEXT = Number.parseInt(String(Platform.Version), 10) >= 26 && NATIVE_MENU_AVAILABLE;

const MessageBubble = React.memo(function MessageBubble({
  avatarColor,
  avatarEmoji,
  avatarUri,
  conversationId,
  currentUserId,
  isLatest,
  item,
  onCallPress,
  onCopyMessage,
  onEditMessage,
  onMoreReactions,
  quickReactions,
  forwardTargets,
  onDeleteMessage,
  onForwardMessage,
  onOpenProfile,
  onPreviewImage,
  onQuickReact,
  onReact,
  onReply,
  onReportMessage,
  onSaveImage,
  onScrollToMessage,
  onSelectMessage,
  onShowReactionDetails,
  onUnsendMessage,
  otherUnread,
  otherUserId,
  readAt,
  showAllMessageTimes,
}) {
  const palette = usePalette();
  const mine = item.sender === 'me' || (Boolean(currentUserId) && item.senderId === currentUserId);
  const mediaViewedAt = usePeerMediaView(
    conversationId,
    item.id,
    otherUserId,
    mine && isLatest && isProtectedMedia(item) && !item.pendingSync,
  );
  const { retryFailedMessage } = useAppActions();
  const statusText = formatStatusTime(item, mine, isLatest, readAt, otherUnread, showAllMessageTimes, mediaViewedAt);
  const { count: reactionCount, uniqueEmojis } = useMemo(
    () => getMessageReactionSummary(item.reactions),
    [item.reactions]
  );
  const lastTapAtRef = useRef(0);
  const doubleTapTimerRef = useRef(null);
  const layoutRef = useRef(null);

  useEffect(() => () => {
    if (doubleTapTimerRef.current) clearTimeout(doubleTapTimerRef.current);
  }, []);

  const handleTap = useCallback(() => {
    const now = Date.now();
    const elapsed = now - lastTapAtRef.current;
    if (elapsed > 0 && elapsed <= DOUBLE_TAP_WINDOW_MS) {
      lastTapAtRef.current = 0;
      if (doubleTapTimerRef.current) clearTimeout(doubleTapTimerRef.current);
      onQuickReact?.(item);
      return;
    }

    lastTapAtRef.current = now;
    if (doubleTapTimerRef.current) clearTimeout(doubleTapTimerRef.current);
    doubleTapTimerRef.current = setTimeout(() => {
      lastTapAtRef.current = 0;
      doubleTapTimerRef.current = null;
    }, DOUBLE_TAP_WINDOW_MS);
  }, [item, onQuickReact]);

  const handleLegacyLongPress = useCallback((_event, mediaDetails) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (_) {}
    const layout = mediaDetails?.layout || layoutRef.current || null;
    onSelectMessage?.({
      ...item,
      ...(mediaDetails || {}),
      ...(layout ? { layout } : {}),
    });
  }, [item, onSelectMessage]);
  const handleLongPress = NATIVE_MESSAGE_CONTEXT ? undefined : handleLegacyLongPress;

  const { width: windowWidth } = useWindowDimensions();
  const isTablet = (Platform.OS === 'ios' && Boolean(Platform.isPad)) || windowWidth >= 700;
  const bubbleMaxWidth = isTablet ? Math.min(windowWidth * 0.65, 520) : 300;

  const hasCopyableText = Boolean(
    item.text &&
    !isChatMediaPlaceholder(item.text) &&
    item.text !== '[รูปภาพ]' &&
    item.text !== '[ข้อความเสียง]' &&
    !item.text.startsWith('[รูปภาพ ')
  );

  const canSaveImage = Boolean(
    (item.mediaUrl || (Array.isArray(item.mediaUrls) && item.mediaUrls.length > 0)) &&
    (item.mediaType === 'image' || isGifMessage(item) || (!item.mediaType && !item.text)) &&
    item.viewMode !== 'once' &&
    item.viewMode !== 'replay' &&
    !isProtectedMedia(item)
  );

  const canForward = Boolean(
    item.mediaType !== 'call' &&
    item.viewMode !== 'once' &&
    item.viewMode !== 'replay' &&
    !isProtectedMedia(item)
  );

  const messageRow = (
    <HStack alignment="bottom" spacing={7} modifiers={[frame({ maxWidth: Infinity, alignment: mine ? 'trailing' : 'leading' })]}>
      {mine ? <Spacer /> : null}
      {!mine ? (
        <Button
          modifiers={[buttonStyle('plain')]}
          onPress={onOpenProfile}
        >
          <ResolvedProfileAvatar avatarColor={avatarColor} emoji={avatarEmoji} size={28} uri={avatarUri} />
        </Button>
      ) : null}
      <VStack alignment={mine ? 'trailing' : 'leading'} spacing={3} modifiers={[frame({ maxWidth: bubbleMaxWidth, alignment: mine ? 'trailing' : 'leading' })]}>
        {item.forwarded ? (
          <Text modifiers={[font({ textStyle: 'caption2', weight: 'semibold' }), foregroundStyle(palette.tertiary)]}>ส่งต่อ</Text>
        ) : null}
        {item.replyTo ? (
          <Button
            modifiers={[buttonStyle('plain')]}
            onPress={() => {
              const targetId = item.replyTo?.id || item.replyTo?.messageId;
              if (targetId) onScrollToMessage?.(targetId);
            }}
          >
            <HStack spacing={4} alignment="center" modifiers={[padding({ horizontal: 9, vertical: 5 }), background(palette.raised, shapes.roundedRectangle({ cornerRadius: 9 }))]}>
              <Image color={palette.secondary} size={10} systemName="arrowshape.turn.up.left.fill" />
              <ReplyPreview reply={item.replyTo} conversationId={conversationId} currentUserId={currentUserId} color={palette.secondary} />
            </HStack>
          </Button>
        ) : null}
        <VStack alignment={mine ? 'leading' : 'trailing'} spacing={0}>
          <MessageContextMenu
            enabled={NATIVE_MESSAGE_CONTEXT}
            item={item}
            currentUserId={currentUserId}
            conversationId={conversationId}
            palette={palette}
            onReply={onReply}
            onReact={onReact}
            onMoreReactions={onMoreReactions}
        quickReactions={quickReactions}
        forwardTargets={forwardTargets}
            onCopy={onCopyMessage}
            onEdit={onEditMessage}
            onForward={onForwardMessage}
            onSaveImage={onSaveImage}
            onDelete={onDeleteMessage}
            onUnsend={onUnsendMessage}
            onReport={onReportMessage}
          >
          <VStack
            alignment={mine ? 'trailing' : 'leading'}
            spacing={3}
            modifiers={[
              onGeometryChange((geo) => {
                layoutRef.current = geo;
              }),
            ]}
          >
            {item.mediaType === 'call' ? (
              <RNHostView>
                <CallMessageBubble
                  item={item}
                  mine={mine}
                  onCallPress={onCallPress}
                />
              </RNHostView>
            ) : null}
            {item.mediaType === 'video' && item.mediaUrl ? (
              <RNHostView>
                <ChatVideoBubble handleLongPress={handleLongPress} onLongPress={handleLongPress} item={item} conversationId={conversationId} currentUserId={currentUserId} otherUserId={otherUserId} mine={mine} />
              </RNHostView>
            ) : null}
            {item.mediaType === 'image' && item.viewMode && item.viewMode !== 'chat' && item.mediaUrl ? (
              <RNHostView matchContents>
                <ChatProtectedImageBubble handleLongPress={handleLongPress} onLongPress={handleLongPress} item={item} conversationId={conversationId} currentUserId={currentUserId} otherUserId={otherUserId} mine={mine} />
              </RNHostView>
            ) : null}
            {/* Voice Message */}
            {item.mediaType === 'audio' || item.audioUrl ? (
              <IosVoiceBubble
                audioDuration={item.audioDuration}
                audioUrl={item.audioUrl || item.mediaUrl}
                conversationId={conversationId}
                currentUserId={currentUserId}
                handleLongPress={handleLongPress}
                messageShape={messageShape}
                mine={mine}
                palette={palette}
              />
            ) : null}

            {item.mediaType === 'track' ? (
              // React Native content inside the SwiftUI row must be hosted and
              // measured; unhosted, SwiftUI gave it no size and the read receipt
              // drew on top of the card.
              <RNHostView matchContents>
                <View style={[mine ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }]}>
                  <TrackShareCard
                    albumArt={item.albumArt}
                    artists={item.artists}
                    name={item.trackName || item.text}
                    onLongPress={handleLongPress}
                    size={chatTrackWidth(windowWidth)}
                  >
                    {(item.previewUrl || item.youtubeVideoId || item.trackName) ? (
                      <TrackPreviewButton
                        fill
                        backgroundColor="transparent"
                        color="#FFFFFF"
                        previewEndMs={item.previewEndMs}
                        previewStartMs={item.previewStartMs}
                        previewUrl={item.previewUrl}
                        size={36}
                        track={item}
                        trackArtists={item.artists}
                        trackName={item.trackName || item.text}
                        youtubeVideoId={item.youtubeVideoId}
                      />
                    ) : null}
                  </TrackShareCard>
                </View>
              </RNHostView>
            ) : null}

            {/* Image Message */}
            {item.mediaUrl && ((!item.viewMode || item.viewMode === 'chat') && (item.mediaType === 'image' || item.mediaType === 'gif' || !item.mediaType)) ? (
              item.mediaUrls && item.mediaUrls.length > 1 ? (
                <IosStackedImageCards
                  conversationId={conversationId}
                  currentUserId={currentUserId}
                  handleLongPress={handleLongPress}
                  isUploading={Boolean(item.isUploading)}
                  mediaUrls={item.mediaUrls}
                  mine={mine}
                  onPreviewImage={onPreviewImage}
                />
              ) : (
                isGifMessage(item) ? (
                  <RNHostView matchContents>
                    <DecryptedChatImage handleLongPress={handleLongPress} isGif onLongPress={handleLongPress} useDynamicSize conversationId={conversationId} currentUserId={currentUserId} isUploading={Boolean(item.isUploading)} mediaUrl={item.mediaUrl} onPress={onPreviewImage} />
                  </RNHostView>
                ) : (
                  <IosImageBubble
                    conversationId={conversationId}
                    currentUserId={currentUserId}
                    handleLongPress={handleLongPress}
                    isUploading={Boolean(item.isUploading)}
                    mediaUrl={item.mediaUrl}
                    onPreviewImage={onPreviewImage}
                  />
                )
              )
            ) : null}
            {/* Image Link Preview (if message text contains an image URL without attached media) */}
            {!item.mediaUrl && item.mediaType !== 'audio' && item.text ? (() => {
              const linkedImageUrl = extractFirstImageUrl(item.text);
              if (!linkedImageUrl) return null;
              return (
                <IosImageBubble
                  conversationId={conversationId}
                  currentUserId={currentUserId}
                  handleLongPress={handleLongPress}
                  mediaUrl={linkedImageUrl}
                  onPreviewImage={onPreviewImage}
                />
              );
            })() : null}

            {/* Text Bubble */}
            {item.mediaType !== 'call' && item.mediaType !== 'track' && item.text && !isChatMediaPlaceholder(item.text) && item.text !== '[รูปภาพ]' && item.text !== '[ข้อความเสียง]' && !item.text.startsWith('[รูปภาพ ') ? (
              <Text
                modifiers={[
                  onTapGesture(handleTap),
                  ...(handleLongPress ? [onLongPressGesture(handleLongPress, LONG_PRESS_DURATION_SECONDS)] : []),
                  padding({ horizontal: 12, top: 7, bottom: reactionCount ? 12 : 7 }),
                  background(mine ? palette.accent : palette.incoming, messageShape),
                  font({ textStyle: 'subheadline', weight: 'regular' }),
                  multilineTextAlignment('leading'),
                  foregroundStyle(mine ? palette.white : palette.text),
                ]}
              >
                {item.text}
              </Text>
            ) : null}
          </VStack>
          </MessageContextMenu>
          {reactionCount ? (
            <HStack
              alignment="center"
              modifiers={[
                zIndex(10),
                offset({ x: mine ? -2 : 2, y: -10 }),
                padding({
                  bottom: -8,
                }),
              ]}
            >
              <ReactionBadge
                count={reactionCount}
                emojis={uniqueEmojis}
                onPress={() => onShowReactionDetails?.(item)}
                palette={palette}
              />
            </HStack>
          ) : null}
        </VStack>
        {!showAllMessageTimes && statusText ? (
          <Text modifiers={[font({ textStyle: 'caption2', weight: 'regular' }), foregroundStyle(palette.tertiary), ...(item.sendStatus === 'failed' ? [onTapGesture(() => { void retryFailedMessage(conversationId, item.id).catch(() => {}); })] : [])]}>
            {statusText}
          </Text>
        ) : null}
      </VStack>
      {!mine ? <Spacer /> : null}
      {showAllMessageTimes ? <Text modifiers={[frame({ width: 76, alignment: 'trailing' }), font({ textStyle: 'caption2' }), foregroundStyle(palette.tertiary)]}>{messageDate(item)?.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) || ''}</Text> : null}
    </HStack>
  );
  return messageRow;
}, (previous, next) => (
  previous.conversationId === next.conversationId
  && previous.currentUserId === next.currentUserId
  && previous.avatarColor === next.avatarColor
  && previous.avatarEmoji === next.avatarEmoji
  && previous.avatarUri === next.avatarUri
  && previous.isLatest === next.isLatest
  && previous.showAllMessageTimes === next.showAllMessageTimes
  && previous.onCallPress === next.onCallPress
  && previous.item.id === next.item.id
  && previous.item.sender === next.item.sender
  && previous.item.senderId === next.item.senderId
  && previous.item.viewMode === next.item.viewMode
  && previous.item.videoMode === next.item.videoMode
  && previous.item.pendingSync === next.item.pendingSync
  && previous.item.sendStatus === next.item.sendStatus
  && previous.item.unsent === next.item.unsent
  && previous.item.isDeleted === next.item.isDeleted
  && previous.item.text === next.item.text
  && previous.item.editedAt === next.item.editedAt
  && previous.item.isEdited === next.item.isEdited
  && previous.item.mediaUrl === next.item.mediaUrl
  && JSON.stringify(previous.item.mediaUrls || []) === JSON.stringify(next.item.mediaUrls || [])
  && previous.item.mediaType === next.item.mediaType
  && previous.item.callType === next.item.callType
  && previous.item.callStatus === next.item.callStatus
  && previous.item.callDuration === next.item.callDuration
  && previous.item.callTime === next.item.callTime
  && previous.item.isUploading === next.item.isUploading
  && previous.item.audioUrl === next.item.audioUrl
  && previous.item.audioDuration === next.item.audioDuration
  && previous.item.forwarded === next.item.forwarded
  && previous.onOpenProfile === next.onOpenProfile
  && previous.onPreviewImage === next.onPreviewImage
  && previous.onQuickReact === next.onQuickReact
  && previous.onReact === next.onReact
  && previous.onReply === next.onReply
  && previous.onCopyMessage === next.onCopyMessage
  && previous.onEditMessage === next.onEditMessage
  && previous.onMoreReactions === next.onMoreReactions
  && previous.quickReactions === next.quickReactions
  && previous.forwardTargets === next.forwardTargets
  && previous.onSaveImage === next.onSaveImage
  && previous.onForwardMessage === next.onForwardMessage
  && previous.onDeleteMessage === next.onDeleteMessage
  && previous.onUnsendMessage === next.onUnsendMessage
  && previous.onReportMessage === next.onReportMessage
  && previous.onScrollToMessage === next.onScrollToMessage
  && previous.onSelectMessage === next.onSelectMessage
  && previous.onShowReactionDetails === next.onShowReactionDetails
  && previous.tick === next.tick
  && JSON.stringify(previous.item.reactions || {}) === JSON.stringify(next.item.reactions || {})
  && JSON.stringify(previous.item.reactionTimes || {}) === JSON.stringify(next.item.reactionTimes || {})
  && JSON.stringify(previous.item.replyTo || null) === JSON.stringify(next.item.replyTo || null)
  && toDate(previous.readAt)?.getTime() === toDate(next.readAt)?.getTime()
  && previous.otherUnread === next.otherUnread
  && previous.otherUserId === next.otherUserId
  && messageDate(previous.item)?.getTime() === messageDate(next.item)?.getTime()
));

const MessageSwipeRow = React.memo(function MessageSwipeRow({
  avatarColor,
  avatarEmoji,
  avatarUri,
  conversationId,
  currentUserId,
  isLatest,
  isPreview = false,
  item,
  onCallPress,
  onCopyMessage,
  onEditMessage,
  onMoreReactions,
  quickReactions,
  forwardTargets,
  onDeleteMessage,
  onForwardMessage,
  onOpenProfile,
  onPreviewImage,
  onQuickReact,
  onReact,
  onReply,
  onReportMessage,
  onSaveImage,
  onScrollToMessage,
  onSelectMessage,
  onShowReactionDetails,
  onUnsendMessage,
  otherUnread,
  otherUserId,
  previousItem,
  readAt,
  showAllMessageTimes,
  tick,
}) {
  const palette = usePalette();
  const { width: rowWindowWidth } = useWindowDimensions();
  const messagesAreOnDifferentDays = previousItem && !isSameDay(previousItem, item);
  const rowModifiers = [
    id(String(item.id)),
    padding({ vertical: 5, leading: 14, trailing: 14 }),
    frame({ maxWidth: Infinity }),
  ];
  const messageContent = (
    <VStack spacing={8} modifiers={[frame({ maxWidth: Infinity })]}>
      {(!previousItem || messagesAreOnDifferentDays) ? <DayDivider label={formatDay(item)} /> : null}
      {item.imageOutbox ? <RNHostView matchContents><View style={{ width: Math.max(1, rowWindowWidth - 50) }}><ChatImageUploadBubble item={item} /></View></RNHostView> : <MessageBubble
        avatarColor={avatarColor}
        avatarEmoji={avatarEmoji}
        avatarUri={avatarUri}
        conversationId={conversationId}
        currentUserId={currentUserId}
        isLatest={isLatest}
        item={item}
        onCallPress={onCallPress}
        onCopyMessage={onCopyMessage}
        onEditMessage={onEditMessage}
        onMoreReactions={onMoreReactions}
        quickReactions={quickReactions}
        forwardTargets={forwardTargets}
        onDeleteMessage={onDeleteMessage}
        onForwardMessage={onForwardMessage}
        onOpenProfile={onOpenProfile}
        onPreviewImage={onPreviewImage}
        onQuickReact={onQuickReact}
        onReact={onReact}
        onReply={onReply}
        onReportMessage={onReportMessage}
        onSaveImage={onSaveImage}
        onScrollToMessage={onScrollToMessage}
        onSelectMessage={onSelectMessage}
        onShowReactionDetails={onShowReactionDetails}
        onUnsendMessage={onUnsendMessage}
        otherUnread={otherUnread}
        otherUserId={otherUserId}
        readAt={readAt}
        showAllMessageTimes={showAllMessageTimes}
        tick={tick}
      />}
    </VStack>
  );

  return <VStack key={item.id} modifiers={rowModifiers}>{messageContent}</VStack>;
}, (previous, next) => (
  (!(previous.item.imageOutbox || next.item.imageOutbox) || previous.item === next.item)
  && previous.conversationId === next.conversationId
  && previous.currentUserId === next.currentUserId
  && previous.avatarColor === next.avatarColor
  && previous.avatarEmoji === next.avatarEmoji
  && previous.avatarUri === next.avatarUri
  && previous.isLatest === next.isLatest
  && previous.isPreview === next.isPreview
  && previous.item.id === next.item.id
  && previous.item.sender === next.item.sender
  && previous.item.senderId === next.item.senderId
  && previous.item.viewMode === next.item.viewMode
  && previous.item.videoMode === next.item.videoMode
  && previous.item.pendingSync === next.item.pendingSync
  && previous.item.sendStatus === next.item.sendStatus
  && previous.item.unsent === next.item.unsent
  && previous.item.isDeleted === next.item.isDeleted
  && previous.item.text === next.item.text
  && previous.item.editedAt === next.item.editedAt
  && previous.item.isEdited === next.item.isEdited
  && previous.item.mediaUrl === next.item.mediaUrl
  && JSON.stringify(previous.item.mediaUrls || []) === JSON.stringify(next.item.mediaUrls || [])
  && previous.item.mediaType === next.item.mediaType
  && previous.item.callType === next.item.callType
  && previous.item.callStatus === next.item.callStatus
  && previous.item.callDuration === next.item.callDuration
  && previous.item.callTime === next.item.callTime
  && previous.item.isUploading === next.item.isUploading
  && previous.item.audioUrl === next.item.audioUrl
  && previous.item.audioDuration === next.item.audioDuration
  && previous.item.forwarded === next.item.forwarded
  && previous.onCallPress === next.onCallPress
  && previous.onCopyMessage === next.onCopyMessage
  && previous.onEditMessage === next.onEditMessage
  && previous.onMoreReactions === next.onMoreReactions
  && previous.quickReactions === next.quickReactions
  && previous.forwardTargets === next.forwardTargets
  && previous.onDeleteMessage === next.onDeleteMessage
  && previous.onForwardMessage === next.onForwardMessage
  && previous.onQuickReact === next.onQuickReact
  && previous.onReact === next.onReact
  && previous.onReply === next.onReply
  && previous.onReportMessage === next.onReportMessage
  && previous.onSaveImage === next.onSaveImage
  && previous.onOpenProfile === next.onOpenProfile
  && previous.onPreviewImage === next.onPreviewImage
  && previous.onScrollToMessage === next.onScrollToMessage
  && previous.onSelectMessage === next.onSelectMessage
  && previous.onShowReactionDetails === next.onShowReactionDetails
  && previous.onUnsendMessage === next.onUnsendMessage
  && previous.showAllMessageTimes === next.showAllMessageTimes
  && previous.previousItem?.id === next.previousItem?.id
  && previous.tick === next.tick
  && JSON.stringify(previous.item.reactions || {}) === JSON.stringify(next.item.reactions || {})
  && JSON.stringify(previous.item.reactionTimes || {}) === JSON.stringify(next.item.reactionTimes || {})
  && JSON.stringify(previous.item.replyTo || null) === JSON.stringify(next.item.replyTo || null)
  && toDate(previous.readAt)?.getTime() === toDate(next.readAt)?.getTime()
  && previous.otherUnread === next.otherUnread
  && previous.otherUserId === next.otherUserId
  && messageDate(previous.item)?.getTime() === messageDate(next.item)?.getTime()
));

function ReactionBadge({ count, emojis, onPress, palette }) {
  const visibleEmojis = (Array.isArray(emojis) ? emojis : []).filter(Boolean).slice(0, 2);
  const badgeWidth = Math.max(
    count > 1 ? 34 : 28,
    18 + (visibleEmojis.length * 13) + (count > 1 ? String(count).length * 6 : 0)
  );
  const badge = (
    <HStack
      alignment="center"
      spacing={2}
      modifiers={[
        padding({ horizontal: 3, vertical: 1 }),
        frame({ minWidth: badgeWidth, height: 22 }),
        background(palette.surface, shapes.capsule()),
        shadow({ color: 'black', opacity: 0.18, radius: 4, x: 0, y: 1 }),
        ...(onPress ? [onTapGesture(onPress)] : []),
      ]}
    >
      {visibleEmojis.map((emoji, index) => (
        <Text
          key={`${emoji}-${index}`}
          modifiers={[
            frame({ width: 18, height: 18, alignment: 'center' }),
            background(palette.raised, shapes.circle()),
            font({ size: 11 }),
          ]}
        >
          {emoji}
        </Text>
      ))}
      {count > 1 ? (
        <Text
          modifiers={[
            padding({ horizontal: 4, vertical: 1 }),
            background(palette.raised, shapes.capsule()),
            font({ size: 9, weight: 'semibold' }),
            foregroundStyle(palette.secondary),
          ]}
        >
          {count}
        </Text>
      ) : null}
    </HStack>
  );
  return badge;
}

function DayDivider({ label }) {
  const palette = usePalette();
  return (
    <Text modifiers={[padding({ horizontal: 11, vertical: 6 }), background(palette.raised, shapes.capsule()), font({ textStyle: 'caption2', weight: 'semibold' }), foregroundStyle(palette.secondary)]}>
      {label}
    </Text>
  );
}

function ProfileAvatar({ avatarColor, cacheScope, cacheVersion, emoji, size, uri }) {
  const isUrl = typeof uri === 'string' && (uri.startsWith('http') || uri.startsWith('file://') || uri.startsWith('data:'));
  const remoteUri = useRemoteImage(isUrl ? uri : null, cacheVersion, cacheScope);
  const resolvedEmoji = emoji || (!isUrl && typeof uri === 'string' && uri.length <= 6 ? uri : null);
  return <ResolvedProfileAvatar avatarColor={avatarColor} emoji={resolvedEmoji} size={size} uri={remoteUri} />;
}

function ResolvedProfileAvatar({ avatarColor, emoji, size, uri }) {
  const palette = usePalette();
  const bgColor = avatarColor || palette.raised;
  if (uri) {
    return (
      <Image
        uiImage={uri}
        modifiers={[
          resizable(),
          aspectRatio({ contentMode: 'fill' }),
          frame({ width: size, height: size }),
          clipped(),
          clipShape('circle'),
        ]}
      />
    );
  }
  if (emoji) {
    return (
      <ZStack modifiers={[frame({ width: size, height: size }), background(bgColor, shapes.circle()), clipShape('circle')]}>
        <Text modifiers={[font({ size: size * 0.52 })]}>{emoji}</Text>
      </ZStack>
    );
  }
  return (
    <Image
      color={avatarColor || palette.secondary}
      size={size * 0.48}
      systemName="person.fill"
      modifiers={[
        frame({ width: size, height: size }),
        background(bgColor, shapes.circle()),
        clipped(),
        clipShape('circle'),
      ]}
    />
  );
}

function ChatMeetupBanner({ encryptionPending, isAcceptedByMe, isExpanded, meetup, onToggleAccept, onToggleExpand, palette, stats }) {
  if (!meetup) return null;
  const isExpired = !isAcceptedByMe && isMeetupExpired(meetup);
  const cancelCheck = isAcceptedByMe ? canCancelMeetup(meetup) : { allowed: true };
  return (
    <VStack
      spacing={isExpanded ? 10 : 0}
      modifiers={[
        padding({ horizontal: 12, vertical: isExpanded ? 10 : 8 }),
        frame({ maxWidth: Infinity, alignment: 'leading' }),
        background(palette.surface, shapes.roundedRectangle({ cornerRadius: 16, roundedCornerStyle: 'continuous' })),
        shadow({ color: 'black', opacity: 0.08, radius: 8, x: 0, y: 2 }),
      ]}
    >
      {/* Pinned Header / Compact Bar */}
      <HStack alignment="center" spacing={8} modifiers={[frame({ maxWidth: Infinity })]}>
        <HStack alignment="center" spacing={8} modifiers={[frame({ maxWidth: Infinity, alignment: 'leading' })]}>
          <VStack modifiers={[frame({ width: 28, height: 28 }), background(palette.accentSoft, shapes.circle())]}>
            <Image color={palette.accent} size={14} systemName="mappin.and.ellipse" />
          </VStack>
          <VStack alignment="leading" spacing={1} modifiers={[frame({ maxWidth: Infinity, alignment: 'leading' })]}>
            <HStack spacing={4} alignment="center">
              <Text modifiers={[font({ textStyle: 'caption2', weight: 'bold' }), foregroundStyle(palette.accent)]}>
                นัดหมาย
              </Text>
              {stats?.isFull ? (
                <Text modifiers={[padding({ horizontal: 6, vertical: 1 }), background('rgba(255,100,100,0.15)', shapes.capsule()), font({ size: 9, weight: 'bold' }), foregroundStyle('#FF453A')]}>
                  เต็ม
                </Text>
              ) : (
                <Text modifiers={[padding({ horizontal: 6, vertical: 1 }), background(palette.accentSoft, shapes.capsule()), font({ size: 9, weight: 'bold' }), foregroundStyle(palette.accent)]}>
                  {stats ? `${stats.acceptedCount}/${stats.maxPeople} คน` : ''}
                </Text>
              )}
            </HStack>
            <Text modifiers={[font({ textStyle: 'subheadline', weight: 'bold', design: 'rounded' }), foregroundStyle(palette.text), lineLimit(1)]}>
              {meetup.name}
            </Text>
            {!isExpanded && meetup.schedule?.date ? (
              <Text modifiers={[font({ size: 10, weight: 'medium' }), foregroundStyle(palette.secondary), lineLimit(1)]}>
                {formatReadableDate(meetup.schedule.date)}
                {meetup.schedule?.startTime && meetup.schedule?.endTime ? ` · ${meetup.schedule.startTime}–${meetup.schedule.endTime} น.` : ''}
              </Text>
            ) : null}
          </VStack>
        </HStack>

        {/* Action button & expand chevron */}
        <HStack alignment="center" spacing={6}>
          <Button
            label={isAcceptedByMe ? 'ตอบรับแล้ว' : (isExpired ? 'เลยกำหนดแล้ว' : (stats?.isFull ? 'เต็ม' : 'ยอมรับ'))}
            onPress={isExpired ? () => showAlert('ไม่สามารถตอบรับได้', 'นัดหมายนี้เลยกำหนดเวลาแล้ว ไม่สามารถตอบรับได้', { tone: 'warning' }) : onToggleAccept}
            disabled={encryptionPending || (!isAcceptedByMe && (isExpired || stats?.isFull))}
            systemImage={isAcceptedByMe ? 'checkmark.circle.fill' : (isExpired ? 'clock.badge.xmark' : (stats?.isFull ? 'xmark.circle' : 'person.badge.plus'))}
            modifiers={[
              buttonStyle(isAcceptedByMe ? 'glass' : 'glassProminent'),
              buttonBorderShape('capsule'),
              controlSize('small'),
              tint(isAcceptedByMe ? '#34C759' : ((stats?.isFull || isExpired) ? palette.secondary : palette.accent)),
            ]}
          />
          <Button
            label={isExpanded ? 'ย่อ' : 'ขยาย'}
            onPress={onToggleExpand}
            systemImage={isExpanded ? 'chevron.up' : 'chevron.down'}
            modifiers={[
              buttonStyle('glass'),
              buttonBorderShape('circle'),
              controlSize('small'),
              labelStyle('iconOnly'),
              tint(palette.secondary),
            ]}
          />
        </HStack>
      </HStack>

      {/* Expanded full details */}
      {isExpanded && (
        <VStack spacing={8} modifiers={[padding({ top: 4, horizontal: 2 }), frame({ maxWidth: Infinity, alignment: 'leading' })]}>
          <VStack alignment="leading" spacing={5} modifiers={[frame({ maxWidth: Infinity, alignment: 'leading' })]}>
            {meetup.schedule?.date ? (
              <HStack alignment="center" spacing={6}>
                <Image color={palette.secondary} size={12} systemName="calendar" />
                <Text modifiers={[font({ textStyle: 'caption', weight: 'medium' }), foregroundStyle(palette.secondary)]}>
                  วันที่: {formatReadableDate(meetup.schedule.date)}
                </Text>
              </HStack>
            ) : null}

            {meetup.schedule?.startTime && meetup.schedule?.endTime ? (
              <HStack alignment="center" spacing={6}>
                <Image color={palette.secondary} size={12} systemName="clock" />
                <Text modifiers={[font({ textStyle: 'caption', weight: 'medium' }), foregroundStyle(palette.secondary)]}>
                  เวลา: {meetup.schedule.startTime} – {meetup.schedule.endTime} น.
                </Text>
              </HStack>
            ) : null}

            {stats ? (
              <HStack alignment="center" spacing={6}>
                <Image color={palette.secondary} size={12} systemName="person.2.fill" />
                <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' }), foregroundStyle(palette.text)]}>
                  ผู้เข้าร่วม: {stats.acceptedCount}/{stats.maxPeople} คน
                </Text>
              </HStack>
            ) : null}

            {isAcceptedByMe && !cancelCheck.allowed ? (
              <HStack alignment="center" spacing={6} modifiers={[padding({ top: 2 })]}>
                <Image color={palette.secondary} size={11} systemName="lock.fill" />
                <Text modifiers={[font({ textStyle: 'caption2', weight: 'medium' }), foregroundStyle(palette.secondary)]}>
                  ไม่อนุญาตให้ยกเลิกก่อนวันนัดจริง 1 วัน
                </Text>
              </HStack>
            ) : null}
          </VStack>

          <Button
            label={isAcceptedByMe ? 'ยอมรับนัดหมายแล้ว (แตะเพื่อยกเลิก)' : (isExpired ? 'นัดหมายนี้เลยกำหนดเวลาแล้ว' : (stats?.isFull ? 'นัดหมายเต็มจำนวนแล้ว' : 'ยอมรับนัดหมาย'))}
            onPress={isExpired ? () => showAlert('ไม่สามารถตอบรับได้', 'นัดหมายนี้เลยกำหนดเวลาแล้ว ไม่สามารถตอบรับได้', { tone: 'warning' }) : onToggleAccept}
            disabled={encryptionPending || (!isAcceptedByMe && (isExpired || stats?.isFull))}
            systemImage={isAcceptedByMe ? 'checkmark.circle.fill' : (isExpired ? 'clock.badge.xmark' : (stats?.isFull ? 'xmark.circle' : 'person.badge.plus'))}
            modifiers={[
              buttonStyle(isAcceptedByMe ? 'glass' : 'glassProminent'),
              buttonBorderShape('capsule'),
              controlSize('small'),
              tint(isAcceptedByMe ? '#34C759' : ((stats?.isFull || isExpired) ? palette.secondary : palette.accent)),
              frame({ maxWidth: Infinity }),
            ]}
          />
        </VStack>
      )}
    </VStack>
  );
}


