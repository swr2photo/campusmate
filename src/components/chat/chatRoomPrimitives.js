import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { Pressable } from '../NativePressable';
import Text from '../AppText';
import FeatureIcon from '../FeatureIcon';
import { mergeMessageEdit } from '../../utils/messageEditState';
import { isProtectedMedia } from '../../utils/chatVideoPolicy';
import { chatImageSize } from '../../utils/chatMediaLayout';
import { useRemoteImage } from '../../utils/useRemoteImage';

export function toDate(timestamp) {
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

export function messageTimestamp(message) {
  return message.createdAt || message.time;
}

export function preferCachedDecryption(messages, cachedMessages) {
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

export function format24Time(timestamp) {
  const date = toDate(timestamp);
  if (!date || isNaN(date.getTime())) return '';
  // Thailand is UTC+7 with no daylight saving time
  const thaiMillis = date.getTime() + 7 * 60 * 60 * 1000;
  const thaiDate = new Date(thaiMillis);
  const hours = String(thaiDate.getUTCHours()).padStart(2, '0');
  const minutes = String(thaiDate.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatRelativeTime(timestamp) {
  const date = toDate(timestamp);
  if (!date) return '';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  if (isNaN(diffMs)) return '';

  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffSec < 60) return 'สักครู่';
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
  if (diffHour < 24) return `${diffHour} ชั่วโมงที่แล้ว`;
  if (diffDay === 1) return '1 วันที่แล้ว';
  if (diffDay < 7) return `${diffDay} วันที่แล้ว`;
  if (diffDay < 30) return `${Math.floor(diffDay / 7)} สัปดาห์ที่แล้ว`;
  const months = Math.floor(diffDay / 30);
  if (months < 12) return `${months || 1} เดือนที่แล้ว`;
  return `${Math.floor(months / 12) || 1} ปีที่แล้ว`;
}

export function formatStatusTime(item, mine, isLatest, otherReadAt, otherUnread, mediaViewedAt, hasReadReceipts = false) {
  const sentDate = toDate(messageTimestamp(item));
  if (!sentDate) return '';
  const sentTime = format24Time(sentDate);
  const editedSuffix = (item.isEdited || item.editedAt) ? ' · แก้ไขแล้ว' : '';

  if (mine && item.sendStatus === 'failed') return 'ส่งไม่สำเร็จ · แตะเพื่อลองใหม่';
  if (mine && (isLatest || hasReadReceipts)) {
    if (item.sendStatus === 'queued') return 'รอเชื่อมต่อเพื่อส่ง';
    if (item.pendingSync) return 'กำลังส่ง...';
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

  if (item.isEdited || item.editedAt) return 'แก้ไขแล้ว';
  return '';
}

// Zero-allocation shallow comparators replacing JSON.stringify inside FlatList row memo.
export function sameStringArray(a, b) {
  if (a === b) return true;
  const listA = Array.isArray(a) ? a : [];
  const listB = Array.isArray(b) ? b : [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    if (listA[i] !== listB[i]) return false;
  }
  return true;
}

export function sameShallowRecord(a, b) {
  if (a === b) return true;
  const objA = a && typeof a === 'object' ? a : null;
  const objB = b && typeof b === 'object' ? b : null;
  if (!objA && !objB) return true;
  if (!objA || !objB) {
    const nonEmpty = objA || objB;
    return Object.keys(nonEmpty).length === 0;
  }
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    const key = keysA[i];
    if (objA[key] !== objB[key]) return false;
  }
  return true;
}

export function sameReply(a, b) {
  if (a === b) return true;
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.id === b.id
    && a.messageId === b.messageId
    && a.text === b.text
    && a.senderName === b.senderName
    && a.mediaType === b.mediaType
    && a.mediaUrl === b.mediaUrl;
}

export function ImageLinkPreview({ imageUrl, onPreviewImage, mine }) {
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

export const ReactionBadge = React.memo(function ReactionBadge({ count, colors, emojis, styles }) {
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
    if (prevKeyRef.current === currentKey) return;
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

export function Avatar({ avatarColor, cacheScope, cacheVersion, colors, emoji, size, uri }) {
  const isUrl = typeof uri === 'string' && (uri.startsWith('http') || uri.startsWith('file://') || uri.startsWith('data:'));
  const remoteUri = useRemoteImage(isUrl ? uri : null, cacheVersion, cacheScope);
  const displayUri = remoteUri || (isUrl ? uri : null);
  const resolvedEmoji = emoji || (!isUrl && typeof uri === 'string' && uri.length <= 6 ? uri : null);
  return <ResolvedAvatar avatarColor={avatarColor} colors={colors} emoji={resolvedEmoji} size={size} uri={displayUri} />;
}

export function ResolvedAvatar({ avatarColor, colors, emoji, size, uri }) {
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
