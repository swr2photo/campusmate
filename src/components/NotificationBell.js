import { Pressable } from './NativePressable';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import NotificationIcon from './NotificationIcon';
import AppText from './AppText';
import { useNotificationInbox } from '../context/NotificationInboxContext';
import { useTheme } from '../theme';

export default function NotificationBell() {
  const { count } = useNotificationInbox();
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`แจ้งเตือน${count ? ` ยังไม่อ่าน ${count} รายการ` : ''}`}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => [
        styles.button,
        pressed && { opacity: 0.75 },
      ]}
    >
      <NotificationIcon name="bell" size={22} color={colors.ink || '#1A1A1A'} />
      {count > 0 && (
        <View style={[styles.badge, { backgroundColor: colors.primary || '#2869C7' }]}>
          <AppText style={styles.text}>{count > 99 ? '99+' : count}</AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'visible',
  },
  badge: {
    position: 'absolute',
    top: 5,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 10,
    lineHeight: Platform.OS === 'android' ? 14 : 18,
    fontWeight: '700',
    textAlign: 'center',
    includeFontPadding: false,
  },
});
