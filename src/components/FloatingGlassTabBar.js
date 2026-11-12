import React, { createContext, useContext, useEffect, useState } from 'react';
import { Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from './NativePressable';
import AppText from './AppText';
import AndroidGlassSurface, { glassPalette } from './AndroidGlassSurface';
import { motion, useTheme } from '../theme';

// Android floating tab bar styled after the iOS 26 Liquid Glass tab bar: a
// rounded translucent capsule above the gesture/3-button navigation inset,
// icon-only like the CampusMate iOS bar, with a lens highlight that springs to
// the selected tab. It floats over the scene, so tab screens add
// `useFloatingTabBarInset()` to their scroll content's bottom padding.

const BAR_HEIGHT = 64;
const BAR_PADDING = 6;
const SIDE_MARGIN = 16;
const MAX_BAR_WIDTH = 440;
const CONTENT_GAP = 12;
const EDGE_FADE_ABOVE = 28;

function clearColor(color) {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}00` : 'rgba(0,0,0,0)';
}

export function getFloatingTabBarMetrics(insets, windowWidth) {
  const bottomOffset = insets.bottom > 0 ? insets.bottom + 4 : 14;
  const width = Math.min(MAX_BAR_WIDTH, windowWidth - insets.left - insets.right - SIDE_MARGIN * 2);
  return {
    bottomOffset,
    width,
    contentInset: BAR_HEIGHT + bottomOffset + CONTENT_GAP,
  };
}

const FloatingTabBarInsetContext = createContext(0);

/** Provided by the Android tabs layout; 0 everywhere else (iOS, web, root-stack screens). */
export function FloatingTabBarInsetProvider({ children }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { contentInset } = getFloatingTabBarMetrics(insets, width);
  return <FloatingTabBarInsetContext.Provider value={contentInset}>{children}</FloatingTabBarInsetContext.Provider>;
}

/** Extra bottom padding a tab screen needs so its last row clears the floating bar. */
export function useFloatingTabBarInset() {
  return useContext(FloatingTabBarInsetContext);
}

function useKeyboardVisible(enabled) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, [enabled]);
  return enabled && visible;
}

function badgeText(badge) {
  if (badge == null || badge === false || badge === '') return null;
  if (typeof badge === 'number') return badge > 99 ? '99+' : String(badge);
  return String(badge);
}

function TabItem({ route, options, focused, activeTint, inactiveTint, badgeColor, onPress, onLongPress }) {
  const title = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : (options.title ?? route.name);
  const badge = badgeText(options.tabBarBadge);
  const color = focused ? activeTint : inactiveTint;
  const accessibilityLabel = options.tabBarAccessibilityLabel
    ?? (badge ? `${title}, มี ${badge} รายการใหม่` : title);
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      onLongPress={onLongPress}
      onPress={onPress}
      style={styles.item}
      testID={options.tabBarButtonTestID}
    >
      {({ pressed }) => (
        <View style={[styles.iconSlot, pressed && styles.pressed]}>
          {options.tabBarIcon?.({ focused, color, size: 24 })}
          {badge ? (
            <View style={[styles.badge, { backgroundColor: badgeColor }]}>
              <AppText allowFontScaling={false} style={styles.badgeText}>{badge}</AppText>
            </View>
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

export default function FloatingGlassTabBar({ state, descriptors, emitter, navigateToTab, insets }) {
  const { colors, isDark } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const palette = glassPalette(isDark);
  const focusedOptions = descriptors[state.routes[state.index].key]?.options ?? {};
  const keyboardVisible = useKeyboardVisible(focusedOptions.tabBarHideOnKeyboard !== false);
  const { bottomOffset, width } = getFloatingTabBarMetrics(insets, windowWidth);

  const routes = state.routes.filter((route) => {
    const options = descriptors[route.key]?.options ?? {};
    return options.href !== null && StyleSheet.flatten(options.tabBarItemStyle)?.display !== 'none';
  });
  const focusedIndex = Math.max(0, routes.findIndex((route) => route.key === state.routes[state.index].key));
  const itemWidth = (width - BAR_PADDING * 2) / Math.max(1, routes.length);
  const lensX = useSharedValue(focusedIndex * itemWidth);
  const hidden = useSharedValue(keyboardVisible ? 1 : 0);

  useEffect(() => {
    const target = focusedIndex * itemWidth;
    lensX.set(reduceMotion ? target : withSpring(target, motion.spring.snappy));
  }, [focusedIndex, itemWidth, lensX, reduceMotion]);

  useEffect(() => {
    hidden.set(withTiming(keyboardVisible ? 1 : 0, { duration: reduceMotion ? 0 : 180 }));
  }, [hidden, keyboardVisible, reduceMotion]);

  const lensStyle = useAnimatedStyle(() => ({ transform: [{ translateX: lensX.get() }] }));
  const barStyle = useAnimatedStyle(() => ({
    opacity: 1 - hidden.get(),
    transform: [{ translateY: hidden.get() * (BAR_HEIGHT + bottomOffset) }],
  }));

  if (StyleSheet.flatten(focusedOptions.tabBarStyle)?.display === 'none') return null;

  return (
    <Animated.View
      pointerEvents={keyboardVisible ? 'none' : 'box-none'}
      style={[styles.dock, { bottom: bottomOffset }, barStyle]}
    >
      {/* Android has no backdrop blur, so stand in for the iOS scroll-edge
          effect: content fades into the page before it reaches the bar and
          the navigation-bar inset instead of showing through the icons. */}
      <LinearGradient
        colors={[clearColor(colors.canvas), colors.canvas]}
        locations={[0, 0.55]}
        pointerEvents="none"
        style={[styles.edgeFade, { bottom: -bottomOffset }]}
      />
      <View accessibilityRole="tablist" style={[styles.bar, { width }]}>
        <AndroidGlassSurface radius={BAR_HEIGHT / 2} strong />
        <Animated.View
          pointerEvents="none"
          style={[styles.lens, { backgroundColor: palette.selection, width: itemWidth - 4 }, lensStyle]}
        />
        {routes.map((route) => {
          const { options } = descriptors[route.key];
          const focused = route.key === state.routes[state.index].key;
          return (
            <TabItem
              key={route.key}
              activeTint={options.tabBarActiveTintColor ?? colors.accentText}
              badgeColor={isDark ? '#FF453A' : '#FF3B30'}
              focused={focused}
              inactiveTint={colors.inkSoft}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              options={options}
              route={route}
            />
          );
        })}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dock: {
    alignItems: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
  },
  edgeFade: {
    left: 0,
    position: 'absolute',
    right: 0,
    top: -EDGE_FADE_ABOVE,
  },
  bar: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: BAR_HEIGHT / 2,
    flexDirection: 'row',
    height: BAR_HEIGHT,
    paddingHorizontal: BAR_PADDING,
  },
  lens: {
    borderCurve: 'continuous',
    borderRadius: (BAR_HEIGHT - BAR_PADDING * 2) / 2,
    height: BAR_HEIGHT - BAR_PADDING * 2,
    left: BAR_PADDING + 2,
    position: 'absolute',
    top: BAR_PADDING,
  },
  item: {
    alignItems: 'center',
    flex: 1,
    height: BAR_HEIGHT - BAR_PADDING * 2,
    justifyContent: 'center',
  },
  iconSlot: { alignItems: 'center', height: 32, justifyContent: 'center', minWidth: 48 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.92 }] },
  badge: {
    alignItems: 'center',
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    minWidth: 18,
    paddingHorizontal: 5,
    position: 'absolute',
    right: 2,
    top: -4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    includeFontPadding: false,
    lineHeight: 14,
    textAlign: 'center',
  },
});
