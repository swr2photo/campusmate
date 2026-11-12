import React from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Pressable } from './NativePressable';
import Text from './AppText';
import { IosLikeAvatar } from './iosLike';
import FeatureIcon from './FeatureIcon';
import VoiceMessageBubble from './VoiceMessageBubble';
import ChatProtectedImageBubble from './ChatProtectedImageBubble';
import TrackShareCard from './TrackShareCard';
import TrackPreviewButton from './TrackPreviewButton';
import DecryptedChatImage from './DecryptedChatImage';
import ReactionBadge from './ReactionBadge';
import ReplyPreview from './ReplyPreview';
import { getMessageReactionSummary } from '../utils/messageReactions';
import { isProtectedViewMode } from '../utils/chatVideoPolicy';
import { isEncryptedMediaUrl } from '../utils/imagePolicy';
import { spacing, type, useTheme } from '../theme';

/**
 * ChatMessageBubble
 * Shared message bubble component used across direct and group chat.
 * Provides the signature message bubble geometry, typography, and media support.
 */
export default function ChatMessageBubble({
  colors: propColors,
  conversationId,
  conversationKey,
  currentUserId,
  isGroup = false,
  item,
  mine,
  onLongPress,
  onOpenProfile,
  onPreviewImage,
  onRetry,
  onScrollToMessage,
  onShowReactionDetails,
  readCount = 0,
  senderAvatar,
  senderName,
}) {
  const theme = useTheme();
  const colors = propColors || theme.colors;

  const reactionSummary = getMessageReactionSummary(item?.reactions);
  const reactionCount = reactionSummary?.count || 0;
  const reactionEmojis = reactionSummary?.uniqueEmojis || [];

  // Format time and read receipt status
  const timeStr = item.createdAt
    ? new Date(item.createdAt?.toMillis?.() || item.createdAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
    : '';

  const timeLabel = item.sendStatus === 'failed'
    ? 'ส่งไม่สำเร็จ'
    : item.pendingSync
    ? 'รอส่ง...'
    : isGroup && mine
    ? `${timeStr}${readCount > 0 ? ` · อ่านแล้ว ${readCount} คน` : ''}`
    : timeStr;

  const isMediaTrack = item.mediaType === 'track';
  const isMediaAudio = item.mediaType === 'audio' || Boolean(item.audioUrl);
  const isMediaProtectedImage = item.mediaType === 'image' && item.mediaUrl && !item.decryptionFailed && isProtectedViewMode(item.viewMode);
  const isMediaImage = (item.mediaType === 'image' || (!item.mediaType && (item.mediaUrl || (Array.isArray(item.mediaUrls) && item.mediaUrls.length > 0)))) && !item.decryptionFailed && !isProtectedViewMode(item.viewMode);
  const isGif = item.mediaType === 'gif' || (item.mediaUrl && /\.gif(\?|$)/i.test(item.mediaUrl));

  const hasCaption = Boolean(
    item.text &&
    item.text !== '[รูปภาพ]' &&
    !item.text.startsWith('[รูปภาพ ') &&
    item.text !== '[ข้อความเสียง]' &&
    item.text !== '[วิดีโอ]' &&
    item.text !== '[GIF]' &&
    item.text.toUpperCase() !== '[GIF]' &&
    !isMediaTrack
  );

  const isImageOnly = (isMediaImage || isGif) && !hasCaption;
  const hasSpecialWrapper = isMediaTrack || isMediaProtectedImage || isImageOnly;

  return (
    <View style={[styles.messageRow, mine && styles.messageRowMine]}>
      {/* Sender Avatar for incoming messages */}
      {!mine ? (
        <Pressable
          accessibilityLabel={`ดูโปรไฟล์ของ ${senderName || 'สมาชิก'}`}
          accessibilityRole="button"
          hitSlop={6}
          onPress={onOpenProfile}
          style={styles.avatarButton}
        >
          <IosLikeAvatar
            cacheScope={item.senderId || 'sender'}
            color={colors.primarySoft}
            icon="person.fill"
            size={28}
            uri={senderAvatar || null}
          />
        </Pressable>
      ) : null}

      <View style={[styles.messageStack, mine ? styles.messageStackMine : styles.messageStackOther]}>
        {/* Sender Name in Group Chat */}
        {!mine && isGroup && senderName ? (
          <Text numberOfLines={1} style={[styles.senderName, { color: colors.primary }]}>
            {senderName}
          </Text>
        ) : null}

        {/* Message Bubble Container with Reaction Badge */}
        <View style={styles.bubbleContainer}>
          <Pressable
            delayLongPress={220}
            disabled={!onLongPress}
            onLongPress={() => onLongPress?.(item)}
            style={[
              styles.bubble,
              mine ? styles.myBubble : styles.theirBubble,
              hasSpecialWrapper && styles.specialWrapper,
              isMediaAudio && styles.audioBubbleWrapper,
              {
                backgroundColor: hasSpecialWrapper
                  ? 'transparent'
                  : mine
                  ? colors.primary
                  : colors.card,
                borderColor: hasSpecialWrapper ? 'transparent' : colors.line,
                borderWidth: hasSpecialWrapper ? 0 : (mine ? 0 : 1),
              },
            ]}
          >
            {/* Reply Preview */}
            {item.replyTo ? (
              <Pressable
                accessibilityLabel="ข้อความที่ตอบกลับ"
                accessibilityRole="button"
                hitSlop={4}
                onPress={() => {
                  const targetId = item.replyTo?.id || item.replyTo?.messageId;
                  if (targetId) onScrollToMessage?.(targetId);
                }}
                style={({ pressed }) => [
                  styles.replyBubble,
                  mine ? styles.replyBubbleMine : styles.replyBubbleOther,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.replyRow}>
                  <FeatureIcon
                    color={mine ? 'rgba(255,255,255,0.7)' : colors.inkSoft}
                    name="arrowshape.turn.up.left.fill"
                    size={10}
                  />
                  <ReplyPreview
                    color={mine ? '#FFFFFF' : colors.inkSoft}
                    conversationId={conversationId}
                    currentUserId={currentUserId}
                    reply={item.replyTo}
                  />
                </View>
              </Pressable>
            ) : null}

            {/* Music Track Card */}
            {isMediaTrack ? (
              <TrackShareCard
                albumArt={item.albumArt}
                artists={item.artists}
                name={item.trackName || item.text}
                size={200}
              >
                <TrackPreviewButton
                  fill
                  backgroundColor="transparent"
                  color="#FFFFFF"
                  previewUrl={item.previewUrl}
                  size={36}
                  track={item}
                  trackArtists={item.artists}
                  trackName={item.trackName || item.text}
                />
              </TrackShareCard>
            ) : null}

            {/* Voice Message */}
            {isMediaAudio ? (
              <VoiceMessageBubble
                audioUrl={item.audioUrl || item.mediaUrl}
                colors={colors}
                conversationId={conversationId}
                conversationKey={conversationKey}
                duration={item.audioDuration}
                mine={mine}
              />
            ) : null}

            {/* Protected View-Once / Replay Image */}
            {isMediaProtectedImage ? (
              <ChatProtectedImageBubble
                conversationId={conversationId}
                conversationKey={conversationKey}
                currentUserId={currentUserId}
                item={item}
                mine={mine}
              />
            ) : null}

            {/* Regular Image or GIF */}
            {isMediaImage ? (
              <View style={hasCaption ? styles.imageContainerWithCaption : styles.imageContainer}>
                <DecryptedChatImage
                  conversationId={conversationId}
                  conversationKey={conversationKey}
                  currentUserId={currentUserId}
                  isGif={isGif}
                  mediaUrl={item.mediaUrl}
                  onPress={(resolvedUri) => onPreviewImage?.(resolvedUri || item.mediaUrl)}
                  onLongPress={(_e, extra) => onLongPress?.({ ...item, ...(extra || {}) })}
                  resizeMode="cover"
                  useDynamicSize
                />
              </View>
            ) : null}

            {/* Text Message or Caption */}
            {item.text && item.text !== '[รูปภาพ]' && item.text !== '[GIF]' && item.text !== '[ข้อความเสียง]' && !isMediaTrack ? (
              <Text
                style={[
                  styles.bubbleText,
                  mine ? styles.myBubbleText : { color: colors.ink },
                  (isMediaImage || isMediaAudio) && styles.captionText,
                ]}
                textBreakStrategy={Platform.OS === 'android' ? 'highQuality' : undefined}
              >
                {item.text}
              </Text>
            ) : null}

            {/* Decryption Failure Notice */}
            {item.decryptionFailed ? (
              <Text style={[styles.bubbleText, { color: colors.danger, fontStyle: 'italic' }]}>
                ไม่สามารถถอดรหัสข้อความนี้ได้
              </Text>
            ) : null}
          </Pressable>

          {/* Reaction Pill Badge */}
          {reactionCount > 0 ? (
            <View style={[styles.reactionLayer, mine ? styles.reactionLayerMine : styles.reactionLayerOther]}>
              <Pressable
                accessibilityLabel={`ดูรายละเอียดรีแอค ${reactionCount} คน`}
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => onShowReactionDetails?.(item)}
                style={({ pressed }) => [pressed && styles.reactionBadgePressed]}
              >
                <ReactionBadge
                  colors={colors}
                  count={reactionCount}
                  emojis={reactionEmojis}
                />
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Timestamp and Delivery/Read Receipts Status */}
        <View style={[styles.timeRow, mine ? styles.timeRowMine : styles.timeRowOther]}>
          <Text style={[styles.messageTime, { color: colors.inkSoft }]}>
            {timeLabel}
          </Text>
          {mine && item.sendStatus === 'failed' ? (
            <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryButton}>
              <Text style={[styles.retryText, { color: colors.danger }]}>ลองส่งใหม่</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  messageRow: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 7,
    marginBottom: 8,
    position: 'relative',
    width: '100%',
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  avatarButton: {
    marginBottom: 16,
  },
  messageStack: {
    flexShrink: 1,
    maxWidth: '78%',
  },
  messageStackMine: {
    alignItems: 'flex-end',
  },
  messageStackOther: {
    alignItems: 'flex-start',
  },
  senderName: {
    fontSize: 11.5,
    fontWeight: '700',
    marginBottom: 3,
    paddingHorizontal: 4,
  },
  bubble: {
    borderRadius: 18,
    maxWidth: '100%',
    minWidth: 0,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  myBubble: {
    borderBottomRightRadius: 4,
    borderWidth: 0,
  },
  theirBubble: {
    borderBottomLeftRadius: 4,
    borderWidth: 1,
  },
  specialWrapper: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    borderWidth: 0,
    elevation: 0,
    overflow: 'hidden',
    paddingHorizontal: 0,
    paddingVertical: 0,
    shadowOpacity: 0,
  },
  audioBubbleWrapper: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  bubbleText: {
    fontSize: 14.5,
    includeFontPadding: false,
    lineHeight: 20,
    maxWidth: '100%',
  },
  myBubbleText: {
    color: '#FFFFFF',
  },
  captionText: {
    marginTop: 4,
    marginBottom: 2,
    paddingHorizontal: 4,
  },
  imageContainer: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  imageContainerWithCaption: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    overflow: 'hidden',
    marginHorizontal: -14,
    marginTop: -9,
    marginBottom: 6,
  },
  standardImage: {
    borderRadius: 18,
    height: 180,
    width: 220,
  },
  gifImage: {
    borderRadius: 18,
    height: 140,
    width: 180,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
    paddingHorizontal: 4,
  },
  timeRowMine: {
    justifyContent: 'flex-end',
  },
  timeRowOther: {
    justifyContent: 'flex-start',
  },
  messageTime: {
    ...type.caption2,
    fontSize: 10.5,
  },
  retryButton: {
    paddingHorizontal: 2,
  },
  retryText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  bubbleContainer: {
    maxWidth: '100%',
    position: 'relative',
  },
  replyBubble: {
    backgroundColor: 'rgba(0,0,0,0.06)',
    borderRadius: 10,
    marginBottom: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  replyBubbleMine: {
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  replyBubbleOther: {
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  replyRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  pressed: {
    opacity: 0.72,
  },
  reactionLayer: {
    minHeight: 22,
    position: 'relative',
    zIndex: 2,
    marginTop: -6,
    marginBottom: 2,
  },
  reactionLayerMine: {
    alignSelf: 'flex-end',
    marginRight: 6,
  },
  reactionLayerOther: {
    alignSelf: 'flex-start',
    marginLeft: 6,
  },
  reactionBadgePressed: {
    opacity: 0.72,
    transform: [{ scale: 0.94 }],
  },
});
