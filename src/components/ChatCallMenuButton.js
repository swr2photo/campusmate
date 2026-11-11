import React, { useRef, useState } from 'react';
import { Modal, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Pressable } from './NativePressable';
import Text from './AppText';
import FeatureIcon from './FeatureIcon';

const MENU_WIDTH = 200;

/**
 * One call button in the chat header. A tap opens a small menu under it to
 * choose a voice or video call, so the header carries a single call control.
 */
export default function ChatCallMenuButton({ colors, onVoiceCall, onVideoCall, style }) {
  const anchorRef = useRef(null);
  const [anchor, setAnchor] = useState(null);
  const { width: screenWidth } = useWindowDimensions();

  const open = () => {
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
    ? Math.max(12, Math.min(anchor.x + anchor.width - MENU_WIDTH, screenWidth - MENU_WIDTH - 12))
    : 0;
  const top = anchor ? anchor.y + anchor.height + 6 : 0;

  return (
    <>
      <Pressable
        accessibilityHint="เลือกโทรด้วยเสียงหรือวิดีโอคอล"
        accessibilityLabel="โทร"
        accessibilityRole="button"
        hitSlop={5}
        onPress={open}
        ref={anchorRef}
        style={({ pressed }) => [style, pressed && { opacity: 0.6 }]}
      >
        <FeatureIcon color={colors.ink} name="phone.fill" size={17} />
      </Pressable>
      <Modal animationType="fade" onRequestClose={close} statusBarTranslucent transparent visible={Boolean(anchor)}>
        <Pressable accessibilityLabel="ปิดเมนูโทร" onPress={close} style={StyleSheet.absoluteFill}>
          <View style={[styles.menu, { left, top, backgroundColor: colors.card, borderColor: colors.line }]}>
            <MenuRow colors={colors} icon="phone.fill" label="โทรด้วยเสียง" onPress={() => choose(onVoiceCall)} />
            <View style={[styles.divider, { backgroundColor: colors.line }]} />
            <MenuRow colors={colors} icon="video.fill" label="วิดีโอคอล" onPress={() => choose(onVideoCall)} />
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
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceRaised }]}
    >
      <FeatureIcon color={colors.ink} name={icon} size={17} />
      <Text style={[styles.rowLabel, { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16 },
  rowLabel: { fontSize: 15, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 12 },
});
