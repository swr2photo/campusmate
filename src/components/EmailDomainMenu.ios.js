import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Host } from '@expo/ui';
import { Button, Menu, Rectangle } from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityHint,
  accessibilityIdentifier,
  accessibilityLabel,
  accessibilityValue,
  buttonStyle,
  contentShape,
  foregroundStyle,
  frame,
  menuIndicator,
  menuStyle,
  shapes,
} from '@expo/ui/swift-ui/modifiers';

// Keep the RN label's measured size while SwiftUI owns the tap and popup.
// A separate Host avoids moving/resigning the focused student ID TextInput.
export default function EmailDomainMenu({ children, domains, selectedDomain, onSelect, style, isDark }) {
  const [bounds, setBounds] = useState(null);
  return (
    <View
      accessible={false}
      collapsable={false}
      style={style}
      onLayout={({ nativeEvent: { layout } }) => {
        if (layout.width > 0 && layout.height > 0) {
          setBounds(current => current?.width === layout.width && current?.height === layout.height ? current : { width: layout.width, height: layout.height });
        }
      }}
    >
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.label}>
        {children}
      </View>
      {bounds ? (
        <Host colorScheme={isDark ? 'dark' : 'light'} ignoreSafeArea="all" style={StyleSheet.absoluteFill}>
          <Menu
            label={<Rectangle modifiers={[foregroundStyle('rgba(0,0,0,0.001)'), frame(bounds)]} />}
            modifiers={[
              menuStyle('button'), buttonStyle('plain'), menuIndicator('hidden'),
              frame(bounds), contentShape(shapes.rectangle()),
              accessibilityLabel('เลือกโดเมนอีเมล'), accessibilityValue(`@${selectedDomain}`),
              accessibilityHint('แตะเพื่อเลือกโดเมนอีเมลของสถาบัน'),
              accessibilityIdentifier('email-domain-selector'),
            ]}
          >
            {domains.map(domain => (
              <Button
                key={domain}
                label={`@${domain}`}
                systemImage={domain === selectedDomain ? 'checkmark' : undefined}
                modifiers={domain === selectedDomain ? [accessibilityAddTraits(['isSelected'])] : []}
                onPress={() => onSelect(domain)}
              />
            ))}
          </Menu>
        </Host>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: 6 },
});
