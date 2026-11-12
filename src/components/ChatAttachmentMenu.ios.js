import React, { useMemo } from 'react';
import { Button, Image, Menu } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  buttonStyle,
  frame,
  menuIndicator,
  menuStyle,
} from '@expo/ui/swift-ui/modifiers';

/**
 * ChatAttachmentMenu.ios.js
 *
 * Direct native SwiftUI Menu for ChatRoomScreen.ios.
 * Directly integrates into the parent SwiftUI view tree to prevent
 * responder chain disruptions, keyboard blinking, or layout drops.
 */
export default function ChatAttachmentMenu({
  color,
  colorScheme,
  onGif,
  onMusic,
  onPhotos,
  size = 36,
}) {
  const menuModifiers = useMemo(() => [
    menuStyle('button'),
    buttonStyle('plain'),
    menuIndicator('hidden'),
    frame({ width: size, height: size }),
    accessibilityLabel('เพิ่มไฟล์แนบ'),
  ], [size]);

  return (
    <Menu
      label={<Image color={color} size={20} systemName="plus" />}
      modifiers={menuModifiers}
    >
      {onPhotos ? (
        <Button label="รูปภาพและวิดีโอ" systemImage="photo.on.rectangle" onPress={onPhotos} />
      ) : null}
      {onGif ? (
        <Button label="GIF" systemImage="play.rectangle" onPress={onGif} />
      ) : null}
      {onMusic ? (
        <Button label="เพลง" systemImage="music.note" onPress={onMusic} />
      ) : null}
    </Menu>
  );
}
