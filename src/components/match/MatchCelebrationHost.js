import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Modal, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Image from '../CachedImage';
import Text from '../AppText';
import FeatureIcon from '../FeatureIcon';
import { Pressable } from '../NativePressable';
import { useAuth } from '../../context/AuthContext';
import { useAppProfile } from '../../context/AppContext';
import { getProfilePhotos } from '../../utils/discoveryPresentation';
import { getImageRequestUri } from '../../utils/useRemoteImage';
import { matchCelebrations } from '../../utils/matchCelebration';
import { useOverlayGate } from '../../utils/overlayGate';
import { useTheme } from '../../theme';

const MASCOT = require('../../../assets/mascot/likes-matched.png');
const MASCOT_RATIO = 1536 / 1024;
// Centre of the empty speech bubble in the mascot art, as a fraction of the image.
const BUBBLE_CENTER = { x: 0.522, y: 0.227 };

const BRAND = { sky: '#5AAEFF', coral: '#FF7F66', mint: '#13A97C', white: '#FFFFFF' };
const BACKDROP = {
  light: ['#3A86EA', '#2869C7', '#0F2F6B'],
  dark: ['#1E4F9C', '#122F66', '#060C1C'],
};

// Timeline (ms): the photos fly in, touch at IMPACT_AT, and everything else
// hangs off that moment. Settles in about 1.3 s; input is live throughout.
const FLY_DELAY = 140;
const FLY_MS = 480;
const IMPACT_AT = FLY_DELAY + FLY_MS;
const EXIT_MS = 220;

const CONFETTI = Array.from({ length: 18 }, (_, index) => ({
  angle: (index / 18) * Math.PI * 2 + (index % 2 ? 0.18 : -0.12),
  reach: 92 + (index % 4) * 28,
  kind: index % 6 === 0 ? 'heart' : index % 2 ? 'bar' : 'dot',
  color: [BRAND.sky, BRAND.coral, BRAND.mint, BRAND.white][index % 4],
  spin: (index % 2 ? 1 : -1) * (160 + (index % 3) * 110),
  delay: (index % 3) * 0.03,
}));

function playMatchHaptic() {
  if (Platform.OS === 'web') return;
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

function displayName(partner) {
  return String(partner?.name || partner?.nickname || 'เพื่อนใหม่').trim() || 'เพื่อนใหม่';
}

/**
 * Mounted once at the root. Plays the "จับคู่สำเร็จ" moment for each new
 * match handed to celebrateMatch() (src/utils/matchCelebration.js).
 */
export default function MatchCelebrationHost() {
  const { user } = useAuth();
  const { profile } = useAppProfile();
  const entry = useSyncExternalStore(matchCelebrations.subscribe, matchCelebrations.getCurrent, matchCelebrations.getCurrent);

  useEffect(() => {
    void matchCelebrations.setAccount(user?.id || null, AsyncStorage);
    return () => { void matchCelebrations.setAccount(null); };
  }, [user?.id]);

  const finish = useCallback((entryId, session) => matchCelebrations.finish(entryId, session), []);
  if (!entry || entry.session.account !== user?.id || !matchCelebrations.isCurrentSession(entry.session)) return null;
  return <MatchCelebration key={entry.id} entry={entry} me={profile?.id === entry.session.account ? profile : null} onFinished={finish} />;
}

function MatchCelebration({ entry, me, onFinished }) {
  const { isDark } = useTheme();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [visible, setVisible] = useState(true);
  const headerRef = useRef(null);
  const closing = useRef(false);
  const dismissed = useRef(false);
  const pendingAction = useRef(null);
  const dismissTimer = useRef(null);
  useOverlayGate('matchCelebration', visible);

  const name = displayName(entry.partner);
  const bioText = typeof entry.partner?.bio === 'string' ? entry.partner.bio.trim() : '';
  const contentWidth = Math.min(windowWidth - insets.left - insets.right - 40, 440);
  const avatarSize = Math.round(Math.min(140, Math.max(104, contentWidth * 0.34)));
  // Start just past the screen edge so the photos read as arriving from outside.
  const travel = windowWidth / 2 + avatarSize * 0.4;

  // Reduce Motion: everything starts in its final place and the whole view fades.
  const settled = reduceMotion ? 1 : 0;
  const enter = useSharedValue(0);
  const leave = useSharedValue(0);
  const fly = useSharedValue(settled);
  const impact = useSharedValue(0);
  const ring = useSharedValue(0);
  const burst = useSharedValue(0);
  const heart = useSharedValue(settled);
  const glow = useSharedValue(settled);
  const orbit = useSharedValue(0);
  const title = useSharedValue(settled);
  const subtitle = useSharedValue(settled);
  const mascot = useSharedValue(settled);
  const bubble = useSharedValue(settled);
  const bob = useSharedValue(0);
  const actions = useSharedValue(settled);

  useEffect(() => {
    if (reduceMotion) {
      // Reanimated skips animations under Reduce Motion by default; a short
      // dissolve is still wanted, so this one fade opts out.
      enter.set(withTiming(1, { duration: 240, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.Never }));
      playMatchHaptic();
      return undefined;
    }
    // Reanimated 4 defaults springs to mass 4; these are tuned for mass 1.
    const spring = (config) => withSpring(1, { mass: 1, ...config });
    enter.set(withTiming(1, { duration: 280, easing: Easing.out(Easing.quad) }));
    fly.set(withDelay(FLY_DELAY, withTiming(1, { duration: FLY_MS, easing: Easing.bezier(0.3, 0.05, 0.25, 1) })));
    impact.set(withDelay(IMPACT_AT, withSequence(
      withTiming(1, { duration: 90, easing: Easing.out(Easing.quad) }),
      withSpring(0, { damping: 14, stiffness: 260, mass: 1 }),
    )));
    ring.set(withDelay(IMPACT_AT, withTiming(1, { duration: 760, easing: Easing.out(Easing.cubic) })));
    burst.set(withDelay(IMPACT_AT, withTiming(1, { duration: 1100, easing: Easing.linear })));
    heart.set(withDelay(IMPACT_AT - 40, withSequence(
      spring({ damping: 9, stiffness: 240, mass: 0.8 }),
      withDelay(220, withTiming(1.16, { duration: 130, easing: Easing.out(Easing.quad) })),
      withTiming(1, { duration: 260, easing: Easing.inOut(Easing.quad) }),
    )));
    glow.set(withDelay(IMPACT_AT - 120, withSequence(
      withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }),
      withRepeat(withSequence(
        withTiming(1.07, { duration: 1700, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: 1700, easing: Easing.inOut(Easing.sin) }),
      ), -1, false),
    )));
    orbit.set(withRepeat(withTiming(1, { duration: 16000, easing: Easing.linear }), -1, false));
    title.set(withDelay(IMPACT_AT + 40, spring({ damping: 16, stiffness: 170 })));
    subtitle.set(withDelay(IMPACT_AT + 130, spring({ damping: 18, stiffness: 170 })));
    mascot.set(withDelay(IMPACT_AT + 200, spring({ damping: 15, stiffness: 120 })));
    bubble.set(withDelay(IMPACT_AT + 640, spring({ damping: 8, stiffness: 260 })));
    bob.set(withDelay(IMPACT_AT + 1100, withRepeat(withSequence(
      withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
      withTiming(0, { duration: 1400, easing: Easing.inOut(Easing.sin) }),
    ), -1, false)));
    actions.set(withDelay(IMPACT_AT + 280, spring({ damping: 18, stiffness: 180 })));
    const hapticTimer = setTimeout(() => { if (!closing.current) playMatchHaptic(); }, IMPACT_AT);
    return () => {
      clearTimeout(hapticTimer);
      [actions, bob, bubble, burst, enter, fly, glow, heart, impact, mascot, orbit, ring, subtitle, title].forEach((value) => cancelAnimation(value));
    };
  }, [actions, bob, bubble, burst, enter, fly, glow, heart, impact, mascot, orbit, reduceMotion, ring, subtitle, title]);

  // Screen readers land on the title, which reads the whole message.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        if (headerRef.current) AccessibilityInfo.sendAccessibilityEvent?.(headerRef.current, 'focus');
      } catch { /* Not every platform supports moving focus. */ }
    }, reduceMotion ? 300 : IMPACT_AT + 120);
    return () => clearTimeout(timer);
  }, [reduceMotion]);

  useEffect(() => () => {
    clearTimeout(dismissTimer.current);
    pendingAction.current = null;
    cancelAnimation(leave);
  }, [leave]);

  const handleDismissed = useCallback(() => {
    if (dismissed.current) return;
    dismissed.current = true;
    clearTimeout(dismissTimer.current);
    const action = pendingAction.current;
    pendingAction.current = null;
    onFinished(entry.id, entry.session);
    if (matchCelebrations.isCurrentSession(entry.session)) action?.();
  }, [entry.id, entry.session, onFinished]);

  const hide = useCallback(() => {
    setVisible(false);
    // iOS reports when the modal is really gone (onDismiss); navigating
    // while it is still presented can be dropped by the native stack.
    if (Platform.OS === 'ios') dismissTimer.current = setTimeout(handleDismissed, 700);
    else handleDismissed();
  }, [handleDismissed]);

  const close = useCallback((action = null) => {
    if (closing.current) return;
    if (!matchCelebrations.isCurrentSession(entry.session)) return;
    closing.current = true;
    // Android and web can navigate underneath straight away: the chat slides
    // in while the celebration fades. iOS waits for the modal to leave.
    if (Platform.OS === 'ios') pendingAction.current = action;
    else action?.();
    leave.set(withTiming(1, { duration: reduceMotion ? 160 : EXIT_MS, easing: Easing.bezier(0.23, 1, 0.32, 1), reduceMotion: ReduceMotion.Never }, (finished) => {
      if (finished) scheduleOnRN(hide);
    }));
  }, [entry.session, hide, leave, reduceMotion]);

  const openChat = useCallback(() => close(entry.onOpenChat), [close, entry.onOpenChat]);
  const keepBrowsing = useCallback(() => close(null), [close]);

  const rootStyle = useAnimatedStyle(() => ({
    opacity: 1 - leave.get(),
    transform: [{ scale: reduceMotion ? 1 : 1 - leave.get() * 0.03 }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: enter.get() }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: reduceMotion ? enter.get() : 1 }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, title.get()),
    transform: [{ translateY: (1 - title.get()) * 16 }, { scale: 0.94 + 0.06 * title.get() }],
  }));
  const subtitleStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, subtitle.get()),
    transform: [{ translateY: (1 - subtitle.get()) * 12 }],
  }));
  const actionsStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, actions.get()),
    transform: [{ translateY: (1 - actions.get()) * 18 }],
  }));

  const mascotMinHeight = windowHeight < 640 ? 0 : 84;

  return (
    <Modal
      animationType="none"
      hardwareAccelerated
      navigationBarTranslucent
      onDismiss={handleDismissed}
      onRequestClose={keepBrowsing}
      statusBarTranslucent
      supportedOrientations={['portrait']}
      transparent
      visible={visible}
    >
      <StatusBar style="light" />
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={keepBrowsing}
        style={[StyleSheet.absoluteFill, rootStyle]}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backdropStyle]}>
          <LinearGradient
            colors={isDark ? BACKDROP.dark : BACKDROP.light}
            locations={[0, 0.5, 1]}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        <Animated.ScrollView
          alwaysBounceVertical={false}
          bounces={false}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          style={[{ flex: 1 }, contentStyle]}
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + Math.min(72, Math.max(16, (windowHeight - 600) * 0.22)),
              paddingBottom: insets.bottom + 16,
              paddingLeft: insets.left + 20,
              paddingRight: insets.right + 20,
            },
          ]}
        >
          <MatchStage
            avatarSize={avatarSize}
            burst={burst}
            fly={fly}
            glow={glow}
            heart={heart}
            impact={impact}
            me={me}
            orbit={orbit}
            partner={entry.partner}
            ring={ring}
            travel={travel}
          />

          <View
            ref={headerRef}
            accessible
            accessibilityLabel={`จับคู่สำเร็จ! คุณกับ ${name} ถูกใจกันและกัน`}
            accessibilityRole="header"
            style={styles.header}
          >
            <Animated.View style={titleStyle}>
              <Text maxFontSizeMultiplier={1.6} style={styles.title}>จับคู่สำเร็จ!</Text>
            </Animated.View>
            <Animated.View style={subtitleStyle}>
              <Text style={styles.subtitle}>
                คุณกับ <Text style={styles.subtitleName}>{name}</Text> ถูกใจกันและกัน
              </Text>
            </Animated.View>
            {bioText ? (
              <Animated.View style={subtitleStyle}>
                <Text numberOfLines={3} style={styles.bio}>{bioText}</Text>
              </Animated.View>
            ) : null}
          </View>

          <MascotPair bob={bob} bubble={bubble} minHeight={mascotMinHeight} progress={mascot} />

          <Animated.View style={[styles.actions, actionsStyle]}>
            <Pressable
              accessibilityHint="เปิดห้องแชต"
              accessibilityLabel={`ส่งข้อความหา ${name}`}
              accessibilityRole="button"
              android_ripple={{ color: 'rgba(40, 105, 199, 0.18)' }}
              onPress={openChat}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <FeatureIcon color="#1D56AB" name="bubble.left.fill" size={20} />
              <Text style={styles.primaryButtonText}>ส่งข้อความ</Text>
            </Pressable>
            <Pressable
              accessibilityHint="ปิดหน้านี้แล้วกลับไปหาเพื่อน"
              accessibilityLabel="หาเพื่อนต่อ"
              accessibilityRole="button"
              android_ripple={{ color: 'rgba(255, 255, 255, 0.18)' }}
              onPress={keepBrowsing}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryButtonText}>หาเพื่อนต่อ</Text>
            </Pressable>
          </Animated.View>
        </Animated.ScrollView>
      </Animated.View>
    </Modal>
  );
}

/** Both photos, the heart where they meet, and the light around them. Decorative. */
function MatchStage({ avatarSize, burst, fly, glow, heart, impact, me, orbit, partner, ring, travel }) {
  const overlap = Math.round(avatarSize * 0.22);
  const stageWidth = avatarSize * 2 - overlap;
  const heartSize = 52;
  const heartTop = avatarSize - heartSize * 0.6;
  const glowSize = Math.round(stageWidth * 1.9);
  const orbitSize = stageWidth + 64;
  const centerY = avatarSize / 2;

  const glowStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, glow.get()),
    transform: [{ scale: 0.5 + 0.5 * glow.get() }],
  }));
  const orbitStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, glow.get()) * 0.9,
    transform: [{ rotate: `${orbit.get() * 360}deg` }],
  }));
  const heartStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, heart.get() * 2),
    transform: [{ scale: heart.get() }, { rotate: `${(1 - Math.min(1, heart.get())) * -24}deg` }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.get() > 0 ? (1 - ring.get()) * 0.85 : 0,
    transform: [{ scale: 0.4 + ring.get() * 2.4 }],
  }));
  const echoStyle = useAnimatedStyle(() => {
    const t = Math.max(0, (ring.get() - 0.12) / 0.88);
    return { opacity: t > 0 ? (1 - t) * 0.6 : 0, transform: [{ scale: 0.4 + t * 3.4 }] };
  });

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.stage, { width: stageWidth, height: avatarSize + 34 }]}
    >
      <Animated.View
        style={[
          styles.glow,
          { width: glowSize, height: glowSize, top: centerY - glowSize / 2, left: (stageWidth - glowSize) / 2 },
          glowStyle,
        ]}
      />
      <Animated.View
        style={[
          styles.orbit,
          { width: orbitSize, height: orbitSize, borderRadius: orbitSize / 2, top: centerY - orbitSize / 2, left: (stageWidth - orbitSize) / 2 },
          orbitStyle,
        ]}
      >
        <View style={[styles.orbitDot, { backgroundColor: BRAND.sky, width: 10, height: 10, top: -5, left: orbitSize / 2 - 5 }]} />
        <View style={[styles.orbitDot, { backgroundColor: BRAND.coral, width: 8, height: 8, bottom: orbitSize * 0.12, left: orbitSize * 0.1 }]} />
        <View style={[styles.orbitDot, { backgroundColor: BRAND.mint, width: 7, height: 7, bottom: orbitSize * 0.2, right: orbitSize * 0.04 }]} />
      </Animated.View>

      <FlyingAvatar avatarSize={avatarSize} fly={fly} impact={impact} profile={me} side="left" travel={travel} />
      <FlyingAvatar
        avatarSize={avatarSize}
        fly={fly}
        impact={impact}
        profile={partner}
        side="right"
        style={{ marginLeft: -overlap }}
        travel={travel}
      />

      <View style={[styles.burstOrigin, { top: heartTop + heartSize / 2, left: stageWidth / 2 }]}>
        <Animated.View style={[styles.ring, echoStyle, { borderColor: BRAND.sky }]} />
        <Animated.View style={[styles.ring, ringStyle]} />
        {CONFETTI.map((piece, index) => <ConfettiPiece key={index} burst={burst} piece={piece} />)}
      </View>

      <Animated.View
        style={[
          styles.heartBadge,
          { width: heartSize, height: heartSize, borderRadius: heartSize / 2, top: heartTop, left: stageWidth / 2 - heartSize / 2 },
          heartStyle,
        ]}
      >
        <FeatureIcon color={BRAND.coral} name="heart.fill" size={26} />
      </Animated.View>
    </View>
  );
}

function FlyingAvatar({ avatarSize, fly, impact, profile, side, style, travel }) {
  const direction = side === 'left' ? -1 : 1;
  const uri = getProfilePhotos(profile, getImageRequestUri)[0] || null;
  const inner = avatarSize - 8;
  const animatedStyle = useAnimatedStyle(() => {
    const progress = fly.get();
    const recoil = impact.get();
    return {
      opacity: Math.min(1, progress * 3),
      transform: [
        { translateX: direction * ((1 - progress) * travel + recoil * 10) },
        // A shallow toss: up and over, then down into place.
        { translateY: -Math.sin(progress * Math.PI) * 36 },
        { rotate: `${direction * (8 + (1 - progress) * 22)}deg` },
        { scale: (0.72 + 0.28 * progress) * (1 - recoil * 0.04) },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.avatar,
        { width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2, backgroundColor: profile?.avatarColor || BRAND.sky },
        side === 'right' && styles.avatarFront,
        style,
        animatedStyle,
      ]}
    >
      {uri ? (
        <Image
          cachePolicy="memory-disk"
          contentFit="cover"
          recyclingKey={uri}
          source={{ uri }}
          style={{ width: inner, height: inner, borderRadius: inner / 2 }}
          transition={0}
        />
      ) : profile?.avatar ? (
        <Text style={{ fontSize: avatarSize * 0.4 }}>{profile.avatar}</Text>
      ) : (
        <FeatureIcon color={BRAND.white} name="person.fill" size={avatarSize * 0.42} />
      )}
    </Animated.View>
  );
}

function ConfettiPiece({ burst, piece }) {
  const style = useAnimatedStyle(() => {
    const t = Math.min(1, Math.max(0, (burst.get() - piece.delay) / (1 - piece.delay)));
    const travelled = 1 - (1 - t) * (1 - t);
    return {
      opacity: t <= 0 ? 0 : t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35,
      transform: [
        { translateX: Math.cos(piece.angle) * piece.reach * travelled },
        { translateY: Math.sin(piece.angle) * piece.reach * travelled + 70 * t * t },
        { rotate: `${piece.spin * t}deg` },
        { scale: 0.6 + 0.4 * Math.min(1, t * 4) },
      ],
    };
  });
  if (piece.kind === 'heart') {
    return (
      <Animated.View style={[styles.confetti, style]}>
        <FeatureIcon color={piece.color} name="heart.fill" size={14} />
      </Animated.View>
    );
  }
  return <Animated.View style={[styles.confetti, piece.kind === 'bar' ? styles.confettiBar : styles.confettiDot, { backgroundColor: piece.color }, style]} />;
}

/** The two mascots, a heart popping into their speech bubble. Hidden when space is short. */
function MascotPair({ bob, bubble, minHeight, progress }) {
  const [box, setBox] = useState(null);
  const imageWidth = box ? Math.min(box.width, box.height * MASCOT_RATIO, 340) : 0;
  const imageHeight = imageWidth / MASCOT_RATIO;
  const show = Boolean(box) && minHeight > 0 && imageHeight >= minHeight;
  const bubbleIcon = Math.round(imageWidth * 0.075);

  const mascotStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, progress.get()),
    transform: [{ translateY: (1 - progress.get()) * 40 - bob.get() * 4 }],
  }));
  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, bubble.get() * 2),
    transform: [{ scale: bubble.get() }],
  }));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setBox((current) => (current?.width === width && current?.height === height ? current : { width, height }));
      }}
      pointerEvents="none"
      style={styles.mascotArea}
    >
      {show ? (
        <Animated.View style={[{ width: imageWidth, height: imageHeight }, mascotStyle]}>
          <Image contentFit="contain" source={MASCOT} style={StyleSheet.absoluteFill} transition={0} />
          <Animated.View
            style={[
              styles.bubbleHeart,
              {
                left: imageWidth * BUBBLE_CENTER.x - bubbleIcon / 2,
                top: imageHeight * BUBBLE_CENTER.y - bubbleIcon / 2,
                width: bubbleIcon,
                height: bubbleIcon,
              },
              bubbleStyle,
            ]}
          >
            <FeatureIcon color={BRAND.coral} name="heart.fill" size={bubbleIcon} />
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, alignItems: 'center' },
  stage: { flexDirection: 'row', marginTop: 8, flexShrink: 0 },
  glow: {
    position: 'absolute',
    borderRadius: 9999,
    backgroundImage: 'radial-gradient(circle closest-side, rgba(140, 200, 255, 0.62), rgba(90, 174, 255, 0.22) 55%, rgba(90, 174, 255, 0))',
  },
  orbit: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.2)' },
  orbitDot: { position: 'absolute', borderRadius: 9999 },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: BRAND.white,
  },
  avatarFront: { zIndex: 2 },
  burstOrigin: { position: 'absolute', width: 0, height: 0, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  ring: { position: 'absolute', width: 56, height: 56, borderRadius: 28, borderWidth: 3, borderColor: BRAND.white },
  confetti: { position: 'absolute' },
  confettiDot: { width: 8, height: 8, borderRadius: 4 },
  confettiBar: { width: 5, height: 13, borderRadius: 2.5 },
  heartBadge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND.white,
    zIndex: 4,
    boxShadow: '0 6px 18px rgba(255, 127, 102, 0.45)',
  },
  header: { alignItems: 'center', marginTop: 18, maxWidth: 440, alignSelf: 'stretch' },
  title: {
    color: BRAND.white,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.3,
    textAlign: 'center',
    textShadowColor: 'rgba(4, 18, 48, 0.35)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 12,
  },
  subtitle: { color: 'rgba(255, 255, 255, 0.9)', fontSize: 16, fontWeight: '500', textAlign: 'center', marginTop: 2 },
  subtitleName: { color: BRAND.white, fontSize: 16, fontWeight: '700' },
  bio: { alignSelf: 'center', color: 'rgba(255, 255, 255, 0.9)', fontSize: 14, lineHeight: 20, marginTop: 10, maxWidth: 320, textAlign: 'center' },
  mascotArea: { flex: 1, minHeight: 0, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  bubbleHeart: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  actions: { alignSelf: 'stretch', maxWidth: 440, width: '100%', gap: 10 },
  primaryButton: {
    minHeight: 56,
    borderRadius: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
    backgroundColor: BRAND.white,
    // Clips the Android ripple to the pill.
    overflow: 'hidden',
  },
  primaryButtonText: { color: '#1D56AB', fontSize: 17, fontWeight: '700' },
  secondaryButton: {
    minHeight: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.32)',
    overflow: 'hidden',
  },
  secondaryButtonText: { color: BRAND.white, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.86, transform: [{ scale: 0.98 }] },
});
