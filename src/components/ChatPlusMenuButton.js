import React, { useRef, useState } from 'react';
import { Modal, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Pressable } from './NativePressable';
import Text from './AppText';
import FeatureIcon from './FeatureIcon';
import { useTheme } from '../theme';

const MENU_WIDTH = 220;

/**
 * ChatPlusMenuButton
 * Popover menu attached to the "+" button in the message composer capsule.
 * Modeled after ChatCallMenuButton, a single press opens an anchored popover
 * menu above the button to choose attachments (camera, photos, voice, GIF, music).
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
  const anchorRef = useRef(null);
  const [anchor, setAnchor] = useState(null);
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const open = () => {
    if (disabled) return;
    Haptics.selectionAsync().catch(() => {});
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
    });
  };

  const close = () => setAnchor(null);

  const choose = (action) => {
    close();
    action?.();
  };

  const left = anchor
    ? Math.max(12, Math.min(anchor.x, screenWidth - MENU_WIDTH - 12))
    : 12;
  const bottom = anchor
    ? Math.max(12, screenHeight - anchor.y + 8)
    : 0;

  const items = [
    onPhotos && { id: 'photos', icon: 'photo.on.rectangle', label: 'รูปภาพและวิดีโอ', action: onPhotos },
    onGif && { id: 'gif', icon: 'sparkles', label: 'GIF สติกเกอร์', action: onGif },
    onMusic && { id: 'music', icon: 'music.note', label: 'ส่งเพลง Spotify', action: onMusic },
  ].filter(Boolean);

  return (
    <>
      <Pressable
        accessibilityHint="เลือกส่งรูปภาพ GIF หรือเพลง"
        accessibilityLabel="เปิดเมนูไฟล์แนบ"
        accessibilityRole="button"
        disabled={disabled}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        onPress={open}
        ref={anchorRef}
        style={({ pressed }) => [style, pressed && { opacity: 0.6 }]}
      >
        <FeatureIcon color={colors.ink} name="plus" size={22} />
      </Pressable>

      <Modal
        animationType="fade"
        onRequestClose={close}
        statusBarTranslucent
        transparent
        visible={Boolean(anchor)}
      >
        <Pressable accessibilityLabel="ปิดเมนูไฟล์แนบ" onPress={close} style={StyleSheet.absoluteFill}>
          <View
            style={[
              styles.menu,
              {
                left,
                bottom,
                backgroundColor: colors.card,
                borderColor: colors.line,
              },
            ]}
          >
            {items.map((item, index) => (
              <React.Fragment key={item.id}>
                {index > 0 ? (
                  <View style={[styles.divider, { backgroundColor: colors.line }]} />
                ) : null}
                <MenuRow
                  colors={colors}
                  icon={item.icon}
                  label={item.label}
                  onPress={() => choose(item.action)}
                />
              </React.Fragment>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

function MenuRow({ colors, icon, label, onPress }) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="menuitem"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.surfaceRaised || colors.line },
      ]}
    >
      <FeatureIcon color={colors.ink} name={icon} size={18} />
      <Text style={[styles.rowLabel, { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  menu: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 10,
    overflow: 'hidden',
    position: 'absolute',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    width: MENU_WIDTH,
    zIndex: 9999,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    minHeight: 46,
    paddingHorizontal: 16,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 12,
  },
});
