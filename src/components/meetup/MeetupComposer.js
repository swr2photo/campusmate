import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { CALM_SPRING, SWAP_FADE_MS } from '../activities/motion';
import * as Haptics from 'expo-haptics';
import { Pressable } from '../NativePressable';
import Text, { AppTextInput as TextInput } from '../AppText';
import FeatureIcon from '../FeatureIcon';
import PlacePhoto from '../PlacePhoto';
import { Mascot } from '../illustrations';
import AppointmentPlacePicker from '../AppointmentPlacePicker';
import { categoryMeta } from '../activities/categories';
import { PressScale, StaggerIn } from '../activities/motion';
import { getSpotCoordinates } from '../../utils/mapCoordinates';
import { campusHoldsSpot } from '../../utils/campusRadius';
import { isSelectableCampusPlace, placeSelectionScope } from '../../utils/placeSelection.mjs';
import { validatePartySchedule } from '../../utils/partySchedule';
import {
  DAY_PERIODS,
  DURATION_OPTIONS,
  PEOPLE_MAX,
  PEOPLE_MIN,
  defaultPlan,
  durationLabel,
  endTimeFor,
  nearestStart,
  noteSuggestions,
  periodOf,
  periodStart,
  startTimeOptions,
  upcomingDays,
} from '../../utils/meetupPlanner.mjs';
import { motion, radius, spacing, useTheme } from '../../theme';

const NOTE_MAX = 140;
const SUCCESS_HOLD_MS = 1300;

/**
 * Creates a meetup: where, which day, what time, how many people and a note.
 * The campus mascot reacts to each choice. A page sheet on iOS and a
 * full-screen dialog on Android (Material's pattern for a form this size).
 * `onSubmit({ spot, schedule })` resolves when the meetup exists; a rejection
 * keeps the form open and shows its message.
 */
export default function MeetupComposer({ visible, spots = [], campus, initialSpot = null, onClose, onSubmit }) {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReducedMotion();
  const [spot, setSpot] = useState(null);
  const [days, setDays] = useState(() => upcomingDays());
  const [date, setDate] = useState(null);
  const [start, setStart] = useState(null);
  const [duration, setDuration] = useState(120);
  const [people, setPeople] = useState(PEOPLE_MIN);
  const [note, setNote] = useState('');
  const [pickerVisible, setPickerVisible] = useState(false);
  const [phase, setPhase] = useState('editing');
  const [error, setError] = useState('');
  const closeTimer = useRef(null);

  useEffect(() => {
    if (!visible) return;
    const now = Date.now();
    const nextDays = upcomingDays(7, now);
    const plan = defaultPlan(now, nextDays);
    setDays(nextDays);
    setSpot(isSelectableCampusPlace(campus, initialSpot, placeSelectionScope(initialSpot)) ? initialSpot : null);
    setDate(plan.date);
    setStart(plan.start);
    setDuration(plan.duration);
    setPeople(PEOPLE_MIN);
    setNote('');
    setPhase('editing');
    setError('');
  }, [visible, initialSpot, campus?.id]);
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const startOptions = useMemo(() => (date ? startTimeOptions(date) : []), [date, phase]);
  const openDays = useMemo(() => new Set(days.filter((day) => startTimeOptions(day.value).length).map((day) => day.value)), [days]);
  useEffect(() => {
    if (!date) return;
    const next = nearestStart(startOptions, start || '09:00');
    if (next !== start) setStart(next);
  }, [date, start, startOptions]);

  const end = start ? endTimeFor(start, duration) : null;
  const validation = useMemo(() => {
    if (!spot) return { ok: false, message: '' };
    if (!isSelectableCampusPlace(campus, spot, placeSelectionScope(spot))) return { ok: false, message: 'สถานที่ไม่อยู่ในขอบเขตวิทยาเขตที่เลือก กรุณาเลือกใหม่' };
    if (!start) return { ok: false, message: 'วันนี้ไม่มีเวลาว่างแล้ว เลือกวันอื่นนะ' };
    if (!end) return { ok: false, message: 'นัดหมายต้องจบภายในวันเดียวกัน ลองลดระยะเวลาลง' };
    return validatePartySchedule({ date, startTime: start, endTime: end });
  }, [date, end, spot, start, campus]);
  const busy = phase === 'submitting' || phase === 'done';
  const day = days.find((item) => item.value === date);
  const quickSpots = useMemo(() => spots.filter(item => campusHoldsSpot(campus, item)).slice(0, 10), [spots, campus]);

  const tap = () => { Haptics.selectionAsync().catch(() => {}); };
  const close = () => { if (!busy) onClose?.(); };
  const submit = async () => {
    if (!validation.ok || busy) return;
    Keyboard.dismiss();
    setError('');
    setPhase('submitting');
    try {
      await onSubmit?.({
        spot,
        schedule: { date, startTime: start, endTime: end, maxPeople: people, message: note.trim() },
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setPhase('done');
      closeTimer.current = setTimeout(() => onClose?.(), SUCCESS_HOLD_MS);
    } catch (reason) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(reason?.message || 'สร้างนัดหมายไม่สำเร็จ ลองใหม่อีกครั้ง');
      setPhase('editing');
    }
  };

  const guide = phase === 'done'
    ? { pose: 'jump', mood: 'wow', text: 'สร้างนัดแล้ว! เพื่อน ๆ จะเห็นตี้ของคุณ' }
    : phase === 'submitting'
      ? { pose: 'scan', mood: 'calm', text: 'กำลังสร้างนัดหมาย…' }
      : error
        ? { pose: 'think', mood: 'sad', text: error }
        : !spot
          ? { pose: 'think', mood: 'calm', text: 'อยากเจอกันที่ไหนดี? เลือกสถานที่ก่อนนะ' }
          : !validation.ok
            ? { pose: 'nod', mood: 'sad', text: validation.message }
            : { pose: 'wave', mood: 'happy', text: `${spot.name} เลย! ${day?.label || ''} ${start}–${end} น.` };

  const ios = Platform.OS === 'ios';
  return (
    <Modal
      animationType="slide"
      onRequestClose={close}
      presentationStyle={ios ? 'pageSheet' : 'fullScreen'}
      visible={visible}
    >
      <SafeAreaView edges={ios ? ['bottom'] : ['top', 'bottom']} style={[styles.page, { backgroundColor: colors.canvas }]}>
        <View style={styles.header}>
          <Pressable accessibilityLabel="ปิดหน้าสร้างนัดหมาย" accessibilityRole="button" disabled={busy} hitSlop={8} onPress={close} style={styles.headerButton}>
            {ios
              ? <Text style={[styles.headerAction, { color: colors.primary }]}>ยกเลิก</Text>
              : <FeatureIcon color={colors.ink} name="xmark" size={22} />}
          </Pressable>
          <Text accessibilityRole="header" style={[styles.headerTitle, { color: colors.ink }]}>นัดหมายใหม่</Text>
          <View style={styles.headerButton} />
        </View>

        <KeyboardAvoidingView behavior={ios ? 'padding' : undefined} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.content} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <MascotGuide colors={colors} guide={guide} reduceMotion={reduceMotion} />

            <StaggerIn index={0}>
              <Section colors={colors} icon="mappin.and.ellipse" title="เจอกันที่ไหน">
                <PlaceCard colors={colors} disabled={busy} onPick={() => setPickerVisible(true)} reduceMotion={reduceMotion} spot={spot} />
                {quickSpots.length ? (
                  <ScrollView contentContainerStyle={styles.chipRow} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.bleed}>
                    {quickSpots.map((item) => (
                      <Chip
                        colors={colors}
                        disabled={busy}
                        icon={categoryMeta(item.category).icon}
                        iconColor={categoryMeta(item.category).color}
                        key={item.id}
                        label={item.name}
                        onPress={() => { tap(); setSpot(item); setError(''); }}
                        selected={spot?.id === item.id}
                      />
                    ))}
                  </ScrollView>
                ) : null}
              </Section>
            </StaggerIn>

            <StaggerIn index={1}>
              <Section colors={colors} icon="calendar" title="วันไหนดี">
                <ScrollView contentContainerStyle={styles.chipRow} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
                  {days.map((item) => (
                    <DayChip
                      colors={colors}
                      day={item}
                      disabled={busy || !openDays.has(item.value)}
                      key={item.value}
                      onPress={() => { tap(); setDate(item.value); setError(''); }}
                      selected={item.value === date}
                    />
                  ))}
                </ScrollView>
              </Section>
            </StaggerIn>

            <StaggerIn index={2}>
              <Section colors={colors} icon="clock.fill" title="กี่โมง" trailing={start && end ? `${start}–${end} น.` : ''}>
                <View style={styles.periodRow}>
                  {DAY_PERIODS.map((period) => {
                    const target = periodStart(startOptions, period);
                    return (
                      <Chip
                        colors={colors}
                        compact
                        disabled={busy || !target}
                        icon={period.icon}
                        key={period.id}
                        label={period.label}
                        onPress={() => { tap(); setStart(target); setError(''); }}
                        selected={Boolean(start) && periodOf(start)?.id === period.id}
                        style={styles.periodChip}
                      />
                    );
                  })}
                </View>
                <Text style={[styles.subLabel, { color: colors.inkMuted }]}>เวลาเริ่ม</Text>
                <ScrollView contentContainerStyle={styles.chipRow} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
                  {startOptions.map((time) => (
                    <Chip colors={colors} compact disabled={busy} key={time} label={time} onPress={() => { tap(); setStart(time); setError(''); }} selected={time === start} />
                  ))}
                </ScrollView>
                <Text style={[styles.subLabel, { color: colors.inkMuted }]}>นานเท่าไร</Text>
                <View style={styles.wrapRow}>
                  {DURATION_OPTIONS.map((minutes) => (
                    <Chip
                      colors={colors}
                      compact
                      disabled={busy || !start || !endTimeFor(start, minutes)}
                      key={minutes}
                      label={durationLabel(minutes)}
                      onPress={() => { tap(); setDuration(minutes); setError(''); }}
                      selected={minutes === duration}
                    />
                  ))}
                </View>
              </Section>
            </StaggerIn>

            <StaggerIn index={3}>
              <Section colors={colors} icon="person.2.fill" title="ไปกันกี่คน">
                <PeopleStepper colors={colors} disabled={busy} onChange={(value) => { tap(); setPeople(value); }} reduceMotion={reduceMotion} value={people} />
              </Section>
            </StaggerIn>

            <StaggerIn index={4}>
              <Section colors={colors} icon="text.bubble.fill" title="ฝากบอกเพื่อน" trailing={`${note.length}/${NOTE_MAX}`}>
                <TextInput
                  accessibilityLabel="ข้อความถึงเพื่อน"
                  cursorColor={colors.primary}
                  editable={!busy}
                  keyboardAppearance={isDark ? 'dark' : 'light'}
                  maxLength={NOTE_MAX}
                  multiline
                  onChangeText={setNote}
                  placeholder="เช่น หาเพื่อนไปอ่านหนังสือด้วยกัน"
                  placeholderTextColor={colors.inkSoft}
                  selectionColor={colors.primary}
                  style={[styles.note, { backgroundColor: colors.card, borderColor: colors.line, color: colors.ink }]}
                  textAlignVertical="top"
                  value={note}
                />
                <View style={styles.wrapRow}>
                  {noteSuggestions(spot?.category && categoryMeta(spot.category).id).map((text) => (
                    <Chip colors={colors} compact disabled={busy} icon="sparkles" key={text} label={text} onPress={() => { tap(); setNote(text); }} selected={note === text} />
                  ))}
                </View>
              </Section>
            </StaggerIn>
          </ScrollView>

          <View style={[styles.footer, { backgroundColor: colors.card, borderTopColor: colors.line }]}>
            <View style={styles.footerSummary}>
              <FeatureIcon color={validation.ok ? colors.primary : colors.inkMuted} name="calendar.badge.clock" size={18} />
              <Text numberOfLines={2} style={[styles.footerText, { color: colors.ink }]}>
                {spot ? `${day?.label || ''} · ${start || '--:--'}–${end || '--:--'} น. · ${people} คน` : 'ยังไม่ได้เลือกสถานที่'}
              </Text>
            </View>
            <PressScale>
              <Pressable
                accessibilityLabel="สร้างนัดหมาย"
                accessibilityRole="button"
                accessibilityState={{ disabled: !validation.ok || busy, busy }}
                disabled={!validation.ok || busy}
                onPress={submit}
                style={[styles.submit, { backgroundColor: phase === 'done' ? colors.green : colors.primary, opacity: !validation.ok && !busy ? 0.45 : 1 }]}
              >
                {phase === 'submitting' ? <ActivityIndicator color={colors.onPrimary} /> : (
                  <>
                    <FeatureIcon color={colors.onPrimary} name={phase === 'done' ? 'checkmark.circle.fill' : 'paperplane.fill'} size={18} />
                    <Text style={[styles.submitText, { color: colors.onPrimary }]}>{phase === 'done' ? 'สร้างนัดแล้ว' : 'สร้างนัดหมาย'}</Text>
                  </>
                )}
              </Pressable>
            </PressScale>
          </View>
        </KeyboardAvoidingView>

        <AppointmentPlacePicker
          campus={campus}
          initialSpot={spot}
          onClose={() => setPickerVisible(false)}
          onSelect={(picked) => { setSpot(picked); setPickerVisible(false); setError(''); }}
          spots={spots}
          visible={pickerVisible}
        />
      </SafeAreaView>
    </Modal>
  );
}

function MascotGuide({ colors, guide, reduceMotion }) {
  const pop = useSharedValue(1);
  const mounted = useRef(false);
  // A light nudge when the guide's message changes (new place, time, error).
  // The old bouncy spring wobbled the whole bubble on every place change.
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    if (reduceMotion) return;
    pop.set(withSequence(withTiming(0.985, { duration: 80 }), withSpring(1, CALM_SPRING)));
  }, [guide.text, pop, reduceMotion]);
  const bubbleStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return (
    <View accessibilityLiveRegion="polite" style={styles.guide}>
      <Mascot accessibilityLabel="มาสคอตผู้ช่วยนัดหมาย" mood={guide.mood} pose={guide.pose} size={76} />
      <Animated.View style={[styles.bubble, { backgroundColor: colors.card, borderColor: colors.line }, bubbleStyle]}>
        <View style={[styles.bubbleTail, { borderRightColor: colors.card }]} />
        <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(SWAP_FADE_MS)} exiting={reduceMotion ? undefined : FadeOut.duration(motion.duration.fast)} key={guide.text}>
          <Text style={[styles.bubbleText, { color: colors.ink }]}>{guide.text}</Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function Section({ children, colors, icon, title, trailing }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <FeatureIcon color={colors.primary} name={icon} size={16} />
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.ink }]}>{title}</Text>
        {trailing ? <Text style={[styles.sectionTrailing, { color: colors.inkMuted }]}>{trailing}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function PlaceCard({ colors, disabled, onPick, reduceMotion, spot }) {
  if (!spot) {
    return (
      <PressScale>
        <Pressable accessibilityLabel="เลือกสถานที่บนแผนที่" accessibilityRole="button" disabled={disabled} onPress={onPick}
          style={[styles.placeEmpty, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
          <View style={[styles.placeEmptyIcon, { backgroundColor: colors.card }]}>
            <FeatureIcon color={colors.primary} name="map.fill" size={22} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.placeName, { color: colors.ink }]}>เลือกบนแผนที่</Text>
            <Text style={[styles.placeMeta, { color: colors.inkMuted }]}>ค้นหา แตะหมุดสถานที่ หรือปักหมุดเองภายใน 3 กม.</Text>
          </View>
          <FeatureIcon color={colors.primary} name="chevron.right" size={16} />
        </Pressable>
      </PressScale>
    );
  }
  const meta = categoryMeta(spot.category);
  // The card stays mounted when the place changes; only its photo and name
  // crossfade, so a new place never slides or springs the card in again.
  return (
    <View style={[styles.place, { backgroundColor: colors.card, borderColor: colors.line }]}>
      <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(SWAP_FADE_MS)} key={spot.id} style={styles.placeSwap}>
        <View style={styles.placePhoto}><PlacePhoto showCredit={false} spot={spot} style={StyleSheet.absoluteFill} /></View>
        <View style={styles.flex}>
          <Text numberOfLines={2} style={[styles.placeName, { color: colors.ink }]}>{spot.name}</Text>
          <View style={styles.placeMetaRow}>
            <FeatureIcon color={meta.color} name={meta.icon} size={12} />
            <Text numberOfLines={1} style={[styles.placeMeta, { color: colors.inkMuted }]}>{spot.categoryLabel || meta.label || 'จุดที่ปักหมุด'}</Text>
          </View>
        </View>
      </Animated.View>
      <Pressable accessibilityLabel={`เปลี่ยนสถานที่ ตอนนี้คือ ${spot.name}`} accessibilityRole="button" disabled={disabled} onPress={onPick}
        style={[styles.changeButton, { backgroundColor: colors.primarySoft }]}>
        <Text style={[styles.changeText, { color: colors.primary }]}>เปลี่ยน</Text>
      </Pressable>
    </View>
  );
}

/**
 * A short press-in and a critically damped return when `selected` turns on
 * after mount. Nothing on first render (the default plan's chips) and nothing
 * with Reduce Motion.
 */
function useSelectNudge(selected, depth) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    if (selected && !reduceMotion) scale.set(withSequence(withTiming(depth, { duration: 70 }), withSpring(1, CALM_SPRING)));
  }, [depth, reduceMotion, scale, selected]);
  return useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
}

function Chip({ colors, compact = false, disabled = false, icon, iconColor, label, onPress, selected, style }) {
  const animated = useSelectNudge(selected, 0.97);
  return (
    <Animated.View style={[animated, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: Boolean(selected), disabled }}
        disabled={disabled}
        onPress={onPress}
        style={[
          styles.chip,
          compact && styles.chipCompact,
          { backgroundColor: selected ? colors.primary : colors.card, borderColor: selected ? colors.primary : colors.line, opacity: disabled ? 0.4 : 1 },
        ]}
      >
        {icon ? <FeatureIcon color={selected ? colors.onPrimary : iconColor || colors.inkMuted} name={icon} size={14} /> : null}
        <Text numberOfLines={1} style={[styles.chipText, { color: selected ? colors.onPrimary : colors.ink }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

function DayChip({ colors, day, disabled, onPress, selected }) {
  const animated = useSelectNudge(selected, 0.96);
  const ink = selected ? colors.onPrimary : colors.ink;
  return (
    <Animated.View style={animated}>
      <Pressable
        accessibilityLabel={`${day.label} ${day.day} ${day.month}${disabled ? ' ไม่มีเวลาว่างแล้ว' : ''}`}
        accessibilityRole="button"
        accessibilityState={{ selected: Boolean(selected), disabled }}
        disabled={disabled}
        onPress={onPress}
        style={[styles.dayChip, { backgroundColor: selected ? colors.primary : colors.card, borderColor: selected ? colors.primary : colors.line, opacity: disabled ? 0.4 : 1 }]}
      >
        <Text style={[styles.dayWeekday, { color: selected ? colors.onPrimary : colors.inkMuted }]}>{day.weekday}</Text>
        <Text style={[styles.dayNumber, { color: ink }]}>{day.day}</Text>
        <Text numberOfLines={1} style={[styles.dayRelative, { color: selected ? colors.onPrimary : colors.primary }]}>{day.relative || day.month}</Text>
      </Pressable>
    </Animated.View>
  );
}

function PeopleStepper({ colors, disabled, onChange, reduceMotion, value }) {
  const step = (delta) => onChange(Math.min(PEOPLE_MAX, Math.max(PEOPLE_MIN, value + delta)));
  return (
    <View accessibilityLabel={`จำนวนคน ${value} คน รวมคุณด้วย`} style={[styles.stepper, { backgroundColor: colors.card, borderColor: colors.line }]}>
      <Pressable accessibilityLabel="ลดจำนวนคน" accessibilityRole="button" disabled={disabled || value <= PEOPLE_MIN} onPress={() => step(-1)}
        style={[styles.stepButton, { backgroundColor: colors.surfaceRaised, opacity: value <= PEOPLE_MIN ? 0.4 : 1 }]}>
        <FeatureIcon color={colors.ink} name="minus" size={18} />
      </Pressable>
      <View style={styles.stepValue}>
        <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(motion.duration.fast)} key={value}>
          <Text style={[styles.stepNumber, { color: colors.ink }]}>{value}</Text>
        </Animated.View>
        <Text style={[styles.stepHint, { color: colors.inkMuted }]}>คน รวมคุณด้วย</Text>
      </View>
      <Pressable accessibilityLabel="เพิ่มจำนวนคน" accessibilityRole="button" disabled={disabled || value >= PEOPLE_MAX} onPress={() => step(1)}
        style={[styles.stepButton, { backgroundColor: colors.primarySoft, opacity: value >= PEOPLE_MAX ? 0.4 : 1 }]}>
        <FeatureIcon color={colors.primary} name="plus" size={18} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56, paddingHorizontal: spacing.sm },
  headerButton: { alignItems: 'center', justifyContent: 'center', minHeight: 48, minWidth: 64 },
  headerAction: { fontSize: 17 },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  content: { gap: spacing.xl, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
  guide: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  bubble: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, flex: 1, justifyContent: 'center', minHeight: 60, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  bubbleTail: { borderBottomColor: 'transparent', borderBottomWidth: 7, borderRightWidth: 9, borderTopColor: 'transparent', borderTopWidth: 7, left: -9, position: 'absolute', top: 22 },
  bubbleText: { fontSize: 15, fontWeight: '700', lineHeight: 22 },
  section: { gap: spacing.sm },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs + 2 },
  sectionTitle: { flex: 1, fontSize: 17, fontWeight: '800' },
  sectionTrailing: { fontSize: 13, fontWeight: '700' },
  subLabel: { fontSize: 13, fontWeight: '700', marginTop: spacing.xs },
  bleed: { marginHorizontal: -spacing.lg },
  chipRow: { gap: spacing.sm, paddingHorizontal: spacing.lg },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  periodRow: { flexDirection: 'row', gap: spacing.sm },
  periodChip: { flex: 1 },
  chip: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 6, justifyContent: 'center', maxWidth: 240, minHeight: 48, paddingHorizontal: 16 },
  chipCompact: { minHeight: 44, paddingHorizontal: 14 },
  chipText: { fontSize: 14, fontWeight: '700' },
  dayChip: { alignItems: 'center', borderRadius: radius.lg, borderWidth: 1, gap: 1, minHeight: 82, paddingVertical: spacing.sm, width: 66 },
  dayWeekday: { fontSize: 12, fontWeight: '700' },
  dayNumber: { fontSize: 24, fontWeight: '800', lineHeight: 30 },
  dayRelative: { fontSize: 11, fontWeight: '800' },
  placeEmpty: { alignItems: 'center', borderRadius: radius.xl, borderStyle: 'dashed', borderWidth: 1.5, flexDirection: 'row', gap: spacing.md, minHeight: 76, padding: spacing.md },
  placeEmptyIcon: { alignItems: 'center', borderRadius: radius.pill, height: 46, justifyContent: 'center', width: 46 },
  place: { alignItems: 'center', borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: spacing.md, padding: spacing.sm },
  placeSwap: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: spacing.md, minWidth: 0 },
  placePhoto: { borderRadius: radius.lg, height: 64, overflow: 'hidden', width: 64 },
  placeName: { fontSize: 16, fontWeight: '800', lineHeight: 22 },
  placeMetaRow: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 2 },
  placeMeta: { flexShrink: 1, fontSize: 13, lineHeight: 18 },
  changeButton: { alignItems: 'center', borderRadius: radius.pill, justifyContent: 'center', minHeight: 44, paddingHorizontal: 16 },
  changeText: { fontSize: 14, fontWeight: '800' },
  stepper: { alignItems: 'center', borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', padding: spacing.sm },
  stepButton: { alignItems: 'center', borderRadius: radius.pill, height: 48, justifyContent: 'center', width: 48 },
  stepValue: { alignItems: 'center', flex: 1 },
  stepNumber: { fontSize: 28, fontWeight: '800', lineHeight: 34 },
  stepHint: { fontSize: 12, fontWeight: '600' },
  note: { borderRadius: radius.lg, borderWidth: 1, fontSize: 15, lineHeight: 22, minHeight: 88, paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.md },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  footerSummary: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  footerText: { flex: 1, fontSize: 14, fontWeight: '700' },
  submit: { alignItems: 'center', borderRadius: radius.pill, flexDirection: 'row', gap: spacing.sm, justifyContent: 'center', minHeight: 52 },
  submitText: { fontSize: 16, fontWeight: '800' },
});
