import React from 'react';
import { Platform } from 'react-native';
import { Image } from 'expo-image';
import FeatureIcon from './FeatureIcon';

// Image vectors avoid icon-font loading and vendor font metrics on Android.
const PATHS = {
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  shield: '<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6l8-4Z"/><path d="m8 12 3 3 5-6"/>',
  message: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l-3 2V11.5a9.5 9.5 0 0 1 19 0Z"/>',
  users: '<circle cx="9" cy="7" r="4"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M17 3a4 4 0 0 1 0 8M22 21v-3a7 7 0 0 0-4-6"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18M8 15h2M14 15h2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
};
const SOURCES = Object.fromEntries(Object.entries(PATHS).map(([key, path]) => [key, { uri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`)}` }]));

const ICON_MAP = {
  bell: { ios: 'bell.fill', android: 'notifications' },
  heart: { ios: 'heart.fill', android: 'heart' },
  shield: { ios: 'checkmark.shield.fill', android: 'shield-checkmark' },
  message: { ios: 'bubble.left.fill', android: 'chatbubble' },
  users: { ios: 'person.3.fill', android: 'people' },
  calendar: { ios: 'calendar', android: 'calendar' },
  close: { ios: 'xmark', android: 'close' },
};

export function notificationIconName(type) {
  const value = typeof type === 'string' ? type.toLowerCase() : '';
  if (value === 'face_verification') return 'shield';
  if (value === 'like' || value === 'match') return 'heart';
  if (value.includes('message')) return 'message';
  if (value.includes('party')) return 'users';
  if (value === 'appointment') return 'calendar';
  return 'bell';
}

export default function NotificationIcon({ name = 'bell', size = 22, color, style }) {
  const normalizedKey = notificationIconName(name);
  const iconConfig = ICON_MAP[name] || ICON_MAP[normalizedKey] || ICON_MAP.bell;

  if (Platform.OS === 'android') {
    // expo-image draws nothing for these SVG data URIs on Android (the header
    // bell was blank), so use the same outline Ionicons as the other header icons.
    return <FeatureIcon color={color || '#8E8E93'} name={`${iconConfig.android}-outline`} size={size} style={style} />;
  }

  if (Platform.OS !== 'ios') {
    const key = Object.hasOwn(PATHS, name) ? name : normalizedKey;
    return <Image accessible={false} source={SOURCES[key]} tintColor={color || '#8E8E93'}
      contentFit="contain" transition={0} style={[style, { width: size, height: size, flexShrink: 0 }]} />;
  }

  return (
    <FeatureIcon
      name={iconConfig}
      size={size}
      color={color}
      style={style}
    />
  );
}
