import React from 'react';
import { Pressable } from './NativePressable';

// Android/web disclose the domain choices below the student ID field.
export default function EmailDomainMenu({ children, expanded, onPress, style, selectedDomain }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`โดเมนอีเมล @${selectedDomain}`}
      accessibilityHint="แตะเพื่อเลือกโดเมนอีเมลของสถาบัน"
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && { opacity: 0.72 }]}
      testID="email-domain-selector"
    >{children}</Pressable>
  );
}
