import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Reanimated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import CachedImage from './CachedImage';
import FeatureIcon from './FeatureIcon';
import { GlassBackground, useLiquidGlass } from './LiquidGlassSurface';
import { project, rubberband } from '../utils/motion';
import { GREETING_MAX_LENGTH, normalizeGreeting } from '../services/greetingMessage.mjs';
import { buildIcebreakers, talkingPoint } from '../services/greetingIcebreakers.mjs';

const SHEET_RADIUS = 28;
const OPEN_SPRING = { damping: 24, stiffness: 260, mass: 0.9 };
const CLOSE_MS = 220;
const CLOSE_EASING = Easing.in(Easing.cubic);
const DISMISS_DISTANCE = 100;
const DISMISS_VELOCITY = 600;

export default function GreetingComposerSheet({
  visible,
  profile,
  imageUri,
  onCancel,
  onSend,
  colors = {},
  isDark = false,
}) {
  const [draft, setDraft] = useState('');
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const glass = useLiquidGlass();

  const chips = useMemo(() => (profile ? buildIcebreakers(profile) : []), [profile]);
  const point = useMemo(() => (profile ? talkingPoint(profile) : null), [profile]);
  const count = Array.from(draft).length;
  const canSend = normalizeGreeting(draft).length > 0;

  const translateY = useSharedValue(600);
  const keyboardOffset = useSharedValue(0);
  const [keyboardHeightState, setKeyboardHeightState] = useState(0);
  const fade = useSharedValue(0);
  const dragStartY = useSharedValue(0);
  const isClosingRef = useRef(false);

  // Smooth keyboard offset tracking for both Android & iOS
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onKeyboardShow = (event) => {
      const height = event?.endCoordinates?.height || 0;
      setKeyboardHeightState(height);
      const duration = Platform.OS === 'ios' ? (event?.duration || 250) : 180;
      keyboardOffset.set(
        withTiming(-height, {
          duration,
          easing: Easing.out(Easing.cubic),
        })
      );
    };

    const onKeyboardHide = (event) => {
      setKeyboardHeightState(0);
      const duration = Platform.OS === 'ios' ? (event?.duration || 200) : 160;
      keyboardOffset.set(
        withTiming(0, {
          duration,
          easing: Easing.out(Easing.cubic),
        })
      );
    };

    const showSub = Keyboard.addListener(showEvent, onKeyboardShow);
    const hideSub = Keyboard.addListener(hideEvent, onKeyboardHide);

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [keyboardOffset]);

  useEffect(() => {
    if (visible) {
      setDraft('');
      isClosingRef.current = false;
      fade.set(withTiming(1, { duration: reduceMotion ? 140 : 200 }));
      translateY.set(reduceMotion ? 0 : 600);
      if (!reduceMotion) {
        translateY.set(withSpring(0, OPEN_SPRING));
      }
    } else {
      Keyboard.dismiss();
      keyboardOffset.set(0);
      setKeyboardHeightState(0);
    }
  }, [visible, profile?.id, reduceMotion, fade, translateY, keyboardOffset]);

  const unlockClose = useCallback(() => {
    isClosingRef.current = false;
  }, []);

  const finishClose = useCallback(() => {
    isClosingRef.current = false;
    onCancel?.();
  }, [onCancel]);

  const closeSheet = useCallback(() => {
    if (!visible || isClosingRef.current) return;
    isClosingRef.current = true;
    Keyboard.dismiss();
    fade.set(withTiming(0, { duration: CLOSE_MS }));
    translateY.set(
      withTiming(reduceMotion ? 0 : 600, { duration: CLOSE_MS, easing: CLOSE_EASING }, (finished) => {
        if (finished) scheduleOnRN(finishClose);
        else scheduleOnRN(unlockClose);
      })
    );
  }, [fade, finishClose, reduceMotion, translateY, unlockClose, visible]);

  const panGesture = useMemo(() => Gesture.Pan()
    .activeOffsetY(6)
    .onStart(() => {
      Keyboard.dismiss();
      cancelAnimation(translateY);
      dragStartY.set(translateY.get());
    })
    .onUpdate((event) => {
      const next = dragStartY.get() + event.translationY;
      translateY.set(next < 0 ? rubberband(next, 500) : next);
    })
    .onEnd((event) => {
      const projected = translateY.get() + project(event.velocityY);
      if (projected > DISMISS_DISTANCE || event.velocityY > DISMISS_VELOCITY) {
        scheduleOnRN(closeSheet);
      } else {
        translateY.set(withSpring(0, OPEN_SPRING));
      }
    }), [closeSheet, dragStartY, translateY]);

  const handleAccessibilityAction = useCallback((event) => {
    const action = event?.nativeEvent?.actionName;
    if (action === 'decrement' || action === 'escape') {
      closeSheet();
    }
  }, [closeSheet]);

  const send = (kind) => {
    if (!canSend) return;
    Keyboard.dismiss();
    onSend(normalizeGreeting(draft), kind);
  };

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: translateY.get() + keyboardOffset.get() },
    ],
  }));

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: fade.get(),
  }));

  // Theme-aware palette with strong contrast and opaque surfaces for Android
  const ink = colors.ink || (isDark ? '#F8FAFC' : '#0F172A');
  const muted = colors.inkMuted || (isDark ? '#94A3B8' : '#64748B');
  const accent = colors.primary || '#2563EB';
  const star = colors.amber || '#F59E0B';

  const surfaceFill = isDark
    ? (colors.surfaceContainerHigh || colors.card || '#26221E')
    : (colors.surface || colors.card || '#FFFFFF');
  const inputBg = isDark
    ? (colors.surfaceContainerLow || '#1E1B18')
    : (colors.surfaceRaised || '#F3F4F6');
  const inputBorder = isDark
    ? 'rgba(255,255,255,0.14)'
    : (colors.line || '#E2E8F0');
  const chipBg = isDark
    ? (colors.surfaceContainerLow || '#334155')
    : (colors.surfaceRaised || '#EDF2F7');
  const chipBorder = isDark
    ? 'rgba(255,255,255,0.1)'
    : (colors.line || 'rgba(0,0,0,0.08)');
  const handleColor = isDark
    ? 'rgba(255,255,255,0.25)'
    : 'rgba(0,0,0,0.2)';
  const sheetBorder = isDark
    ? 'rgba(255,255,255,0.12)'
    : 'rgba(0,0,0,0.08)';

  const sheetBackground = glass && Platform.OS === 'ios' ? 'transparent' : surfaceFill;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={closeSheet}
      statusBarTranslucent
    >
      <GestureHandlerRootView style={styles.root}>
        {/* Backdrop (press outside sheet to dismiss) */}
        <Reanimated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropAnimatedStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ปิด"
            style={StyleSheet.absoluteFill}
            onPress={closeSheet}
          />
        </Reanimated.View>

        {/* Dock wrapper anchors sheet to bottom of screen */}
        <View style={styles.dock} pointerEvents="box-none">
          <Reanimated.View
            onStartShouldSetResponder={() => true}
            accessibilityLabel="หน้าต่างส่งข้อความทักทาย"
            accessibilityViewIsModal
            onAccessibilityAction={handleAccessibilityAction}
            accessibilityActions={[{ name: 'decrement', label: 'ปิด' }]}
            style={[
              styles.sheet,
              {
                backgroundColor: sheetBackground,
                borderColor: sheetBorder,
                paddingBottom: Math.max(insets.bottom, 16),
                maxHeight: Math.max(260, windowHeight - keyboardHeightState - insets.top - 16),
              },
              sheetAnimatedStyle,
            ]}
          >
              {glass && Platform.OS === 'ios' ? <GlassBackground style={styles.sheetRadius} /> : null}
              {!glass && Platform.OS === 'ios' ? (
                <BlurView intensity={80} tint={isDark ? 'dark' : 'light'} style={[StyleSheet.absoluteFill, styles.sheetRadius]} />
              ) : null}

              {/* Drag handle & Profile header */}
              <GestureDetector gesture={panGesture}>
                <View collapsable={false} style={styles.headerDraggable}>
                  <View style={[styles.handle, { backgroundColor: handleColor }]} />
                  <View style={styles.header}>
                    {imageUri ? (
                      <CachedImage source={{ uri: imageUri }} style={styles.avatar} contentFit="cover" />
                    ) : (
                      <View style={[styles.avatar, { backgroundColor: colors.primarySoft || 'rgba(127,127,127,0.2)' }]}>
                        <FeatureIcon name="person.fill" size={24} color={accent} />
                      </View>
                    )}
                    <View style={styles.headerCopy}>
                      <Text style={[styles.name, { color: ink }]} numberOfLines={1}>
                        {profile?.nickname || profile?.name || 'ผู้ใช้ CampusMate'}
                        {profile?.age ? ` ${profile.age}` : ''}
                      </Text>
                      {point ? (
                        <Text style={[styles.point, { color: muted }]} numberOfLines={1}>
                          คุยเรื่อง {point.label}
                        </Text>
                      ) : null}
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="ปิดหน้าต่าง"
                      hitSlop={10}
                      onPress={closeSheet}
                      style={({ pressed }) => [
                        styles.closeBtn,
                        { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' },
                        pressed && styles.pressed,
                      ]}
                    >
                      <FeatureIcon name="xmark" size={16} color={muted} />
                    </Pressable>
                  </View>
                </View>
              </GestureDetector>

              <ScrollView
                style={styles.bodyScroll}
                contentContainerStyle={styles.bodyScrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
                nestedScrollEnabled
              >
                {/* Quick Icebreaker starter chips */}
                {chips.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.chipScroll}
                    contentContainerStyle={styles.chips}
                    keyboardShouldPersistTaps="handled"
                    nestedScrollEnabled
                  >
                    {chips.map((chip) => (
                      <Pressable
                        key={chip}
                        accessibilityRole="button"
                        accessibilityLabel={`ใช้ข้อความ ${chip}`}
                        onPress={() => setDraft(chip)}
                        style={({ pressed }) => [
                          styles.chip,
                          { backgroundColor: chipBg, borderColor: chipBorder },
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={[styles.chipText, { color: accent }]} numberOfLines={1}>
                          {chip}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : null}

                {/* Solid Message input container */}
                <TextInput
                  value={draft}
                  onChangeText={(text) => setDraft(Array.from(text).slice(0, GREETING_MAX_LENGTH).join(''))}
                  placeholder="เขียนข้อความทักทาย..."
                  placeholderTextColor={muted}
                  multiline
                  accessibilityLabel="ข้อความทักทาย"
                  style={[
                    styles.input,
                    {
                      color: ink,
                      backgroundColor: inputBg,
                      borderColor: inputBorder,
                    },
                  ]}
                />

                {/* Actions footer */}
                <View style={styles.footer}>
                  <Text style={[styles.counter, { color: muted }]}>
                    {count}/{GREETING_MAX_LENGTH}
                  </Text>
                  <View style={styles.actions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="ส่งข้อความทักทายพร้อมซุปเปอร์ไลก์"
                      disabled={!canSend}
                      onPress={() => send('super')}
                      style={({ pressed }) => [
                        styles.send,
                        { backgroundColor: star, opacity: canSend ? 1 : 0.45 },
                        pressed && canSend && styles.pressed,
                      ]}
                    >
                      <View style={styles.sendContent}>
                        <FeatureIcon name="star.fill" size={16} color="#FFFFFF" />
                        <Text style={styles.sendText}>Super Like</Text>
                      </View>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="ส่งข้อความทักทายพร้อมถูกใจ"
                      disabled={!canSend}
                      onPress={() => send('like')}
                      style={({ pressed }) => [
                        styles.send,
                        { backgroundColor: accent, opacity: canSend ? 1 : 0.45 },
                        pressed && canSend && styles.pressed,
                      ]}
                    >
                      <View style={styles.sendContent}>
                        <FeatureIcon name="heart.fill" size={16} color="#FFFFFF" />
                        <Text style={styles.sendText}>ส่งพร้อมถูกใจ</Text>
                      </View>
                    </Pressable>
                  </View>
                </View>
              </ScrollView>
            </Reanimated.View>
          </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: {
    backgroundColor: 'rgba(8, 12, 20, 0.52)',
  },
  dock: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
  },
  bodyScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  bodyScrollContent: {
    gap: 12,
    paddingBottom: 4,
  },
  sheet: {
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 12,
    elevation: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
  },
  sheetRadius: {
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
  },
  headerDraggable: {
    paddingBottom: 4,
    gap: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  point: {
    fontSize: 13,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  chips: {
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    alignSelf: 'flex-start',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    maxWidth: 240,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    minHeight: 80,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  footer: {
    gap: 8,
  },
  counter: {
    fontSize: 12,
    alignSelf: 'flex-end',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  send: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    paddingVertical: 12,
    minHeight: 48,
  },
  sendContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sendText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.76,
  },
});
