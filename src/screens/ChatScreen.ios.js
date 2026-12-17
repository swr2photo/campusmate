import React, { useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Reanimated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Link, router, Stack, useLocalSearchParams, usePathname } from 'expo-router';
import { Pressable } from '../components/NativePressable';
import Text from '../components/AppText';
import ConversationInboxStatus from '../components/ConversationInboxStatus';
import FilterSegment from '../components/FilterSegment';
import AvatarStatusRing from '../components/status/AvatarStatusRing';
import { presenceStatus } from '../utils/userStatus';
import { compareConversationsByActivity, compareConversationsForInbox } from '../utils/conversationOrder';
import { chatMemberSettings, chatUnreadState, latestChatSnippet, formatInboxTimestamp, chatReadStatus, truncateChatName } from '../utils/inboxPresentation';
import { useChatPresence } from '../context/ChatPresenceContext';
import { showAlert } from '../utils/appAlert';
import { project, rubberband } from '../utils/motion';
import { openChatRoom } from '../utils/openChatRoom';
import { useConfirm } from '../context/ConfirmContext';
import { useAppActions, useAppConversations, useAppProfile } from '../context/AppContext';
import { IosLikeAvatar, IosLikeScreen } from '../components/iosLike';
import { warmChatPreviewMedia } from '../services/chatPreviewMedia';
import ChatStreakBadge from '../components/ChatStreakBadge';
import FeatureIcon from '../components/FeatureIcon';
import GroupAvatar from '../components/GroupAvatar';
import { GroupChatInboxStatus } from '../components/GroupChatListSection';
import useGroupChatInbox from '../hooks/useGroupChatInbox';
import { spacing, type, radius, useTheme } from '../theme';
import { TourTarget } from '../context/AppTourContext';
import { prefetchBrowseMusicTracks } from '../services/spotifyService';
import { useIsTabPreview } from '../context/TabPreviewContext';

const SWIPE_DELETE_WIDTH = 88;

function SwipeableConversationRow({ children, contentBackgroundColor, onDelete }) {
  const translateX = useSharedValue(0);
  const context = useSharedValue(0);

  const settle = (open) => {
    translateX.set(withSpring(open ? -SWIPE_DELETE_WIDTH : 0, {
      duration: 400,
      dampingRatio: 0.8,
      overshootClamping: true,
    }));
  };

  const pan = useMemo(() => Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-8, 8])
    .onStart(() => {
      context.set(translateX.get());
    })
    .onUpdate((e) => {
      const next = context.get() + e.translationX;
      if (next > 0) {
        translateX.set(0);
      } else if (next < -SWIPE_DELETE_WIDTH) {
        translateX.set(-SWIPE_DELETE_WIDTH + rubberband(next + SWIPE_DELETE_WIDTH, SWIPE_DELETE_WIDTH));
      } else {
        translateX.set(next);
      }
    })
    .onEnd((e, success) => {
      const projected = success
        ? translateX.get() + project(e.velocityX)
        : translateX.get();
      const shouldOpen = projected < -(SWIPE_DELETE_WIDTH * 0.45);
      translateX.set(withSpring(shouldOpen ? -SWIPE_DELETE_WIDTH : 0, {
        duration: 400,
        dampingRatio: 0.8,
        velocity: success ? e.velocityX : 0,
        overshootClamping: true,
      }));
    }), [context, translateX]);

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }],
  }));

  const deleteActionStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      translateX.get(),
      [-SWIPE_DELETE_WIDTH, -16, 0],
      [1, 0.5, 0],
      Extrapolation.CLAMP,
    ),
  }));

  return (
    <View style={styles.swipeContainer}>
      <Reanimated.View style={[styles.swipeDeleteAction, deleteActionStyle]}>
        <Pressable
          accessibilityLabel="ลบห้องสนทนา"
          accessibilityRole="button"
          onPress={() => {
            settle(false);
            onDelete?.();
          }}
          style={({ pressed }) => [styles.swipeDeleteButton, pressed && styles.swipeDeletePressed]}
        >
          <FeatureIcon color="#FFFFFF" name="trash" size={20} />
          <Text style={styles.swipeDeleteText}>ลบ</Text>
        </Pressable>
      </Reanimated.View>
      <GestureDetector gesture={pan}>
        <Reanimated.View
          style={[
            styles.swipeContent,
            contentBackgroundColor ? { backgroundColor: contentBackgroundColor } : null,
            rowStyle,
          ]}
        >
          {children}
        </Reanimated.View>
      </GestureDetector>
    </View>
  );
}

const ConversationRow = React.memo(function ConversationRow({
  conversation,
  currentUserId,
  onDelete,
  onPress,
}) {
  const { colors, isDark } = useTheme();
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((value) => value + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  const isGroup = conversation.kind === 'group';
  const { count: unreadCount, unread } = chatUnreadState(conversation, currentUserId);
  const pinned = chatMemberSettings(conversation, currentUserId).isPinned === true;
  const presence = useChatPresence(conversation.id);
  const timeLabel = formatInboxTimestamp(conversation.lastMessageAt || conversation.messages?.at(-1)?.createdAt);
  const snippet = latestChatSnippet(conversation, currentUserId);
  const readStatus = chatReadStatus(conversation, currentUserId);
  const displayName = isGroup ? (conversation.title || 'แชตกลุ่มของตี้') : truncateChatName(conversation.name);

  return (
    <SwipeableConversationRow
      contentBackgroundColor={pinned ? (isDark ? 'rgba(99, 102, 241, 0.08)' : 'rgba(99, 102, 241, 0.04)') : colors.canvas}
      onDelete={() => onDelete?.(conversation)}
    >
      <Pressable
        accessibilityLabel={isGroup ? `แชตกลุ่ม ${displayName}${unreadCount > 0 ? ' มีข้อความที่ยังไม่อ่าน' : ''}` : `คุยกับ ${conversation.name}${readStatus ? `, ${readStatus}` : ''}`}
        accessibilityRole="button"
        onPressIn={() => {
          if (!isGroup) void warmChatPreviewMedia(conversation, currentUserId).catch(() => {});
        }}
        onPress={() => onPress?.(conversation)}
        style={({ pressed }) => [
          styles.conversationRow,
          pinned && styles.pinnedRow,
          {
            backgroundColor: pressed
              ? (isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)')
              : (pinned
                ? (isDark ? 'rgba(99, 102, 241, 0.08)' : 'rgba(99, 102, 241, 0.04)')
                : colors.canvas),
            borderColor: pinned
              ? (isDark ? 'rgba(99, 102, 241, 0.28)' : 'rgba(99, 102, 241, 0.18)')
              : 'transparent',
          },
        ]}
      >
        {isGroup ? (
          <View style={styles.groupAvatarWrapper}>
            <GroupAvatar
              avatarUri={conversation.avatarUri || conversation.photoURL || null}
              hostAvatar={conversation.hostAvatar || conversation.avatarUrls?.[0] || null}
              memberAvatars={conversation.memberAvatars || conversation.avatarUrls?.slice(1) || []}
              hostId={conversation.hostId || conversation.creatorId}
              memberIds={conversation.memberIds || conversation.participants}
              memberCount={conversation.memberCount}
              partyId={conversation.id}
              size={56}
            />
          </View>
        ) : (
          <AvatarStatusRing status={presenceStatus(presence)} size={56}>
            <IosLikeAvatar
              cacheScope={conversation.profileId}
              cacheVersion={conversation.participantProfiles?.[conversation.profileId]?.avatarRevision}
              color={conversation.avatarColor}
              emoji={conversation.avatar}
              size={56}
              uri={conversation.avatarUri}
            />
          </AvatarStatusRing>
        )}
        <View style={styles.conversationCopy}>
          <View style={styles.conversationHeading}>
            <View style={styles.nameStreakRow}>
              <Text numberOfLines={1} style={[styles.conversationName, { color: colors.ink }, unread && styles.unreadName]}>{displayName}</Text>
              {!isGroup ? <ChatStreakBadge compact streak={conversation.streak} /> : null}
            </View>
            {pinned ? (
              <View style={[
                styles.pinnedChip,
                {
                  backgroundColor: isDark ? 'rgba(99, 102, 241, 0.22)' : 'rgba(99, 102, 241, 0.1)',
                  borderColor: isDark ? 'rgba(99, 102, 241, 0.4)' : 'rgba(99, 102, 241, 0.22)',
                }
              ]}>
                <FeatureIcon name="pin.fill" size={10} color="#6366F1" />
                <Text style={[styles.pinnedChipText, { color: isDark ? '#A5B4FC' : '#4F46E5' }]}>ปักหมุด</Text>
              </View>
            ) : null}
            <Text style={[styles.conversationTime, { color: pinned ? (isDark ? '#A5B4FC' : '#4F46E5') : colors.inkMuted, fontWeight: pinned ? '700' : '400' }]}>{timeLabel}</Text>
          </View>
          <View style={styles.conversationPreviewRow}>
            <Text numberOfLines={1} style={[styles.partnerSubtitle, { color: unread ? colors.ink : colors.inkMuted }, unread && styles.unreadPreview]}>{snippet}</Text>
            {unread ? <View accessibilityLabel={unreadCount > 0 ? `${unreadCount} ข้อความที่ยังไม่อ่าน` : 'ทำเครื่องหมายว่ายังไม่อ่าน'} style={[styles.unreadBadge, { backgroundColor: colors.primary }]}>
              {unreadCount > 0 ? <Text style={styles.unreadCount}>{unreadCount > 99 ? '99+' : unreadCount}</Text> : null}
            </View> : null}
          </View>
          {readStatus ? <Text numberOfLines={1} style={[styles.readStatus, { color: colors.inkMuted }]}>{readStatus}</Text> : null}
        </View>
      </Pressable>
    </SwipeableConversationRow>
  );
});

export default function ChatScreen() {
  useEffect(() => { void prefetchBrowseMusicTracks().catch(() => {}); }, []);
  const { colors } = useTheme();
  const { confirm } = useConfirm();
  const conversationInbox = useAppConversations();
  const { conversations = [] } = conversationInbox;
  const { profile } = useAppProfile();
  const { markAsRead, removeConversation, retryConversations, updateChatSettingsInChat } = useAppActions();
  const params = useLocalSearchParams();
  const pathname = usePathname();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = Boolean(Platform.isPad) || windowWidth >= 700;
  const isTabPreview = useIsTabPreview();

  useEffect(() => {
    if (params?.chatId) openChatRoom(params.chatId, { pathname });
  }, [params?.chatId, pathname]);

  const currentUserId = profile?.id;
  const groupInbox = useGroupChatInbox(currentUserId, query, unreadOnly);

  const visibleConversations = useMemo(() => {
    const normalizedQuery = deferredQuery.trim().toLowerCase();
    return conversations.filter((conversation) => {
      if (unreadOnly && !chatUnreadState(conversation, currentUserId).unread) return false;
      if (!normalizedQuery) return true;
      return `${conversation.name || ''} ${conversation.lastMessage || ''}`.toLowerCase().includes(normalizedQuery);
    });
  }, [conversations, deferredQuery, unreadOnly]);

  const inboxItems = useMemo(() => {
    return [...groupInbox.items, ...visibleConversations].sort((a, b) => (
      compareConversationsForInbox(a, b, currentUserId)
    ));
  }, [groupInbox.items, visibleConversations, currentUserId]);

  const unreadConversationsCount = useMemo(() => {
    return conversations.reduce((count, conv) => {
      return chatUnreadState(conv, currentUserId).unread ? count + 1 : count;
    }, 0);
  }, [conversations, currentUserId]);

  const filterTabs = useMemo(() => [
    { id: 'all', label: 'ทั้งหมด' },
    { id: 'unread', label: 'ยังไม่อ่าน', badgeCount: unreadConversationsCount },
  ], [unreadConversationsCount]);

  const handleInboxSetting = useCallback(async (conversation, settings) => {
    try { await updateChatSettingsInChat(conversation.id, settings); }
    catch { showAlert('บันทึกการตั้งค่าแชตไม่สำเร็จ', 'ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง', { tone: 'danger' }); }
  }, [updateChatSettingsInChat]);

  const handleDeleteConversation = useCallback(async (conversation) => {
    if (conversation.kind === 'group') {
      const ok = await confirm({
        title: 'ออกจากแชตกลุ่ม?',
        body: `คุณต้องการออกจากแชตกลุ่ม "${conversation.title || 'ตี้'}" หรือไม่`,
        confirmLabel: 'ออกจากกลุ่ม',
        icon: 'person.fill.xmark',
      });
      if (!ok) return;
      try {
        const { leaveParty } = await import('../services/partyService');
        await leaveParty(conversation.id, currentUserId);
      } catch (err) {
        console.error('Failed to leave group chat:', err);
      }
      return;
    }
    const otherUserId = conversation.profileId
      || conversation.participants?.find((participantId) => participantId !== currentUserId);
    const ok = await confirm({
      title: 'ลบห้องสนทนา?',
      body: `การจับคู่และห้องสนทนากับ ${conversation.name || 'เพื่อน'} จะถูกนำออกจากรายการ`,
      confirmLabel: 'ลบห้องสนทนา',
      icon: 'trash.fill',
    });
    if (!ok) return;
    try {
      await removeConversation(conversation.id, otherUserId);
    } catch (err) {
      console.error('Failed to remove conversation:', err);
    }
  }, [confirm, currentUserId, removeConversation]);

  const handleOpenConversation = useCallback((conversation) => {
    if (!conversation?.id) return;
    if (conversation.kind === 'group') {
      router.push({ pathname: '/group-chat', params: { partyId: conversation.id } });
    } else {
      if (chatUnreadState(conversation, currentUserId).unread) {
        void markAsRead(conversation.id);
      }
      openChatRoom(conversation.id, { pathname });
    }
  }, [currentUserId, markAsRead, pathname]);

  const renderConversation = useCallback(({ item }) => {
    const isGroup = item.kind === 'group';
    const { unread } = chatUnreadState(item, currentUserId);
    const pinned = chatMemberSettings(item, currentUserId).isPinned === true;

    if (isGroup) {
      return (
        <Link
          href={{
            pathname: '/group-chat',
            params: { partyId: item.id },
          }}
          asChild
        >
          <Link.Trigger>
            <ConversationRow
              conversation={item}
              currentUserId={currentUserId}
              onDelete={handleDeleteConversation}
              onPress={handleOpenConversation}
            />
          </Link.Trigger>
          <Link.Preview style={{ height: 460 }} />
          <Link.Menu>
            <Link.MenuAction
              title="ออกจากกลุ่ม"
              icon="person.fill.xmark"
              destructive
              onPress={() => handleDeleteConversation(item)}
            />
          </Link.Menu>
        </Link>
      );
    }

    return (
      <Link
        href={{
          pathname: '/chat-room',
          params: { chatId: item.id },
        }}
        asChild
      >
        <Link.Trigger>
          <ConversationRow
            conversation={item}
            currentUserId={currentUserId}
            onDelete={handleDeleteConversation}
            onPress={handleOpenConversation}
          />
        </Link.Trigger>
        <Link.Preview style={{ height: 460 }} />
        <Link.Menu>
          <Link.MenuAction
            title={unread ? 'ทำเครื่องหมายว่าอ่านแล้ว' : 'ทำเครื่องหมายว่ายังไม่ได้อ่าน'}
            icon={unread ? 'envelope.open' : 'envelope.badge'}
            onPress={() => handleInboxSetting(item, { markedUnread: !unread })}
          />
          <Link.MenuAction
            title={pinned ? 'เลิกปักหมุด' : 'ปักหมุด'}
            icon={pinned ? 'pin.slash' : 'pin'}
            onPress={() => handleInboxSetting(item, { isPinned: !pinned })}
          />
          <Link.MenuAction
            title="ลบห้องสนทนา"
            icon="trash"
            destructive
            onPress={() => handleDeleteConversation(item)}
          />
        </Link.Menu>
      </Link>
    );
  }, [currentUserId, handleDeleteConversation, handleInboxSetting, handleOpenConversation]);

  return (
    <IosLikeScreen>
      {isTabPreview ? null : (
        <Stack.SearchBar
          autoCapitalize="none"
          cancelButtonText="ยกเลิก"
          hideWhenScrolling
          onCancelButtonPress={() => setQuery('')}
          onChangeText={(event) => setQuery(event.nativeEvent.text)}
          placeholder="ค้นหาชื่อหรือข้อความ"
          placement="stacked"
          textColor={colors.ink}
          tintColor={colors.primary}
        />
      )}
      <FlatList
        contentContainerStyle={[styles.content, isTablet && styles.tabletContent]}
        contentInsetAdjustmentBehavior="automatic"
        initialNumToRender={8}
        maxToRenderPerBatch={5}
        data={inboxItems}
        keyExtractor={(item) => `${item.kind === 'group' ? 'group' : 'direct'}:${item.id}`}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={(
          <TourTarget id="chat.search" style={styles.listHeader}>
            <View style={styles.tabsContainer}>
              <FilterSegment
                activeTab={unreadOnly ? 'unread' : 'all'}
                onChangeTab={(tabId) => setUnreadOnly(tabId === 'unread')}
                tabs={filterTabs}
              />
            </View>
          </TourTarget>
        )}
        ListEmptyComponent={(
          <ConversationInboxStatus
            inbox={conversationInbox}
            retry={retryConversations}
            groupRetry={groupInbox.retry}
            empty
            filtered={Boolean(query || unreadOnly)}
            groupLoading={groupInbox.loading}
            groupError={groupInbox.error}
          />
        )}
        renderItem={renderConversation}
        ListFooterComponent={(
          <>
            {inboxItems.length > 0 ? (
              <ConversationInboxStatus
                inbox={conversationInbox}
                retry={retryConversations}
                groupRetry={groupInbox.retry}
                groupError={groupInbox.error}
              />
            ) : null}
            {inboxItems.length > 0 || groupInbox.error ? (
              <GroupChatInboxStatus inbox={groupInbox} />
            ) : null}
          </>
        )}
        showsVerticalScrollIndicator={false}
      />
    </IosLikeScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxxl, paddingHorizontal: spacing.lg },
  tabletContent: { alignSelf: 'center', maxWidth: 960, width: '100%' },
  listHeader: { gap: spacing.md, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  tabsContainer: { width: '100%', marginTop: 2 },
  swipeContainer: { borderRadius: 16, marginVertical: 3, overflow: 'hidden', position: 'relative', width: '100%' },
  swipeContent: { width: '100%' },
  swipeDeleteAction: { alignItems: 'stretch', backgroundColor: '#D92D3F', bottom: 0, justifyContent: 'center', position: 'absolute', right: 0, top: 0, width: SWIPE_DELETE_WIDTH },
  swipeDeleteButton: { alignItems: 'center', flex: 1, justifyContent: 'center', width: '100%' },
  swipeDeletePressed: { opacity: 0.8 },
  swipeDeleteText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', marginTop: 4 },
  conversationRow: { alignItems: 'center', borderRadius: 16, flexDirection: 'row', gap: spacing.md, minHeight: 76, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  pinnedRow: {
    borderRadius: 18,
    borderWidth: 1,
    marginVertical: 2,
  },
  pinnedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pinnedChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  groupAvatarWrapper: { alignItems: 'center', height: 65, justifyContent: 'center', width: 65 },
  conversationCopy: { flex: 1, gap: 4, justifyContent: 'center' },
  conversationHeading: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs },
  nameStreakRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
  conversationName: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
  unreadName: { fontWeight: '700' },
  conversationTime: { fontSize: 12 },
  conversationPreviewRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  partnerSubtitle: { flex: 1, fontSize: 14 },
  unreadPreview: { fontWeight: '600' },
  unreadBadge: { alignItems: 'center', borderRadius: 10, height: 20, justifyContent: 'center', minWidth: 20, paddingHorizontal: 6 },
  unreadCount: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  readStatus: { fontSize: 12 },
});
