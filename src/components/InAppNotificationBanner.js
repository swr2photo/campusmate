import { Pressable } from './NativePressable';
import Text from './AppText';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  PanResponder,
  Platform,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname } from 'expo-router';
import { useTheme } from '../theme';
import FeatureIcon from './FeatureIcon';
import LiquidGlassView from './LiquidGlassView';

let currentBannerListener = null;
let bannerQueue = [];
let nextBannerId = 1;

const recentShownKeys = new Map();

function getBannerDedupeKey(opts) {
  if (!opts) return '';
  const convId = opts.data?.conversationId || opts.conversationId || '';
  const title = String(opts.title || '');
  const msg = String(opts.message || '');
  return `${convId}:${title}:${msg}`;
}

/**
 * Imperative trigger for a heads-up banner that slides down from the top of the screen.
 * Supports rich options or status shorthand:
 *   showInAppNotification({ title, message, tone: 'success', canReply: true, onReply: ... })
 *   showInAppNotification('บันทึกสำเร็จ', 'success')
 *   showInAppNotification('ข้อผิดพลาด', 'danger')
 */
export function showInAppNotification(options = {}, fallbackTone = 'info') {
  let opts = options;
  if (typeof options === 'string') {
    opts = { message: options, tone: fallbackTone };
  } else if (!options || typeof options !== 'object') {
    opts = { message: String(options ?? ''), tone: fallbackTone };
  } else {
    opts = { ...options };
  }

  const stripStatusSuffix = (str) => typeof str === 'string' ? str.replace(/\s*\[\d{3}\]/g, '').trim() : str;
  if (opts.message) opts.message = stripStatusSuffix(opts.message);
  if (opts.title) opts.title = stripStatusSuffix(opts.title);

  // Deduplication check: ignore identical notifications within 4 seconds
  const dedupeKey = getBannerDedupeKey(opts);
  const now = Date.now();
  if (dedupeKey) {
    const prevTime = recentShownKeys.get(dedupeKey);
    if (prevTime && now - prevTime < 4000) {
      return;
    }
    recentShownKeys.set(dedupeKey, now);
    if (recentShownKeys.size > 50) {
      for (const [k, time] of recentShownKeys.entries()) {
        if (now - time > 15000) recentShownKeys.delete(k);
      }
    }
  }

  // Automatic tone inference if tone was not explicitly specified or is generic
  let tone = opts.tone;
  const rawText = String(opts.message || opts.title || '');
  if (!tone || tone === 'info' || tone === 'general') {
    if (/ไม่สำเร็จ|ไม่สามารถ|ผิดพลาด|ไม่ได้|ไม่ถูกต้อง|ถูกระงับ|ล้มเหลว|error|failed/i.test(rawText)) {
      tone = 'danger';
    } else if (/สำเร็จ|เรียบร้อย|แล้ว$|success|saved|copied/i.test(rawText)) {
      tone = 'success';
    } else if (/คำเตือน|ต้อง|กรุณา|เกินไป|สูงสุด|warning|ขาดการเชื่อมต่อ/i.test(rawText)) {
      tone = 'warning';
    } else if (!tone) {
      tone = opts.type === 'admin_announcement' ? 'info' : 'general';
    }
  }

  const isStatus = opts.type === 'status' || tone !== 'general';

  let defaultTitle = isStatus ? 'แจ้งเตือน' : 'CampusMate';
  let defaultIcon = 'bell.fill';

  if (opts.type === 'admin_announcement') {
    defaultTitle = 'ประกาศจาก CampusMate';
    defaultIcon = 'megaphone';
  } else if (tone === 'success') {
    defaultTitle = 'สำเร็จ';
    defaultIcon = 'checkmark.circle.fill';
  } else if (tone === 'danger' || tone === 'error') {
    defaultTitle = 'ข้อผิดพลาด';
    defaultIcon = 'exclamationmark.circle.fill';
  } else if (tone === 'warning') {
    defaultTitle = 'แจ้งเตือน';
    defaultIcon = 'exclamationmark.triangle.fill';
  } else if (tone === 'info') {
    defaultTitle = 'แจ้งเตือน';
    defaultIcon = 'info.circle.fill';
  } else if (opts.type === 'like' || opts.type === 'match') {
    defaultTitle = opts.type === 'match' ? "It's a Match!" : 'มีคนถูกใจคุณ';
    defaultIcon = 'heart.fill';
  }

  let finalTitle = opts.title;
  let finalMessage = opts.message != null ? String(opts.message) : '';

  // If title was not provided, but message is concise (<= 42 chars) and it's a status notification,
  // promote message to title so it renders as a sleek, single-line status banner.
  if (!finalTitle) {
    if (isStatus && finalMessage.length <= 42 && !finalMessage.includes('\n')) {
      finalTitle = finalMessage;
      finalMessage = '';
    } else {
      finalTitle = defaultTitle;
    }
  }

  const canReply = Boolean(opts.canReply || typeof opts.onReply === 'function');

  const item = {
    id: nextBannerId++,
    title: finalTitle,
    message: finalMessage,
    avatarUri: opts.avatarUri || null,
    icon: opts.icon || defaultIcon,
    tone,
    type: opts.type || (isStatus ? 'status' : 'general'),
    showTimestamp: typeof opts.showTimestamp === 'boolean' ? opts.showTimestamp : !isStatus,
    data: opts.data || null,
    onPress: typeof opts.onPress === 'function' ? opts.onPress : null,
    onReply: typeof opts.onReply === 'function' ? opts.onReply : null,
    canReply,
    duration:
      typeof opts.duration === 'number'
        ? opts.duration
        : tone === 'success' || tone === 'info'
        ? 3400
        : canReply
        ? 7000
        : 4500,
  };

  if (currentBannerListener) {
    currentBannerListener(item);
  } else {
    bannerQueue.push(item);
  }
}

export function hideInAppNotification() {
  if (currentBannerListener) {
    currentBannerListener(null);
  }
}

export default function InAppNotificationHost() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { colors, isDark } = useTheme();
  const [current, setCurrent] = useState(null);

  const translateY = useRef(new Animated.Value(-160)).current;
  const scale = useRef(new Animated.Value(0.94)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const dismissTimer = useRef(null);
  const isDismissing = useRef(false);

  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replySent, setReplySent] = useState(false);
  const replyInputRef = useRef(null);

  const dismiss = useCallback(
    (callback) => {
      if (isDismissing.current) return;
      isDismissing.current = true;
      if (dismissTimer.current) {
        clearTimeout(dismissTimer.current);
        dismissTimer.current = null;
      }

      Animated.parallel([
        Animated.timing(translateY, {
          toValue: -160,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.94,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start(() => {
        setCurrent(null);
        setReplyText('');
        setSendingReply(false);
        setReplySent(false);
        isDismissing.current = false;
        if (typeof callback === 'function') callback();
        if (bannerQueue.length > 0) {
          const next = bannerQueue.shift();
          setTimeout(() => displayBanner(next), 120);
        }
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [opacity, scale, translateY]
  );

  const displayBanner = useCallback(
    (bannerItem) => {
      if (!bannerItem) {
        dismiss();
        return;
      }
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
      isDismissing.current = false;
      setReplyText('');
      setSendingReply(false);
      setReplySent(false);
      setCurrent(bannerItem);

      translateY.setValue(-160);
      scale.setValue(0.94);
      opacity.setValue(0);

      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          friction: 8,
          tension: 70,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          friction: 8,
          tension: 70,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();

      const duration = bannerItem.duration || 4500;
      dismissTimer.current = setTimeout(() => {
        dismiss();
      }, duration);
    },
    [dismiss, opacity, scale, translateY]
  );

  useEffect(() => {
    currentBannerListener = (item) => {
      displayBanner(item);
    };

    if (bannerQueue.length > 0) {
      const initial = bannerQueue.shift();
      displayBanner(initial);
    }

    return () => {
      currentBannerListener = null;
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
  }, [displayBanner]);

  // Suppress & dismiss immediately if navigating to the notification screen
  useEffect(() => {
    if (pathname === '/notifications' || pathname?.includes('notifications')) {
      if (current) dismiss();
    }
  }, [pathname, current, dismiss]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 5 && gesture.dy < 0,
      onPanResponderMove: (_, gesture) => {
        if (gesture.dy < 0) {
          translateY.setValue(gesture.dy);
        }
      },
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dy < -20 || gesture.vy < -0.4) {
          dismiss();
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            friction: 7,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  const handleSendReply = async () => {
    const text = replyText.trim();
    if (!text || sendingReply || replySent) return;
    if (typeof current?.onReply !== 'function') return;

    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    setSendingReply(true);

    try {
      await current.onReply(text);
      setSendingReply(false);
      setReplySent(true);
      setTimeout(() => {
        dismiss();
      }, 500);
    } catch (err) {
      console.warn('[InAppNotification] Failed to send quick reply:', err);
      setSendingReply(false);
      dismissTimer.current = setTimeout(() => {
        dismiss();
      }, 3500);
    }
  };

  if (!current) return null;

  const topInset = Math.max(insets.top, Platform.OS === 'ios' ? 44 : 24);
  const textColor = colors.ink || '#25272B';

  return (
    <Modal
      transparent
      visible={Boolean(current)}
      animationType="none"
      statusBarTranslucent
      presentationStyle="overFullScreen"
      onRequestClose={() => dismiss()}
    >
      <View style={styles.modalContainer} pointerEvents="box-none">
        {/* Transparent backdrop - tapping outside dismisses */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => dismiss()}
          accessibilityRole="button"
          accessibilityLabel="ปิดการแจ้งเตือน"
        />

        {/* Top Heads-up Banner */}
        <View
          pointerEvents="box-none"
          style={[styles.overlayContainer, { top: topInset + 6 }]}
        >
          <Animated.View
            style={[
              styles.bannerAnimatedWrapper,
              {
                opacity,
                transform: [{ translateY }, { scale }],
              },
            ]}
            {...panResponder.panHandlers}
          >
            <LiquidGlassView
              glassEffectStyle="regular"
              borderWidth={0}
              specular={false}
              style={styles.bannerGlass}
            >
              {/* Main Content Area: tapping navigates to target */}
              <Pressable
                onPress={() => {
                  const banner = current;
                  dismiss(() => {
                    if (banner?.onPress) banner.onPress(banner.data);
                  });
                }}
                style={styles.contentRow}
                accessibilityRole="button"
                accessibilityLabel={`${current.title}: ${current.message || ''}`}
              >
                {/* Avatar / Icon Badge */}
                {current.avatarUri ? (
                  <View style={styles.avatarContainer}>
                    <Image
                      source={{ uri: current.avatarUri }}
                      style={styles.avatarImage}
                      resizeMode="cover"
                    />
                  </View>
                ) : (
                  <View style={styles.iconContainer}>
                    <FeatureIcon
                      name={current.icon || 'bell.fill'}
                      size={20}
                      color={textColor}
                    />
                  </View>
                )}

                {/* Text Content */}
                <View style={styles.textContainer}>
                  <View style={[styles.headerLine, !current.message && styles.headerLineSingle]}>
                    <Text
                      style={[
                        styles.title,
                        { color: textColor },
                        !current.message && styles.titleSingleLine,
                      ]}
                      numberOfLines={!current.message ? 2 : 1}
                    >
                      {current.title}
                    </Text>
                    {current.showTimestamp && (
                      <>
                        <View style={styles.dotSeparator} />
                        <Text style={styles.timeLabel}>ตอนนี้</Text>
                      </>
                    )}
                  </View>
                  {Boolean(current.message) && (
                    <Text
                      style={[styles.message, { color: colors.inkMuted || '#6B7078' }]}
                      numberOfLines={2}
                    >
                      {current.message}
                    </Text>
                  )}
                </View>

                {/* Close Button */}
                <Pressable
                  onPress={() => dismiss()}
                  style={styles.closeBtn}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="ปิด"
                >
                  <FeatureIcon name="xmark" size={13} color={colors.inkMuted || '#94A3B8'} />
                </Pressable>
              </Pressable>

              {/* Inline Quick Reply Box */}
              {Boolean(current.canReply && current.onReply) && (
                <View style={styles.replyRow}>
                  <TextInput
                    ref={replyInputRef}
                    style={[
                      styles.replyInput,
                      {
                        color: textColor,
                        backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)',
                        borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)',
                      },
                    ]}
                    placeholder="ตอบกลับ..."
                    placeholderTextColor={isDark ? '#8E8E93' : '#94A3B8'}
                    value={replyText}
                    onChangeText={setReplyText}
                    onFocus={() => {
                      if (dismissTimer.current) {
                        clearTimeout(dismissTimer.current);
                        dismissTimer.current = null;
                      }
                    }}
                    returnKeyType="send"
                    onSubmitEditing={handleSendReply}
                    editable={!sendingReply && !replySent}
                    maxLength={500}
                    blurOnSubmit={false}
                  />
                  <Pressable
                    onPress={handleSendReply}
                    disabled={!replyText.trim() || sendingReply || replySent}
                    style={[
                      styles.sendBtn,
                      {
                        backgroundColor: replySent
                          ? '#10B981'
                          : replyText.trim()
                          ? (colors.primary || '#007AFF')
                          : (isDark ? 'rgba(255,255,255,0.1)' : '#E2E8F0'),
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="ส่งข้อความตอบกลับ"
                  >
                    {sendingReply ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : replySent ? (
                      <FeatureIcon name="checkmark" size={13} color="#FFFFFF" />
                    ) : (
                      <FeatureIcon
                        name="paperplane.fill"
                        size={13}
                        color={replyText.trim() ? '#FFFFFF' : (isDark ? '#6B7280' : '#94A3B8')}
                      />
                    )}
                  </Pressable>
                </View>
              )}
            </LiquidGlassView>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  overlayContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 99999,
    elevation: 99999,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  bannerAnimatedWrapper: {
    width: '100%',
    maxWidth: 440,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 14,
  },
  bannerGlass: {
    width: '100%',
    borderRadius: 24,
    borderCurve: 'continuous',
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    marginRight: 11,
    flexShrink: 0,
  },
  avatarImage: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E2E8F0',
  },
  iconContainer: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    backgroundColor: 'rgba(0,0,0,0.04)',
    flexShrink: 0,
  },
  textContainer: {
    flex: 1,
    paddingRight: 6,
  },
  headerLine: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  headerLineSingle: {
    marginBottom: 0,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  titleSingleLine: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 19,
  },
  dotSeparator: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#94A3B8',
    marginHorizontal: 5,
  },
  timeLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: '#94A3B8',
  },
  message: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
    backgroundColor: 'rgba(128,128,128,0.12)',
  },
  replyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 9,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(128,128,128,0.18)',
  },
  replyInput: {
    flex: 1,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 0,
    fontSize: 13,
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
});
