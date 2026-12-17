import { Pressable } from '../src/components/NativePressable';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Reanimated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { router, Stack } from 'expo-router';
import NotificationIcon, { notificationIconName } from '../src/components/NotificationIcon';
import AppText from '../src/components/AppText';
import NotificationDetail from '../src/components/NotificationDetail';
import FilterSegment from '../src/components/FilterSegment';
import { useNotificationInbox } from '../src/context/NotificationInboxContext';
import { useFaceVerificationFlow } from '../src/components/FaceVerificationPrompt';
import { inboxTargetAvailable, timestampMillis } from '../src/services/notificationInboxService';
import { showAlert } from '../src/utils/appAlert';
import { useTheme } from '../src/theme';
import { useAppConversations } from '../src/context/AppContext';
import { notificationPresentation } from '../src/utils/inboxPresentation';
import NativeCard from '../src/components/NativeCard';
import { getImageRequestUri } from '../src/utils/useRemoteImage';
import { project, rubberband } from '../src/utils/motion';
import { SkeletonRows } from '../src/components/SkeletonRows';

const SWIPE_DELETE_WIDTH = 88;

const iconFor = notificationIconName;

function SwipeableNotificationRow({ children, onDelete, backgroundColor }) {
  const translateX = useSharedValue(0);
  const context = useSharedValue(0);

  const settle = (open) => {
    translateX.set(withSpring(open ? -SWIPE_DELETE_WIDTH : 0, { duration: 400, dampingRatio: 0.8, overshootClamping: true }));
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-8, 8])
    .onStart(() => { context.set(translateX.get()); })
    .onUpdate((e) => {
      const next = context.get() + e.translationX;
      if (next > 0) translateX.set(0);
      else if (next < -SWIPE_DELETE_WIDTH) translateX.set(-SWIPE_DELETE_WIDTH + rubberband(next + SWIPE_DELETE_WIDTH, SWIPE_DELETE_WIDTH));
      else translateX.set(next);
    })
    .onEnd((e, success) => {
      const projected = success ? translateX.get() + project(e.velocityX) : translateX.get();
      const shouldOpen = projected < -(SWIPE_DELETE_WIDTH * 0.45);
      translateX.set(withSpring(shouldOpen ? -SWIPE_DELETE_WIDTH : 0, {
        duration: 400,
        dampingRatio: 0.8,
        velocity: success ? e.velocityX : 0,
        overshootClamping: true,
      }));
    });

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.get() }] }));
  const deleteActionStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.get(), [-SWIPE_DELETE_WIDTH, -16, 0], [1, 0.5, 0], Extrapolation.CLAMP),
  }));

  return (
    <View style={swipeStyles.container}>
      <Reanimated.View style={[swipeStyles.action, deleteActionStyle]}>
        <Pressable
          accessibilityLabel="ลบแจ้งเตือนนี้"
          accessibilityRole="button"
          onPress={() => {
            settle(false);
            onDelete();
          }}
          style={({ pressed }) => [swipeStyles.button, pressed && swipeStyles.pressed]}
        >
          <AppText style={swipeStyles.text}>ลบ</AppText>
        </Pressable>
      </Reanimated.View>
      <GestureDetector gesture={pan}>
        <Reanimated.View style={[swipeStyles.content, backgroundColor ? { backgroundColor } : null, rowStyle]}>
          {children}
        </Reanimated.View>
      </GestureDetector>
    </View>
  );
}

const swipeStyles = StyleSheet.create({
  container: { marginBottom: 10, position: 'relative', width: '100%' },
  content: { width: '100%' },
  action: { backgroundColor: '#D92D3F', borderBottomRightRadius: 20, borderTopRightRadius: 20, bottom: 0, justifyContent: 'center', position: 'absolute', right: 0, top: 0, width: SWIPE_DELETE_WIDTH },
  button: { alignItems: 'center', flex: 1, justifyContent: 'center', width: SWIPE_DELETE_WIDTH },
  pressed: { opacity: 0.75 },
  text: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});

function senderAvatarUri(row, conversations) {
  if (row.type !== 'message' || !row.target?.conversationId) return null;
  const conversation = conversations.find(c => c.id === row.target.conversationId);
  const uri = conversation?.avatarUri;
  return typeof uri === 'string' && uri ? getImageRequestUri(uri, conversation?.avatarRevision) : null;
}

export default function NotificationsRoute() {
  const { colors, isDark } = useTheme(), inbox = useNotificationInbox(), face = useFaceVerificationFlow();
  const { conversations = [] } = useAppConversations();
  const [unread, setUnread] = useState(false), [detail, setDetail] = useState(null), [busy, setBusy] = useState(false);
  const [removedIds, setRemovedIds] = useState(() => new Set());
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const removeRow = async id => {
    try {
      await inbox.removeRow(id);
      setRemovedIds(prev => new Set(prev).add(id));
    } catch { report(); }
  };
  const rows = inbox.rows.filter(row => !removedIds.has(row.id) && (!unread || !row.readAt));
  const report = () => showAlert('ยังเปิดรายการไม่ได้', 'ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง', { tone: 'danger' });
  const open = async row => {
    try {
      if (!row.readAt) void inbox.markRead(row.id).catch(report);
      if (row.type === 'face_verification' || row.type === 'admin_announcement' || row.type === 'system') { setDetail(row); return; }
      if (!await inboxTargetAvailable(row, inbox.uid)) { showAlert('รายการนี้ไม่พร้อมใช้งานแล้ว', 'ข้อมูลอาจถูกลบ หรือคุณไม่มีสิทธิ์เปิดรายการนี้', { tone: 'warning' }); return; }
      const target = row.target || {};
      if (target.conversationId) router.push({ pathname: '/chat-room', params: { chatId: target.conversationId } });
      else if (row.type === 'group_message' && target.partyId) router.push({ pathname: '/group-chat', params: { partyId: target.partyId } });
      else if (target.partyId) router.push({ pathname: '/party-finder', params: { partyId: target.partyId } });
      else if (target.appointmentId) router.push('/appointments');
      else if (row.type === 'like') router.push('/likes');
      else setDetail(row);
    } catch (error) {
      if (String(error.code).includes('permission-denied') || String(error.code).includes('not-found')) showAlert('รายการนี้ไม่พร้อมใช้งานแล้ว', 'คุณไม่มีสิทธิ์เปิดรายการนี้ หรือข้อมูลถูกลบแล้ว', { tone: 'warning' });
      else report();
    }
  };
  const allRead = async () => { setBusy(true); try { await inbox.markAll(); } catch { report(); } finally { setBusy(false); } };
  const dayLabel = row => { if (row.type === 'face_verification' && row.status === 'required') return 'สิ่งที่ต้องทำ'; const millis = timestampMillis(row.createdAt); return millis ? new Date(millis).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' }) : 'กำลังบันทึก'; };
  const detailLive = detail ? inbox.rows.find(row => row.id === detail.id) || detail : null;
  const [detailMounted, setDetailMounted] = useState(false);
  if (detailLive && !detailMounted) setDetailMounted(true);

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'แจ้งเตือน',
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="อ่านแจ้งเตือนทั้งหมด" disabled={busy || !inbox.count} onPress={allRead} style={styles.headerAction}>
              <AppText style={{ color: colors.accentText, fontSize: 13, fontWeight: '700' }}>
                {busy ? 'กำลังบันทึก…' : 'อ่านทั้งหมด'}
              </AppText>
            </Pressable>
          ),
        }}
      />
      <View style={styles.tabsContainer}>
        <FilterSegment
          activeTab={unread ? 'unread' : 'all'}
          onChangeTab={(tabId) => setUnread(tabId === 'unread')}
          tabs={[
            { id: 'all', label: 'ทั้งหมด' },
            { id: 'unread', label: 'ยังไม่อ่าน', badgeCount: inbox.count },
          ]}
        />
      </View>
      {inbox.offline && <AppText style={styles.note}>กำลังแสดงข้อมูลที่บันทึกไว้ เชื่อมต่ออินเทอร์เน็ตเพื่ออัปเดต</AppText>}
      {inbox.error && <Pressable onPress={inbox.retry} style={styles.headerAction}><AppText style={styles.note}>อัปเดตไม่สำเร็จ · แตะเพื่อลองอีกครั้ง</AppText></Pressable>}
      <FlatList
        data={rows}
        keyExtractor={row => row.id}
        contentContainerStyle={styles.list}
        onEndReached={() => { if (inbox.hasMore && !inbox.loadingMore) inbox.loadMore().catch(report); }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          <View style={styles.empty}>
            {inbox.loading ? (
              <SkeletonRows count={5} label="กำลังโหลดแจ้งเตือน" />
            ) : (
              <>
                <NotificationIcon name="bell" size={32} color={colors.inkMuted} />
                <AppText style={styles.emptyTitle}>{unread ? (inbox.hasMore ? 'ยังไม่มีรายการที่ยังไม่อ่านในประวัติที่โหลดไว้' : 'อ่านครบแล้ว') : 'ยังไม่มีแจ้งเตือน'}</AppText>
                <AppText style={styles.note}>{unread && inbox.hasMore ? 'โหลดเพิ่มเติมเพื่อตรวจรายการก่อนหน้า' : 'แจ้งเตือนใหม่และประวัติย้อนหลังจะอยู่ที่นี่'}</AppText>
              </>
            )}
          </View>
        }
        ListFooterComponent={
          <View style={styles.footer}>
            {inbox.loadingMore ? <ActivityIndicator color={colors.primary} /> : inbox.hasMore ? <Pressable onPress={() => inbox.loadMore().catch(report)} style={styles.headerAction}><AppText style={{ color: colors.primary }}>โหลดเพิ่มเติม</AppText></Pressable> : <AppText style={styles.note}>เก็บประวัติย้อนหลัง 90 วัน</AppText>}
          </View>
        }
        renderItem={({ item, index }) => (
          <View>
            {index === 0 || dayLabel(item) !== dayLabel(rows[index - 1]) ? (
              <AppText style={styles.day}>{dayLabel(item)}</AppText>
            ) : null}
            <SwipeableNotificationRow
              backgroundColor={colors.card}
              onDelete={() => removeRow(item.id)}
            >
            <NativeCard
              style={[
                styles.rowGlass,
                !item.readAt && {
                  borderColor: isDark ? 'rgba(40, 105, 199, 0.45)' : 'rgba(40, 105, 199, 0.35)',
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                onPress={() => open(item)}
                style={styles.rowPressable}
              >
                <View
                  style={[
                    styles.icon,
                    senderAvatarUri(item, conversations) && styles.iconAvatar,
                    {
                      backgroundColor: !item.readAt
                        ? 'transparent'
                        : 'transparent',
                    },
                  ]}
                >
                  {senderAvatarUri(item, conversations) ? (
                    <Image
                      accessibilityIgnoresInvertColors
                      source={{ uri: senderAvatarUri(item, conversations) }}
                      style={styles.avatar}
                      contentFit="cover"
                      transition={0}
                    />
                  ) : (
                    <NotificationIcon
                      name={iconFor(item.type)}
                      size={20}
                      color={!item.readAt ? colors.primary : colors.ink}
                    />
                  )}
                </View>
                <View style={styles.copy}>
                  <View style={styles.rowHeading}>
                    <AppText numberOfLines={1} style={[styles.title, !item.readAt && { fontWeight: '700' }]}>
                      {notificationPresentation(item, conversations).title}
                    </AppText>
                    <AppText style={styles.time}>
                      {timestampMillis(item.createdAt) ? new Date(timestampMillis(item.createdAt)).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : ''}
                    </AppText>
                  </View>
                  <AppText style={styles.body} numberOfLines={2}>
                    {notificationPresentation(item, conversations).body}
                  </AppText>
                  {item.status === 'completed' ? <AppText style={styles.time}>สำเร็จแล้ว</AppText> : null}
                </View>
                {!item.readAt && (
                  <View style={[styles.dot, { backgroundColor: colors.primary }]} />
                )}
              </Pressable>
            </NativeCard>
            </SwipeableNotificationRow>
          </View>
        )}
      />
      {detailMounted ? (
        <NotificationDetail
          notification={detailLive}
          onClose={() => setDetail(null)}
          actionLabel={
            detailLive?.type === 'face_verification' && face.required && detailLive?.status !== 'completed'
              ? 'เริ่มยืนยันใบหน้า'
              : detailLive?.type === 'admin_announcement' && ['/home', '/discover', '/meetup', '/me', '/chat'].includes(detailLive?.target?.route)
              ? 'เปิดหน้าที่เกี่ยวข้อง'
              : null
          }
          onAction={() => {
            setDetail(null);
            if (detailLive?.type === 'face_verification') face.start();
            else router.push(detailLive.target.route);
          }}
        />
      ) : null}
      {face.modal}
    </View>
  );
}

function createStyles(c, isDark) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.canvas },
    tabsContainer: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
    list: { paddingHorizontal: 16, paddingBottom: 32, flexGrow: 1 },
    rowGlass: {
      backgroundColor: c.card,
      borderColor: c.line,
      borderWidth: 1,
      borderRadius: 20,
      borderCurve: 'continuous',
      overflow: 'hidden',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.06,
      shadowRadius: 10,
      elevation: 2,
    },
    rowPressable: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      padding: 14,
    },
    icon: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      borderWidth: 0,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.06)',
    },
    iconAvatar: { borderRadius: 21, borderWidth: 0, overflow: 'hidden' },
    avatar: { width: 42, height: 42, borderRadius: 21 },
    copy: { flex: 1, minWidth: 0, gap: 6 },
    rowHeading: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    title: { flex: 1, minWidth: 0, fontSize: 15, fontWeight: '600', color: c.ink },
    body: { fontSize: 14, lineHeight: 22, color: c.inkMuted },
    time: { fontSize: 12, color: c.inkMuted, flexShrink: 0 },
    dot: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
    day: { fontSize: 13, fontWeight: '700', color: c.inkMuted, marginTop: 14, marginBottom: 8, marginLeft: 4 },
    note: { color: c.inkMuted, fontSize: 12, textAlign: 'center', padding: 12 },
    empty: { alignItems: 'center', paddingVertical: 72, gap: 16 },
    emptyTitle: { fontSize: 16, fontWeight: '600', color: c.ink },
    footer: { padding: 20, alignItems: 'center' },
    headerAction: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center', alignItems: 'center' },
  });
}
