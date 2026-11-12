import React, { useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { Redirect, Tabs } from 'expo-router';
import { PlatformPressable } from 'expo-router/react-navigation';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppBadges, useAppProfile } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import ProfileTabIcon from './ProfileTabIcon';
import AnimatedTabIcon from './AnimatedTabIcon';
import LiquidGlassView from './LiquidGlassView';
import AppSplashScreen from './AppSplashScreen';
import TabsBlurTargetContext from '../context/TabsBlurTargetContext';
import { spacing, useTheme } from '../theme';
import { isBlockedCampusAccount, needsCampusEmailMigration } from '../utils/campusEmail';
import { recordStartupPhase } from '../utils/startupDiagnostics';

const TAB_BAR_CONTENT_HEIGHT = 60;

function TabBarSurface() {
  const { colors, isDark } = useTheme();
  // Android cannot blur the tab bar: it sits inside the BlurTargetView it would
  // have to sample. A transparent bar with elevation also drew its shadow as a
  // grey slab behind the icons, so Android gets an opaque pill that carries the
  // shadow itself, shaped like the iOS glass bar.
  if (Platform.OS === 'android') {
    return (
      <View
        style={[
          styles.barSurface,
          styles.androidSurface,
          { backgroundColor: isDark ? colors.surfaceContainerHigh : colors.card, borderColor: isDark ? 'rgba(255,255,255,0.08)' : colors.line },
        ]}
      />
    );
  }
  return (
    <LiquidGlassView
      borderWidth={StyleSheet.hairlineWidth}
      contentStyle={styles.surfaceContent}
      glassEffectStyle="regular"
      specular
      style={styles.barSurface}
    />
  );
}

const LABELS = {
  home: 'หาเพื่อน',
  discover: 'ถูกใจ',
  chat: 'แชต',
  meetup: 'กิจกรรม',
  me: 'โปรไฟล์',
};

const SYMBOLS = {
  home: {
    active: { ios: 'person.2.fill', android: 'people', web: 'group' },
    inactive: { ios: 'person.2', android: 'people-outline', web: 'group' },
  },
  discover: {
    active: { ios: 'heart.fill', android: 'heart', web: 'favorite' },
    inactive: { ios: 'heart', android: 'heart-outline', web: 'favorite-border' },
  },
  chat: {
    active: { ios: 'message.fill', android: 'chatbubble', web: 'chat_bubble' },
    inactive: { ios: 'message', android: 'chatbubble-outline', web: 'chat_bubble' },
  },
  meetup: {
    active: { ios: 'calendar', android: 'calendar', web: 'event' },
    inactive: { ios: 'calendar', android: 'calendar-outline', web: 'event' },
  },
};

function IosTabIcon({ color, focused, iconKey, size = 22, gesture = 'bounce' }) {
  const symbol = focused ? SYMBOLS[iconKey].active : SYMBOLS[iconKey].inactive;
  return (
    <AnimatedTabIcon
      color={color}
      focused={focused}
      gesture={gesture}
      iconName={symbol}
      size={size}
      showDot={false}
    />
  );
}

function Material3TabIcon({ color, focused, iconName, size = 22, gesture = 'bounce' }) {
  return (
    <AnimatedTabIcon
      color={color}
      focused={focused}
      gesture={gesture}
      iconName={iconName}
      size={size}
      showDot={false}
    />
  );
}

function Material3ProfileIcon({ color, focused }) {
  return (
    <AnimatedTabIcon color={color} focused={focused} gesture="bounce" showDot={false}>
      <ProfileTabIcon color={color} focused={focused} />
    </AnimatedTabIcon>
  );
}

function SilentTabBarButton(props) {
  const handlePress = (e) => {
    if (Platform.OS === 'ios') {
      try {
        Haptics.selectionAsync?.();
      } catch {}
    }
    props.onPress?.(e);
  };

  return (
    <PlatformPressable
      {...props}
      onPress={handlePress}
      style={({ pressed }) => [
        props.style,
        Platform.OS === 'ios' && pressed && { opacity: 0.65, transform: [{ scale: 0.94 }] },
      ]}
      android_ripple={{ borderless: true, color: 'rgba(98,168,255,0.16)' }}
    />
  );
}

export default function FallbackTabLayout({ tabBar, nativeTabBar = false }) {
  const { isLoggedIn, isReady, user, logout } = useAuth();
  const { profile } = useAppProfile();
  const { pendingLikeCount, totalUnreadMessages = 0 } = useAppBadges();
  const unreadCount = totalUnreadMessages;
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tabsBlurTargetRef = useRef(null);
  const tabBarBottomInset = Math.max(insets.bottom, spacing.sm);
  const tabBarWidth = Math.min(540, width - insets.left - insets.right - spacing.md * 2);
  const blocked = isBlockedCampusAccount(user, profile);

  useEffect(() => {
    recordStartupPhase('tabs-mounted', { native: nativeTabBar });
  }, [nativeTabBar]);

  useEffect(() => {
    if (!blocked) return undefined;
    logout().catch(() => {});
    return undefined;
  }, [blocked, logout]);

  const screenOptions = useMemo(() => ({
    headerShown: false,
    sceneStyle: { backgroundColor: colors.canvas },
    tabBarActiveTintColor: colors.accentText,
    tabBarInactiveTintColor: isDark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(60, 60, 67, 0.55)',
    tabBarHideOnKeyboard: true,
    tabBarButton: SilentTabBarButton,
    tabBarShowLabel: false,
    tabBarActiveBackgroundColor: 'transparent',
    tabBarInactiveBackgroundColor: 'transparent',
    tabBarBackground: TabBarSurface,
    tabBarItemStyle: {
      alignItems: 'center',
      justifyContent: 'center',
      height: TAB_BAR_CONTENT_HEIGHT,
      paddingVertical: 0,
    },
    tabBarBadgeStyle: {
      backgroundColor: colors.coral || '#FF3B30',
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '600',
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      lineHeight: 16,
      top: 4,
    },
    tabBarStyle: nativeTabBar ? { height: 49 + insets.bottom } : {
      backgroundColor: 'transparent',
      borderTopWidth: 0,
      borderWidth: 0,
      borderRadius: TAB_BAR_CONTENT_HEIGHT / 2,
      borderCurve: 'continuous',
      // The Android surface draws its own shadow; see TabBarSurface.
      elevation: 0,
      height: TAB_BAR_CONTENT_HEIGHT,
      width: tabBarWidth,
      alignSelf: 'center',
      marginBottom: tabBarBottomInset + 2,
      paddingHorizontal: 6,
      paddingVertical: 0,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: isDark ? 0.35 : 0.14,
      shadowRadius: 22,
    },
  }), [colors, isDark, tabBarBottomInset, tabBarWidth, nativeTabBar, insets.bottom]);

  const discoverOptions = useMemo(
    () => ({
      title: LABELS.discover,
      tabBarBadge: pendingLikeCount || undefined,
      tabBarIcon: ({ color, focused }) => (
        <IosTabIcon
          color={color}
          focused={focused}
          gesture="beat"
          iconKey="discover"
          size={22}
        />
      ),
    }),
    [pendingLikeCount],
  );

  const chatOptions = useMemo(
    () => ({
      title: LABELS.chat,
      tabBarBadge: unreadCount || undefined,
      tabBarIcon: ({ color, focused }) => (
        <IosTabIcon
          color={color}
          focused={focused}
          gesture="bounce"
          iconKey="chat"
          size={22}
        />
      ),
    }),
    [unreadCount],
  );

  const meetupOptions = useMemo(
    () => ({
      title: LABELS.meetup,
      tabBarIcon: ({ color, focused }) => (
        <IosTabIcon
          color={color}
          focused={focused}
          gesture="bounce"
          iconKey="meetup"
          size={22}
        />
      ),
    }),
    [],
  );

  const meOptions = useMemo(
    () => ({
      title: LABELS.me,
      tabBarIcon: ({ color, focused }) => (
        <Material3ProfileIcon
          color={color}
          colors={colors}
          focused={focused}
        />
      ),
    }),
    [colors],
  );

  const homeOptions = useMemo(
    () => ({
      title: LABELS.home,
      tabBarIcon: ({ color, focused }) => (
        <IosTabIcon
          color={color}
          focused={focused}
          gesture="bounce"
          iconKey="home"
          size={24}
        />
      ),
    }),
    [],
  );

  if (!isReady) return <AppSplashScreen />;
  if (!isLoggedIn) return <Redirect href="/" />;
  if (blocked) return <AppSplashScreen />;
  if (needsCampusEmailMigration(user, profile)) return <Redirect href="/verify-campus-email" />;
  if (!profile) return <AppSplashScreen />;
  if (profile.isNewUser) return <Redirect href="/setup" />;

  return (
    <TabsBlurTargetContext.Provider value={tabsBlurTargetRef}>
      <BlurTargetView ref={tabsBlurTargetRef} style={styles.tabsBlurTarget}>
        <Tabs initialRouteName="home" screenOptions={screenOptions} tabBar={tabBar}>
          <Tabs.Screen name="home" options={homeOptions} />
          <Tabs.Screen name="discover" options={discoverOptions} />
          <Tabs.Screen name="chat" options={chatOptions} />
          <Tabs.Screen name="meetup" options={meetupOptions} />
          <Tabs.Screen name="me" options={meOptions} />
        </Tabs>
      </BlurTargetView>
    </TabsBlurTargetContext.Provider>
  );
}

const styles = StyleSheet.create({
  tabsBlurTarget: { flex: 1 },
  barSurface: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: TAB_BAR_CONTENT_HEIGHT / 2,
    borderCurve: 'continuous',
  },
  surfaceContent: { flex: 1 },
  androidSurface: { borderWidth: StyleSheet.hairlineWidth, elevation: 10 },
});
