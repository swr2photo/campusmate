import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import SlideUpSheet from '../sheets/SlideUpSheet';
import { Pressable } from '../NativePressable';
import Text from '../AppText';
import ParticleBurst from '../effects/ParticleBurst';
import FireSpirit from './FireSpirit';
import FlameGlyph from './FlameGlyph';
import { useTheme } from '../../theme';
import {
  describePet,
  getCareHistory,
  getPetState,
  getStreakState,
  PET_STAGES,
  STREAK_PALETTES,
} from '../../utils/chatStreak';

const WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const MOOD_LABEL = {
  joy: 'อิ่มแปล้', waiting: 'รออีกคำ', hungry: 'หิว', weak: 'ใกล้มอด', sleep: 'หลับอยู่', idle: 'รอฟัก', warm: 'กำลังอุ่น',
};
const STARS = [[0.08, 0.16, 2], [0.2, 0.42, 1.5], [0.33, 0.1, 2.5], [0.62, 0.2, 1.5], [0.74, 0.08, 2], [0.88, 0.3, 2.5], [0.93, 0.12, 1.5], [0.48, 0.32, 1.5]];
const TONE_BUTTON = {
  danger: ['#FF5A4E', '#E11D48'],
  warm: ['#FFA53A', '#FF5A1F'],
  muted: ['#FFA53A', '#FF5A1F'],
  happy: ['#FFA53A', '#FF5A1F'],
};

function weekday(date) {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function Ember({ index, width, color }) {
  const reduceMotion = useReducedMotion();
  const q = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return undefined;
    q.set(withDelay(index * 520, withRepeat(withTiming(1, { duration: 2600 + (index % 3) * 500, easing: Easing.out(Easing.quad) }), -1, false)));
    return () => cancelAnimation(q);
  }, [index, q, reduceMotion]);
  const drift = (index % 2 ? 1 : -1) * (8 + (index % 3) * 6);
  const style = useAnimatedStyle(() => {
    const k = q.get();
    return {
      opacity: k === 0 ? 0 : Math.sin(k * Math.PI) * 0.95,
      transform: [{ translateY: -k * 120 }, { translateX: Math.sin(k * Math.PI * 2) * drift }, { scale: 1 - k * 0.6 }],
    };
  }, Platform.OS === 'web' ? [drift] : undefined);
  const size = 3 + (index % 3);
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', bottom: 44, left: width / 2 - 26 + ((index * 37) % 52), width: size, height: size, borderRadius: size, backgroundColor: color }, style]}
    />
  );
}

/** Night-sky hearth with the pet sitting on the campfire logs. */
export function PetScene({ state, pet, height = 214, width = 360, onPetPress, bounceKey }) {
  const palette = STREAK_PALETTES[pet.mood === 'sleep' ? 'out' : state.tier] || STREAK_PALETTES.orange;
  const burning = pet.mood !== 'sleep' && pet.stage.key !== 'egg';
  const petSize = 66;
  return (
    <View style={[styles.scene, { height }]}>
      <LinearGradient colors={palette.sky} end={{ x: 0.5, y: 1 }} start={{ x: 0.5, y: 0 }} style={StyleSheet.absoluteFill} />
      {STARS.map(([x, y, s], i) => (
        <View key={i} style={{ position: 'absolute', left: `${x * 100}%`, top: y * height, width: s, height: s, borderRadius: s, backgroundColor: 'rgba(255,255,255,0.75)' }} />
      ))}
      <View style={[styles.moon, { opacity: pet.mood === 'sleep' ? 0.9 : 0.5 }]} />
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.35)']} style={styles.groundShade} />

      <View style={[styles.hearth, { left: width / 2 - 70 }]}>
        <View style={[styles.hearthGlow, { backgroundColor: palette.glow, opacity: burning ? 0.22 : 0.06 }]} />
        <View style={[styles.log, { transform: [{ rotate: '-11deg' }] }]}>
          <LinearGradient colors={['#9A6440', '#5B3722']} style={StyleSheet.absoluteFill} />
        </View>
        <View style={[styles.log, { transform: [{ rotate: '11deg' }] }]}>
          <LinearGradient colors={['#8A5636', '#4E2F1C']} style={StyleSheet.absoluteFill} />
        </View>
        {[-58, -34, 34, 58].map((x, i) => (
          <View key={x} style={[styles.stone, { left: 70 + x - 9, top: 30 + (i % 2) * 3 }]} />
        ))}
        {burning ? [0, 1, 2].map((i) => <View key={i} style={[styles.coal, { left: 56 + i * 11, backgroundColor: i === 1 ? '#FFD36B' : palette.glow }]} />) : null}
      </View>

      {burning ? Array.from({ length: 7 }, (_, i) => <Ember color={i % 2 ? palette.glow : '#FFE08A'} index={i} key={i} width={width} />) : null}

      <Pressable
        accessibilityHint="แตะเพื่อเล่นกับน้องไฟ"
        accessibilityLabel={`${pet.stage.name} ${MOOD_LABEL[pet.mood] || ''}`}
        accessibilityRole="button"
        onPress={onPetPress}
        style={[styles.petHit, { left: width / 2 - petSize }]}
      >
        <FireSpirit bounceKey={bounceKey} mood={pet.mood} size={petSize} stage={pet.stage.key} tier={state.tier} />
        <ParticleBurst burstKey={bounceKey} color="#FF6B8B" distance={58} icon="heart.fill" />
      </Pressable>

      <View style={styles.sceneBadge}>
        <FlameGlyph animated={burning} size={13} tier={state.tier} />
        <Text style={styles.sceneBadgeText}>{state.phase === 'out' ? 'ไฟมอด' : `${state.count} วัน`}</Text>
      </View>
    </View>
  );
}

function Stat({ label, value, colors }) {
  return (
    <View style={[styles.stat, { backgroundColor: colors.surfaceContainerLow || colors.surfaceRaised }]}>
      <Text style={[styles.statValue, { color: colors.ink }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.inkMuted }]}>{label}</Text>
    </View>
  );
}

function CareRow({ who, done, colors }) {
  return (
    <View style={styles.careRow}>
      <View style={[styles.careDot, { backgroundColor: done ? '#22C55E' : colors.outlineVariant || colors.line }]}>
        <Text style={styles.careDotText}>{done ? '✓' : ''}</Text>
      </View>
      <Text numberOfLines={1} style={[styles.careWho, { color: colors.ink }]}>{who}</Text>
      <Text style={[styles.careState, { color: done ? '#16A34A' : colors.inkMuted }]}>{done ? 'ป้อนไฟแล้ว' : 'ยังไม่ได้ป้อน'}</Text>
    </View>
  );
}

/**
 * "บ้านน้องไฟ": the pet, today's care, growth and the last 7 days.
 * onAction(kind) runs the action ('feed' | 'nudge' | 'restore') and may return a promise.
 */
export default function ChatPetSheet({ visible, onClose, streak, partnerName, isPlus, onAction }) {
  const { colors, isDark } = useTheme();
  const [bounceKey, setBounceKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sceneWidth, setSceneWidth] = useState(360);
  const state = getStreakState(streak, { isPlus });
  const pet = getPetState(state);
  const copy = describePet(state, pet, partnerName);
  const history = getCareHistory(state, 7);
  const palette = STREAK_PALETTES[state.tier] || STREAK_PALETTES.orange;
  const accent = state.phase === 'out' ? colors.inkMuted : palette.color;

  const playWithPet = () => {
    setBounceKey((key) => key + 1);
    void Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Light);
  };

  const runAction = async () => {
    if (!copy.action || busy) return;
    setBusy(true);
    try {
      await onAction?.(copy.action.kind);
      if (copy.action.kind !== 'nudge') setBounceKey((key) => key + 1);
    } finally {
      setBusy(false);
    }
  };

  const nextStage = pet.stage.next;
  const fedLabel = state.phase === 'egg' ? (state.meFed || state.peerFed ? 'อุ่น' : 'เย็น') : pet.fullness >= 1 ? 'อิ่ม' : pet.fullness > 0 ? 'ครึ่งท้อง' : 'หิว';

  return (
    <SlideUpSheet accessibilityLabel="บ้านน้องไฟ" onClose={onClose} visible={visible}>
      <ScrollView bounces={false} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View onLayout={(event) => setSceneWidth(event.nativeEvent.layout.width)}>
          <PetScene bounceKey={bounceKey} onPetPress={playWithPet} pet={pet} state={state} width={sceneWidth} />
        </View>

        <View style={styles.headingRow}>
          <View style={styles.headingCopy}>
            <Text style={[styles.overline, { color: accent }]}>น้องไฟของคุณกับ {partnerName || 'เพื่อน'}</Text>
            <Text style={[styles.title, { color: colors.ink }]}>{pet.stage.name}</Text>
          </View>
          <View style={[styles.moodChip, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : palette.bgColor, borderColor: palette.borderColor }]}>
            <Text style={[styles.moodChipText, { color: accent }]}>{MOOD_LABEL[pet.mood]}</Text>
          </View>
        </View>
        <Text style={[styles.blurb, { color: colors.inkSoft }]}>{pet.stage.blurb}</Text>

        <View style={styles.stats}>
          <Stat colors={colors} label="ไฟต่อเนื่อง" value={`${state.count} วัน`} />
          <Stat colors={colors} label="สถิติสูงสุด" value={`${state.longest} วัน`} />
          <Stat colors={colors} label="ท้องวันนี้" value={fedLabel} />
        </View>

        <View style={[styles.card, { borderColor: colors.line }]}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>การดูแลวันนี้</Text>
          <CareRow colors={colors} done={state.meFed} who="คุณ" />
          <CareRow colors={colors} done={state.peerFed} who={partnerName || 'เพื่อน'} />
          <View style={[styles.statusBox, { backgroundColor: copy.tone === 'danger' ? 'rgba(239,68,68,0.1)' : isDark ? 'rgba(255,255,255,0.05)' : '#FFF7ED' }]}>
            <Text style={[styles.statusTitle, { color: copy.tone === 'danger' ? '#EF4444' : colors.ink }]}>{copy.title}</Text>
            <Text style={[styles.statusLine, { color: colors.inkSoft }]}>{copy.line}</Text>
          </View>
          {copy.action ? (
            <Pressable accessibilityLabel={copy.action.label} accessibilityRole="button" disabled={busy} onPress={runAction} style={({ pressed }) => [styles.actionWrap, pressed && styles.pressed]}>
              <LinearGradient colors={TONE_BUTTON[copy.tone] || TONE_BUTTON.warm} end={{ x: 1, y: 0.5 }} start={{ x: 0, y: 0.5 }} style={styles.action}>
                {busy ? <ActivityIndicator color="#FFFFFF" size="small" /> : <FlameGlyph size={14} tier="forming" />}
                <Text style={styles.actionText}>{copy.action.label}</Text>
              </LinearGradient>
            </Pressable>
          ) : null}
        </View>

        <View style={[styles.card, { borderColor: colors.line }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: colors.ink }]}>วิวัฒนาการ</Text>
            <Text style={[styles.cardHint, { color: colors.inkMuted }]}>
              {nextStage ? `อีก ${pet.stage.daysToNext} วัน → ${nextStage.name}` : 'ร่างสุดท้ายแล้ว'}
            </Text>
          </View>
          <View style={[styles.track, { backgroundColor: colors.surfaceContainerHigh || colors.line }]}>
            <LinearGradient colors={palette.flame.outer.slice().reverse()} end={{ x: 1, y: 0.5 }} start={{ x: 0, y: 0.5 }} style={[styles.trackFill, { width: `${Math.max(6, pet.stage.progress * 100)}%` }]} />
          </View>
          <View style={styles.stages}>
            {PET_STAGES.map((stage, i) => {
              const reached = i <= pet.stage.index && state.phase !== 'out';
              const current = i === pet.stage.index;
              return (
                <View key={stage.key} style={styles.stageItem}>
                  <View style={[styles.stageDot, { backgroundColor: reached ? palette.bgColor : 'transparent', borderColor: current ? palette.color : colors.line }]}>
                    {stage.key === 'egg'
                      ? <View style={[styles.eggDot, { opacity: reached ? 1 : 0.35 }]} />
                      : <FlameGlyph size={11} tier={reached ? state.tier : 'out'} />}
                  </View>
                  <Text numberOfLines={1} style={[styles.stageDays, { color: current ? colors.ink : colors.inkMuted }]}>{stage.min === 0 ? 'เริ่ม' : `${stage.min}`}</Text>
                </View>
              );
            })}
          </View>
        </View>

        <View style={[styles.card, { borderColor: colors.line }]}>
          <Text style={[styles.cardTitle, { color: colors.ink }]}>7 วันที่ผ่านมา</Text>
          <View style={styles.week}>
            {history.map((day) => (
              <View key={day.date} style={styles.day}>
                <View
                  style={[
                    styles.dayCircle,
                    { borderColor: day.isToday ? palette.color : colors.line },
                    day.status === 'lit' && { backgroundColor: palette.bgColor, borderColor: palette.borderColor },
                  ]}
                >
                  {day.status === 'lit' ? <FlameGlyph size={13} tier={state.tier} /> : null}
                  {day.status === 'ash' ? <FlameGlyph size={13} tier="out" /> : null}
                  {day.status === 'half' ? <View style={[styles.halfDot, { backgroundColor: palette.color }]} /> : null}
                </View>
                <Text style={[styles.dayLabel, { color: day.isToday ? colors.ink : colors.inkMuted }]}>{day.isToday ? 'วันนี้' : weekday(day.date)}</Text>
              </View>
            ))}
          </View>
        </View>

        <Text style={[styles.rules, { color: colors.inkMuted }]}>
          คุยกันครบทั้งสองฝ่ายภายในวันเดียวกัน (เวลาไทย) เพื่อป้อนไฟให้น้องไฟเติบโต ถ้าขาดไปหนึ่งวันน้องไฟจะหลับ เมื่อกลับมาคุยกันครบ กู้ไฟเดิมคืนได้ภายใน 48 ชม. (สมาชิกทั่วไป 1 ครั้ง/เดือน, Plus 5 ครั้ง/เดือน)
        </Text>
      </ScrollView>
    </SlideUpSheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  scene: { borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center' },
  moon: { position: 'absolute', right: 26, top: 22, width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFF2C4' },
  groundShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 70 },
  hearth: { position: 'absolute', bottom: 18, width: 140, height: 46 },
  hearthGlow: { position: 'absolute', left: -5, top: -40, width: 150, height: 90, borderRadius: 75 },
  log: { position: 'absolute', left: 18, top: 18, width: 104, height: 15, borderRadius: 8, overflow: 'hidden' },
  stone: { position: 'absolute', width: 18, height: 11, borderRadius: 6, backgroundColor: '#6B6F78' },
  coal: { position: 'absolute', top: 16, width: 7, height: 5, borderRadius: 3 },
  petHit: { position: 'absolute', bottom: 34 },
  sceneBadge: {
    position: 'absolute', left: 14, top: 14, flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.32)',
  },
  sceneBadgeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 2 },
  headingCopy: { flex: 1, minWidth: 0 },
  overline: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 22, fontWeight: '800', marginTop: 1 },
  moodChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  moodChipText: { fontSize: 12, fontWeight: '800' },
  blurb: { fontSize: 13, lineHeight: 19, marginTop: -6 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center' },
  statValue: { fontSize: 16, fontWeight: '800' },
  statLabel: { fontSize: 11, marginTop: 2 },
  card: { borderWidth: 1, borderRadius: 18, padding: 14, gap: 10 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  cardHint: { fontSize: 12, flexShrink: 1, textAlign: 'right' },
  careRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  careDot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  careDotText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  careWho: { flex: 1, fontSize: 14, fontWeight: '600' },
  careState: { fontSize: 12, fontWeight: '700' },
  statusBox: { borderRadius: 14, padding: 12, gap: 3 },
  statusTitle: { fontSize: 14, fontWeight: '800' },
  statusLine: { fontSize: 13, lineHeight: 19 },
  actionWrap: { borderRadius: 999, overflow: 'hidden' },
  action: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18 },
  actionText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  pressed: { opacity: 0.86, transform: [{ scale: 0.98 }] },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  trackFill: { height: 8, borderRadius: 4 },
  stages: { flexDirection: 'row', justifyContent: 'space-between' },
  stageItem: { alignItems: 'center', gap: 4, width: 44 },
  stageDot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  eggDot: { width: 11, height: 14, borderRadius: 7, backgroundColor: '#F4C783' },
  stageDays: { fontSize: 11, fontWeight: '700' },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 4, width: 40 },
  dayCircle: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  halfDot: { width: 10, height: 10, borderRadius: 5, opacity: 0.7 },
  dayLabel: { fontSize: 11, fontWeight: '600' },
  rules: { fontSize: 11.5, lineHeight: 17, paddingHorizontal: 2, paddingBottom: 6 },
});
