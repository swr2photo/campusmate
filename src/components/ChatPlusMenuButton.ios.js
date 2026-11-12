import React, { useMemo } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { Button, Host, Image, Menu } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  buttonStyle,
  frame,
  menuIndicator,
  menuStyle,
} from '@expo/ui/swift-ui/modifiers';
import { useTheme } from '../theme';

/**
 * ChatPlusMenuButton.ios.js
 *
 * Native iOS Plus Attachment Menu using @expo/ui/swift-ui Host + Menu
 * Embedded cleanly in React Native view hierarchy without RNHostView wrapper.
 */
export default function ChatPlusMenuButton({
  colors: propColors,
  disabled = false,
  onPhotos,
  onGif,
  onMusic,
  style,
}) {
  const theme = useTheme();
  const colors = propColors || theme.colors;
  const colorScheme = useColorScheme();

  const flatStyle = StyleSheet.flatten(style) || {};
  const width = flatStyle.width || 36;
  const height = flatStyle.height || 36;

  const menuModifiers = useMemo(() => [
    menuStyle('button'),
    buttonStyle('plain'),
    menuIndicator('hidden'),
    frame({ width, height }),
    accessibilityLabel('เพิ่มไฟล์แนบ'),
  ], [width, height]);

  return (
    <Host colorScheme={colorScheme} ignoreSafeArea="all" style={[{ width, height, backgroundColor: 'transparent' }, style]}>
      <Menu
        label={<Image color={colors.ink} size={20} systemName="plus" />}
        modifiers={menuModifiers}
      >
        {onPhotos ? (
          <Button label="รูปภาพและวิดีโอ" systemImage="photo.on.rectangle" onPress={onPhotos} />
        ) : null}
        {onGif ? (
          <Button label="GIF สติกเกอร์" systemImage="play.rectangle" onPress={onGif} />
        ) : null}
        {onMusic ? (
          <Button label="ส่งเพลง Spotify" systemImage="music.note" onPress={onMusic} />
        ) : null}
      </Menu>
    </Host>
  );
}
