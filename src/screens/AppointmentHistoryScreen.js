import { Pressable } from '../components/NativePressable';
import Text from '../components/AppText';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { router, usePathname } from 'expo-router';
import { openChatRoom } from '../utils/openChatRoom';
import { useAppActions, useAppAppointments, useAppConversations, useAppFeed, useAppProfile } from '../context/AppContext';
import { useConfirm } from '../context/ConfirmContext';
import { useToast } from '../context/ToastContext';
import { IosLikeAvatar } from '../components/iosLike';
import FeatureIcon from '../components/FeatureIcon';
import PlacePhoto from '../components/PlacePhoto';
import { Mascot } from '../components/illustrations';
import { PressScale, StaggerIn } from '../components/activities/motion';
import { formatReadableDate } from '../utils/formatters';
import { canCancelMeetup, isMeetupExpired } from '../utils/meetupTime';
import {
  THAI_MONTHS,
  THAI_MONTHS_SHORT,
  WEEKDAYS,
  buildAppointmentRows,
  dateFromKey,
  dateKeyFromDate,
  monthCells,
  monthTitle,
  nextAppointment,
  shortDateLabel,
  timeRangeLabel,
  todayKey,
} from '../utils/appointmentHistory';
import { motion, radius, spacing, type, useTheme } from '../theme';
import { showAlert } from '../utils/appAlert';

const FILTERS = [
  { id: 'all', label: 'ทั้งหมด', icon: 'tray.full.fill' },
  { id: 'upcoming', label: 'กำลังจะถึง', icon: 'calendar.badge.clock' },
  { id: 'pending', label: 'รอตอบรับ', icon: 'hourglass' },
  { id: 'past', label: 'ผ่านมาแล้ว', icon: 'clock.arrow.circlepath' },
  { id: 'cancelled', label: 'ยกเลิก', icon: 'xmark.circle' },
];

function phaseStyle(phase, colors) {
  if (phase === 'cancelled') return { label: 'ยกเลิกแล้ว', color: colors.danger, soft: colors.dangerSoft, icon: 'xmark.circle.fill' };
  if (phase === 'pending') return { label: 'รอตอบรับ', color: colors.amber, soft: colors.amberSoft, icon: 'hourglass' };
  if (phase === 'past') return { label: 'ผ่านมาแล้ว', color: colors.inkMuted, soft: colors.surfaceRaised, icon: 'checkmark.seal.fill' };
  return { label: 'ยืนยันแล้ว', color: colors.green, soft: colors.greenSoft, icon: 'checkmark.circle.fill' };
}

export default function AppointmentHistoryScreen() {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const pathname = usePathname();
  const { allConversations = [] } = useAppConversations();
  const { availableProfiles = [], campusSpots = [] } = useAppFeed();
  const { appointments = [] } = useAppAppointments();
  const { profile } = useAppProfile();
  const { cancelAppointment, toggleMeetupAcceptanceInChat } = useAppActions();
  const currentUserId = profile?.id;
  const currentDateKey = todayKey();
  const [filter, setFilter] = useState('all');
  const [selectedDateKey, setSelectedDateKey] = useState(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [monthDate, setMonthDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const peopleById = useMemo(() => {
    const map = new Map();
    if (profile?.id) map.set(profile.id, profile);
    availableProfiles.forEach((item) => { if (item?.id) map.set(item.id, item); });
    allConversations.forEach((conversation) => {
      Object.entries(conversation.participantProfiles || {}).forEach(([userId, participant]) => {
        if (userId && participant) map.set(userId, { ...(map.get(userId) || {}), ...participant, id: userId });
      });
    });
    return map;
  }, [allConversations, availableProfiles, profile]);
  const spotsById = useMemo(() => new Map(campusSpots.map((spot) => [spot.id, spot])), [campusSpots]);

  const history = useMemo(
    () => buildAppointmentRows(appointments, { currentUserId, peopleById, nowKey: currentDateKey }),
    [appointments, currentDateKey, currentUserId, peopleById],
  );
  const counts = useMemo(() => {
    const result = { all: history.length, upcoming: 0, pending: 0, past: 0, cancelled: 0 };
    history.forEach((row) => { result[row.phase] += 1; });
    return result;
  }, [history]);
  const dayStatusByDate = useMemo(() => {
    const statuses = new Map();
    history.forEach((row) => {
      const status = statuses.get(row.dateKey) || { count: 0, phases: new Set() };
      status.count += 1;
      status.phases.add(row.phase);
      statuses.set(row.dateKey, status);
    });
    return statuses;
  }, [history]);
  const next = useMemo(() => nextAppointment(history), [history]);

  const visible = useMemo(() => history.filter((row) => (filter === 'all' || row.phase === filter)
    && (!selectedDateKey || row.dateKey === selectedDateKey)), [filter, history, selectedDateKey]);
  const listData = useMemo(() => {
    const rows = [];
    let lastKey = null;
    visible.forEach((appointment) => {
      if (appointment.dateKey !== lastKey) {
        rows.push({ type: 'day', key: `day:${appointment.dateKey}`, dateKey: appointment.dateKey });
        lastKey = appointment.dateKey;
      }
      rows.push({ type: 'appointment', key: appointment.id, appointment });
    });
    if (!rows.length) rows.push({ type: 'empty', key: 'empty' });
    return rows;
  }, [visible]);

  const handleOpenChat = useCallback((appointment) => {
    if (appointment?.conversationId) openChatRoom(appointment.conversationId, { pathname });
  }, [pathname]);

  const handleAccept = useCallback(async (appointment) => {
    if (!appointment?.conversationId || !appointment?.hostId) return;
    if (appointment.isExpired || isMeetupExpired(appointment.meetup || appointment)) {
      showAlert('ไม่สามารถตอบรับได้', 'นัดหมายนี้เลยกำหนดเวลาแล้ว ไม่สามารถตอบรับได้', { tone: 'warning' });
      return;
    }
    try {
      await toggleMeetupAcceptanceInChat?.(appointment.conversationId, appointment.hostId, appointment.meetup?.name || 'จุดนัดพบ', appointment.meetup);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast('ตอบรับการนัดหมายแล้ว', 'info');
    } catch (error) {
      showToast(error?.message || 'ตอบรับการนัดหมายไม่สำเร็จ ลองใหม่อีกครั้ง', 'info');
    }
  }, [showToast, toggleMeetupAcceptanceInChat]);

  const handleCancel = useCallback(async (appointment) => {
    const cancelCheck = canCancelMeetup(appointment.meetup || appointment);
    if (!cancelCheck.allowed) {
      showAlert('ไม่สามารถยกเลิกได้', cancelCheck.reason || 'ไม่อนุญาตให้ยกเลิกก่อนวันนัดจริง 1 วัน (ต้องยกเลิกล่วงหน้าอย่างน้อย 24 ชั่วโมง)', { tone: 'warning' });
      return;
    }
    const personName = appointment.person?.name || appointment.person?.nickname || 'เพื่อน';
    const ok = await confirm({
      title: 'ยกเลิกการนัดหมาย?',
      body: `นัดหมายกับ ${personName} ในวันที่ ${formatReadableDate(appointment.dateKey)} จะถูกยกเลิก`,
      cancelLabel: 'กลับไป',
      confirmLabel: 'ยกเลิกนัดหมาย',
      icon: 'calendar.badge.clock',
    });
    if (!ok) return;
    try {
      const result = await cancelAppointment(appointment);
      showToast(result === false ? 'นัดหมายนี้ถูกเปลี่ยนแปลงแล้ว' : 'ยกเลิกการนัดหมายแล้ว', 'info');
    } catch (error) {
      showToast(error?.message || 'ยกเลิกการนัดหมายไม่สำเร็จ ลองใหม่อีกครั้ง', 'info');
    }
  }, [cancelAppointment, confirm, showToast]);

  const selectFilter = (id) => {
    Haptics.selectionAsync().catch(() => {});
    setFilter(id);
  };
  const selectDate = (date) => {
    const key = dateKeyFromDate(date);
    Haptics.selectionAsync().catch(() => {});
    setSelectedDateKey((current) => (current === key ? null : key));
  };

  const renderItem = useCallback(({ item, index }) => {
    if (item.type === 'empty') {
      return <EmptyState colors={colors} filter={filter} hasHistory={history.length > 0} onClearDate={selectedDateKey ? () => setSelectedDateKey(null) : null} />;
    }
    if (item.type === 'day') {
      return (
        <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(motion.duration.base)} layout={reduceMotion ? undefined : LinearTransition} style={styles.dayHeader}>
          <Text style={[styles.dayHeaderText, { color: colors.ink }]}>{shortDateLabel(item.dateKey, currentDateKey)}</Text>
          <Text style={[styles.dayHeaderSub, { color: colors.inkMuted }]}>{formatReadableDate(item.dateKey)}</Text>
        </Animated.View>
      );
    }
    const { appointment } = item;
    return (
      <StaggerIn index={index}>
        <AppointmentCard
          appointment={appointment}
          colors={colors}
          onAccept={handleAccept}
          onCancel={handleCancel}
          onOpenChat={handleOpenChat}
          spot={spotsById.get(appointment.meetup?.id) || spotsById.get(appointment.meetup?.spotId)}
        />
      </StaggerIn>
    );
  }, [colors, currentDateKey, filter, handleAccept, handleCancel, handleOpenChat, history.length, reduceMotion, selectedDateKey, spotsById]);

  const listHeader = (
    <View style={styles.listHeader}>
      <NextCard colors={colors} next={next} spot={next ? (spotsById.get(next.meetup?.id) || spotsById.get(next.meetup?.spotId)) : null} />

      <ScrollView contentContainerStyle={styles.filterRow} horizontal showsHorizontalScrollIndicator={false} style={styles.bleed}>
        {FILTERS.map((item) => {
          const active = filter === item.id;
          return (
            <Pressable
              accessibilityLabel={`${item.label} ${counts[item.id]} รายการ`}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              key={item.id}
              onPress={() => selectFilter(item.id)}
              style={[styles.filter, { backgroundColor: active ? colors.primary : colors.card, borderColor: active ? colors.primary : colors.line }]}
            >
              <FeatureIcon color={active ? colors.onPrimary : colors.inkMuted} name={item.icon} size={14} />
              <Text style={[styles.filterText, { color: active ? colors.onPrimary : colors.ink }]}>{item.label}</Text>
              <View style={[styles.filterCount, { backgroundColor: active ? 'rgba(255,255,255,0.24)' : colors.surfaceRaised }]}>
                <Text style={[styles.filterCountText, { color: active ? colors.onPrimary : colors.inkMuted }]}>{counts[item.id]}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={[styles.calendarCard, { backgroundColor: colors.card, borderColor: colors.line }]}>
        <Pressable
          accessibilityLabel={calendarOpen ? 'ซ่อนปฏิทิน' : 'แสดงปฏิทิน'}
          accessibilityRole="button"
          accessibilityState={{ expanded: calendarOpen }}
          onPress={() => setCalendarOpen((open) => !open)}
          style={styles.calendarToggle}
        >
          <View style={[styles.calendarIcon, { backgroundColor: colors.primarySoft }]}>
            <FeatureIcon color={colors.primary} name="calendar" size={16} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.calendarTitle, { color: colors.ink }]}>ปฏิทินนัดหมาย</Text>
            <Text style={[styles.calendarHint, { color: colors.inkMuted }]}>
              {selectedDateKey ? `กำลังดู ${formatReadableDate(selectedDateKey)}` : 'แตะวันที่มีจุดสีเพื่อดูเฉพาะวันนั้น'}
            </Text>
          </View>
          {selectedDateKey ? (
            <Pressable accessibilityLabel="ดูทุกวัน" accessibilityRole="button" hitSlop={8} onPress={() => setSelectedDateKey(null)} style={[styles.clearDate, { backgroundColor: colors.surfaceRaised }]}>
              <Text style={[styles.clearDateText, { color: colors.ink }]}>ทุกวัน</Text>
            </Pressable>
          ) : null}
          <FeatureIcon color={colors.inkMuted} name={calendarOpen ? 'chevron.up' : 'chevron.down'} size={16} />
        </Pressable>
        {calendarOpen ? (
          <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(motion.duration.base)}>
            <View style={styles.monthToolbar}>
              <Pressable accessibilityLabel="เดือนก่อนหน้า" accessibilityRole="button" onPress={() => setMonthDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
                style={[styles.monthButton, { backgroundColor: colors.surfaceRaised }]}>
                <FeatureIcon color={colors.ink} name="chevron.left" size={16} />
              </Pressable>
              <Text style={[styles.monthTitle, { color: colors.ink }]}>{monthTitle(monthDate)}</Text>
              <Pressable accessibilityLabel="เดือนถัดไป" accessibilityRole="button" onPress={() => setMonthDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
                style={[styles.monthButton, { backgroundColor: colors.surfaceRaised }]}>
                <FeatureIcon color={colors.ink} name="chevron.right" size={16} />
              </Pressable>
            </View>
            <View style={styles.weekRow}>
              {WEEKDAYS.map((day) => <Text key={day} style={[styles.weekday, { color: colors.inkMuted }]}>{day}</Text>)}
            </View>
            <View style={styles.calendarGrid}>
              {monthCells(monthDate).map((date, index) => {
                if (!date) return <View key={`empty-${index}`} style={styles.dayCell} />;
                const key = dateKeyFromDate(date);
                return (
                  <CalendarDay
                    colors={colors}
                    date={date}
                    isSelected={key === selectedDateKey}
                    isToday={key === currentDateKey}
                    key={key}
                    onPress={() => selectDate(date)}
                    status={dayStatusByDate.get(key)}
                  />
                );
              })}
            </View>
            <View style={styles.legend}>
              {[['upcoming', 'ยืนยันแล้ว'], ['pending', 'รอตอบรับ'], ['cancelled', 'ยกเลิก']].map(([phase, label]) => (
                <View key={phase} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: phaseStyle(phase, colors).color }]} />
                  <Text style={[styles.legendText, { color: colors.inkMuted }]}>{label}</Text>
                </View>
              ))}
            </View>
          </Animated.View>
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <FlatList
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        data={listData}
        initialNumToRender={8}
        keyExtractor={(item) => item.key}
        ListHeaderComponent={listHeader}
        removeClippedSubviews={Platform.OS === 'android'}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        windowSize={7}
      />
    </View>
  );
}

function NextCard({ colors, next, spot }) {
  if (!next) {
    return (
      <View style={[styles.hero, { backgroundColor: colors.primarySoft }]}>
        <Mascot mood="calm" pose="think" size={78} />
        <View style={styles.flex}>
          <Text style={[styles.heroEyebrow, { color: colors.primary }]}>นัดถัดไป</Text>
          <Text style={[styles.heroTitle, { color: colors.ink }]}>ยังไม่มีนัดที่กำลังจะถึง</Text>
          <Text style={[styles.heroMeta, { color: colors.inkMuted }]}>หาเพื่อนไปทำกิจกรรมด้วยกันที่แท็บกิจกรรมได้เลย</Text>
          <PressScale style={styles.heroButtonWrap}>
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/meetup')} style={[styles.heroButton, { backgroundColor: colors.primary }]}>
              <FeatureIcon color={colors.onPrimary} name="plus" size={14} />
              <Text style={[styles.heroButtonText, { color: colors.onPrimary }]}>สร้างนัดหมาย</Text>
            </Pressable>
          </PressScale>
        </View>
      </View>
    );
  }
  const person = next.person || {};
  const personName = person.name || person.nickname || 'เพื่อนใน CampusMate';
  const status = phaseStyle(next.phase, colors);
  return (
    <View style={[styles.hero, { backgroundColor: colors.primarySoft }]}>
      <Mascot mood="happy" pose="wave" size={78} />
      <View style={styles.flex}>
        <Text style={[styles.heroEyebrow, { color: colors.primary }]}>นัดถัดไป · {shortDateLabel(next.dateKey)}</Text>
        <Text numberOfLines={2} style={[styles.heroTitle, { color: colors.ink }]}>{next.meetup?.name || 'จุดนัดพบ'}</Text>
        <Text numberOfLines={1} style={[styles.heroMeta, { color: colors.inkMuted }]}>
          {[timeRangeLabel(next.schedule), `กับ ${personName}`].filter(Boolean).join(' · ')}
        </Text>
        <View style={[styles.statusPill, { backgroundColor: status.soft, alignSelf: 'flex-start', marginTop: spacing.sm }]}>
          <FeatureIcon color={status.color} name={status.icon} size={12} />
          <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
        </View>
      </View>
      {spot ? <View style={styles.heroPhoto}><PlacePhoto showCredit={false} spot={spot} style={StyleSheet.absoluteFill} /></View> : null}
    </View>
  );
}

function CalendarDay({ colors, date, isSelected, isToday, onPress, status }) {
  const phases = status?.phases || new Set();
  const dots = ['upcoming', 'pending', 'past', 'cancelled'].filter((phase) => phases.has(phase)).slice(0, 3);
  return (
    <Pressable
      accessibilityLabel={`${date.getDate()} ${THAI_MONTHS[date.getMonth()]}${status?.count ? ` มีนัดหมาย ${status.count} รายการ` : ''}`}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      onPress={onPress}
      style={styles.dayCell}
    >
      <View style={[
        styles.dayCircle,
        isToday && !isSelected && { borderColor: colors.primary, borderWidth: 1.5 },
        isSelected && { backgroundColor: colors.primary },
      ]}>
        <Text style={[styles.dayNumber, { color: isSelected ? colors.onPrimary : colors.ink, fontWeight: status ? '800' : '500' }]}>{date.getDate()}</Text>
      </View>
      <View style={styles.dayDots}>
        {dots.map((phase) => <View key={phase} style={[styles.dayDot, { backgroundColor: phaseStyle(phase, colors).color }]} />)}
      </View>
    </Pressable>
  );
}

const AppointmentCard = React.memo(function AppointmentCard({ appointment, colors, onAccept, onCancel, onOpenChat, spot }) {
  const person = appointment.person || {};
  const personName = person.name || person.nickname || 'เพื่อนใน CampusMate';
  const status = phaseStyle(appointment.phase, colors);
  const date = dateFromKey(appointment.dateKey);
  const muted = appointment.phase === 'cancelled' || appointment.phase === 'past';
  const time = timeRangeLabel(appointment.schedule);
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line, opacity: appointment.phase === 'cancelled' ? 0.8 : 1 }]}>
      <View style={styles.cardTop}>
        <View style={[styles.dateBlock, { backgroundColor: status.soft }]}>
          <Text style={[styles.dateWeekday, { color: status.color }]}>{date ? WEEKDAYS[date.getDay()] : ''}</Text>
          <Text style={[styles.dateDay, { color: muted ? colors.inkMuted : colors.ink }]}>{date?.getDate()}</Text>
          <Text style={[styles.dateMonth, { color: status.color }]}>{date ? THAI_MONTHS_SHORT[date.getMonth()] : ''}</Text>
        </View>
        <View style={styles.flex}>
          <Text numberOfLines={2} style={[styles.placeName, { color: colors.ink, textDecorationLine: appointment.phase === 'cancelled' ? 'line-through' : 'none' }]}>
            {appointment.meetup?.name || 'ยังไม่ได้ระบุจุดนัดพบ'}
          </Text>
          {time ? (
            <View style={styles.metaRow}>
              <FeatureIcon color={colors.inkMuted} name="clock.fill" size={12} />
              <Text style={[styles.metaText, { color: colors.inkMuted }]}>{time}</Text>
            </View>
          ) : null}
          {appointment.meetup?.categoryLabel ? (
            <View style={styles.metaRow}>
              <FeatureIcon color={colors.inkMuted} name="sparkles" size={12} />
              <Text numberOfLines={1} style={[styles.metaText, { color: colors.inkMuted }]}>{appointment.meetup.categoryLabel}</Text>
            </View>
          ) : null}
        </View>
        {spot ? <View style={styles.cardPhoto}><PlacePhoto showCredit={false} spot={spot} style={StyleSheet.absoluteFill} /></View> : null}
      </View>

      <View style={[styles.personRow, { borderTopColor: colors.line }]}>
        <IosLikeAvatar
          cacheScope={person.id || appointment.otherUserId}
          cacheVersion={person.avatarRevision}
          color={person.avatarColor || colors.primarySoft}
          emoji={person.avatar}
          size={36}
          uri={person.avatarUri || person.photoURL}
        />
        <View style={styles.flex}>
          <Text numberOfLines={1} style={[styles.personName, { color: colors.ink }]}>{personName}</Text>
          <Text numberOfLines={1} style={[styles.role, { color: colors.inkMuted }]}>{appointment.isHost ? 'คุณเป็นคนชวน' : 'ชวนคุณไป'}</Text>
        </View>
        <View style={[styles.statusPill, { backgroundColor: status.soft }]}>
          <FeatureIcon color={status.color} name={status.icon} size={12} />
          <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
        </View>
      </View>

      {appointment.schedule?.message ? (
        <View style={[styles.note, { backgroundColor: colors.surfaceRaised }]}>
          <FeatureIcon color={colors.inkSoft} name="text.bubble.fill" size={14} />
          <Text style={[styles.noteText, { color: colors.inkMuted }]}>{appointment.schedule.message}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        {appointment.phase === 'pending' && !appointment.isHost ? (
          <ActionButton
            colors={colors}
            disabled={appointment.isExpired}
            filled
            icon={appointment.isExpired ? 'clock.badge.xmark' : 'checkmark.circle.fill'}
            label={appointment.isExpired ? 'เลยกำหนดแล้ว' : 'ตอบรับ'}
            onPress={() => onAccept?.(appointment)}
          />
        ) : null}
        {appointment.conversationId ? (
          <ActionButton colors={colors} icon="bubble.left.and.bubble.right.fill" label="แชต" onPress={() => onOpenChat?.(appointment)} />
        ) : null}
        {appointment.canCancel ? (
          <ActionButton colors={colors} danger icon="xmark.circle" label="ยกเลิก" onPress={() => onCancel?.(appointment)} />
        ) : null}
      </View>
      {appointment.status === 'active' && appointment.phase === 'upcoming' && !appointment.canCancel ? (
        <View style={styles.lockRow}>
          <FeatureIcon color={colors.inkMuted} name="lock.fill" size={11} />
          <Text style={[styles.lockText, { color: colors.inkMuted }]}>ยกเลิกไม่ได้เมื่อเหลือไม่ถึง 24 ชั่วโมงก่อนนัด</Text>
        </View>
      ) : null}
    </View>
  );
});

function ActionButton({ colors, danger = false, disabled = false, filled = false, icon, label, onPress }) {
  const tint = danger ? colors.danger : filled ? colors.onPrimary : colors.primary;
  return (
    <PressScale style={styles.flex}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={[styles.action, {
          backgroundColor: filled ? (disabled ? colors.inkMuted : colors.primary) : danger ? colors.dangerSoft : colors.primarySoft,
          opacity: disabled ? 0.6 : 1,
        }]}
      >
        <FeatureIcon color={tint} name={icon} size={15} />
        <Text style={[styles.actionText, { color: tint }]}>{label}</Text>
      </Pressable>
    </PressScale>
  );
}

function EmptyState({ colors, filter, hasHistory, onClearDate }) {
  const label = FILTERS.find((item) => item.id === filter)?.label || '';
  return (
    <View style={[styles.empty, { backgroundColor: colors.card, borderColor: colors.line }]}>
      <Mascot mood={hasHistory ? 'calm' : 'happy'} pose={hasHistory ? 'look-left' : 'wave'} size={96} />
      <Text style={[styles.emptyTitle, { color: colors.ink }]}>{hasHistory ? `ไม่มีนัดใน "${label}"` : 'ยังไม่มีประวัติการนัดหมาย'}</Text>
      <Text style={[styles.emptyText, { color: colors.inkMuted }]}>
        {hasHistory ? 'ลองเลือกตัวกรองอื่นหรือดูทุกวันในปฏิทิน' : 'เมื่อคุณหรือเพื่อนตอบรับนัดหมาย รายการจะแสดงที่นี่'}
      </Text>
      {onClearDate ? (
        <Pressable accessibilityRole="button" onPress={onClearDate} style={[styles.emptyButton, { backgroundColor: colors.primarySoft }]}>
          <Text style={[styles.actionText, { color: colors.primary }]}>ดูทุกวัน</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  content: { gap: spacing.md, paddingBottom: spacing.xxxl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  listHeader: { gap: spacing.md, marginBottom: spacing.xs },
  bleed: { marginHorizontal: -spacing.lg },
  hero: { alignItems: 'center', borderRadius: radius.xxl, flexDirection: 'row', gap: spacing.md, overflow: 'hidden', padding: spacing.lg },
  heroEyebrow: { fontSize: 12, fontWeight: '800' },
  heroTitle: { fontSize: 18, fontWeight: '800', lineHeight: 25, marginTop: 2 },
  heroMeta: { fontSize: 13, lineHeight: 19, marginTop: 2 },
  heroPhoto: { borderRadius: radius.lg, height: 64, overflow: 'hidden', width: 64 },
  heroButtonWrap: { alignSelf: 'flex-start', marginTop: spacing.sm },
  heroButton: { alignItems: 'center', borderRadius: radius.pill, flexDirection: 'row', gap: 6, minHeight: 44, paddingHorizontal: 16 },
  heroButtonText: { fontSize: 14, fontWeight: '800' },
  filterRow: { gap: spacing.sm, paddingHorizontal: spacing.lg },
  filter: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 6, minHeight: 44, paddingLeft: 14, paddingRight: 8 },
  filterText: { fontSize: 13, fontWeight: '700' },
  filterCount: { alignItems: 'center', borderRadius: radius.pill, minWidth: 24, paddingHorizontal: 7, paddingVertical: 2 },
  filterCountText: { fontSize: 12, fontWeight: '800' },
  calendarCard: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md },
  calendarToggle: { alignItems: 'center', flexDirection: 'row', gap: spacing.md, minHeight: 44 },
  calendarIcon: { alignItems: 'center', borderRadius: radius.pill, height: 34, justifyContent: 'center', width: 34 },
  calendarTitle: { fontSize: 15, fontWeight: '800' },
  calendarHint: { fontSize: 12, marginTop: 1 },
  clearDate: { borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  clearDateText: { fontSize: 12, fontWeight: '800' },
  monthToolbar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm, marginTop: spacing.md },
  monthButton: { alignItems: 'center', borderRadius: radius.pill, height: 40, justifyContent: 'center', width: 40 },
  monthTitle: { fontSize: type.headline, fontWeight: '800' },
  weekRow: { flexDirection: 'row', marginBottom: spacing.xs },
  weekday: { flex: 1, fontSize: type.caption2, fontWeight: '700', textAlign: 'center' },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { alignItems: 'center', height: 50, justifyContent: 'center', width: '14.2857%' },
  dayCircle: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  dayNumber: { fontSize: 14 },
  dayDots: { flexDirection: 'row', gap: 2, height: 6, marginTop: 2 },
  dayDot: { borderRadius: 2.5, height: 5, width: 5 },
  legend: { flexDirection: 'row', gap: spacing.lg, justifyContent: 'center', marginTop: spacing.xs },
  legendItem: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  legendDot: { borderRadius: 4, height: 8, width: 8 },
  legendText: { fontSize: 12, fontWeight: '600' },
  dayHeader: { alignItems: 'baseline', flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  dayHeaderText: { fontSize: 17, fontWeight: '800' },
  dayHeaderSub: { fontSize: 12 },
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, gap: spacing.md, padding: spacing.md },
  cardTop: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
  dateBlock: { alignItems: 'center', borderRadius: radius.lg, minWidth: 58, paddingVertical: spacing.sm },
  dateWeekday: { fontSize: 11, fontWeight: '800' },
  dateDay: { fontSize: 24, fontWeight: '800', lineHeight: 30 },
  dateMonth: { fontSize: 11, fontWeight: '800' },
  placeName: { fontSize: 16, fontWeight: '800', lineHeight: 22 },
  metaRow: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 3 },
  metaText: { flexShrink: 1, fontSize: 13 },
  cardPhoto: { borderRadius: radius.md, height: 56, overflow: 'hidden', width: 56 },
  personRow: { alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.md },
  personName: { fontSize: 14, fontWeight: '800' },
  role: { fontSize: 12 },
  statusPill: { alignItems: 'center', borderRadius: radius.pill, flexDirection: 'row', gap: 4, paddingHorizontal: 10, paddingVertical: 5 },
  statusText: { fontSize: 12, fontWeight: '800' },
  note: { alignItems: 'flex-start', borderRadius: radius.md, flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  noteText: { flex: 1, fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { alignItems: 'center', borderRadius: radius.pill, flexDirection: 'row', gap: 6, justifyContent: 'center', minHeight: 44, paddingHorizontal: spacing.md },
  actionText: { fontSize: 13, fontWeight: '800' },
  lockRow: { alignItems: 'center', flexDirection: 'row', gap: 5, justifyContent: 'center', marginTop: -4 },
  lockText: { fontSize: 11, fontWeight: '600' },
  empty: { alignItems: 'center', borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, gap: spacing.sm, padding: spacing.xl },
  emptyTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  emptyText: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  emptyButton: { borderRadius: radius.pill, marginTop: spacing.xs, minHeight: 44, justifyContent: 'center', paddingHorizontal: 20 },
});
