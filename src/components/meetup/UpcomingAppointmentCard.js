import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Pressable } from '../NativePressable';
import Text from '../AppText';
import FeatureIcon from '../FeatureIcon';
import { Mascot } from '../illustrations';
import { PressScale } from '../activities/motion';
import { useAppAppointments, useAppFeed, useAppProfile } from '../../context/AppContext';
import { buildAppointmentRows, nextAppointment, shortDateLabel, timeRangeLabel } from '../../utils/appointmentHistory';
import { radius, spacing, useTheme } from '../../theme';

/** The soonest appointment, shown at the top of Activities; opens the history. */
export default function UpcomingAppointmentCard() {
  const { colors } = useTheme();
  const { appointments = [] } = useAppAppointments();
  const { availableProfiles = [] } = useAppFeed();
  const { profile } = useAppProfile();
  const next = useMemo(() => {
    const peopleById = new Map(availableProfiles.filter((item) => item?.id).map((item) => [item.id, item]));
    return nextAppointment(buildAppointmentRows(appointments, { currentUserId: profile?.id, peopleById }));
  }, [appointments, availableProfiles, profile?.id]);
  if (!next) return null;
  const personName = next.person?.name || next.person?.nickname;
  const details = [shortDateLabel(next.dateKey), timeRangeLabel(next.schedule), personName ? `กับ ${personName}` : ''].filter(Boolean).join(' · ');
  return (
    <PressScale>
      <Pressable
        accessibilityHint="เปิดประวัติการนัดหมาย"
        accessibilityLabel={`นัดถัดไป ${next.meetup?.name || ''} ${details}`}
        accessibilityRole="button"
        onPress={() => router.push('/appointments')}
        style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}
      >
        <Mascot mood="happy" pose="wave" size={54} />
        <View style={styles.copy}>
          <Text style={[styles.eyebrow, { color: next.phase === 'pending' ? colors.amber : colors.primary }]}>
            {next.phase === 'pending' ? 'นัดที่รอตอบรับ' : 'นัดถัดไปของคุณ'}
          </Text>
          <Text numberOfLines={1} style={[styles.title, { color: colors.ink }]}>{next.meetup?.name || 'จุดนัดพบ'}</Text>
          <Text numberOfLines={1} style={[styles.meta, { color: colors.inkMuted }]}>{details}</Text>
        </View>
        <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
          <FeatureIcon color={colors.primary} name="calendar.badge.clock" size={18} />
        </View>
      </Pressable>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: spacing.md, minHeight: 76, padding: spacing.md },
  copy: { flex: 1, minWidth: 0 },
  eyebrow: { fontSize: 12, fontWeight: '800' },
  title: { fontSize: 16, fontWeight: '800', marginTop: 1 },
  meta: { fontSize: 13, marginTop: 1 },
  icon: { alignItems: 'center', borderRadius: radius.pill, height: 40, justifyContent: 'center', width: 40 },
});
