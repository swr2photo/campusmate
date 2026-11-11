import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import FeatureIcon from './FeatureIcon';
import ChatPlusMenuButton from './ChatPlusMenuButton';
import AudioWaveformBar from './AudioWaveformBar';
import ReplyPreview from './ReplyPreview';
import { GlassBackground, useLiquidGlass, withAlpha } from './LiquidGlassSurface';
import { formatAudioDuration } from '../services/chatMediaService';
import { useTheme } from '../theme';

const DEFAULT_QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '👏', '🎉', '✨'];

/**
 * Ios26ChatComposer
 *
 * Authentic Apple iOS 26 Liquid Glass message input composer module.
 * Designed to be shared identically across direct chat and group chat.
 *
 * Features:
 * - Floating capsule geometry with continuous 24pt corner radius and 16pt margins
 * - Native iOS 26 Liquid Glass optical refraction & specular rim highlights via GlassBackground
 * - Anchored popover attachment menu via ChatPlusMenuButton (+)
 * - Dynamic auto-expanding multiline TextInput
 * - Smooth morphing right accessory slot (Camera + Mic when idle -> Prominent #2563EB Send button when active)
 * - Authentic iOS 26 Voice recording capsule with live AudioWaveformBar, preview toggle & duration pill
 * - Translucent Glass Reply / Edit banner above composer
 */
export default function Ios26ChatComposer({
  busy = false,
  canSend = true,
  canUseSpotify = false,
  colors: propColors,
  conversationId,
  currentUserId,
  disabled = false,
  draft = '',
  editingMessage = null,
  inputRef: externalInputRef,
  isDark: propIsDark,
  isPreviewPlaying = false,
  isRecordingAudio = false,
  onCamera,
  onCancelEdit,
  onCancelRecording,
  onCancelReply,
  onChangeDraft,
  onFocus,
  onGif,
  onMusic,
  onPhotos,
  onSelectQuickEmoji,
  onSendRecording,
  onSendText,
  onStopRecordingPreview,
  onTogglePreview,
  onVoice,
  placeholder,
  previewProgress = 0,
  quickEmojis = DEFAULT_QUICK_EMOJIS,
  recordedAudio = null,
  recordingLevels = [],
  recordingSeconds = 0,
  replyingTo = null,
  showQuickEmoji = false,
  uploadingMedia = false,
}) {
  const theme = useTheme();
  const colors = propColors || theme.colors;
  const isDark = typeof propIsDark === 'boolean' ? propIsDark : theme.isDark;
  const glass = useLiquidGlass();

  const internalInputRef = useRef(null);
  const textInputRef = externalInputRef || internalInputRef;

  const hasText = Boolean(draft && draft.trim().length > 0);
  const hasActionableContent = hasText || Boolean(replyingTo) || Boolean(editingMessage);
  const isStoppingVoice = !isRecordingAudio && Boolean(recordedAudio?.stopping);

  const prevActionableRef = useRef(hasActionableContent);
  useEffect(() => {
    if (prevActionableRef.current !== hasActionableContent) {
      prevActionableRef.current = hasActionableContent;
      if (Platform.OS === 'ios') {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }
    }
  }, [hasActionableContent]);

  const handleSendPress = useCallback(() => {
    if (!canSend || busy || disabled || !hasActionableContent) return;
    Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSendText?.();
  }, [canSend, busy, disabled, hasActionableContent, onSendText]);

  const handleCameraPress = useCallback(() => {
    if (!canSend || busy || disabled || uploadingMedia) return;
    Haptics.selectionAsync?.().catch(() => {});
    Keyboard.dismiss();
    onCamera?.();
  }, [canSend, busy, disabled, uploadingMedia, onCamera]);

  const handleMicPress = useCallback(() => {
    if (!canSend || busy || disabled || uploadingMedia) return;
    Haptics.selectionAsync?.().catch(() => {});
    Keyboard.dismiss();
    onVoice?.();
  }, [canSend, busy, disabled, uploadingMedia, onVoice]);

  return (
    <View style={styles.wrapper}>
      {/* Quick Emoji Bar (Optional top accessory) */}
      {showQuickEmoji ? (
        <ScrollView
          contentContainerStyle={styles.quickEmojiContent}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.quickEmojiBar, { backgroundColor: glass ? withAlpha(colors.canvas, 0.7) : colors.canvas }]}
        >
          {quickEmojis.map((emoji) => (
            <Pressable
              key={emoji}
              accessibilityLabel={`ส่งอิโมจิ ${emoji}`}
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => {
                Haptics.selectionAsync?.().catch(() => {});
                onSelectQuickEmoji?.(emoji);
              }}
              style={({ pressed }) => [styles.quickEmojiBtn, pressed && styles.pressed]}
            >
              <Text style={styles.quickEmojiText}>{emoji}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {/* Reply Preview Banner */}
      {replyingTo ? (
        <View
          style={[
            styles.replyBanner,
            {
              backgroundColor: glass ? withAlpha(colors.card, 0.72) : colors.card,
              borderTopColor: glass ? withAlpha(colors.line, 0.4) : colors.line,
            },
          ]}
        >
          {glass ? (
            <GlassBackground
              colorScheme={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFillObject}
              variant="regular"
            />
          ) : null}
          <View
            style={[
              styles.replyBannerCopy,
              {
                backgroundColor: glass
                  ? withAlpha(colors.surfaceRaised || colors.canvas, 0.6)
                  : (colors.surfaceRaised || colors.canvas),
              },
            ]}
          >
            <Text style={[styles.replyBannerTitle, { color: colors.primary }]}>ตอบกลับข้อความ</Text>
            <ReplyPreview
              color={colors.inkSoft}
              conversationId={conversationId}
              currentUserId={currentUserId}
              reply={replyingTo}
            />
          </View>
          <Pressable
            accessibilityLabel="ยกเลิกการตอบกลับ"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onCancelReply}
            style={[styles.replyBannerClose, { backgroundColor: glass ? withAlpha(colors.card, 0.8) : colors.card }]}
          >
            <FeatureIcon color={colors.inkSoft} name="xmark" size={13} />
          </Pressable>
        </View>
      ) : null}

      {/* Edit Message Banner */}
      {editingMessage ? (
        <View
          style={[
            styles.replyBanner,
            {
              backgroundColor: glass ? withAlpha(colors.card, 0.72) : colors.card,
              borderTopColor: glass ? withAlpha(colors.line, 0.4) : colors.line,
            },
          ]}
        >
          {glass ? (
            <GlassBackground
              colorScheme={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFillObject}
              variant="regular"
            />
          ) : null}
          <View
            style={[
              styles.replyBannerCopy,
              {
                backgroundColor: glass
                  ? withAlpha(colors.surfaceRaised || colors.canvas, 0.6)
                  : (colors.surfaceRaised || colors.canvas),
              },
            ]}
          >
            <View style={styles.editHeaderRow}>
              <FeatureIcon color={colors.primary} name="pencil" size={12} />
              <Text style={[styles.replyBannerTitle, { color: colors.primary }]}>แก้ไขข้อความ</Text>
            </View>
            <Text numberOfLines={1} style={[styles.editPreviewText, { color: colors.inkSoft }]}>
              {editingMessage.text || 'ข้อความ'}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="ยกเลิกการแก้ไข"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onCancelEdit}
            style={[styles.replyBannerClose, { backgroundColor: glass ? withAlpha(colors.card, 0.8) : colors.card }]}
          >
            <FeatureIcon color={colors.inkSoft} name="xmark" size={13} />
          </Pressable>
        </View>
      ) : null}

      {/* Voice Recording Bar or Text Input Capsule */}
      {isRecordingAudio || recordedAudio ? (
        <View style={styles.voiceBarContainer}>
          {/* Cancel voice button */}
          <Pressable
            accessibilityLabel="ยกเลิกการบันทึกเสียง"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onCancelRecording}
            style={({ pressed }) => [styles.voiceCancelCircleBtn, pressed && styles.pressed]}
          >
            <FeatureIcon color="#FFFFFF" name="xmark" size={16} />
          </Pressable>

          {/* Voice Wave Capsule */}
          <View style={styles.voiceWaveCapsule}>
            <Pressable
              accessibilityLabel={
                isRecordingAudio
                  ? 'หยุดบันทึกเสียงเพื่อฟังตัวอย่าง'
                  : isStoppingVoice
                  ? 'กำลังประมวลผล…'
                  : isPreviewPlaying
                  ? 'หยุดเล่น'
                  : 'ฟังตัวอย่างเสียง'
              }
              accessibilityRole="button"
              disabled={isStoppingVoice}
              hitSlop={8}
              onPress={isRecordingAudio ? onStopRecordingPreview : onTogglePreview}
              style={({ pressed }) => [
                styles.voiceControlWhiteCircle,
                isDark && styles.voiceControlWhiteCircleDark,
                pressed && styles.pressed,
              ]}
            >
              {isStoppingVoice ? (
                <ActivityIndicator color={isDark ? '#FFFFFF' : '#3B5AFE'} size={14} />
              ) : (
                <FeatureIcon
                  color={isDark ? '#FFFFFF' : '#3B5AFE'}
                  name={isRecordingAudio ? 'square.fill' : isPreviewPlaying ? 'pause.fill' : 'play.fill'}
                  size={isRecordingAudio ? 13 : 15}
                />
              )}
            </Pressable>

            <AudioWaveformBar
              containerHeight={28}
              isPlaying={isPreviewPlaying}
              isRecording={isRecordingAudio}
              levels={recordingLevels}
              playProgress={previewProgress}
            />

            <View style={[styles.voiceDurationBadge, isDark && styles.voiceDurationBadgeDark]}>
              <Text style={[styles.voiceDurationText, isDark && styles.voiceDurationTextDark]}>
                {formatAudioDuration(isRecordingAudio ? recordingSeconds : (recordedAudio?.duration || recordingSeconds))}
              </Text>
            </View>
          </View>

          {/* Send voice button */}
          <Pressable
            accessibilityLabel="ส่งข้อความเสียง"
            accessibilityRole="button"
            disabled={uploadingMedia || isStoppingVoice}
            hitSlop={8}
            onPress={onSendRecording}
            style={({ pressed }) => [
              styles.voiceSendCircleBtn,
              (uploadingMedia || isStoppingVoice) && styles.sendDisabled,
              pressed && styles.pressed,
            ]}
          >
            {uploadingMedia ? (
              <ActivityIndicator color="#FFFFFF" size={15} />
            ) : (
              <FeatureIcon color="#FFFFFF" name="paperplane.fill" size={17} />
            )}
          </Pressable>
        </View>
      ) : (
        /* Floating iOS 26 Input Capsule with Isolated Plus Button Layer inside */
        <View style={styles.composerRow}>
          <View style={[styles.capsule, {
            backgroundColor: glass ? 'transparent' : isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.92)',
            borderColor: glass ? (isDark ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.08)') : colors.line,
          }]}>
            {glass ? <GlassBackground
              colorScheme={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFillObject}
              tintColor={isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.42)'}
              variant="regular"
            /> : null}

            {/* Left: Isolated Native Plus Menu Button Layer inside the input capsule */}
            <View collapsable={false} style={styles.capsulePlusLayer}>
              <ChatPlusMenuButton
                colors={colors}
                disabled={!canSend || busy || disabled || uploadingMedia}
                onGif={onGif}
                onMusic={canUseSpotify ? onMusic : undefined}
                onPhotos={onPhotos}
                style={styles.capsulePlusBtn}
              />
            </View>

            {/* Center: Expandable TextInput with iOS 26 typography */}
            <TextInput
              accessibilityLabel="พิมพ์ข้อความ"
              autoCapitalize="sentences"
              autoCorrect={true}
              cursorColor={colors.primary}
              editable={canSend && !busy && !disabled && !uploadingMedia}
              keyboardAppearance={isDark ? 'dark' : 'light'}
              maxLength={1000}
              multiline
              onChangeText={onChangeDraft}
              onFocus={onFocus}
              placeholder={placeholder || (canSend ? 'พิมพ์ข้อความ...' : 'กำลังเตรียมกุญแจแชต')}
              placeholderTextColor={colors.inkSoft}
              ref={textInputRef}
              selectionColor={colors.primary}
              style={[styles.capsuleTextInput, { color: colors.ink }]}
              submitBehavior="newline"
              value={draft}
            />

            {/* Right Accessory Slot: Morphing Camera+Mic -> Prominent Send */}
            <View style={styles.capsuleTrailingContainer}>
            {hasActionableContent ? (
              <Pressable
                accessibilityLabel={editingMessage ? 'บันทึกการแก้ไข' : 'ส่งข้อความ'}
                accessibilityRole="button"
                disabled={!canSend || busy || disabled || (!hasText && !replyingTo && !editingMessage)}
                hitSlop={4}
                onPress={handleSendPress}
                style={({ pressed }) => [
                  styles.capsuleSendButton,
                  editingMessage && styles.capsuleEditSendButton,
                  (!canSend || busy || disabled || (!hasText && !replyingTo && !editingMessage)) &&
                    styles.sendDisabled,
                  pressed && styles.sendButtonPressed,
                ]}
              >
                <FeatureIcon
                  color="#FFFFFF"
                  name={editingMessage ? 'checkmark' : 'paperplane.fill'}
                  size={17}
                />
              </Pressable>
            ) : (
              <View style={styles.capsuleActionsRow}>
                <Pressable
                  accessibilityLabel="เปิดกล้อง"
                  accessibilityRole="button"
                  disabled={!canSend || busy || disabled || uploadingMedia}
                  hitSlop={6}
                  onPress={handleCameraPress}
                  style={({ pressed }) => [styles.capsuleActionIconBtn, pressed && styles.pressed]}
                >
                  <FeatureIcon
                    color={canSend ? colors.ink : colors.inkSoft}
                    name="camera.fill"
                    size={22}
                  />
                </Pressable>
                <Pressable
                  accessibilityLabel="ส่งข้อความเสียง"
                  accessibilityRole="button"
                  disabled={!canSend || busy || disabled || uploadingMedia}
                  hitSlop={6}
                  onPress={handleMicPress}
                  style={({ pressed }) => [styles.capsuleActionIconBtn, pressed && styles.pressed]}
                >
                  <FeatureIcon
                    color={canSend ? colors.ink : colors.inkSoft}
                    name="mic"
                    size={22}
                  />
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </View>
    )}
  </View>
);
}

const styles = StyleSheet.create({
  wrapper: {
    paddingTop: 4,
    paddingBottom: 4,
    backgroundColor: 'transparent',
  },
  quickEmojiBar: {
    maxHeight: 44,
    marginBottom: 4,
  },
  quickEmojiContent: {
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 8,
  },
  quickEmojiBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickEmojiText: {
    fontSize: 22,
  },
  replyBanner: {
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 6,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 6,
    borderRadius: 16,
    overflow: 'hidden',
  },
  replyBannerCopy: {
    borderRadius: 12,
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  replyBannerTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  replyBannerClose: {
    alignItems: 'center',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  editHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  editPreviewText: {
    fontSize: 13,
    marginTop: 2,
  },
  composerRow: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: 'transparent',
  },
  capsule: {
    backgroundColor: 'transparent',
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-end',
    borderRadius: 24,
    flexDirection: 'row',
    width: '100%',
    maxHeight: 110,
    minHeight: 46,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 5,
    position: 'relative',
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
  capsulePlusBtn: {
    alignItems: 'center',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  capsuleTextInput: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    flex: 1,
    fontSize: 16,
    lineHeight: 21,
    maxHeight: 100,
    minHeight: 36,
    minWidth: 0,
    paddingHorizontal: 8,
    paddingVertical: 6,
    textAlignVertical: 'center',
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
  capsuleActionsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    paddingRight: 2,
  },
  capsuleActionIconBtn: {
    alignItems: 'center',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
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
    marginLeft: 4,
    maxHeight: 36,
    maxWidth: 36,
    width: 36,
  },
  capsuleEditSendButton: {
    backgroundColor: '#10B981',
  },
  sendButtonPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.94 }],
  },
  sendDisabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.72,
  },
  voiceBarContainer: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    width: 'auto',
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
    minWidth: 44,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  voiceDurationBadgeDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  voiceDurationText: {
    color: '#3B5AFE',
    fontSize: 12,
    fontWeight: '700',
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
});
