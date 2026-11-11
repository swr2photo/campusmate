import { useChatImageOutbox } from '../context/ChatImageOutboxContext';
import { mergeMessageEdit } from '../utils/messageEditState';
import { isRoomClosed } from '../utils/matchState';
import ChatImageUploadBubble from '../components/ChatImageUploadBubble';
import { Pressable } from '../components/NativePressable';
import { useChatPresence } from '../context/ChatPresenceContext';
import NativeCard from '../components/NativeCard';
import Text from '../components/AppText';
import { AppTextInput as TextInput } from '../components/AppText';
import { randomUUID } from 'expo-crypto';
import { stageVideoUpgrade, cancelVideoUpgrade, resumeVideoUpgrades } from '../services/videoUpgradeService';
import { exportChatVideo, discardVideoExport } from '../services/videoProcessingService';
import { SkeletonRows } from '../components/SkeletonRows';
import ChatVideoBubble from '../components/ChatVideoBubble';
import ChatVideoComposer from '../components/ChatVideoComposer';
import ChatCameraModal from '../components/ChatCameraModal';
import ChatCallMenuButton from '../components/ChatCallMenuButton';
import ChatPlusMenuButton from '../components/ChatPlusMenuButton';
import ChatMediaComposer from '../components/ChatMediaComposer';
import ChatProtectedImageBubble from '../components/ChatProtectedImageBubble';
import { pickChatVideo } from '../services/chatVideoService';
import { isProtectedMedia, validateChatVideo } from '../utils/chatVideoPolicy';
import { usePeerMediaView } from '../hooks/usePeerMediaView';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { useCall } from '../context/CallContext';
import { isSpotifyFeatureAllowed } from '../utils/featureFlags';
import ReplyPreview from '../components/ReplyPreview';
import MessageTimeSwipeArea from '../components/MessageTimeSwipeArea';
import { createReplySnapshot, resolveMessageReply } from '../utils/messageReply';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Animated, AppState, Easing, FlatList, Image, Keyboard, Linking, Modal, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Reanimated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter } from 'firebase/firestore';
import { requireFirebase } from '../services/dbService';
import { decryptConversationMessageList, fetchRustConversationMessages, mergeProfileRecords, subscribeToRustConversationMessages, toSafePublicProfile } from '../services/firestoreService';
import { RUST_BACKEND } from '../services/rust/backend';
import { secureDiscoveryConfigured, subscribeSecureProfile } from '../services/secureDiscoveryService';
import { setActiveConversation } from '../services/notificationService';
import {
  ensureConversationEncryption,
  getConversationKey,
  getOrCreateEncryptionIdentity,
  hasCurrentDeviceEnvelope,
  isValidConversationEncryption,
  getOrFetchConversationKey,
  peekCachedConversationKey,
} from '../services/chatEncryptionService';
import { useAppActions, useAppConversations, useAppFeed, useAppProfile } from '../context/AppContext';
import { useRemoteImage } from '../utils/useRemoteImage';
import { getMessageReactionSummary, recordReactionUsage, useDefaultMessageReaction, useQuickReactions } from '../utils/messageReactions';
import { radius, spacing, type, useTheme } from '../theme';
import FeatureIcon from '../components/FeatureIcon';
import MatchPairIntro from '../components/match/MatchPairIntro';
import { formatReadableDate } from '../utils/formatters';
import { canCancelMeetup, isMeetupExpired } from '../utils/meetupTime';
import InstagramMessageOverlay from '../components/InstagramMessageOverlay';
import ReactionDetailsModal from '../components/ReactionDetailsModal';
import VoiceMessageBubble from '../components/VoiceMessageBubble';
import CallMessageBubble from '../components/CallMessageBubble';
import DecryptedChatImage from '../components/DecryptedChatImage';
import StackedImageCards from '../components/StackedImageCards';
import AudioWaveformBar from '../components/AudioWaveformBar';
import ChatMediaPickerSheet, { MEDIA_PICKER_COLLAPSED_HEIGHT } from '../components/ChatMediaPickerSheet';
import ChatGiphyPickerSheet from '../components/ChatGiphyPickerSheet';
import SpotifyTrackSearchSheet from '../components/SpotifyTrackSearchSheet';
import TrackPreviewButton from '../components/TrackPreviewButton';
import TrackShareCard from '../components/TrackShareCard';
import { stopActiveTrackPlayback } from '../utils/trackPlayback';
import { chatImageSize, isGifMessage, isChatMediaPlaceholder } from '../utils/chatMediaLayout';
import AnalyticsManager from '../services/analyticsManager';
import ChatImageViewerModal from '../components/ChatImageViewerModal';
import ChatImageEditorModal from '../components/ChatImageEditorModal';
import { Image as ExpoImage } from 'expo-image';
import ReportModal from '../components/ReportModal';
import ChatSettingsSheet from '../components/ChatSettingsSheet';
import * as Haptics from 'expo-haptics';
import ChatStreakBadge from '../components/ChatStreakBadge';
import { pickSparkMessage } from '../utils/chatStreak';
import StreakCareBar from '../components/streak/StreakCareBar';
import ChatPetSheet from '../components/streak/ChatPetSheet';
import { useMembership } from '../context/MembershipContext';
import { restoreChatStreak } from '../services/firestoreService';
import {
  extractFirstImageUrl,
  getPastedImageFromClipboard,
  checkClipboardForImage,
} from '../utils/chatImageUtils';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import {
  cancelAudioRecording,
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
} from '../services/chatMediaService';
import { prefetchBrowseMusicTracks } from '../services/spotifyService';
import { getFlatListPerformanceConfig } from '../utils/deviceTier';
import { showAlert } from '../utils/appAlert';

const DOUBLE_TAP_WINDOW_MS = 320;
const MESSAGE_TIME_REVEAL_THRESHOLD = 28;
const MESSAGE_TIME_REVEAL_DURATION_MS = 1800;
const POPULAR_CHAT_EMOJIS = ['😊', '😂', '🥰', '👍', '❤️', '🔥', '🎉', '🥺', '✨', '🙏', '😍', '🤣', '😎', '🙌', '💯', '🥳', '😉', '👋', '😭', '💖'];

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

function messageTimestamp(message) {
  return message.createdAt || message.time;
}

function preferCachedDecryption(messages, cachedMessages) {
  if (!Array.isArray(cachedMessages) || cachedMessages.length === 0) return messages;
  const cachedById = new Map();
  cachedMessages.forEach((message) => {
    if (message?.id) cachedById.set(message.id, message);
  });
  return messages.map((message) => {
    const editing = cachedById.get(message?.id);
    if (editing?.localEdit) return mergeMessageEdit(editing, message);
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

function format24Time(timestamp) {
  const date = toDate(timestamp);
  if (!date || isNaN(date.getTime())) return '';
  // Thailand is UTC+7 with no daylight saving time
  const thaiMillis = date.getTime() + 7 * 60 * 60 * 1000;
  const thaiDate = new Date(thaiMillis);
  const hours = String(thaiDate.getUTCHours()).padStart(2, '0');
  const minutes = String(thaiDate.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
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

function formatStatusTime(item, mine, isLatest, otherReadAt, otherUnread, mediaViewedAt, hasReadReceipts = false) {
  const sentDate = toDate(messageTimestamp(item));
  if (!sentDate) return '';
  const sentTime = format24Time(sentDate);
  const editedSuffix = (item.isEdited || item.editedAt) ? ' · แก้ไขแล้ว' : '';

  if (mine && item.sendStatus === 'failed') return 'ส่งไม่สำเร็จ · แตะเพื่อลองใหม่';
  if (mine && (isLatest || hasReadReceipts)) {
    if (item.sendStatus === 'queued') return 'รอเชื่อมต่อเพื่อส่ง';
    if (item.pendingSync) {
      return 'กำลังส่ง...';
    }
    if (isProtectedMedia(item)) {
      const viewedDate = toDate(mediaViewedAt);
      if (viewedDate) return `เปิดดูแล้วเมื่อ ${format24Time(viewedDate)}${editedSuffix}`;
      return `ส่งแล้วเมื่อ ${sentTime}${editedSuffix}`;
    }
    const readDate = toDate(otherReadAt);
    const isReadByOther = Boolean(
      (readDate && sentDate && readDate.getTime() >= sentDate.getTime())
      || (typeof otherUnread === 'number' && otherUnread === 0 && otherReadAt)
    );

    if (isReadByOther) {
      const readTime = readDate ? format24Time(readDate) : sentTime;
      return hasReadReceipts ? `✓✓ อ่านแล้วเมื่อ ${readTime}${editedSuffix}` : `อ่านแล้วเมื่อ ${readTime}${editedSuffix}`;
    }

    if (isLatest) {
      return hasReadReceipts ? `✓ ส่งแล้วเมื่อ ${sentTime}${editedSuffix}` : `ส่งแล้วเมื่อ ${sentTime}${editedSuffix}`;
    }
  }

  if (item.isEdited || item.editedAt) {
    return 'แก้ไขแล้ว';
  }

  return '';
}

export default function ChatRoomScreen() {
  useEffect(() => { void prefetchBrowseMusicTracks().catch(() => {}); }, []);
  const { showImageModeration } = useToast();
  const { confirm } = useConfirm();
  const { activeCall, canCall, startVoiceCall, startVideoCall, acceptCall } = useCall();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const insets = useSafeAreaInsets();
  const { chatId } = useLocalSearchParams();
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
  const currentUserId = profile?.id;
  const normalizedChatId = Array.isArray(chatId) ? chatId[0] : chatId;
  const editScopeRef = useRef(null);
  editScopeRef.current = `${currentUserId}:${normalizedChatId}`;
  useEffect(() => {
    editScopeRef.current = `${currentUserId}:${normalizedChatId}`;
    return () => { editScopeRef.current = null; };
  }, [currentUserId, normalizedChatId]);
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

  const defaultQuickReaction = useDefaultMessageReaction();
  const configuredQuickReactions = useQuickReactions();
  const emojiPanelEmojis = useMemo(() => Array.from(new Set([
    ...(configuredQuickReactions || []),
    ...POPULAR_CHAT_EMOJIS,
  ])), [configuredQuickReactions]);

  const [pendingReactions, setPendingReactions] = useState({});
  const handleReact = useCallback(async (item, emoji) => {
    if (!chat?.id || !item?.id || !emoji) return;
    setActionMessage(null);
    void recordReactionUsage(emoji);
    setPendingReactions((current) => {
      const mine = Object.prototype.hasOwnProperty.call(current, item.id)
        ? current[item.id]
        : (item.reactions?.[currentUserId] || null);
      return { ...current, [item.id]: mine === emoji ? null : emoji };
    });
    try {
      await reactToMessageInChat(chat.id, item.id, emoji);
    } catch (e) {
      console.error('react message error:', e);
      setPendingReactions(({ [item.id]: _dropped, ...rest }) => rest);
    }
  }, [chat?.id, currentUserId, reactToMessageInChat]);

  const handleQuickReact = useCallback((item) => {
    handleReact(item, defaultQuickReaction);
  }, [handleReact, defaultQuickReaction]);

  const handleReply = useCallback((item) => {
    setActionMessage(null);
    setReplyingTo(item);
    // Do not call focus again when the composer already owns the IME. Calling
    // focus on an already focused TextInput can make Android briefly blink the
    // keyboard while the reply preview is being mounted.
    if (!inputRef.current?.isFocused?.()) {
      setTimeout(() => {
        if (!inputRef.current?.isFocused?.()) inputRef.current?.focus();
      }, 160);
    }
  }, []);

  const handleEdit = useCallback((item) => {
    setActionMessage(null);
    if (!item?.id || !item?.text) return;
    const msgDate = toDate(item.createdAt || item.time);
    if (!msgDate || (Date.now() - msgDate.getTime() > 5 * 60 * 1000)) {
      showAlert('ไม่สามารถแก้ไขได้', 'ข้อความนี้ถูกส่งเกิน 5 นาทีแล้ว', { tone: 'warning' });
      return;
    }
    setReplyingTo(null);
    setEditingMessage(item);
    setInputText(item.text);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 120);
  }, [showAlert]);

  const handleCancelEdit = useCallback(() => {
    setEditingMessage(null);
    setInputText('');
  }, []);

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

  useEffect(() => {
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

  const flatListPerf = useMemo(() => getFlatListPerformanceConfig(), []);
  const [inputText, setInputText] = useState('');
  const editDraftRef = useRef(null);
  editDraftRef.current = { id: editingMessage?.id, text: inputText };
  const [showQuickEmoji, setShowQuickEmoji] = useState(false);
  const [sending, setSending] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null);
  const [previewImageUrl, setPreviewImageUrl] = useState(null);
  const [previewImages, setPreviewImages] = useState([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [editingMedia, setEditingMedia] = useState(null);
  const [editingMediaUris, setEditingMediaUris] = useState([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [mediaComposerDraft, setMediaComposerDraft] = useState(null);

  const openMediaComposerDraft = useCallback((draft) => {
    setMediaComposerDraft(draft);
    if (!draft || draft.type === 'video' || !chat?.id || !currentUserId) return;
    getOrFetchConversationKey(chat.id, currentUserId).catch(() => {});
    const uris = draft.uris?.length ? draft.uris : (draft.uri ? [draft.uri] : []);
    for (const uri of uris) {
      if (uri) verifyImageSafety(uri).catch(() => {});
    }
  }, [chat?.id, currentUserId]);
  const [clipboardImageDetected, setClipboardImageDetected] = useState(false);

  const checkClipboard = useCallback(async () => {
    try {
      const res = await checkClipboardForImage();
      if (res?.hasImage) {
        setClipboardImageDetected(true);
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    checkClipboard();
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkClipboard();
      }
    });
    return () => appStateSub.remove();
  }, [checkClipboard]);

  const handlePasteClipboardImage = useCallback(async () => {
    try {
      const uri = await getPastedImageFromClipboard();
      if (uri) {
        setClipboardImageDetected(false);
        setSelectedImage({ uri });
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
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);
  const [isGiphyPickerOpen, setIsGiphyPickerOpen] = useState(false);
  const [isSpotifyPickerOpen, setIsSpotifyPickerOpen] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordedAudio, setRecordedAudio] = useState(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingLevels, setRecordingLevels] = useState([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const recordingTimerRef = useRef(null);
  const recordingMeterIntervalRef = useRef(null);

  const previewPlayer = useAudioPlayer(recordedAudio?.uri ? { uri: recordedAudio.uri } : null);
  const previewStatus = useAudioPlayerStatus(previewPlayer);
  const isPreviewPlaying = Boolean(previewStatus?.playing);
  const previewCurrentTime = previewStatus?.currentTime || 0;
  const previewDuration = previewStatus?.duration || recordedAudio?.duration || 0;
  const previewProgress = previewDuration > 0 ? Math.min(Math.max(previewCurrentTime / previewDuration, 0), 1) : 0;

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (recordingMeterIntervalRef.current) clearInterval(recordingMeterIntervalRef.current);
      cancelAudioRecording();
    };
  }, []);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [newMessagesBelow, setNewMessagesBelow] = useState(0);
  const [isListAnchored, setIsListAnchored] = useState(false);
  const isListAnchoredRef = useRef(isListAnchored);
  isListAnchoredRef.current = isListAnchored;
  const lastSeenMessageIdRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const bottomAnchoredRef = useRef(false);
  // The first Firestore snapshot replaces the cached conversation. Position
  // that snapshot instantly; only later messages should use an animated jump.
  const initialMessagesReadyRef = useRef(false);
  const scrollAnim = useRef(new Animated.Value(0)).current;
  const otherUserId = chat?.profileId || chat?.participants?.find((participantId) => participantId !== currentUserId);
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
          doc.text || '', doc.isEdited || '', toDate(doc.editedAt)?.getTime() || 0,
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
            // A cold memory cache can emit an empty local snapshot before the
            // server answers. It must not erase the persisted conversation.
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
            console.warn('ChatRoom direct messages decrypt error:', err?.message || err);
            if (isSubscribed) setDirectMessages([]);
          }
        },
        (error) => {
          console.warn('ChatRoom direct messages listener error:', error?.message || error);
          if (isSubscribed) setDirectMessages((prev) => prev ?? []);
        }
      );
    } catch (err) {
      console.warn('ChatRoom direct listener setup failed:', err?.message || err);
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
      console.warn('Failed to load older messages:', err);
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
    const sorted = uniqueMessages.sort(
      (a, b) => (toDate(messageTimestamp(a))?.getTime() || 0) - (toDate(messageTimestamp(b))?.getTime() || 0)
    );
    if (!currentUserId || !Object.keys(pendingReactions).length) return sorted;
    return sorted.map((message) => {
      if (!Object.prototype.hasOwnProperty.call(pendingReactions, message.id)) return message;
      const reactions = { ...(message.reactions || {}) };
      if (pendingReactions[message.id]) reactions[currentUserId] = pendingReactions[message.id];
      else delete reactions[currentUserId];
      return { ...message, reactions };
    });
  }, [chat?.messages, currentUserId, imageUploadMessages, localPendingMediaMessages, pendingReactions, scopedDirectMessages, scopedOlderMessages]);

  // A pending reaction goes once the live messages carry the same one.
  useEffect(() => {
    if (!scopedDirectMessages || !currentUserId) return;
    setPendingReactions((current) => {
      const ids = Object.keys(current);
      if (!ids.length) return current;
      const live = new Map(scopedDirectMessages.map((message) => [message.id, message]));
      let changed = false;
      const next = { ...current };
      for (const id of ids) {
        const message = live.get(id);
        if (message && (message.reactions?.[currentUserId] || null) === current[id]) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [currentUserId, scopedDirectMessages]);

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

  const [partnerProfileDirect, setPartnerProfileDirect] = useState(null);
  const [isBannerExpanded, setIsBannerExpanded] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [showAllMessageTimes, setShowAllMessageTimes] = useState(false);
  const allMessageTimesTimerRef = useRef(null);
  const timeDragAnim = useSharedValue(0);
  const handleTextInputChange = useCallback((text) => {
    // Preserve native typing/paste, including image URLs, without clearing the draft.
    setInputText(text);
  }, []);

  const revealAllMessageTimes = useCallback(() => {
    if (allMessageTimesTimerRef.current) {
      clearTimeout(allMessageTimesTimerRef.current);
      allMessageTimesTimerRef.current = null;
    }
    setShowAllMessageTimes(true);
  }, []);

  const hideAllMessageTimes = useCallback(() => {
    if (allMessageTimesTimerRef.current) {
      clearTimeout(allMessageTimesTimerRef.current);
    }
    allMessageTimesTimerRef.current = setTimeout(() => {
      setShowAllMessageTimes(false);
      allMessageTimesTimerRef.current = null;
    }, 400);
  }, []);

  const isMatchActive = useMemo(() => {
    if (!otherUserId) return true;
    if (isRoomClosed(chat)) return false;
    if (chat?.id && !chat.isHidden) return true;
    if (matchedProfileIds?.includes(otherUserId)) return true;
    const isIncoming = (acceptedIncomingLikes || []).some((like) => like.id === otherUserId);
    const isOutgoing = (outgoingLikes || []).some((like) => like.id === otherUserId && like.status === 'accepted');
    return isIncoming || isOutgoing;
  }, [acceptedIncomingLikes, chat?.id, chat?.isHidden, matchedProfileIds, otherUserId, outgoingLikes]);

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
    const targetId = otherUserId
      || chat?.profileId
      || chat?.participants?.find((id) => id !== currentUserId)
      || (chat?.id?.startsWith('c-') ? chat.id.replace('c-', '').split('-').find((id) => id !== currentUserId) : null);

    setReportTarget({
      reportedUserId: targetId,
      messageId: null,
      mediaUrl: null,
      messageText: null,
      isMessageReport: false,
    });
    setTimeout(() => {
      setIsReportModalOpen(true);
    }, 120);
  }, [chat?.id, chat?.participants, chat?.profileId, currentUserId, otherUserId]);

  const handleOpenReportMessage = useCallback((item) => {
    setActionMessage(null);
    const targetId = otherUserId
      || item?.senderId
      || chat?.profileId
      || chat?.participants?.find((id) => id !== currentUserId)
      || (chat?.id?.startsWith('c-') ? chat.id.replace('c-', '').split('-').find((id) => id !== currentUserId) : null);

    setReportTarget({
      reportedUserId: targetId,
      messageId: item?.id,
      mediaUrl: item?.mediaUrl || null,
      messageText: item?.text || null,
      isMessageReport: true,
    });
    setTimeout(() => {
      setIsReportModalOpen(true);
    }, 120);
  }, [chat?.id, chat?.participants, chat?.profileId, currentUserId, otherUserId]);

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

  // Call-back from a call history bubble. Latest chat/permission are read from a ref so the
  // handler stays stable and the memoized message rows do not re-render on every chat update.
  const callTargetRef = useRef({ chat: null, canCall: false });
  useEffect(() => {
    callTargetRef.current = { chat, canCall };
  });
  const handleCallPress = useCallback((type) => {
    const { chat: target, canCall: allowed } = callTargetRef.current;
    if (!allowed || !target) return;
    if (type === 'video') startVideoCall(target, target.id);
    else startVoiceCall(target, target.id);
  }, [startVideoCall, startVoiceCall]);

  const handleOpenPartnerProfile = useCallback(() => {
    if (otherUserId) {
      router.push({
        pathname: '/discover-profile',
        params: { profileId: otherUserId, id: otherUserId, viewOnly: 'true' },
      });
    }
  }, [otherUserId]);

  // The server checks the same entitlement before restoring, so read it from
  // membership rather than the profile (which never carried a plus flag).
  const isPlus = Boolean(useMembership().plus);
  const [petSheetOpen, setPetSheetOpen] = useState(false);

  const handleQuickSpark = useCallback(async (kind = 'feed') => {
    if (!chat?.id) return;
    try {
      void Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Medium);
      await sendMessage(chat.id, pickSparkMessage(kind));
      void Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      console.warn('[QuickSpark] Error:', err);
      showAlert('ป้อนไฟไม่สำเร็จ', 'ส่งข้อความไม่ได้ในขณะนี้ ลองอีกครั้งนะ');
    }
  }, [chat?.id, sendMessage]);

  const handleRestoreStreak = useCallback(async () => {
    if (!chat?.id) return;
    try {
      void Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Medium);
      const res = await restoreChatStreak(chat.id);
      if (!res?.restored) {
        showAlert('กู้ไฟไม่สำเร็จ', 'ยังกู้ไฟไม่ได้ในขณะนี้ ลองใหม่อีกครั้งภายหลัง');
        return;
      }
      void Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
      showAlert('ปลุกน้องไฟสำเร็จ! 🔥', `ไฟกลับมาเป็น ${res.restoredStreak} วันแล้ว (เหลือสิทธิ์กู้เดือนนี้ ${res.restoresRemaining} ครั้ง)`);
    } catch (err) {
      showAlert('กู้ไฟไม่สำเร็จ', err?.message || 'ไม่สามารถกู้ไฟได้ในขณะนี้');
    }
  }, [chat?.id]);

  const handleStreakAction = useCallback((kind) => (
    kind === 'restore' ? handleRestoreStreak() : handleQuickSpark(kind)
  ), [handleQuickSpark, handleRestoreStreak]);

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
  const isMeetupDateExpired = useMemo(
    () => (!isAcceptedByMe && partnerMeetup ? isMeetupExpired(partnerMeetup) : false),
    [isAcceptedByMe, partnerMeetup]
  );
  const cancelCheck = useMemo(
    () => (partnerMeetup ? canCancelMeetup(partnerMeetup) : { allowed: true }),
    [partnerMeetup]
  );

  const handleToggleAcceptMeetup = async () => {
    if (!chat?.id || !otherUserId || !partnerMeetup) return;
    if (!isAcceptedByMe && isMeetupDateExpired) {
      showAlert('ไม่สามารถตอบรับได้', 'นัดหมายนี้เลยกำหนดเวลาแล้ว ไม่สามารถตอบรับได้', { tone: 'warning' });
      return;
    }
    if (isAcceptedByMe && !cancelCheck.allowed) {
      showAlert('ไม่สามารถยกเลิกได้', cancelCheck.reason || 'ไม่อนุญาตให้ยกเลิกก่อนวันนัดจริง 1 วัน', { tone: 'warning' });
      return;
    }
    try {
      await toggleMeetupAcceptanceInChat(chat.id, targetHostId, partnerMeetup.name || 'จุดนัดพบ', partnerMeetup);
    } catch (e) {
      console.warn('toggle meetup acceptance warning:', e?.message || e);
      showAlert('เกิดข้อผิดพลาด', e?.message || 'ไม่สามารถดำเนินการได้', { tone: 'danger' });
    }
  };

  const scrollToLatest = useCallback((animated = false, force = false) => {
    if (!listRef.current) return;
    const allowAnimated = Boolean(animated && bottomAnchoredRef.current && isListAnchoredRef.current);
    const run = () => {
      try {
        listRef.current?.scrollToEnd({ animated: allowAnimated });
      } catch (_) {
        try {
          listRef.current?.scrollToOffset({ offset: 999999, animated: allowAnimated });
        } catch (_) {}
      }
      bottomAnchoredRef.current = true;
    };
    run();
    if (force) {
      requestAnimationFrame(run);
    }
  }, []);

  const handleScroll = useCallback((event) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    const distanceFromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y;
    const isScrolledUp = distanceFromBottom > 100;
    isNearBottomRef.current = !isScrolledUp;
    if (!isScrolledUp) {
      setNewMessagesBelow(0);
    }
    setShowScrollBottom(isScrolledUp);

    if (contentOffset.y < 80 && hasMoreOlder && !isLoadingOlder) {
      loadOlderMessages();
    }
  }, [hasMoreOlder, isLoadingOlder, loadOlderMessages]);

  const handleContentSizeChange = useCallback(() => {
    if (!bottomAnchoredRef.current) {
      try {
        listRef.current?.scrollToEnd({ animated: false });
      } catch (_) {
        try {
          listRef.current?.scrollToOffset({ offset: 999999, animated: false });
        } catch (_) {}
      }
      bottomAnchoredRef.current = true;
      setIsListAnchored(true);
      return;
    }
    if (isNearBottomRef.current) {
      try {
        listRef.current?.scrollToEnd({ animated: false });
      } catch (_) {
        try {
          listRef.current?.scrollToOffset({ offset: 999999, animated: false });
        } catch (_) {}
      }
    }
  }, []);

  const handleListLayout = useCallback(() => {
    if (!bottomAnchoredRef.current) {
      try {
        listRef.current?.scrollToEnd({ animated: false });
      } catch (_) {
        try {
          listRef.current?.scrollToOffset({ offset: 999999, animated: false });
        } catch (_) {}
      }
      bottomAnchoredRef.current = true;
      setIsListAnchored(true);
    } else if (isNearBottomRef.current) {
      try {
        listRef.current?.scrollToEnd({ animated: false });
      } catch (_) {
        try {
          listRef.current?.scrollToOffset({ offset: 999999, animated: false });
        } catch (_) {}
      }
    }
  }, []);

  const handleScrollToIndexFailed = useCallback((info) => {
    const wait = new Promise((resolve) => setTimeout(resolve, 80));
    wait.then(() => {
      try {
        listRef.current?.scrollToIndex({
          index: info.index,
          animated: true,
          viewPosition: 0.5,
        });
      } catch (_) {
        listRef.current?.scrollToOffset({
          offset: Math.max(0, info.index * 70),
          animated: true,
        });
      }
    });
  }, []);

  const handleListTouchStart = useCallback(() => {
    setIsMediaPickerOpen((open) => (open ? false : open));
    setIsGiphyPickerOpen((open) => (open ? false : open));
  }, []);

  useEffect(() => {
    Animated.timing(scrollAnim, {
      toValue: showScrollBottom ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [showScrollBottom, scrollAnim]);

  useEffect(() => {
    setInputText('');
    setReplyingTo(null);
    setEditingMessage(null);
    setSending(false);
    setShowAllMessageTimes(false);
    setShowScrollBottom(false);
    setNewMessagesBelow(0);
    isNearBottomRef.current = true;
    bottomAnchoredRef.current = false;
    initialMessagesReadyRef.current = false;
    lastSeenMessageIdRef.current = null;
    setIsListAnchored(false);
    if (allMessageTimesTimerRef.current) {
      clearTimeout(allMessageTimesTimerRef.current);
      allMessageTimesTimerRef.current = null;
    }
    scrollToLatest(false, true);

    const safetyTimer = setTimeout(() => {
      if (!bottomAnchoredRef.current) {
        try {
          listRef.current?.scrollToEnd({ animated: false });
        } catch (_) {}
        bottomAnchoredRef.current = true;
      }
      setIsListAnchored(true);
    }, 80);

    return () => clearTimeout(safetyTimer);
  }, [chat?.id, scrollToLatest]);

  useEffect(() => () => {
    if (allMessageTimesTimerRef.current) clearTimeout(allMessageTimesTimerRef.current);
  }, []);

  useEffect(() => {
    if (!latestMessageId) {
      setIsListAnchored(true);
      return;
    }
    if (scopedDirectMessages === null || !initialMessagesReadyRef.current) {
      // The list may first contain cached messages and then be replaced by
      // the initial direct snapshot. Never animate that hydration pass.
      scrollToLatest(false, true);
      lastSeenMessageIdRef.current = latestMessageId;
      if (scopedDirectMessages !== null) {
        initialMessagesReadyRef.current = true;
      }
      return;
    }
    if (lastSeenMessageIdRef.current === latestMessageId) {
      return;
    }
    lastSeenMessageIdRef.current = latestMessageId;

    if (isNearBottomRef.current) {
      // New messages while already viewing the bottom — soft animate is OK.
      scrollToLatest(true, false);
    } else {
      setNewMessagesBelow((prev) => prev + 1);
    }
  }, [latestMessageId, scopedDirectMessages, scrollToLatest]);

  // Scroll to bottom on keyboard show to lift messages with keyboard
  useEffect(() => {
    const onKeyboardShow = () => {
      if (isNearBottomRef.current) {
        scrollToLatest(true, true);
      }
    };

    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      onKeyboardShow
    );
    const showSubAndroid = Platform.OS === 'android'
      ? Keyboard.addListener('keyboardDidShow', onKeyboardShow)
      : null;

    return () => {
      showSub.remove();
      if (showSubAndroid) showSubAndroid.remove();
    };
  }, [scrollToLatest]);

  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const highlightTimerRef = useRef(null);

  useEffect(() => () => {
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
  }, []);

  const handleScrollToMessage = useCallback((targetId) => {
    if (!targetId) return;
    const index = effectiveMessages.findIndex((m) => m.id === targetId);
    if (index !== -1 && listRef.current) {
      try {
        listRef.current.scrollToIndex({
          index,
          animated: true,
          viewPosition: 0.5,
        });
      } catch (_) {
        listRef.current.scrollToOffset({
          offset: Math.max(0, index * 70),
          animated: true,
        });
      }

      // Re-trigger bounce and highlight even if tapping the same reply repeatedly
      setHighlightedMessageId(null);
      requestAnimationFrame(() => {
        setHighlightedMessageId(targetId);
      });

      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => {
        setHighlightedMessageId(null);
        highlightTimerRef.current = null;
      }, 2000);
    }
  }, [effectiveMessages]);

  const handlePickImage = useCallback(() => {
    Keyboard.dismiss();
    setIsGiphyPickerOpen(false);
    setIsMediaPickerOpen((prev) => !prev);
  }, []);

  const handleStartRecording = useCallback(async () => {
    Keyboard.dismiss();
    setIsMediaPickerOpen(false);
    setIsGiphyPickerOpen(false);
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

  const handleTogglePreviewPlay = useCallback(() => {
    if (!previewPlayer) return;
    try {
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

    const replySnapshot = replyingTo;
    setReplyingTo(null);

    // Optimistic: show voice message in chat immediately with local URI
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
      replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
    };
    setLocalPendingMediaMessages((prev) => [...prev, optimisticAudio]);
    scrollToLatest(true, true);

    try {
      setUploadingMedia(true);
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
        replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
      });
      scrollToLatest(true, true);
    } catch (err) {
      showAlert('ส่งข้อความเสียงไม่สำเร็จ', err.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
    } finally {
      setLocalPendingMediaMessages((prev) => prev.filter((m) => m.id !== tempId));
      setUploadingMedia(false);
    }
  }, [chat?.id, currentUserId, isPreviewPlaying, isRecordingAudio, previewPlayer, recordedAudio, recordingSeconds, replyingTo, scrollToLatest, sendMessage]);

  const handleSendVideo = useCallback(async (asset, mode, caption = '') => {
    if (!chat?.id || !currentUserId) throw new Error('ห้องแชตยังไม่พร้อมส่งวิดีโอ');
    if (!asset.needsExport) validateChatVideo(asset, mode);
    const replySnapshot = replyingTo;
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
      replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
    };
    setLocalPendingMediaMessages((prev) => [...prev, optimisticVideo]);
    scrollToLatest(true, true);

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
        replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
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
      setSelectedImage(null);
      setInputText('');
      setIsMediaPickerOpen(false);
      setReplyingTo(null);
      scrollToLatest(true, true);
    } catch (error) {
      showAlert('ส่งรูปภาพไม่สำเร็จ', error.message || 'กรุณาลองอีกครั้ง', { tone: 'danger' });
    }
  }, [chat?.id, enqueueImages, replyingTo, scrollToLatest]);

  const handleSendGif = useCallback(
    async (gif) => {
      if (!gif?.url || !chat?.id) return;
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
      scrollToLatest(true, true);

      try {
        await sendMessage(chat.id, '[GIF]', {
          mediaType: 'image',
          mediaUrl: gif.url,
          clientMessageId: tempId,
          replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
        });
        scrollToLatest(true, true);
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
      const optimisticMessage = {
        id: tempId,
        sender: 'me',
        senderId: currentUserId,
        text: plaintext,
        createdAt: Date.now(),
        time: Date.now(),
        ...trackFields,
        pendingSync: true,
        replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
      };

      setLocalPendingMediaMessages((prev) => [...prev, optimisticMessage]);
      scrollToLatest(true, true);

      try {
        await sendMessage(chat.id, plaintext, {
          ...trackFields,
          clientMessageId: tempId,
          replyTo: replySnapshot ? createReplySnapshot(replySnapshot) : undefined,
        });
        scrollToLatest(true, true);
      } catch (err) {
        showAlert('ส่งเพลงไม่สำเร็จ', err?.message || 'กรุณาลองใหม่อีกครั้ง', { tone: 'danger' });
      } finally {
        setLocalPendingMediaMessages((prev) => prev.filter((m) => m.id !== tempId));
      }
    },
    [chat?.id, currentUserId, replyingTo, scrollToLatest, sendMessage]
  );

  const handleOpenCamera = useCallback(async () => {
    Keyboard.dismiss();
    setIsMediaPickerOpen(false);
    setIsGiphyPickerOpen(false);
    setIsSpotifyPickerOpen(false);
    setCameraOpen(true);
  }, []);

  const handleSend = async () => {
    if (editingMessage) {
      const editScope = editScopeRef.current;
      const editTarget = editingMessage;
      const trimmed = inputText.trim();
      const msgDate = toDate(editTarget.createdAt || editTarget.time);
      if (!msgDate || (Date.now() - msgDate.getTime() > 5 * 60 * 1000)) {
        showAlert('ไม่สามารถแก้ไขได้', 'ข้อความนี้ถูกส่งเกิน 5 นาทีแล้ว', { tone: 'warning' });
        handleCancelEdit();
        return;
      }
      if (!trimmed || trimmed === editTarget.text) {
        handleCancelEdit();
        return;
      }
      setSending(true);
      try {
        await editMessageInChat(chat.id, editTarget.id, trimmed, editTarget);
        if (editScopeRef.current === editScope && editDraftRef.current?.id === editTarget.id
          && editDraftRef.current.text.trim() === trimmed) handleCancelEdit();
      } catch (error) {
        if (!editScope || editScopeRef.current !== editScope) return;
        console.error('edit message error:', error);
        showAlert('แก้ไขข้อความไม่สำเร็จ', error?.message || 'เกิดข้อผิดพลาดในการแก้ไขข้อความ', { tone: 'danger' });
      } finally {
        setSending(false);
      }
      return;
    }

    if (selectedImage?.uri) {
      await handleSendImage(selectedImage.uris || selectedImage.uri, inputText);
      return;
    }
    const trimmed = inputText.trim();
    if (!trimmed || sending || uploadingMedia || !chat?.id || !isMatchActive) return;

    const wasNearBottom = isNearBottomRef.current;
    if (wasNearBottom) {
      isNearBottomRef.current = true;
      setShowScrollBottom(false);
      setNewMessagesBelow(0);
    }
    setSending(true);
    setInputText('');
    setShowQuickEmoji(false);
    const replySnapshot = replyingTo;
    setReplyingTo(null);
    if (wasNearBottom) scrollToLatest(true, true);
    try {
      await sendMessage(chat.id, trimmed, replySnapshot ? {
        replyTo: createReplySnapshot(replySnapshot),
      } : {});
      if (wasNearBottom) scrollToLatest(true, true);
      AnalyticsManager.track('chat_message_sent', {
        encryption: 'E2EE_nacl',
        recipient: '[MASKED_PII]',
        has_reply: Boolean(replySnapshot),
      });
    } catch (error) {
      setInputText(trimmed);
      setReplyingTo(replySnapshot);
      if (error?.code === 'E2EE_KEY_MISSING' || error?.code === 'E2EE_KEY_UNAVAILABLE') {
        showAlert('ยังส่งไม่สำเร็จ', error.message || 'กำลังเชื่อมกุญแจเข้ารหัส ลองส่งอีกครั้งได้เลย', { tone: 'warning' });
      }
    } finally {
      setSending(false);
    }
  };

  const replyMessagesById = useMemo(() => new Map(effectiveMessages.map(message => [message.id, message])), [effectiveMessages]);
  const renderMessage = useCallback(({ item, index }) => {
    if (item.imageOutbox) return <ChatImageUploadBubble item={item} />;
    item = resolveMessageReply(item, replyMessagesById);
    const previousMessage = effectiveMessages[index - 1];
    const currentMessageDate = toDate(messageTimestamp(item));
    const previousMessageDate = previousMessage ? toDate(messageTimestamp(previousMessage)) : null;
    const showDay = index === 0
      || !currentMessageDate
      || !previousMessageDate
      || currentMessageDate.toDateString() !== previousMessageDate.toDateString();

    return (
      <ChatMessageItem
        chat={chat}
        currentUserId={currentUserId}
        colors={colors}
        index={index}
        isActionActive={actionMessage?.id === item.id}
        isHighlighted={highlightedMessageId === item.id}
        isLatest={index === effectiveMessages.length - 1}
        item={item}
        onCallPress={handleCallPress}
        onOpenProfile={handleOpenPartnerProfile}
        onPreviewImage={handlePreviewImage}
        onQuickReact={handleQuickReact}
        onReply={handleReply}
        onScrollToMessage={handleScrollToMessage}
        onShowReactionDetails={handleShowReactionDetails}
        onSelectMessage={handleSelectMessage}
        otherReadAt={otherReadAt}
        otherUnread={chat?.unreadCounts?.[otherUserId]}
        otherUserId={otherUserId}
        hasReadReceipts={isPlus}
        showAllMessageTimes={showAllMessageTimes}
        showDay={showDay}
        styles={styles}
        timeDragAnim={timeDragAnim}
      />
    );
  }, [actionMessage?.id, highlightedMessageId, chat, currentUserId, colors, effectiveMessages, replyMessagesById, handleCallPress, handleOpenPartnerProfile, handlePreviewImage, handleQuickReact, handleScrollToMessage, handleSelectMessage, handleShowReactionDetails, otherReadAt, otherUserId, isPlus, handleReply, showAllMessageTimes, styles, timeDragAnim]);

  if (!chat) {
    return (
      <SafeAreaView style={styles.roomContainer}>
        <View style={styles.roomHeader}>
          <Pressable accessibilityLabel="ย้อนกลับ" hitSlop={5} onPress={onBack} style={styles.backButton}>
            <FeatureIcon color={colors.ink} name="chevron.left" size={23} />
          </Pressable>
          <Text style={styles.roomName}>ไม่พบห้องสนทนา</Text>
        </View>
        <View style={styles.emptyRoom}>
          <Text style={styles.emptyTitle}>ไม่พบห้องสนทนา</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.roomContainer}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
        style={{ flex: 1 }}
      >
        <View style={styles.roomHeader}>
          <Pressable accessibilityLabel="ย้อนกลับ" hitSlop={5} onPress={onBack} style={styles.backButton}>
            <FeatureIcon color={colors.ink} name="chevron.left" size={23} />
          </Pressable>
          <Pressable
            accessibilityLabel={`ดูโปรไฟล์ของ ${chat.name}`}
            accessibilityRole="button"
            onPress={handleOpenPartnerProfile}
            style={({ pressed }) => [styles.headerPartnerPressable, pressed && styles.pressed]}
          >
            <Avatar avatarColor={chat.avatarColor} cacheScope={chat.profileId} cacheVersion={chat.participantProfiles?.[chat.profileId]?.avatarRevision} colors={colors} emoji={chat.avatar} size={44} uri={chat.avatarUri} />
            <View style={styles.roomIdentity}>
              <View style={styles.headerNameRow}>
                <Text numberOfLines={1} style={styles.roomName}>{chat.name}</Text>
                <ChatStreakBadge animated compact onPress={() => setPetSheetOpen(true)} streak={chat?.streak} />
              </View>
              <Text numberOfLines={1} style={styles.roomSubtitle}>{presence.label || chat.subtitle || 'เพื่อนใน CampusMate'}</Text>
            </View>
          </Pressable>
          <View style={styles.headerRightActions}>
            {activeCall && activeCall.conversationId === chat?.id && (activeCall.status === 'calling' || activeCall.status === 'ringing') && activeCall.callerId !== currentUserId ? (
              <Pressable
                accessibilityLabel="เข้าร่วมการโทร"
                accessibilityRole="button"
                onPress={() => acceptCall()}
                style={styles.headerJoinCallPill}
              >
                <FeatureIcon color="#FFFFFF" name="phone.fill" size={13} />
                <Text style={styles.headerJoinCallText}>เข้าร่วม</Text>
              </Pressable>
            ) : null}
            {canCall ? (
              <ChatCallMenuButton
                colors={colors}
                onVideoCall={() => startVideoCall(chat, chat?.id)}
                onVoiceCall={() => startVoiceCall(chat, chat?.id)}
                style={styles.headerCallBtn}
              />
            ) : null}
            <Pressable
              accessibilityLabel="ตั้งค่าแชต"
              accessibilityRole="button"
              hitSlop={5}
              onPress={() => setIsSettingsOpen(true)}
              style={({ pressed }) => [styles.headerMoreBtn, pressed && styles.pressed]}
            >
              <FeatureIcon color={colors.ink} name="ellipsis" size={18} />
            </Pressable>
          </View>
        </View>

        {partnerMeetup && showPinnedMeetup ? (
          <View style={styles.pinnedMeetupContainer}>
            <NativeCard style={[styles.chatMeetupCard, !isBannerExpanded && styles.chatMeetupCardCompact]}>
              <View style={styles.chatMeetupHeader}>
                <Pressable
                  onPress={() => setIsBannerExpanded((curr) => !curr)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flex: 1 }}
                >
                  <View style={styles.chatMeetupIcon}>
                    <FeatureIcon color={colors.primary} name="mappin.and.ellipse" size={14} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.chatMeetupEyebrow}>นัดหมาย</Text>
                      {meetupStats?.isFull ? (
                        <View style={styles.chatMeetupFullBadge}>
                          <Text style={styles.chatMeetupFullText}>เต็ม</Text>
                        </View>
                      ) : (
                        <View style={styles.chatMeetupOpenBadge}>
                          <Text style={styles.chatMeetupOpenText}>{meetupStats ? `${meetupStats.acceptedCount}/${meetupStats.maxPeople} คน` : ''}</Text>
                        </View>
                      )}
                    </View>
                    <Text numberOfLines={1} style={styles.chatMeetupTitle}>{partnerMeetup.name}</Text>
                    {!isBannerExpanded && partnerMeetup.schedule?.date ? (
                      <Text numberOfLines={1} style={styles.chatMeetupCompactTime}>
                        {formatReadableDate(partnerMeetup.schedule.date)}
                        {partnerMeetup.schedule?.startTime && partnerMeetup.schedule?.endTime ? ` · ${partnerMeetup.schedule.startTime}–${partnerMeetup.schedule.endTime} น.` : ''}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Pressable
                    disabled={chat.encryptionPending || (!isAcceptedByMe && (isMeetupDateExpired || meetupStats?.isFull))}
                    onPress={isMeetupDateExpired ? () => showAlert('ไม่สามารถตอบรับได้', 'นัดหมายนี้เลยกำหนดเวลาแล้ว ไม่สามารถตอบรับได้', { tone: 'warning' }) : handleToggleAcceptMeetup}
                    style={({ pressed }) => [
                      styles.chatMeetupMiniBtn,
                      isAcceptedByMe && styles.chatMeetupMiniBtnAccepted,
                      !isAcceptedByMe && (isMeetupDateExpired || meetupStats?.isFull) && styles.chatMeetupMiniBtnDisabled,
                      pressed && !isMeetupDateExpired && styles.pressed,
                    ]}
                  >
                    <FeatureIcon
                      color="#FFFFFF"
                      name={isAcceptedByMe ? 'checkmark.circle.fill' : (isMeetupDateExpired ? 'clock.badge.xmark' : (meetupStats?.isFull ? 'xmark.circle' : 'person.badge.plus'))}
                      size={12}
                    />
                    <Text style={styles.chatMeetupMiniBtnText}>
                      {isAcceptedByMe ? 'ตอบรับแล้ว' : (isMeetupDateExpired ? 'เลยกำหนดแล้ว' : (meetupStats?.isFull ? 'เต็ม' : 'ยอมรับ'))}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setIsBannerExpanded((curr) => !curr)}
                    style={styles.expandToggleBtn}
                  >
                    <FeatureIcon
                      color={colors.inkSoft}
                      name={isBannerExpanded ? 'chevron.up' : 'chevron.down'}
                      size={13}
                    />
                  </Pressable>
                </View>
              </View>

              {isBannerExpanded ? (
                <View style={styles.chatMeetupExpandedBody}>
                  <View style={styles.chatMeetupMeta}>
                    {partnerMeetup.schedule?.date ? (
                      <View style={styles.chatMeetupInfoRow}>
                        <FeatureIcon color={colors.inkSoft} name="calendar" size={13} />
                        <Text style={styles.chatMeetupTime}>
                          วันที่: {formatReadableDate(partnerMeetup.schedule.date)}
                        </Text>
                      </View>
                    ) : null}

                    {partnerMeetup.schedule?.startTime && partnerMeetup.schedule?.endTime ? (
                      <View style={styles.chatMeetupInfoRow}>
                        <FeatureIcon color={colors.inkSoft} name="clock" size={13} />
                        <Text style={styles.chatMeetupTime}>
                          เวลา: {partnerMeetup.schedule.startTime} – {partnerMeetup.schedule.endTime} น.
                        </Text>
                      </View>
                    ) : null}

                    {meetupStats ? (
                      <View style={styles.chatMeetupInfoRow}>
                        <FeatureIcon color={colors.inkSoft} name="person.2.fill" size={13} />
                        <Text style={styles.chatMeetupCount}>
                          ผู้เข้าร่วม: {meetupStats.acceptedCount}/{meetupStats.maxPeople} คน
                        </Text>
                      </View>
                    ) : null}

                    {isAcceptedByMe && !cancelCheck.allowed ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                        <FeatureIcon color={colors.inkSoft} name="lock.fill" size={12} />
                        <Text style={{ fontSize: 11, color: colors.inkSoft }}>
                          ไม่อนุญาตให้ยกเลิกก่อนวันนัดจริง 1 วัน
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <Pressable
                    disabled={chat.encryptionPending || (!isAcceptedByMe && (isMeetupDateExpired || meetupStats?.isFull))}
                    onPress={isMeetupDateExpired ? () => showAlert('ไม่สามารถตอบรับได้', 'นัดหมายนี้เลยกำหนดเวลาแล้ว ไม่สามารถตอบรับได้', { tone: 'warning' }) : handleToggleAcceptMeetup}
                    style={({ pressed }) => [
                      styles.chatMeetupBtn,
                      isAcceptedByMe && styles.chatMeetupBtnAccepted,
                      !isAcceptedByMe && (isMeetupDateExpired || meetupStats?.isFull) && styles.chatMeetupBtnDisabled,
                      pressed && !isMeetupDateExpired && styles.pressed,
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <FeatureIcon
                        color="#FFFFFF"
                        name={isAcceptedByMe ? 'checkmark.circle.fill' : (isMeetupDateExpired ? 'clock.badge.xmark' : (meetupStats?.isFull ? 'xmark.circle' : 'person.badge.plus'))}
                        size={16}
                      />
                      <Text style={[styles.chatMeetupBtnText, isAcceptedByMe && styles.chatMeetupBtnTextAccepted]}>
                        {isAcceptedByMe ? 'ยอมรับนัดหมายแล้ว (แตะเพื่อยกเลิก)' : (isMeetupDateExpired ? 'นัดหมายนี้เลยกำหนดเวลาแล้ว' : (meetupStats?.isFull ? 'นัดหมายเต็มจำนวนแล้ว' : 'ยอมรับนัดหมาย'))}
                      </Text>
                    </View>
                  </Pressable>
                </View>
              ) : null}
            </NativeCard>
          </View>
        ) : null}

        <View style={styles.messageListWrapper}>
          <MessageTimeSwipeArea
            timeDragAnim={timeDragAnim}
            onReveal={revealAllMessageTimes}
            onHide={hideAllMessageTimes}
          >
            <FlatList
            contentContainerStyle={[styles.messageList, { paddingTop: 16, paddingBottom: 16, paddingHorizontal: 16 }]}
            style={{ flex: 1 }}
            data={effectiveMessages}
            keyExtractor={(item) => item.id}
            keyboardDismissMode="none"
            keyboardShouldPersistTaps="handled"
            onLayout={handleListLayout}
            onScroll={handleScroll}
            onContentSizeChange={handleContentSizeChange}
            onScrollToIndexFailed={handleScrollToIndexFailed}
            scrollEventThrottle={16}
            ListHeaderComponent={(
              <View>
                {isLoadingOlder ? (
                  <View style={{ paddingVertical: 10, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color={colors.primary} />
                  </View>
                ) : null}
                <MatchPairIntro me={profile} partner={partnerProfile} />
                <View style={chat.encryptionPending ? styles.e2eePendingBanner : styles.e2eeBanner}>
                  <FeatureIcon color={chat.encryptionPending ? '#A15C00' : '#9CA3AF'} name="lock.shield.fill" size={13} />
                  <Text style={chat.encryptionPending ? styles.e2eePendingText : styles.e2eeText}>
                    {chat.encryptionPending
                      ? 'กำลังเตรียมความปลอดภัยให้แชตนี้ ส่งข้อความได้เลย'
                      : 'แชตนี้เข้ารหัสแบบต้นทางถึงปลายทาง'}
                  </Text>
                </View>
              </View>
            )}
            ListEmptyComponent={
              scopedDirectMessages === null ? (
                <View style={styles.emptyRoom}>
                  <SkeletonRows count={4} avatarSize={36} label="กำลังโหลดข้อความ" />
                </View>
              ) : (
                <View style={styles.emptyRoom}>
                  <FeatureIcon color={colors.primary} name="hand.wave.fill" size={38} />
                  <Text style={styles.emptyTitle}>เริ่มทักทายได้เลย</Text>
                  <Text style={styles.emptyText}>ส่งข้อความแรกเพื่อเริ่มทำความรู้จักกัน</Text>
                </View>
              )
            }
            ref={listRef}
            renderItem={renderMessage}
            initialNumToRender={flatListPerf.initialNumToRender}
            maxToRenderPerBatch={flatListPerf.maxToRenderPerBatch}
            removeClippedSubviews={flatListPerf.removeClippedSubviews}
            showsVerticalScrollIndicator={false}
            onTouchStart={handleListTouchStart}
            updateCellsBatchingPeriod={flatListPerf.updateCellsBatchingPeriod}
            windowSize={flatListPerf.windowSize}
          />
          </MessageTimeSwipeArea>

          {showScrollBottom ? (
            <Animated.View
              style={[
                styles.scrollToBottomBtnContainer,
                {
                  opacity: scrollAnim,
                  transform: [
                    {
                      scale: scrollAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.6, 1],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Pressable
                accessibilityLabel="เลื่อนลงข้อความล่าสุด"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                onPress={() => {
                  isNearBottomRef.current = true;
                  setShowScrollBottom(false);
                  setNewMessagesBelow(0);
                  scrollToLatest(true, true);
                }}
                style={({ pressed }) => [
                  styles.scrollToBottomBtn,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.line,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <FeatureIcon color={colors.primary} name="chevron.down" size={20} />
                {newMessagesBelow > 0 ? (
                  <View style={[styles.scrollBadge, { backgroundColor: colors.primary }]}>
                    <Text style={styles.scrollBadgeText}>
                      {newMessagesBelow > 99 ? '99+' : newMessagesBelow}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            </Animated.View>
          ) : null}
        </View>

        {replyingTo ? (
          <View style={styles.replyComposer}>
            <View style={styles.replyComposerCopy}>
              <Text style={styles.replyComposerTitle}>ตอบกลับข้อความ</Text>
              <ReplyPreview reply={replyingTo} conversationId={chat?.id} currentUserId={currentUserId} color={colors.inkSoft} />
            </View>
            <Pressable accessibilityLabel="ยกเลิกการตอบกลับ" onPress={() => setReplyingTo(null)} style={styles.replyComposerClose}>
              <FeatureIcon color={colors.inkSoft} name="xmark" size={12} />
            </Pressable>
          </View>
        ) : null}

        {editingMessage ? (
          <View style={styles.replyComposer}>
            <View style={styles.replyComposerCopy}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <FeatureIcon color={colors.primary} name="pencil" size={13} />
                <Text style={[styles.replyComposerTitle, { color: colors.primary }]}>แก้ไขข้อความ</Text>
              </View>
              <Text numberOfLines={1} style={styles.replyComposerText}>{editingMessage.text}</Text>
            </View>
            <Pressable accessibilityLabel="ยกเลิกการแก้ไข" onPress={handleCancelEdit} style={styles.replyComposerClose}>
              <FeatureIcon color={colors.inkSoft} name="xmark" size={12} />
            </Pressable>
          </View>
        ) : null}

        {!isMatchActive ? (
          <View style={{
            padding: 16,
            backgroundColor: colors.card,
            borderTopWidth: 1,
            borderTopColor: colors.line,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Text style={{ fontSize: 13, color: colors.inkMuted, textAlign: 'center' }}>
              ไม่สามารถส่งข้อความได้เนื่องจากยกเลิกการแมตช์แล้ว ต้องแมตช์กันใหม่อีกครั้งจึงจะสนทนาต่อได้
            </Text>
          </View>
        ) : (
          <View style={styles.composerWrapper}>

            {/* Chat pet care strip (ระบบเติมไฟ + น้องไฟ) */}
            <StreakCareBar
              colors={colors}
              isDark={isDark}
              isPlus={isPlus}
              onAction={handleStreakAction}
              onOpenPet={() => setPetSheetOpen(true)}
              partnerName={chat?.name}
              streak={chat?.streak}
            />

            {/* Live Image Link Preview for URL typed or pasted in inputText */}
            {!selectedImage && inputText ? (() => {
              const pastedImgUrl = extractFirstImageUrl(inputText);
              if (!pastedImgUrl) return null;
              return (
                <View style={[styles.imagePreviewBar, { backgroundColor: colors.card, borderTopColor: colors.line }]}>
                  <Image source={{ uri: pastedImgUrl }} style={styles.imagePreviewThumb} />
                  <View style={styles.imagePreviewInfo}>
                    <Text style={[styles.imagePreviewTitle, { color: colors.ink }]}>ตรวจพบลิงก์รูปภาพ</Text>
                    <Text numberOfLines={1} style={[styles.imagePreviewSubtitle, { color: colors.inkSoft }]}>
                      แตะส่ง หรือแตะแก้ไขรูปภาพนี้
                    </Text>
                  </View>
                  <Pressable
                    accessibilityLabel="แก้ไขรูปภาพนี้"
                    hitSlop={8}
                    onPress={() => {
                      setEditingMedia(pastedImgUrl);
                      setEditingMediaUris([pastedImgUrl]);
                    }}
                    style={styles.imagePreviewEdit}
                  >
                    <FeatureIcon color={colors.primary} name="slider.horizontal.3" size={16} />
                  </Pressable>
                </View>
              );
            })() : null}

            {clipboardImageDetected && !selectedImage ? (
              <View style={[styles.clipboardBanner, { backgroundColor: colors.card, borderTopColor: colors.line }]}>
                <View style={styles.clipboardBannerLeft}>
                  <FeatureIcon color={colors.primary} name="doc.on.clipboard" size={18} />
                  <Text numberOfLines={1} style={[styles.clipboardBannerText, { color: colors.ink }]}>
                    ตรวจพบรูปภาพในคลิปบอร์ด
                  </Text>
                </View>
                <Pressable
                  accessibilityLabel="วางรูปภาพ"
                  onPress={async () => {
                    setClipboardImageDetected(false);
                    await handlePasteClipboardImage();
                  }}
                  style={[styles.clipboardPasteBtn, { backgroundColor: colors.primary }]}
                >
                  <Text style={styles.clipboardPasteBtnText}>วางรูปภาพ</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="ปิดการแจ้งเตือนคลิปบอร์ด"
                  onPress={() => setClipboardImageDetected(false)}
                  style={styles.clipboardCloseBtn}
                >
                  <FeatureIcon color={colors.inkSoft} name="xmark" size={16} />
                </Pressable>
              </View>
            ) : null}

            {selectedImage ? (
              <View style={[styles.imagePreviewBar, { backgroundColor: colors.card, borderTopColor: colors.line }]}>
                <Image source={{ uri: selectedImage.uri }} style={styles.imagePreviewThumb} />
                <View style={styles.imagePreviewInfo}>
                  <Text style={[styles.imagePreviewTitle, { color: colors.ink }]}>รูปภาพที่เลือก</Text>
                  <Text style={[styles.imagePreviewSubtitle, { color: colors.inkSoft }]}>แตะส่ง หรือพิมพ์คำอธิบายภาพ</Text>
                </View>
                <Pressable
                  accessibilityLabel="แก้ไขรูปภาพนี้"
                  hitSlop={8}
                  onPress={() => {
                    if (selectedImage?.uri) {
                      setEditingMedia(selectedImage.uri);
                      setEditingMediaUris(selectedImage.uris || [selectedImage.uri]);
                    }
                  }}
                  style={styles.imagePreviewEdit}
                >
                  <FeatureIcon color={colors.primary} name="slider.horizontal.3" size={16} />
                </Pressable>
                <Pressable
                  accessibilityLabel="ยกเลิกรูปภาพ"
                  hitSlop={8}
                  onPress={() => setSelectedImage(null)}
                  style={styles.imagePreviewClose}
                >
                  <FeatureIcon color={colors.inkSoft} name="xmark" size={16} />
                </Pressable>
              </View>
            ) : null}

            {showQuickEmoji ? (
              <View style={[styles.quickEmojiBar, { backgroundColor: colors.card, borderTopColor: colors.line }]}>
                <ScrollView
                  horizontal
                  keyboardShouldPersistTaps="always"
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.quickEmojiContent}
                >
                  {emojiPanelEmojis.map((emoji) => (
                    <Pressable
                      key={emoji}
                      onPress={() => {
                        void recordReactionUsage(emoji);
                        setInputText((prev) => (prev || '') + emoji);
                        inputRef.current?.focus();
                      }}
                      style={({ pressed }) => [styles.quickEmojiButton, pressed && styles.pressed]}
                    >
                      <Text style={styles.quickEmojiChar}>{emoji}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.composer}>
              {isRecordingAudio || recordedAudio ? (
                (() => {
                  const isStopping = !isRecordingAudio && Boolean(recordedAudio?.stopping);
                  return (
                  <View style={styles.voiceRecordingBarContainer}>
                  <Pressable
                    accessibilityLabel="ยกเลิกการบันทึกเสียง"
                    hitSlop={8}
                    onPress={handleCancelRecording}
                    style={({ pressed }) => [styles.voiceCancelCircleBtn, pressed && styles.pressed]}
                  >
                    <FeatureIcon color="#FFFFFF" name="xmark" size={16} />
                  </Pressable>

                  <View style={styles.voiceWaveCapsule}>
                    <Pressable
                      accessibilityLabel={
                        isRecordingAudio
                          ? 'หยุดบันทึกเสียงเพื่อฟังตัวอย่าง'
                          : isStopping
                          ? 'กำลังประมวลผล…'
                          : isPreviewPlaying
                          ? 'หยุดเล่น'
                          : 'ฟังตัวอย่างเสียง'
                      }
                      disabled={isStopping}
                      hitSlop={8}
                      onPress={isRecordingAudio ? handleStopToPreview : handleTogglePreviewPlay}
                      style={({ pressed }) => [styles.voiceControlWhiteCircle, isDark && styles.voiceControlWhiteCircleDark, pressed && styles.pressed]}
                    >
                      {isStopping ? (
                        <ActivityIndicator color={isDark ? '#FFFFFF' : '#3B5AFE'} size={14} />
                      ) : (
                        <FeatureIcon
                          color={isDark ? '#FFFFFF' : '#3B5AFE'}
                          name={isRecordingAudio ? 'square.fill' : (isPreviewPlaying ? 'pause.fill' : 'play.fill')}
                          size={isRecordingAudio ? 13 : 15}
                        />
                      )}
                    </Pressable>

                    <AudioWaveformBar
                      containerHeight={28}
                      isRecording={isRecordingAudio}
                      isPlaying={isPreviewPlaying}
                      levels={recordingLevels}
                      playProgress={previewProgress}
                    />

                    <View style={[styles.voiceDurationBadge, isDark && styles.voiceDurationBadgeDark]}>
                      <Text style={[styles.voiceDurationText, isDark && styles.voiceDurationTextDark]}>
                        {formatAudioDuration(isRecordingAudio ? recordingSeconds : (recordedAudio?.duration || recordingSeconds))}
                      </Text>
                    </View>
                  </View>

                  <Pressable
                    accessibilityLabel="ส่งข้อความเสียง"
                    disabled={uploadingMedia || isStopping}
                    hitSlop={8}
                    onPress={handleSendRecording}
                    style={({ pressed }) => [
                      styles.voiceSendCircleBtn,
                      (uploadingMedia || isStopping) && styles.sendDisabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    <FeatureIcon color="#FFFFFF" name="paperplane.fill" size={17} />
                  </Pressable>
                </View>
                  );
                })()
              ) : (
                <View style={styles.inputCapsule}>
                  <View collapsable={false} style={styles.capsulePlusLayer}>
                    <ChatPlusMenuButton
                      colors={colors}
                      onPhotos={handlePickImage}
                      onGif={() => {
                        Keyboard.dismiss();
                        setIsMediaPickerOpen(false);
                        setIsGiphyPickerOpen(true);
                      }}
                      onMusic={canUseSpotify ? () => {
                        Keyboard.dismiss();
                        stopActiveTrackPlayback();
                        setIsSpotifyPickerOpen(true);
                      } : undefined}
                      style={styles.capsuleSmileyBtn}
                    />
                  </View>

                  <TextInput
                    accessibilityLabel="พิมพ์ข้อความ"
                    autoCapitalize="sentences"
                    autoCorrect={true}
                    submitBehavior="newline"
                    contextMenuHidden={false}
                    maxLength={1000}
                    multiline
                    onChangeText={handleTextInputChange}
                    onFocus={() => {
                      isNearBottomRef.current = true;
                      setShowScrollBottom(false);
                      setNewMessagesBelow(0);
                      if (showQuickEmoji) setShowQuickEmoji(false);
                      if (isMediaPickerOpen) setIsMediaPickerOpen(false);
                      if (isGiphyPickerOpen) setIsGiphyPickerOpen(false);
                      scrollToLatest(true, true);
                    }}
                    placeholder={
                      selectedImage
                        ? 'เพิ่มคำอธิบายรูปภาพ...'
                        : 'พิมพ์ข้อความ...'
                    }
                    placeholderTextColor={colors.inkSoft}
                    keyboardAppearance={isDark ? 'dark' : 'light'}
                    cursorColor={colors.primary}
                    selectionColor={colors.primary}
                    ref={inputRef}
                    style={styles.capsuleTextInput}
                    value={inputText}
                  />

                  <View style={styles.capsuleTrailingContainer}>
                    {inputText.trim().length > 0 || selectedImage || replyingTo || editingMessage ? (
                      <Pressable
                        accessibilityLabel={editingMessage ? "บันทึกการแก้ไข" : "ส่งข้อความ"}
                        focusable={false}
                        disabled={sending || uploadingMedia || (!inputText.trim() && !selectedImage)}
                        onPress={handleSend}
                        style={({ pressed }) => [
                          styles.capsuleSendButton,
                          editingMessage && { backgroundColor: '#10B981' },
                          (sending || uploadingMedia || (!inputText.trim() && !selectedImage)) && styles.sendDisabled,
                          pressed && styles.pressed,
                        ]}
                      >
                        <FeatureIcon color="#FFFFFF" name={editingMessage ? "checkmark" : "paperplane.fill"} size={17} />
                      </Pressable>
                    ) : (
                      <View style={styles.capsuleActionsRow}>
                        <Pressable accessibilityLabel="เปิดกล้อง" onPress={handleOpenCamera} hitSlop={6} style={styles.capsuleActionIconBtn}><FeatureIcon color={colors.ink} name="camera.fill" size={22} /></Pressable>
                        <Pressable accessibilityLabel="ส่งข้อความเสียง" onPress={handleStartRecording} hitSlop={6} style={styles.capsuleActionIconBtn}><FeatureIcon color={colors.ink} name="mic" size={22} /></Pressable>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </View>
          </View>
        )}

        {cameraOpen && <ChatCameraModal recipientName={chat?.name} recipientAvatar={chat?.avatarUri}
          onClose={() => setCameraOpen(false)}
          onCapture={(asset) => { setCameraOpen(false); openMediaComposerDraft(asset); }} />}
        {mediaComposerDraft && <ChatMediaComposer asset={mediaComposerDraft} recipientName={chat?.name} recipientAvatar={chat?.avatarUri}
          onClose={() => setMediaComposerDraft(null)}
          onSend={(asset, mode) => asset.type === 'video'
            ? handleSendVideo(asset, mode, asset.caption)
            : handleSendImage(asset.uris || asset.uri, asset.caption, mode)} />}
        {videoDraft && <ChatVideoComposer asset={videoDraft} onSend={handleSendVideo} onClose={() => setVideoDraft(null)} />}
      {isMediaPickerOpen ? (
        <View style={{ height: MEDIA_PICKER_COLLAPSED_HEIGHT + (insets.bottom || 0) }} />
      ) : null}

        {isGiphyPickerOpen && (
          <ChatGiphyPickerSheet
            colors={colors}
            isDark={isDark}
            isOpen={isGiphyPickerOpen}
            onClose={() => setIsGiphyPickerOpen(false)}
            onSelectGif={handleSendGif}
            onSelectEmoji={(emoji) => {
              setInputText((prev) => (prev || '') + emoji);
            }}
          />
        )}
        {isSpotifyPickerOpen ? (
          <SpotifyTrackSearchSheet
            colors={colors}
            onClose={() => setIsSpotifyPickerOpen(false)}
            onSelect={handleSendTrack}
            subtitle="แตะเพื่อส่งเพลงในแชต"
            title="ส่งเพลง Spotify"
            visible
          />
        ) : null}
      </KeyboardAvoidingView>
      {isMediaPickerOpen ? (
        <ChatMediaPickerSheet
          onSelectGif={() => setIsGiphyPickerOpen(true)}
          onSelectMusic={canUseSpotify ? () => {
            stopActiveTrackPlayback();
            setIsSpotifyPickerOpen(true);
          } : undefined}
          overlay
          onSelectVideo={handlePickVideo}
          colors={{ ...colors, bg: colors.canvas }}
          isOpen={isMediaPickerOpen}
          onClose={() => setIsMediaPickerOpen(false)}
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
      ) : null}
      <ChatSettingsSheet
        chat={chat}
        currentUserId={currentUserId}
        colors={colors}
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
        partnerMeetup={partnerMeetup}
        showPinnedMeetup={showPinnedMeetup}
      />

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
        palette={{ accent: colors.primary, colors, isDark }}
      />
      <ChatPetSheet
        isPlus={isPlus}
        onAction={handleStreakAction}
        onClose={() => setPetSheetOpen(false)}
        partnerName={chat?.name}
        streak={chat?.streak}
        visible={petSheetOpen}
      />
      <ReportModal
        colors={colors}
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
        colors={colors}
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
    </SafeAreaView>
  );
}


function ImageLinkPreview({ imageUrl, onPreviewImage, mine, colors }) {
  const { width: screenWidth } = useWindowDimensions();
  const [loadError, setLoadError] = useState(false);
  const [aspectRatio, setAspectRatio] = useState(1.33);

  useEffect(() => {
    if (!imageUrl) return;
    Image.getSize(
      imageUrl,
      (w, h) => {
        if (w > 0 && h > 0) {
          setAspectRatio(Math.min(Math.max(w / h, 0.65), 1.85));
        }
      },
      () => setLoadError(true)
    );
  }, [imageUrl]);

  if (loadError) return null;

  const { width: cardWidth, height: cardHeight } = chatImageSize(screenWidth, aspectRatio);

  return (
    <Pressable
      accessibilityLabel="ดูรูปภาพจากลิงก์"
      onPress={() => onPreviewImage?.(imageUrl)}
      style={({ pressed }) => [
        {
          borderRadius: 14,
          overflow: 'hidden',
          marginBottom: 6,
          backgroundColor: mine ? 'rgba(0, 0, 0, 0.20)' : 'rgba(0, 0, 0, 0.05)',
          width: cardWidth,
          height: cardHeight,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: mine ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.08)',
        },
        pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] },
      ]}
    >
      <Image
        source={{ uri: imageUrl }}
        style={{ width: '100%', height: '100%' }}
        resizeMode="cover"
        onError={() => setLoadError(true)}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 5,
          right: 6,
          backgroundColor: 'rgba(0, 0, 0, 0.65)',
          borderRadius: 10,
          paddingHorizontal: 7,
          paddingVertical: 2.5,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 3.5,
        }}
      >
        <FeatureIcon color="#FFFFFF" name="photo" size={10} />
        <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '600' }}>รูปภาพจากลิงก์</Text>
      </View>
    </Pressable>
  );
}

const ChatMessageItem = React.memo(function ChatMessageItem({
  chat,
  currentUserId,
  colors,
  index,
  isActionActive,
  isHighlighted,
  isLatest,
  item,
  onCallPress,
  onOpenProfile,
  onPreviewImage,
  onQuickReact,
  onReply,
  onScrollToMessage,
  onShowReactionDetails,
  onSelectMessage,
  otherReadAt,
  otherUnread,
  otherUserId,
  hasReadReceipts = false,
  showAllMessageTimes,
  showDay,
  styles,
  timeDragAnim,
}) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!isLatest) return undefined;
    const timer = setInterval(() => setTick((value) => value + 1), 30000);
    return () => clearInterval(timer);
  }, [isLatest]);
  const bubbleRef = useRef(null);
  const lastTapAtRef = useRef(0);
  const doubleTapTimerRef = useRef(null);
  const longPressRef = useRef(false);
  const currentImageSizeRef = useRef(null);
  const currentRatioRef = useRef(null);
  const mine = item.sender === 'me' || (Boolean(currentUserId) && item.senderId === currentUserId);
  const peerId = otherUserId || chat?.profileId;
  const mediaViewedAt = usePeerMediaView(
    chat?.id,
    item.id,
    peerId,
    mine && isLatest && isProtectedMedia(item) && !item.pendingSync,
  );
  const { retryFailedMessage } = useAppActions();
  const statusText = formatStatusTime(item, mine, isLatest, otherReadAt, otherUnread, mediaViewedAt, hasReadReceipts);
  const { count: reactionCount, uniqueEmojis } = useMemo(
    () => getMessageReactionSummary(item.reactions),
    [item.reactions]
  );

  const bounceAnim = useRef(new Animated.Value(1)).current;
  const highlightAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isHighlighted) {
      bounceAnim.setValue(1);
      highlightAnim.setValue(0);
      Animated.parallel([
        Animated.sequence([
          Animated.timing(bounceAnim, {
            toValue: 1.09,
            duration: 180,
            easing: Easing.out(Easing.back(2.5)),
            useNativeDriver: true,
          }),
          Animated.timing(bounceAnim, {
            toValue: 0.96,
            duration: 140,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(bounceAnim, {
            toValue: 1.03,
            duration: 120,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(bounceAnim, {
            toValue: 1.0,
            duration: 100,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(highlightAnim, {
            toValue: 1,
            duration: 180,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.delay(650),
          Animated.timing(highlightAnim, {
            toValue: 0,
            duration: 800,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      ]).start();
    }
  }, [isHighlighted, bounceAnim, highlightAnim]);

  useEffect(() => () => {
    if (doubleTapTimerRef.current) clearTimeout(doubleTapTimerRef.current);
  }, []);

  const handleReplyFromSwipe = useCallback(() => {
    onReply?.(item);
  }, [item, onReply]);

  const replyPan = useMemo(() => Gesture.Pan()
    .activeOffsetX(16)
    .failOffsetY([-16, 16])
    .onEnd((e) => {
      if (e.translationX >= MESSAGE_TIME_REVEAL_THRESHOLD) {
        scheduleOnRN(handleReplyFromSwipe);
      }
    }), [handleReplyFromSwipe]);

  const rowDragStyle = useAnimatedStyle(() => {
    const drag = timeDragAnim ? timeDragAnim.get() : 0;
    return {
      transform: [{
        translateX: interpolate(drag, [-48, 0], [mine ? -44 : -8, 0], Extrapolation.CLAMP),
      }],
    };
  });

  const gutterStyle = useAnimatedStyle(() => {
    const drag = timeDragAnim ? timeDragAnim.get() : 0;
    return {
      opacity: interpolate(drag, [-32, -4, 0], [1, 0.15, 0], Extrapolation.CLAMP),
      transform: [{
        translateX: interpolate(drag, [-48, 0], [mine ? 0 : -36, 0], Extrapolation.CLAMP),
      }],
    };
  });

  const handleLongPress = (_event, mediaDetails) => {
    longPressRef.current = true;
    lastTapAtRef.current = 0;
    if (doubleTapTimerRef.current) clearTimeout(doubleTapTimerRef.current);
    const extraData = {
      imageSize: currentImageSizeRef.current,
      aspectRatio: currentRatioRef.current,
      ...mediaDetails,
    };
    if (mediaDetails?.layout) {
      onSelectMessage({ ...item, ...extraData });
      return;
    }
    if (bubbleRef.current?.measureInWindow) {
      bubbleRef.current.measureInWindow((x, y, width, height) => {
        onSelectMessage({
          ...item,
          ...extraData,
          layout: { x, y, width, height },
        });
      });
    } else {
      onSelectMessage({
        ...item,
        ...extraData,
      });
    }
  };

  const handlePress = () => {
    if (longPressRef.current) {
      longPressRef.current = false;
      return;
    }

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
  };

  return (
    <View>
      {showDay ? (
        <Text style={styles.dayDivider}>
          {toDate(messageTimestamp(item))?.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })}
        </Text>
      ) : null}
      <Reanimated.View
        style={[
          styles.messageRow,
          mine && styles.messageRowMine,
          rowDragStyle,
        ]}
      >
        {!mine ? (
          <Pressable
            accessibilityLabel={`ดูโปรไฟล์ของ ${chat.name}`}
            accessibilityRole="button"
            hitSlop={6}
            onPress={onOpenProfile}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <Avatar avatarColor={chat.avatarColor} cacheScope={chat.profileId} cacheVersion={chat.participantProfiles?.[chat.profileId]?.avatarRevision} colors={colors} emoji={chat.avatar} size={28} uri={chat.avatarUri} />
          </Pressable>
        ) : null}
        <View style={[styles.messageGroup, mine && styles.messageGroupMine]}>
          <View style={[styles.messageContentRow, mine && styles.messageContentRowMine]}>
            <View style={[styles.messageStack, mine ? styles.messageStackMine : styles.messageStackOther]}>
              <Animated.View style={[styles.messageBubbleWithReaction, isActionActive && { opacity: 0 }, { transform: [{ scale: bounceAnim }] }]}>
              <GestureDetector gesture={replyPan}>
              <Pressable
                ref={bubbleRef}
                delayLongPress={220}
                onLongPress={handleLongPress}
                onPress={handlePress}
                onPressIn={() => {
                  longPressRef.current = false;
                }}
                style={({ pressed }) => {
                  const hasImageMedia = Boolean(
                    (item.mediaUrl || (Array.isArray(item.mediaUrls) && item.mediaUrls.length > 0)) &&
                    (item.mediaType === 'image' || item.mediaType === 'gif' || item.mediaType === 'video' || !item.mediaType)
                  );
                  return [
                    styles.bubble,
                    mine ? styles.myBubble : styles.theirBubble,
                    hasImageMedia && styles.imageBubble,
                    (Array.isArray(item.mediaUrls) && item.mediaUrls.length > 1) && styles.stackedImageBubble,
                    item.mediaType === 'call' && styles.callBubbleWrapper,
                    item.mediaType === 'track' && [styles.trackBubbleWrapper, mine && styles.trackBubbleWrapperMine],
                    pressed && styles.pressed,
                  ];
                }}
              >
                {item.forwarded ? <Text style={[styles.forwardedBubbleLabel, mine && styles.forwardedBubbleLabelMine]}>ส่งต่อ</Text> : null}
                {item.replyTo ? (
                  <Pressable
                    hitSlop={4}
                    onPress={() => {
                      const targetId = item.replyTo?.id || item.replyTo?.messageId;
                      if (targetId) onScrollToMessage?.(targetId);
                    }}
                    style={({ pressed }) => [
                      styles.replyBubble,
                      mine && styles.replyBubbleMine,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <FeatureIcon color={mine ? 'rgba(255,255,255,0.7)' : colors.inkSoft} name="arrowshape.turn.up.left.fill" size={10} />
                      <ReplyPreview reply={item.replyTo} conversationId={chat?.id} currentUserId={currentUserId} color={mine ? "#FFFFFF" : colors.inkSoft} />
                    </View>
                  </Pressable>
                ) : null}

                {/* Call Message Card */}
                {item.mediaType === 'call' ? (
                  <CallMessageBubble
                    colors={colors}
                    item={item}
                    mine={mine}
                    onCallPress={onCallPress}
                  />
                ) : null}

                {/* Voice Message */}
                {item.mediaType === 'video' && item.mediaUrl ? <ChatVideoBubble onLongPress={handleLongPress} item={item} conversationId={chat?.id} currentUserId={currentUserId} otherUserId={peerId} mine={mine} /> : null}
                {item.mediaType === 'image' && item.viewMode && item.viewMode !== 'chat' && item.mediaUrl ? <ChatProtectedImageBubble onLongPress={handleLongPress} item={item} conversationId={chat?.id} currentUserId={currentUserId} otherUserId={peerId} mine={mine} /> : null}
                {item.mediaType === 'audio' || item.audioUrl ? (
                  <VoiceMessageBubble
                    audioUrl={item.audioUrl || item.mediaUrl}
                    colors={colors}
                    conversationId={chat?.id}
                    duration={item.audioDuration}
                    isUploading={Boolean(item.isUploading)}
                    mine={mine}
                  />
                ) : null}

                {item.mediaType === 'track' ? (
                  <View style={[mine ? { alignSelf: 'flex-end' } : { alignSelf: 'flex-start' }]}>
                    <TrackShareCard
                      albumArt={item.albumArt}
                      artists={item.artists}
                      name={item.trackName || item.text}
                      onLongPress={handleLongPress}
                    >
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
                    </TrackShareCard>
                  </View>
                ) : null}

                {/* Image Message / Stacked Image Cards */}
                {item.mediaUrl && ((!item.viewMode || item.viewMode === 'chat') && (item.mediaType === 'image' || item.mediaType === 'gif' || !item.mediaType)) ? (
                  Array.isArray(item.mediaUrls) && item.mediaUrls.length > 1 ? (
                    <StackedImageCards
                      conversationId={chat?.id}
                      currentUserId={currentUserId}
                      handleLongPress={handleLongPress}
                      isUploading={Boolean(item.isUploading)}
                      mediaUrls={item.mediaUrls}
                      mine={mine}
                      onPreviewImage={(resolvedUri, all) => onPreviewImage?.(resolvedUri, all || item.mediaUrls)}
                    />
                  ) : (
                    <View style={styles.bubbleImageContainer}>
                      <DecryptedChatImage
                        isGif={isGifMessage(item)}
                        conversationId={chat?.id}
                        isUploading={Boolean(item.isUploading)}
                        mediaUrl={item.mediaUrl}
                        onAspectRatioMeasured={(ratio, size) => {
                          currentRatioRef.current = ratio;
                          currentImageSizeRef.current = size;
                        }}
                        onLongPress={handleLongPress}
                        onPress={(resolvedUri) => onPreviewImage?.(resolvedUri || item.mediaUrl)}
                        resizeMode="cover"
                        useDynamicSize
                      />
                    </View>
                  )
                ) : null}
                {/* Image Link Preview (if message text contains an image URL without attached media) */}
                {!item.mediaUrl && item.mediaType !== 'audio' && item.text ? (() => {
                  const linkedImageUrl = extractFirstImageUrl(item.text);
                  if (!linkedImageUrl) return null;
                  return (
                    <ImageLinkPreview
                      colors={colors}
                      imageUrl={linkedImageUrl}
                      mine={mine}
                      onPreviewImage={onPreviewImage}
                    />
                  );
                })() : null}

                {/* Text / Caption */}
                {item.mediaType !== 'call' && item.mediaType !== 'track' && item.text && !isChatMediaPlaceholder(item.text) && item.text !== '[รูปภาพ]' && !item.text.startsWith('[รูปภาพ ') && item.text !== '[ข้อความเสียง]' && item.text !== '[วิดีโอ]' && item.text !== '[GIF]' && item.text.toUpperCase() !== '[GIF]' ? (
                  <Text
                    style={[
                      styles.bubbleText,
                      mine && styles.myBubbleText,
                      item.mediaUrl && styles.bubbleCaptionText,
                    ]}
                    textBreakStrategy={Platform.OS === 'android' ? 'highQuality' : undefined}
                  >
                    {item.text}
                  </Text>
                ) : null}
                {/* Highlight glow overlay on message bounce */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      borderRadius: 18,
                      backgroundColor: mine ? '#FFFFFF' : (colors.primary || '#EE6B5D'),
                      opacity: highlightAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, mine ? 0.38 : 0.28],
                      }),
                    },
                  ]}
                />
              </Pressable>
              </GestureDetector>
              {reactionCount ? (
                <View style={[styles.reactionLayer, mine ? styles.reactionLayerMine : styles.reactionLayerOther]}>
                  <Pressable
                  accessibilityLabel={`ดูรายละเอียดรีแอค ${reactionCount} คน`}
                  accessibilityRole="button"
                  hitSlop={6}
                  onPress={() => onShowReactionDetails?.(item)}
                  style={({ pressed }) => [pressed && styles.reactionBadgePressed]}
                >
                  <ReactionBadge count={reactionCount} colors={colors} emojis={uniqueEmojis} styles={styles} />
                  </Pressable>
                </View>
              ) : null}
            </Animated.View>
          </View>
          </View>
          {statusText ? (
            <Text accessibilityRole={item.sendStatus === 'failed' ? 'button' : undefined} onPress={item.sendStatus === 'failed' ? () => { void retryFailedMessage(chat?.id, item.id).catch(() => {}); } : undefined} style={[styles.messageTime, mine && styles.messageTimeMine]}>
              {statusText}
            </Text>
          ) : null}
        </View>

        {/* Swipe-to-reveal timestamp in right margin */}
        {timeDragAnim ? (
          <Reanimated.View
            pointerEvents="none"
            style={[styles.dragTimeGutter, gutterStyle]}
          >
            <Text numberOfLines={1} style={[styles.dragTimeText, { color: colors.inkSoft }]}>
              {format24Time(messageTimestamp(item))}
            </Text>
          </Reanimated.View>
        ) : null}
      </Reanimated.View>
    </View>
  );
}, areChatMessageItemPropsEqual);

function areChatMessageItemPropsEqual(previous, next) {
  const previousItem = previous.item;
  const nextItem = next.item;
  const previousChat = previous.chat;
  const nextChat = next.chat;
  const previousProfile = previousChat?.participantProfiles?.[previousChat?.profileId];
  const nextProfile = nextChat?.participantProfiles?.[nextChat?.profileId];

  if (
    previous.isActionActive !== next.isActionActive
    || previous.isHighlighted !== next.isHighlighted
    || previous.currentUserId !== next.currentUserId
    || previous.index !== next.index
    || previous.isLatest !== next.isLatest
    || previous.showDay !== next.showDay
    || previous.showAllMessageTimes !== next.showAllMessageTimes
    || previous.timeDragAnim !== next.timeDragAnim
    || previous.styles !== next.styles
    || previous.colors !== next.colors
    || previous.onCallPress !== next.onCallPress
    || previous.onOpenProfile !== next.onOpenProfile
    || previous.onPreviewImage !== next.onPreviewImage
    || previous.onQuickReact !== next.onQuickReact
    || previous.onReply !== next.onReply
    || previous.onShowReactionDetails !== next.onShowReactionDetails
    || previous.onSelectMessage !== next.onSelectMessage
    || previousChat?.id !== nextChat?.id
    || previousChat?.name !== nextChat?.name
    || previousChat?.avatar !== nextChat?.avatar
    || previousChat?.avatarColor !== nextChat?.avatarColor
    || previousChat?.avatarUri !== nextChat?.avatarUri
    || previousChat?.profileId !== nextChat?.profileId
    || previousProfile?.updatedAt !== nextProfile?.updatedAt
  ) return false;

  if (previous.hasReadReceipts !== next.hasReadReceipts) return false;

  if (previous.isLatest || next.isLatest || next.hasReadReceipts) {
    const previousReadAt = toDate(previous.otherReadAt)?.getTime() || 0;
    const nextReadAt = toDate(next.otherReadAt)?.getTime() || 0;
    if (previousReadAt !== nextReadAt) return false;
    if (previous.otherUnread !== next.otherUnread) return false;
    if (previous.otherUserId !== next.otherUserId) return false;
  }

  return previousItem?.id === nextItem?.id
    && previousItem?.sender === nextItem?.sender
    && previousItem?.text === nextItem?.text
    && previousItem?.editedAt === nextItem?.editedAt
    && previousItem?.isEdited === nextItem?.isEdited
    && previousItem?.mediaUrl === nextItem?.mediaUrl
    && JSON.stringify(previousItem?.mediaUrls || []) === JSON.stringify(nextItem?.mediaUrls || [])
    && previousItem?.mediaType === nextItem?.mediaType
    && previousItem?.viewMode === nextItem?.viewMode
    && previousItem?.videoMode === nextItem?.videoMode
    && Boolean(previousItem?.isUploading) === Boolean(nextItem?.isUploading)
    && previousItem?.sendStatus === nextItem?.sendStatus
    && Boolean(previousItem?.pendingSync) === Boolean(nextItem?.pendingSync)
    && Boolean(previousItem?.decryptionFailed) === Boolean(nextItem?.decryptionFailed)
    && previousItem?.unsent === nextItem?.unsent
    && previousItem?.isDeleted === nextItem?.isDeleted
    && previousItem?.audioUrl === nextItem?.audioUrl
    && previousItem?.audioDuration === nextItem?.audioDuration
    && previousItem?.forwarded === nextItem?.forwarded
    && JSON.stringify(previousItem?.reactions || {}) === JSON.stringify(nextItem?.reactions || {})
    && JSON.stringify(previousItem?.reactionTimes || {}) === JSON.stringify(nextItem?.reactionTimes || {})
    && JSON.stringify(previousItem?.replyTo || null) === JSON.stringify(nextItem?.replyTo || null)
    && (toDate(messageTimestamp(previousItem))?.getTime() || 0) === (toDate(messageTimestamp(nextItem))?.getTime() || 0);
}

const ReactionBadge = React.memo(function ReactionBadge({ count, colors, emojis, styles }) {
  const popAnim = useRef(new Animated.Value(1)).current;
  const isFirstMount = useRef(true);
  const emojiKey = Array.isArray(emojis) ? emojis.join(',') : '';
  const prevKeyRef = useRef(`${count}:${emojiKey}`);

  useEffect(() => {
    const currentKey = `${count}:${emojiKey}`;
    if (isFirstMount.current) {
      isFirstMount.current = false;
      prevKeyRef.current = currentKey;
      return;
    }
    if (prevKeyRef.current === currentKey) {
      return;
    }
    prevKeyRef.current = currentKey;
    popAnim.setValue(0.7);
    Animated.spring(popAnim, {
      toValue: 1,
      friction: 7,
      tension: 140,
      useNativeDriver: true,
    }).start();
  }, [count, emojiKey, popAnim]);

  const visibleEmojis = (Array.isArray(emojis) ? emojis : []).filter(Boolean).slice(0, 2);
  const badgeWidth = Math.max(
    count > 1 ? 34 : 28,
    18 + (visibleEmojis.length * 13) + (count > 1 ? String(count).length * 6 : 0)
  );
  return (
    <Animated.View style={[styles.reactionBadge, { backgroundColor: colors.card, borderColor: colors.line, minWidth: badgeWidth, transform: [{ scale: popAnim }] }]}>
      <View style={styles.reactionBadgeEmojiGroup}>
        {visibleEmojis.map((emoji, index) => (
          <View key={`${emoji}-${index}`} style={[styles.reactionEmojiPill, { backgroundColor: colors.surfaceRaised }]}>
            <Text style={styles.reactionBadgeEmoji}>{emoji}</Text>
          </View>
        ))}
      </View>
      {count > 1 ? (
        <View style={[styles.reactionBadgeCountPill, { backgroundColor: colors.surfaceRaised }]}>
          <Text style={[styles.reactionBadgeCount, { color: colors.inkMuted }]}>{count}</Text>
        </View>
      ) : null}
    </Animated.View>
  );
});

function Avatar({ avatarColor, cacheScope, cacheVersion, colors, emoji, size, uri }) {
  const isUrl = typeof uri === 'string' && (uri.startsWith('http') || uri.startsWith('file://') || uri.startsWith('data:'));
  const remoteUri = useRemoteImage(isUrl ? uri : null, cacheVersion, cacheScope);
  const displayUri = remoteUri || (isUrl ? uri : null);
  const resolvedEmoji = emoji || (!isUrl && typeof uri === 'string' && uri.length <= 6 ? uri : null);
  return <ResolvedAvatar avatarColor={avatarColor} colors={colors} emoji={resolvedEmoji} size={size} uri={displayUri} />;
}

function ResolvedAvatar({ avatarColor, colors, emoji, size, uri }) {
  if (uri) {
    return (
      <ExpoImage
        source={{ uri }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
        }}
        contentFit="cover"
        cachePolicy="memory-disk"
        transition={0}
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: avatarColor || colors.primarySoft || colors.line,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {emoji ? (
        <Text style={{ fontSize: size * 0.52 }}>{emoji}</Text>
      ) : (
        <FeatureIcon color={colors.inkSoft} name="person.fill" size={size * 0.48} />
      )}
    </View>
  );
}

const createStyles = (colors, isDark = false) => StyleSheet.create({
  headerRightActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  headerJoinCallPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00BA51',
    borderRadius: 20,
    paddingVertical: 5,
    paddingHorizontal: 12,
    marginRight: 6,
    gap: 4,
    shadowColor: '#00BA51',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 5,
    elevation: 3,
  },
  headerJoinCallText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  headerCallBtn: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 19,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  headerMoreBtn: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 19,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  backButton: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 19,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  bubble: {
    borderRadius: 18,
    maxWidth: '100%',
    minWidth: 0,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  callBubbleWrapper: {
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderWidth: 0,
    maxWidth: 280,
  },
  trackBubbleWrapper: { backgroundColor: 'transparent', paddingHorizontal: 0, paddingVertical: 0, borderWidth: 0, overflow: 'visible' },
  trackBubbleWrapperMine: { alignSelf: 'flex-end' },
  bubbleText: {
    color: colors.ink,
    fontSize: 14.5,
    includeFontPadding: false,
    maxWidth: '100%',
    flexShrink: 1,
    lineHeight: 20,
  },
  composerWrapper: {
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    width: '100%',
  },
  composer: {
    paddingHorizontal: 0,
    paddingVertical: 0,
    width: '100%',
    backgroundColor: 'transparent',
  },
  dayDivider: { ...type.caption2, color: colors.inkSoft, marginVertical: spacing.md, textAlign: 'center' },
  emptyRoom: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingVertical: spacing.xxxl },
  emptyText: { ...type.bodySmall, color: colors.inkSoft, textAlign: 'center' },
  emptyTitle: { ...type.headline, color: colors.ink, marginBottom: spacing.xs, marginTop: spacing.md },
  messageContentRow: { alignItems: 'flex-end', flexDirection: 'row', flexShrink: 1, gap: 4, maxWidth: '100%' },
  messageContentRowMine: { justifyContent: 'flex-end' },
  messageStack: { flexShrink: 1, maxWidth: '100%', minWidth: 0 },
  messageStackMine: { alignItems: 'flex-end' },
  messageStackOther: { alignItems: 'flex-start' },
  messageBubbleWithReaction: { flexShrink: 1, maxWidth: '100%', minWidth: 0, position: 'relative' },
  reactionLayer: { minHeight: 22, position: 'relative', zIndex: 2 },
  reactionLayerMine: { alignSelf: 'flex-start', marginLeft: 8, marginTop: 1 },
  reactionLayerOther: { alignSelf: 'flex-end', marginRight: 8, marginTop: 1 },
  messageGroup: { flexGrow: 0, flexShrink: 1, gap: 2, maxWidth: '78%', minWidth: 0 },
  messageGroupMine: { alignItems: 'flex-end' },
  messageListWrapper: {
    flex: 1,
    position: 'relative',
    width: '100%',
  },
  scrollToBottomBtnContainer: {
    elevation: 6,
    position: 'absolute',
    right: 18,
    bottom: 16,
    zIndex: 99,
  },
  scrollToBottomBtn: {
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1,
    elevation: 4,
    height: 44,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 5,
    width: 44,
  },
  scrollBadge: {
    alignItems: 'center',
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    minWidth: 18,
    paddingHorizontal: 4,
    position: 'absolute',
    right: -4,
    top: -4,
  },
  scrollBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
  },
  messageList: { alignSelf: 'center', maxWidth: 760, paddingBottom: 16, paddingHorizontal: 16, paddingTop: 16, width: '100%' },
  messageRow: { alignItems: 'flex-end', flexDirection: 'row', gap: 7, marginBottom: 8, position: 'relative', width: '100%' },
  messageRowMine: { justifyContent: 'flex-end' },
  dragTimeGutter: {
    alignItems: 'flex-end',
    bottom: 0,
    justifyContent: 'center',
    position: 'absolute',
    right: -48,
    top: 0,
    width: 46,
  },
  dragTimeText: {
    fontSize: 11,
    fontWeight: '500',
    includeFontPadding: false,
    textAlign: 'right',
  },
  messageTime: { ...type.caption2, color: colors.inkSoft, fontSize: 10.5, paddingHorizontal: spacing.xs },
  messageTimeMine: { textAlign: 'right' },
  myBubble: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  myBubbleText: { color: '#FFFFFF' },
  pressed: { opacity: 0.7 },
  forwardedBubbleLabel: { color: colors.inkSoft, fontSize: 10, fontWeight: '700', marginBottom: 3 },
  forwardedBubbleLabelMine: { color: 'rgba(255,255,255,0.72)' },
  replyBubble: { backgroundColor: colors.canvas, borderRadius: 10, marginBottom: 6, paddingHorizontal: 9, paddingVertical: 6 },
  replyBubbleMine: { backgroundColor: 'rgba(255,255,255,0.16)' },
  replyBubbleText: { color: colors.inkSoft, fontSize: 11.5, maxWidth: 280 },
  replyBubbleTextMine: { color: 'rgba(255,255,255,0.76)' },
  replyComposer: { alignItems: 'center', backgroundColor: colors.canvas, borderTopColor: colors.line, borderTopWidth: 1, flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  replyComposerClose: { alignItems: 'center', backgroundColor: colors.card, borderRadius: 15, height: 30, justifyContent: 'center', width: 30 },
  replyComposerCopy: { backgroundColor: colors.card, borderRadius: radius.sm, flex: 1, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  replyComposerText: { ...type.caption, color: colors.inkSoft, marginTop: 1 },
  replyComposerTitle: { ...type.caption, color: colors.primary, fontWeight: '800' },
  e2eeBanner: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: 'rgba(156, 163, 175, 0.12)',
    borderRadius: 14,
    flexDirection: 'row',
    gap: 6,
    marginBottom: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  e2eePendingBanner: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 149, 0, 0.12)',
    borderRadius: 14,
    flexDirection: 'row',
    gap: 6,
    marginBottom: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  e2eeText: {
    color: '#9CA3AF',
    fontSize: 12,
    fontWeight: '500',
  },
  e2eePendingText: {
    color: '#A15C00',
    fontSize: 12,
    fontWeight: '500',
  },
  roomContainer: { backgroundColor: colors.canvas, flex: 1 },
  roomHeader: { alignItems: 'center', borderBottomColor: colors.line, borderBottomWidth: 1, flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  headerPartnerPressable: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: spacing.sm },
  roomIdentity: { flex: 1 },
  headerNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  roomName: { ...type.headline, color: colors.ink },
  roomSubtitle: { fontSize: 11, lineHeight: 14, marginTop: -1, color: colors.inkSoft },
  inputCapsule: {
    minHeight: 46,
    maxHeight: 110,
    borderRadius: 23,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginHorizontal: 16,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.2)' : colors.line,
    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.92)',
    overflow: 'hidden',
  },
  capsuleTrailingContainer: {
    alignItems: 'center',
    alignSelf: 'flex-end',
    flexDirection: 'row',
    flexShrink: 0,
    height: 36,
    justifyContent: 'center',
    marginBottom: 0,
    minHeight: 36,
  },
  capsulePlusLayer: {
    alignItems: 'center',
    alignSelf: 'flex-end',
    borderRadius: 18,
    flexShrink: 0,
    height: 36,
    justifyContent: 'center',
    marginBottom: 0,
    marginRight: 4,
    position: 'relative',
    width: 36,
  },
  capsuleSmileyBtn: {
    alignItems: 'center',
    borderRadius: 18,
    flexShrink: 0,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  capsuleTextInput: {
    minWidth: 0,
    ...type.body,
    backgroundColor: 'transparent',
    borderWidth: 0,
    color: colors.ink,
    flex: 1,
    fontSize: 16,
    ...(Platform.OS === 'ios' ? { lineHeight: 22 } : {}),
    marginHorizontal: 0,
    maxHeight: 100,
    minHeight: 36,
    paddingHorizontal: 10,
    paddingVertical: Platform.OS === 'android' ? 2 : 4,
    textAlignVertical: 'center',
  },
  capsuleSendButton: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: '#2563EB',
    borderRadius: 18,
    elevation: 0,
    flexShrink: 0,
    height: 36,
    justifyContent: 'center',
    marginLeft: 6,
    maxHeight: 36,
    maxWidth: 36,
    minHeight: 36,
    minWidth: 36,
    width: 36,
    paddingHorizontal: 0,
  },
  capsuleActionIconBtn: {
    alignItems: 'center',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  sendDisabled: { opacity: 0.4 },
  quickEmojiBar: {
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    paddingVertical: 6,
    width: '100%',
  },
  quickEmojiContent: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  quickEmojiButton: {
    alignItems: 'center',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  quickEmojiChar: {
    fontSize: 22,
    includeFontPadding: false,
    textAlign: 'center',
  },
  reactionBadge: {
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    flexShrink: 0,
    height: 22,
    justifyContent: 'center',
    paddingHorizontal: 3,
    gap: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.16,
    shadowRadius: 3,
    elevation: 2,
  },
  reactionBadgePressed: { opacity: 0.72, transform: [{ scale: 0.94 }] },
  reactionBadgeEmojiGroup: { alignItems: 'center', flexDirection: 'row', gap: 2 },
  reactionEmojiPill: { alignItems: 'center', borderRadius: 9, height: 18, justifyContent: 'center', minWidth: 18, paddingHorizontal: 1 },
  reactionBadgeEmoji: {
    fontSize: 12,
    includeFontPadding: false,
    lineHeight: 15,
    textAlign: 'center',
  },
  reactionBadgeCount: {
    fontSize: 9,
    fontWeight: '700',
    includeFontPadding: false,
    minWidth: 8,
    textAlign: 'center',
  },
  reactionBadgeCountPill: { alignItems: 'center', borderRadius: 9, height: 18, justifyContent: 'center', minWidth: 18, paddingHorizontal: 3 },
  theirBubble: { backgroundColor: colors.card, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: colors.line },
  pinnedMeetupContainer: {
    backgroundColor: colors.canvas,
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    zIndex: 10,
  },
  chatMeetupCard: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.sm,
  },
  chatMeetupCardCompact: {
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
  },
  chatMeetupHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  chatMeetupIcon: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  chatMeetupEyebrow: { ...type.caption2, color: colors.primary, fontWeight: '800' },
  chatMeetupTitle: { ...type.subheadline, color: colors.ink, fontWeight: '800' },
  chatMeetupCompactTime: { ...type.caption2, color: colors.inkMuted, marginTop: 1 },
  chatMeetupFullBadge: { backgroundColor: 'rgba(255,100,100,0.15)', borderRadius: radius.full, paddingHorizontal: 6, paddingVertical: 1 },
  chatMeetupFullText: { ...type.caption2, color: '#FF453A', fontWeight: '800', fontSize: 10 },
  chatMeetupOpenBadge: { backgroundColor: colors.primarySoft, borderRadius: radius.full, paddingHorizontal: 6, paddingVertical: 1 },
  chatMeetupOpenText: { ...type.caption2, color: colors.primary, fontWeight: '800', fontSize: 10 },
  chatMeetupMiniBtn: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  chatMeetupMiniBtnAccepted: { backgroundColor: '#34C759' },
  chatMeetupMiniBtnDisabled: { backgroundColor: colors.line, opacity: 0.6 },
  chatMeetupMiniBtnText: { ...type.caption, color: '#FFFFFF', fontWeight: '700' },
  expandToggleBtn: {
    alignItems: 'center',
    backgroundColor: colors.line,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  chatMeetupExpandedBody: {
    borderTopColor: colors.line,
    borderTopWidth: 1,
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
  },
  chatMeetupMeta: { flexDirection: 'column', gap: 4, marginVertical: spacing.xs, paddingHorizontal: 2 },
  chatMeetupInfoRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  chatMeetupTime: { ...type.caption, color: colors.inkMuted },
  chatMeetupCount: { ...type.caption, color: colors.ink, fontWeight: '700' },
  chatMeetupBtn: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: radius.full, justifyContent: 'center', marginTop: spacing.xs, paddingVertical: spacing.sm },
  chatMeetupBtnAccepted: { backgroundColor: '#34C759' },
  chatMeetupBtnDisabled: { backgroundColor: colors.line, opacity: 0.6 },
  chatMeetupBtnText: { ...type.subheadline, color: '#FFFFFF', fontWeight: '800' },
  chatMeetupBtnTextAccepted: { color: '#FFFFFF' },
  capsuleActionsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: 4,
    paddingRight: 4,
  },
  capsuleActionIconBtn: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  voiceRecordingBarContainer: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  voiceCancelCircleBtn: {
    alignItems: 'center',
    backgroundColor: '#3B5AFE',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  voiceWaveCapsule: {
    alignItems: 'center',
    backgroundColor: '#3B5AFE',
    borderRadius: 22,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    height: 44,
    paddingHorizontal: 8,
  },
  voiceControlWhiteCircle: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  voiceControlWhiteCircleDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  voiceDurationBadge: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    justifyContent: 'center',
    minWidth: 44,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  voiceDurationBadgeDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  voiceDurationText: {
    color: '#3B5AFE',
    fontSize: 12,
    fontWeight: '700',
    includeFontPadding: false,
  },
  voiceDurationTextDark: {
    color: '#FFFFFF',
  },
  voiceSendCircleBtn: {
    alignItems: 'center',
    backgroundColor: '#3B5AFE',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  inputCapsuleRecording: {
    borderColor: '#EF4444',
    borderWidth: 1.5,
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  recordingPulseRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flex: 1,
    gap: 8,
  },
  recordingDot: {
    backgroundColor: '#EF4444',
    borderRadius: 5,
    height: 10,
    width: 10,
  },
  recordingTimerText: {
    fontSize: 14,
    fontWeight: '700',
  },
  recordingPromptText: {
    fontSize: 12,
    marginLeft: 4,
  },
  recordingActionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  capsuleIconBtn: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  clipboardBanner: {
    alignItems: 'center',
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  clipboardBannerLeft: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  clipboardBannerText: {
    ...type.bodySmall,
    flex: 1,
    fontWeight: '600',
  },
  clipboardPasteBtn: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  clipboardPasteBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  clipboardCloseBtn: {
    alignItems: 'center',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  imagePreviewBar: {
    alignItems: 'center',
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  imagePreviewThumb: {
    borderRadius: 8,
    height: 48,
    width: 48,
  },
  imagePreviewInfo: {
    flex: 1,
  },
  imagePreviewTitle: {
    ...type.bodySmall,
    fontWeight: '700',
  },
  imagePreviewSubtitle: {
    ...type.caption,
    marginTop: 2,
  },
  imagePreviewEdit: {
    alignItems: 'center',
    backgroundColor: colors.surfaceRaised || 'rgba(0,0,0,0.05)',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    marginRight: 6,
    width: 28,
  },
  imagePreviewClose: {
    alignItems: 'center',
    backgroundColor: colors.surfaceRaised || 'rgba(0,0,0,0.05)',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  imageBubble: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    borderRadius: 18,
    borderWidth: 0,
    elevation: 0,
    overflow: 'hidden',
    paddingHorizontal: 0,
    paddingVertical: 0,
    shadowOpacity: 0,
  },
  stackedImageBubble: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    borderRadius: 18,
    borderWidth: 0,
    elevation: 0,
    overflow: 'visible',
    paddingHorizontal: 0,
    paddingVertical: 0,
    shadowOpacity: 0,
  },
  bubbleImageContainer: {
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
  },
  imageExpandBadge: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderRadius: 12,
    bottom: 8,
    height: 24,
    justifyContent: 'center',
    position: 'absolute',
    right: 8,
    width: 24,
  },
  bubbleImage: {
    borderRadius: 18,
    height: 180,
    maxWidth: 240,
    width: 230,
  },
  bubbleCaptionText: {
    marginTop: 6,
    paddingHorizontal: 6,
  },
  fullscreenImageViewer: {
    backgroundColor: '#000000',
    flex: 1,
    justifyContent: 'center',
  },
  fullscreenHeader: {
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 10,
  },
  fullscreenHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    width: '100%',
  },
  fullscreenCloseBtn: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  fullscreenCounterBadge: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderColor: 'rgba(255, 255, 255, 0.25)',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  fullscreenCounterText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  fullscreenNavBtn: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderColor: 'rgba(255, 255, 255, 0.25)',
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    height: 44,
    justifyContent: 'center',
    marginTop: -22,
    position: 'absolute',
    top: '50%',
    width: 44,
    zIndex: 20,
  },
  fullscreenNavLeft: {
    left: 16,
  },
  fullscreenNavRight: {
    right: 16,
  },
  fullscreenImage: {
    height: '100%',
    width: '100%',
  },
  gifCapsuleBadge: {
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1.5,
    height: 20,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  trackBubble: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 10, maxWidth: 260, minWidth: 200, padding: 10 },
  trackBubbleMine: { backgroundColor: 'rgba(255,255,255,0.14)' },
  trackBubbleTheirs: { backgroundColor: colors.surfaceRaised },
  trackBubbleArt: { borderRadius: 8, height: 52, width: 52 },
  trackBubbleArtFallback: { alignItems: 'center', justifyContent: 'center' },
  trackBubbleMeta: { flex: 1, minWidth: 0 },
  trackBubbleName: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  trackBubbleNameMine: { color: '#FFFFFF' },
  trackBubbleArtists: { color: colors.inkMuted, fontSize: 12, fontWeight: '600', marginTop: 2 },
  trackBubbleArtistsMine: { color: 'rgba(255,255,255,0.75)' },
  trackBubbleCta: { color: colors.accentText, fontSize: 11, fontWeight: '800', marginTop: 4 },
  trackBubbleCtaMine: { color: 'rgba(255,255,255,0.9)' },
  gifCapsuleBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
});
