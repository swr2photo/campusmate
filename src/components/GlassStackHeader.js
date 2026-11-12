import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from './NativePressable';
import AppText from './AppText';
import FeatureIcon from './FeatureIcon';
import TabPageHeader from './TabPageHeader';
import AndroidGlassSurface from './AndroidGlassSurface';
import { useTheme } from '../theme';

// Android navigation bar drawn in the iOS 26 style: tab roots get a large
// leading title with their actions grouped in one glass capsule; pushed
// screens get a round glass back button, a centred title and a glass capsule
// for trailing actions. System Back (hardware, gesture, predictive) still goes
// through React Navigation; the back button only mirrors it on screen.
// iOS keeps its native UINavigationBar, so these options are Android-only.

const BUTTON_SIZE = 44;
const TOUCH_SIZE = 48;

/** Round glass button with a 48dp touch target, for header and floating actions. */
export function GlassIconButton({ icon, onPress, accessibilityLabel, color, size = 20, disabled, style, testID }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={disabled ? { disabled: true } : undefined}
      disabled={disabled}
      onPress={onPress}
      style={[styles.touch, style]}
      testID={testID}
    >
      {({ pressed }) => (
        <View style={[styles.circle, pressed && styles.pressed]}>
          <AndroidGlassSurface radius={BUTTON_SIZE / 2} soft />
          <FeatureIcon color={color || colors.ink} name={icon} size={size} />
        </View>
      )}
    </Pressable>
  );
}

/** Groups one or more header actions in a single glass capsule, like iOS 26 bar button groups. */
export function GlassCapsule({ children, style }) {
  return (
    <View style={[styles.capsule, style]}>
      <AndroidGlassSurface radius={TOUCH_SIZE / 2} soft />
      {children}
    </View>
  );
}

function resolveTitle(options, route) {
  if (typeof options.headerTitle === 'string') return options.headerTitle;
  return options.title ?? route.name;
}

export default function GlassStackHeader({ navigation, route, options, back, variant = 'compact' }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const tintColor = options.headerTintColor ?? colors.ink;
  const title = resolveTitle(options, route);
  // A tab's root inherits `back` from the root stack when a screen sits under
  // (tabs); it must still show a large title and no back button there.
  const stackRoutes = navigation.getState?.()?.routes;
  const isTabRoot = variant === 'large' && (!stackRoutes || stackRoutes[0]?.key === route.key);
  const canGoBack = Boolean(back) && !isTabRoot;
  const backgroundColor = StyleSheet.flatten(options.headerStyle)?.backgroundColor ?? colors.canvas;
  const statusBarHeight = options.headerStatusBarHeight ?? insets.top;

  const right = options.headerRight?.({ tintColor, canGoBack }) ?? null;
  const rightNode = right ? <GlassCapsule>{right}</GlassCapsule> : null;

  let left = null;
  if (options.headerLeft) {
    left = options.headerLeft({ tintColor, canGoBack, label: options.headerBackTitle }) ?? null;
  } else if (canGoBack && options.headerBackVisible !== false) {
    left = (
      <GlassIconButton
        accessibilityLabel={options.headerBackAccessibilityLabel ?? 'ย้อนกลับ'}
        color={tintColor}
        icon="chevron.left"
        onPress={() => navigation.goBack()}
        size={22}
        testID={options.headerBackTestID}
      />
    );
  }

  const shell = [styles.shell, { backgroundColor, paddingTop: statusBarHeight }];

  if (isTabRoot) {
    return (
      <View style={shell}>
        <View style={styles.largeRow}>
          {left}
          <TabPageHeader title={title} style={styles.largeTitle}>{rightNode}</TabPageHeader>
        </View>
      </View>
    );
  }

  // The stacks' `headerTitle` renderers only restyle the title text, so the
  // title is drawn here on one line (long Thai titles truncate, never wrap).
  return (
    <View style={shell}>
      <View style={styles.compactRow}>
        <View style={styles.side}>{left}</View>
        <View style={styles.center}>
          <AppText accessibilityRole="header" numberOfLines={1} style={[styles.compactTitle, { color: tintColor }]}>
            {title}
          </AppText>
        </View>
        <View style={[styles.side, styles.sideEnd]}>{rightNode}</View>
      </View>
    </View>
  );
}

const renderCompactHeader = (props) => <GlassStackHeader {...props} variant="compact" />;
const renderLargeHeader = (props) => <GlassStackHeader {...props} variant="large" />;

/** Screen options for pushed (root stack) screens. Empty on iOS and web. */
export const androidGlassHeaderOptions = Platform.OS === 'android' ? { header: renderCompactHeader } : {};

/** Screen options for tab-root stacks: large leading title. Empty on iOS and web. */
export const androidLargeTitleHeaderOptions = Platform.OS === 'android' ? { header: renderLargeHeader } : {};

/** iOS-style horizontal push with parallax on Android; iOS keeps its native push. */
export const PUSH_ANIMATION = Platform.OS === 'android' ? 'ios_from_right' : 'slide_from_right';

const styles = StyleSheet.create({
  shell: { width: '100%' },
  touch: { alignItems: 'center', height: TOUCH_SIZE, justifyContent: 'center', width: TOUCH_SIZE },
  circle: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: BUTTON_SIZE / 2,
    height: BUTTON_SIZE,
    justifyContent: 'center',
    width: BUTTON_SIZE,
  },
  pressed: { opacity: 0.7, transform: [{ scale: 0.94 }] },
  capsule: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: TOUCH_SIZE / 2,
    flexDirection: 'row',
    minHeight: TOUCH_SIZE,
    minWidth: TOUCH_SIZE,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  largeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    paddingBottom: 6,
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  largeTitle: { flex: 1, minHeight: 56, paddingLeft: 4 },
  compactRow: {
    alignItems: 'center',
    flexDirection: 'row',
    minHeight: 60,
    paddingHorizontal: 10,
  },
  side: { alignItems: 'flex-start', flexDirection: 'row', minWidth: TOUCH_SIZE + 8 },
  sideEnd: { justifyContent: 'flex-end' },
  center: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 6 },
  compactTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
});
