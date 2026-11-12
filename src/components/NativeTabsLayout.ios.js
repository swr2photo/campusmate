// src/components/NativeTabsLayout.ios.js
// iOS 26+ NativeTabs layout.
import React, { useEffect } from 'react';
import { Redirect } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useAppBadges, useAppProfile } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme';
import AppSplashScreen from './AppSplashScreen';
// Explicit `.ios`: this file is also bundled (never run) for Android via the route context.
import { useNativeTabAvatar } from './NativeTabAvatar.ios';
import { isBlockedCampusAccount, needsCampusEmailMigration } from '../utils/campusEmail';
import { recordStartupPhase } from '../utils/startupDiagnostics';

export default function NativeTabsLayout() {
  const { isReady, isLoggedIn, user, logout } = useAuth();
  const { profile } = useAppProfile();
  const { pendingLikeCount = 0, totalUnreadMessages = 0 } = useAppBadges();
  const { colors } = useTheme();
  // null until a small cached avatar PNG exists; never a remote/full-size photo.
  const { source: avatarIcon, rasterizer: avatarRasterizer } = useNativeTabAvatar();
  const blocked = isBlockedCampusAccount(user, profile);

  useEffect(() => { recordStartupPhase('tabs-mounted', { native: true }); }, []);
  useEffect(() => {
    if (blocked) logout().catch(() => {});
  }, [blocked, logout]);

  if (!isReady || blocked) return <AppSplashScreen />;
  if (!isLoggedIn) return <Redirect href="/" />;
  if (needsCampusEmailMigration(user, profile)) return <Redirect href="/verify-campus-email" />;
  if (!profile) return <AppSplashScreen />;
  if (profile.isNewUser) return <Redirect href="/setup" />;

  return <>
    <NativeTabs tintColor={colors.accentText} minimizeBehavior="never" disableTransparentOnScrollEdge>
      <NativeTabs.Trigger name="home" accessibilityLabel="หาเพื่อน">
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} />
        <NativeTabs.Trigger.Label hidden>หาเพื่อน</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="discover" accessibilityLabel="ถูกใจ">
        <NativeTabs.Trigger.Icon sf={{ default: 'heart', selected: 'heart.fill' }} />
        <NativeTabs.Trigger.Label hidden>ถูกใจ</NativeTabs.Trigger.Label>
        {pendingLikeCount > 0 ? <NativeTabs.Trigger.Badge>{String(pendingLikeCount)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chat" accessibilityLabel="แชต">
        <NativeTabs.Trigger.Icon sf={{ default: 'message', selected: 'message.fill' }} />
        <NativeTabs.Trigger.Label hidden>แชต</NativeTabs.Trigger.Label>
        {totalUnreadMessages > 0 ? <NativeTabs.Trigger.Badge>{String(totalUnreadMessages)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="meetup" accessibilityLabel="กิจกรรม">
        <NativeTabs.Trigger.Icon sf="calendar" />
        <NativeTabs.Trigger.Label hidden>กิจกรรม</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="me"
        accessibilityLabel="โปรไฟล์"
      >
        {avatarIcon
          ? <NativeTabs.Trigger.Icon src={avatarIcon} renderingMode="original" />
          : <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} />}
        <NativeTabs.Trigger.Label hidden>โปรไฟล์</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
    {avatarRasterizer}
  </>;
}
