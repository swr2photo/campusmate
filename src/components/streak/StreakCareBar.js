import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, FadeOutDown, useReducedMotion } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Pressable } from '../NativePressable';
import Text from '../AppText';
import ParticleBurst from '../effects/ParticleBurst';
import FireSpirit from './FireSpirit';
import FlameGlyph from './FlameGlyph';
import { describePet, getPetState, getStreakState, shouldShowCareBar, STREAK_PALETTES } from '../../utils/chatStreak';

const CELEBRATE_MS = 5200;
const TONES = {
  danger: { bg: 'rgba(239, 68, 68, 0.10)', border: 'rgba(239, 68, 68, 0.28)', button: ['#FF5A4E', '#E11D48'] },
  warm: { bg: 'rgba(255, 122, 26, 0.09)', border: 'rgba(255, 122, 26, 0.26)', button: ['#FFA53A', '#FF5A1F'] },
  muted: { bg: 'rgba(120, 128, 140, 0.10)', border: 'rgba(120, 128, 140, 0.26)', button: ['#FFA53A', '#FF5A1F'] },
  happy: { bg: 'rgba(255, 184, 0, 0.10)', border: 'rgba(255, 184, 0, 0.3)', button: ['#FFA53A', '#FF5A1F'] },
};

/**
 * The pet's daily care strip above the composer. Shows while today's care is
 * not done (or a broken run can be restored), plus a short celebration when
 * the pet gets fed or evolves while the room is open. Tapping the pet opens
 * the pet sheet; the button runs onAction('feed' | 'nudge' | 'restore').
 */
export default function StreakCareBar({ streak, partnerName, isPlus, isDark, colors, onAction, onOpenPet, style }) {
  const reduceMotion = useReducedMotion();
  const state = getStreakState(streak, { isPlus });
  const pet = getPetState(state);
  const copy = describePet(state, pet, partnerName);
  const [busy, setBusy] = useState(false);
  const [celebration, setCelebration] = useState(null);
  const previous = useRef(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = { mood: pet.mood, stage: pet.stage.index, phase: state.phase };
    if (!before) return undefined;
    let next = null;
    if (pet.stage.index > before.stage && state.phase === 'alive' && before.phase !== 'out') {
      next = { key: Date.now(), title: `วิวัฒนาการแล้ว! เป็น${pet.stage.name}`, line: pet.stage.blurb };
    } else if (pet.mood === 'joy' && before.mood !== 'joy') {
      next = { key: Date.now(), title: `${pet.stage.name}อิ่มแล้ว!`, line: `ไฟต่อเนื่อง ${state.count} วัน ขอบคุณที่ดูแลกันนะ` };
    }
    if (!next) return undefined;
    setCelebration(next);
    void Haptics.notificationAsync?.(Haptics.NotificationFeedbackType.Success);
    return undefined;
  }, [pet.mood, pet.stage.index, pet.stage.name, pet.stage.blurb, state.phase, state.count]);

  useEffect(() => {
    if (!celebration) return undefined;
    const timer = setTimeout(() => setCelebration(null), CELEBRATE_MS);
    return () => clearTimeout(timer);
  }, [celebration]);

  if (!celebration && (!copy.action || !shouldShowCareBar(state, pet))) return null;
  const tone = celebration ? TONES.happy : TONES[copy.tone] || TONES.warm;
  const title = celebration ? celebration.title : copy.title;
  const line = celebration ? celebration.line : copy.line;
  const palette = STREAK_PALETTES[state.tier] || STREAK_PALETTES.orange;

  const run = async () => {
    if (!copy.action || busy) return;
    setBusy(true);
    try { await onAction?.(copy.action.kind); } finally { setBusy(false); }
  };

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeInDown.duration(260)}
      exiting={reduceMotion ? undefined : FadeOutDown.duration(200)}
      style={[styles.bar, { borderTopColor: tone.border }, style]}
    >
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: isDark ? tone.bg.replace(/0\.\d+\)$/, '0.16)') : tone.bg }]} />
      <Pressable
        accessibilityHint="เปิดบ้านน้องไฟ"
        accessibilityLabel={`${title}. ${line}`}
        accessibilityRole="button"
        onPress={onOpenPet}
        style={({ pressed }) => [styles.left, pressed && styles.pressed]}
      >
        <View style={[styles.petWell, { borderColor: palette.borderColor }]}>
          <View style={styles.petOffset}>
            <FireSpirit bounceKey={celebration?.key || 0} mood={celebration ? 'joy' : pet.mood} size={21} stage={pet.stage.key} tier={state.tier} />
          </View>
          <ParticleBurst burstKey={celebration?.key || 0} color="#FF6B8B" distance={34} icon="heart.fill" />
        </View>
        <View style={styles.copy}>
          <Text numberOfLines={1} style={[styles.title, { color: copy.tone === 'danger' && !celebration ? '#EF4444' : colors.ink }]}>{title}</Text>
          <Text numberOfLines={1} style={[styles.line, { color: colors.inkSoft || colors.inkMuted }]}>{line}</Text>
        </View>
      </Pressable>
      {copy.action && !celebration ? (
        <Pressable
          accessibilityLabel={copy.action.label}
          accessibilityRole="button"
          disabled={busy}
          hitSlop={6}
          onPress={run}
          style={({ pressed }) => [styles.buttonWrap, pressed && styles.pressed]}
        >
          <LinearGradient colors={tone.button} end={{ x: 1, y: 0.5 }} start={{ x: 0, y: 0.5 }} style={styles.button}>
            {busy ? <ActivityIndicator color="#FFFFFF" size="small" /> : <FlameGlyph size={11} tier="forming" />}
            <Text style={styles.buttonText}>{copy.action.label}</Text>
          </LinearGradient>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 10, paddingRight: 12, paddingVertical: 7, borderTopWidth: 1 },
  left: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  petWell: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'visible', backgroundColor: 'rgba(20, 12, 30, 0.85)' },
  petOffset: { marginTop: -2 },
  copy: { flex: 1, minWidth: 0 },
  title: { fontSize: 13, fontWeight: '800' },
  line: { fontSize: 12, marginTop: 1 },
  buttonWrap: { borderRadius: 999, overflow: 'hidden' },
  button: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13 },
  buttonText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  pressed: { opacity: 0.85 },
});
