import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { useTheme } from '../theme';

// iOS native tabs render every tab's screen as soon as the tab bar mounts (JS
// tabs only render the focused one). Mounting Likes, Chat, Meetup and Profile
// together with Home blocked the JS thread for ~5 s on launch (iPhone capture,
// 2026-11-06). A tab stays an empty canvas until it is first focused, then
// stays mounted, so its state is kept when switching back and forth.
export default function DeferUntilFocused({ children }) {
  const focused = useIsFocused();
  const [visited, setVisited] = useState(focused);
  const { colors } = useTheme();

  useEffect(() => {
    if (focused) setVisited(true);
  }, [focused]);

  if (visited || focused) return children;
  return <View style={[styles.placeholder, { backgroundColor: colors.canvas }]} />;
}

const styles = StyleSheet.create({
  placeholder: { flex: 1 },
});
