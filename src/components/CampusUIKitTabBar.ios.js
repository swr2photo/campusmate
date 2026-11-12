import React, { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import CampusTabBar from '../../modules/campus-tab-bar';
import { useAppBadges, useAppProfile } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme';
import { getImageRequestUri } from '../utils/useRemoteImage';
import { selectCampusTab } from '../utils/campusTabNavigation';
export const isCampusUIKitTabBarAvailable = CampusTabBar !== null;
export default function CampusUIKitTabBar({ state, navigation, insets }) {
  const { profile } = useAppProfile();
  const { user } = useAuth();
  const { pendingLikeCount = 0, totalUnreadMessages = 0 } = useAppBadges();
  const { colors } = useTheme();
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const firstPhoto = profile?.photos?.[0];
  const fallbackPhotoUri = typeof firstPhoto === 'string' ? firstPhoto : (firstPhoto?.uri || firstPhoto?.url);
  const rawAvatarUri = profile?.avatarUri || profile?.photoURL || user?.photoURL || fallbackPhotoUri;
  const avatarUri = typeof rawAvatarUri === 'string' ? (getImageRequestUri(rawAvatarUri, profile?.avatarRevision) || '') : '';
  if (!CampusTabBar || keyboardVisible) return null;
  return <CampusTabBar
    style={{ height: 49 + insets.bottom, width: '100%' }}
    selectedTab={state.routes[state.index]?.name || 'home'}
    avatarSource={{ uri: avatarUri,
      identity: JSON.stringify([user?.uid, profile?.id, avatarUri, profile?.avatarRevision]) }}
    tintColor={colors.accentText}
    likeBadge={Math.max(0, Math.min(9999, Math.trunc(Number(pendingLikeCount) || 0)))}
    chatBadge={Math.max(0, Math.min(9999, Math.trunc(Number(totalUnreadMessages) || 0)))}
    onSelectTab={({ nativeEvent }) => selectCampusTab(state, navigation, nativeEvent.tab)}
  />;
}
