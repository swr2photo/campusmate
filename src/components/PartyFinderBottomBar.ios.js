import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, HStack, Host } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  buttonBorderShape,
  buttonStyle,
  controlSize,
  disabled,
  frame,
  labelStyle,
  lineLimit,
} from '@expo/ui/swift-ui/modifiers';
import { useTheme } from '../theme';

/**
 * iOS 26 Native Liquid Glass Minimized Search Icon Button for Party Finder.
 * - When idle: Ultra-compact 52x52 circular Liquid Glass floating icon button.
 * - When query active: Compact capsule showing filtered text and quick clear button.
 * - Tap expands the full iOS 26 search bar at the top of the screen.
 */
export default function PartyFinderBottomBar({
  query = '',
  placeholder = 'ค้นหาตี้',
  onPressSearch,
  onClearSearch,
  style,
}) {
  const { isDark } = useTheme();

  return (
    <View style={[styles.wrapper, style]} pointerEvents="box-none">
      <Host
        colorScheme={isDark ? 'dark' : 'light'}
        matchContents={{ horizontal: true, vertical: true }}
        style={styles.host}
      >
        {query ? (
          <HStack spacing={8} alignment="center" modifiers={[frame({ minHeight: 48 })]}>
            <Button
              label={query}
              systemImage="magnifyingglass"
              onPress={onPressSearch}
              modifiers={[
                buttonStyle('glass'),
                buttonBorderShape('capsule'),
                controlSize('large'),
                frame({ minHeight: 46 }),
                frame({ maxWidth: 220 }),
                lineLimit(1),
                disabled(!onPressSearch),
                accessibilityLabel(`ค้นหาตี้: ${query}`),
              ]}
            />
            <Button
              label="ล้างคำค้นหา"
              systemImage="xmark"
              onPress={onClearSearch}
              modifiers={[
                buttonStyle('glass'),
                buttonBorderShape('circle'),
                controlSize('large'),
                labelStyle('iconOnly'),
                frame({ width: 46, height: 46 }),
                disabled(!onClearSearch),
                accessibilityLabel('ล้างคำค้นหา'),
              ]}
            />
          </HStack>
        ) : (
          <Button
            label="ค้นหากิจกรรมหรือสถานที่ตี้"
            systemImage="magnifyingglass"
            onPress={onPressSearch}
            modifiers={[
              buttonStyle('glass'),
              buttonBorderShape('circle'),
              controlSize('large'),
              labelStyle('iconOnly'),
              frame({ width: 52, height: 52 }),
              disabled(!onPressSearch),
              accessibilityLabel('ค้นหากิจกรรมหรือสถานที่ตี้'),
            ]}
          />
        )}
      </Host>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    right: 20,
    alignItems: 'flex-end',
    justifyContent: 'center',
    zIndex: 99,
  },
  host: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
  },
});
