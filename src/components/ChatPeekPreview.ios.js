import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import Text from './AppText';
import FeatureIcon from './FeatureIcon';
import { IosLikeAvatar } from './iosLike';
import { PreviewMessage } from './ChatPreviewModal';
import { spacing, useTheme } from '../theme';
import { useChatPresence } from '../context/ChatPresenceContext';
import {
  cacheConversationKey,
  getConversationKey,
  getOrCreateEncryptionIdentity,
  getOrFetchConversationKey,
  hasCurrentDeviceEnvelope,
  isValidConversationEncryption,
  peekCachedConversationKey,
} from '../services/chatEncryptionService';
import { decryptConversationMessageList } from '../services/firestoreService';
import { requireFirebase } from '../services/dbService';
import { RUST_BACKEND } from '../services/rust/backend';
import { fetchRustConversationMessages } from '../services/firestoreService';
import { warmChatPreviewMedia } from '../services/chatPreviewMedia';
import ScrollFadeEdges from './ScrollFadeEdges';

function toDate(timestamp) {
  if (!timestamp) return null;
  if (timestamp instanceof Date) return Number.isNaN(timestamp.getTime()) ? null : timestamp;
  if (typeof timestamp?.toDate === 'function') {
    try {
      const date = timestamp.toDate();
      return Number.isNaN(date.getTime()) ? null : date;
    } catch {
      return null;
    }
  }
  if (typeof timestamp === 'number') {
    const date = new Date(timestamp < 1e11 ? timestamp * 1000 : timestamp);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof timestamp?.seconds === 'number') {
    const date = new Date(timestamp.seconds * 1000 + (timestamp.nanoseconds || 0) / 1e6);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof timestamp?._seconds === 'number') {
    const date = new Date(timestamp._seconds * 1000 + (timestamp._nanoseconds || 0) / 1e6);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof timestamp === 'string') {
    const parsed = Date.parse(timestamp);
    if (!Number.isNaN(parsed)) return new Date(parsed);
  }
  return null;
}

async function resolveConversationKey(conversation, currentUserId) {
  if (!conversation?.id || !currentUserId) return null;

  const cached = peekCachedConversationKey(conversation.id, currentUserId);
  if (cached && cached.length === 32) return cached;

  try {
    const identity = await getOrCreateEncryptionIdentity(currentUserId);
    if (
      conversation.encryption &&
      isValidConversationEncryption(conversation.encryption) &&
      hasCurrentDeviceEnvelope(conversation.encryption, currentUserId, identity)
    ) {
      const unwrapped = getConversationKey(conversation.encryption, currentUserId, identity);
      if (unwrapped && unwrapped.length === 32) {
        cacheConversationKey(conversation.id, currentUserId, unwrapped);
        return unwrapped;
      }
    }
  } catch {}

  try {
    const fetched = await getOrFetchConversationKey(conversation.id, currentUserId);
    if (fetched && fetched.length === 32) {
      cacheConversationKey(conversation.id, currentUserId, fetched);
      return fetched;
    }
  } catch {}

  return null;
}

export default function ChatPeekPreview({ conversation, currentUserId }) {
  const { colors, isDark } = useTheme();
  const presence = useChatPresence(conversation?.id);
  const listRef = useRef(null);
  const [fetchedMessages, setFetchedMessages] = useState(null);
  const [activeKey, setActiveKey] = useState(() => {
    return currentUserId && conversation?.id
      ? peekCachedConversationKey(conversation.id, currentUserId)
      : null;
  });

  const historyCutoffMs = toDate(conversation?.historyClearedAt?.[currentUserId])?.getTime() || 0;
  const previewIdentity = `${currentUserId || ''}:${conversation?.id || ''}:${historyCutoffMs}`;

  useEffect(() => {
    if (!conversation?.id || !currentUserId) return;
    let active = true;
    void warmChatPreviewMedia(conversation, currentUserId).catch(() => {});
    resolveConversationKey(conversation, currentUserId).then((resolvedKey) => {
      if (active && resolvedKey) {
        setActiveKey(resolvedKey);
      }
    });
    return () => { active = false; };
  }, [conversation?.encryption, conversation?.id, currentUserId]);

  useEffect(() => {
    if (!conversation?.id || !currentUserId) {
      setFetchedMessages(null);
      return;
    }

    let isSubscribed = true;
    (async () => {
      try {
        const key = activeKey || await resolveConversationKey(conversation, currentUserId);
        if (!key || !isSubscribed) return;

        const loadRaw = async () => {
          if (RUST_BACKEND) return (await fetchRustConversationMessages(conversation.id, { limit: 12 })).messages;
          const { db } = requireFirebase();
          const messagesRef = collection(db, 'conversations', conversation.id, 'messages');
          const snapshot = await getDocs(query(messagesRef, orderBy('createdAt', 'desc'), limit(12)));
          return snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() })).reverse();
        };

        const rawDocs = await loadRaw();
        if (!isSubscribed || !Array.isArray(rawDocs) || !rawDocs.length) return;

        const historyCutoff = conversation?.historyClearedAt?.[currentUserId] || null;
        const decryptedList = decryptConversationMessageList(
          conversation.id,
          rawDocs,
          key,
          currentUserId,
          historyCutoff
        );

        const hasValidDecrypted = decryptedList.some((m) => m && !m.decryptionFailed);
        if (isSubscribed && hasValidDecrypted) {
          setFetchedMessages({ identity: previewIdentity, messages: decryptedList });
          void warmChatPreviewMedia({ id: conversation.id, messages: decryptedList }, currentUserId).catch(() => {});
        }
      } catch (err) {
        console.warn('ChatPeekPreview message load warning:', err?.message || err);
      }
    })();

    return () => { isSubscribed = false; };
  }, [activeKey, conversation?.historyClearedAt, conversation?.id, currentUserId, previewIdentity]);

  const messages = useMemo(() => {
    const candidateList = (fetchedMessages?.identity === previewIdentity && fetchedMessages.messages?.length)
      ? fetchedMessages.messages
      : (Array.isArray(conversation?.messages) ? conversation.messages : []);

    const validMessages = candidateList.filter((item) => {
      if (!item || item.deleted) return false;
      const textVal = typeof item.text === 'string' ? item.text.trim() : '';
      const hasText = textVal.length > 0 && !item.decryptionFailed;
      const hasMedia = Boolean(item.mediaUrl || (Array.isArray(item.mediaUrls) && item.mediaUrls.length > 0) || item.audioUrl);
      const isTrack = item.mediaType === 'track' || Boolean(item.trackName);
      const isSpecial = item.mediaType === 'video' || item.mediaType === 'audio' || isTrack;
      return hasText || hasMedia || isSpecial;
    });

    if (!validMessages.length && candidateList.length > 0) {
      return candidateList.slice(-8);
    }

    return validMessages.slice(-8);
  }, [conversation?.messages, fetchedMessages, previewIdentity]);

  useEffect(() => {
    const timer = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: false });
    }, 60);
    return () => clearTimeout(timer);
  }, [messages.length]);

  const cardBg = isDark ? '#1C1C1E' : '#FFFFFF';
  const headerBg = isDark ? '#242426' : '#F5F5F7';
  const borderColor = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.08)';

  return (
    <View style={[styles.container, { backgroundColor: cardBg, borderColor }]}>
      <View style={[styles.header, { backgroundColor: headerBg, borderBottomColor: borderColor }]}>
        <IosLikeAvatar
          cacheScope={conversation.profileId}
          color={conversation.avatarColor}
          emoji={conversation.avatar}
          size={38}
          uri={conversation.avatarUri}
        />
        <View style={styles.headerInfo}>
          <Text numberOfLines={1} style={[styles.headerName, { color: colors.ink }]}>
            {conversation.name || 'เพื่อน'}
          </Text>
          {presence.label ? (
            <Text numberOfLines={1} style={[styles.presenceLabel, { color: colors.inkMuted }]}>
              {presence.label}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={[styles.viewport, { backgroundColor: cardBg }]}>
        <FlatList
          ref={listRef}
          contentContainerStyle={[styles.messageList, !messages.length && styles.emptyList]}
          data={messages}
          keyExtractor={(item, index) => String(item?.id || `peek-${index}`)}
          ListEmptyComponent={(
            <View style={styles.emptyState}>
              <FeatureIcon color={colors.primary} name={conversation.encryptionPending ? 'lock.fill' : 'message.fill'} size={24} />
              <Text style={[styles.emptyText, { color: colors.inkMuted }]}>
                {conversation.encryptionPending ? 'กำลังรอคีย์เพื่อแสดงข้อความ' : 'ยังไม่มีข้อความในบทสนทนา'}
              </Text>
            </View>
          )}
          renderItem={({ item }) => (
            <PreviewMessage
              accentColor={colors.primary}
              colors={colors}
              conversation={conversation}
              conversationKey={activeKey}
              currentUserId={currentUserId}
              item={item}
              isPreview
            />
          )}
          showsVerticalScrollIndicator={false}
          style={styles.list}
        />
        <ScrollFadeEdges color={cardBg} showBottom={false} topSize={18} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 24,
    borderWidth: 1,
    flex: 1,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 18,
    width: '100%',
  },
  header: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  headerInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  headerName: {
    fontSize: 15,
    fontWeight: '700',
  },
  presenceLabel: {
    fontSize: 12,
    marginTop: 1,
  },
  viewport: {
    flex: 1,
    overflow: 'hidden',
  },
  list: {
    flex: 1,
  },
  messageList: {
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 24,
  },
  emptyList: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  emptyState: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.lg,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
  },
});
