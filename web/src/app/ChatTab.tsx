import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ChevronDown,
  ChevronLeft,
  Lock,
  MessageCircle,
  MoreHorizontal,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage, rpc, subscribePlusChanges } from './api';
import {
  decryptMessage,
  encryptMessage,
  ensureConversationKey,
  ensureDevicePublished,
  getOrCreateWebIdentity,
  type MessageContent,
  type ReplySnapshot,
} from './crypto';
import { recoverWebIdentityWithPin } from './keyBackup';
import {
  isAllowedGifUrl,
  MAX_AUDIO_SECONDS,
  uploadEncryptedMedia,
  type searchGifs,
} from './chatMedia';
import { presenceView, type PresenceMap, type PresenceView } from './presence';
import { subscribeRealtime } from './realtime';
import {
  buildIcebreakers,
  facultyColor,
  getInterestCard,
  isRoomClosed,
  profileImageUrl,
} from './shared';
import { ChatComposer } from './ChatComposer';
import { ChatConversationRow } from './ChatConversationRow';
import {
  ChatEmptyThread,
  ChatMeetupBanner,
  ChatSettingsModal,
  E2EEBanner,
  FilterSegment,
  MatchPairIntro,
} from './ChatMeetupAndSettings';
import {
  ChatImageLightbox,
  ChatMessageRow,
  isGifMessage,
  MessageActionOverlay,
  PeerAvatarImage,
} from './ChatMessageBubble';
import { ChatPetModal, ChatStreakBadge } from './ChatStreakUI';
import { trackPreviewLabel, trackRoomPreviewText } from './chat-track-rules.mjs';
import {
  extractImageFilesFromClipboard,
  filterInboxConversations,
  formatClockTime,
  formatDayDividerLabel,
  getConversationSettings,
  getStreakState,
  isConversationUnread,
  pickSparkMessage,
  shouldShowDayDivider,
  shouldShowSenderAvatar,
  truncateChatName,
  type ChatConversation,
  type ChatMessage,
  type ChatProfile,
} from './chatMobileUtils';
import { buildTrackMessagePayload, stopTrack, type PlayableTrack } from './trackPreview';
import './KeyRecoveryModal.css';

export type Profile = ChatProfile;
export type Conversation = ChatConversation;
export type Message = ChatMessage;

const MAX_RECORDING_SECONDS = MAX_AUDIO_SECONDS;

type GifResult = Awaited<ReturnType<typeof searchGifs>>[number];

function messagePreviewLabel(message: Message): string {
  if (isGifMessage(message)) return 'GIF';
  if (message.mediaType === 'image') return 'รูปภาพ';
  if (message.mediaType === 'audio') return 'ข้อความเสียง';
  if (message.mediaType === 'track') return trackPreviewLabel(message);
  return message.text || 'ข้อความ';
}

export type RoomPreview = { messageId: string; senderId: string; text: string };

function roomPreviewText(message: Message): string {
  if (isGifMessage(message)) return 'ส่ง GIF';
  if (message.mediaType === 'image') return 'ส่งรูปภาพ';
  if (message.mediaType === 'audio') return 'ส่งข้อความเสียง';
  if (message.mediaType === 'track') return trackRoomPreviewText(message);
  return message.text || '';
}

export function withRoomPreview(room: Conversation, preview?: RoomPreview): Conversation {
  if (!preview || preview.messageId !== room.lastMessageId) return room;
  return { ...room, lastMessage: preview.text, lastMessageSenderId: preview.senderId };
}

function toReplySnapshot(target: Message): ReplySnapshot {
  const snapshot: ReplySnapshot = {
    id: target.id,
    senderId: target.senderId,
    text: messagePreviewLabel(target),
  };
  if (target.mediaType) snapshot.mediaType = target.mediaType;
  if (target.mediaUrl) snapshot.mediaUrl = target.mediaUrl;
  if (target.trackName) snapshot.trackName = target.trackName;
  return snapshot;
}

function toDecryptedMessage(
  message: Message,
  conversationKey: Uint8Array | null,
): Message {
  const dec = decryptMessage(message, conversationKey);
  return {
    ...message,
    text: dec.text,
    decryptionFailed: dec.failed,
    mediaType: dec.content?.mediaType ?? message.mediaType,
    mediaUrl: dec.content?.mediaUrl ?? message.mediaUrl,
    audioDuration: dec.content?.audioDuration ?? message.audioDuration,
    audioMimeType: dec.content?.audioMimeType ?? message.audioMimeType,
    trackId: dec.content?.trackId ?? message.trackId,
    trackName: dec.content?.trackName ?? message.trackName,
    artists: dec.content?.artists ?? message.artists,
    albumArt: dec.content?.albumArt ?? message.albumArt,
    previewUrl: dec.content?.previewUrl ?? message.previewUrl,
    externalUrl: dec.content?.externalUrl ?? message.externalUrl,
    previewStartMs: dec.content?.previewStartMs ?? message.previewStartMs,
    previewEndMs: dec.content?.previewEndMs ?? message.previewEndMs,
    replyTo: dec.content?.replyTo ?? message.replyTo,
  };
}

function ChatListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-4 p-4">
      <span className="sr-only">กำลังโหลดแชต…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="size-14 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

function outgoingReceiptStatus(
  message: Message,
  isLatest: boolean,
  otherReadAt: number | null,
  otherUnread: number | undefined,
  isPlus: boolean,
): { read: boolean; text: string } | null {
  if (!isLatest && !isPlus) return null;
  if (
    otherReadAt !== null &&
    (otherReadAt >= message.createdAt || otherUnread === 0)
  ) {
    return { read: true, text: `อ่านแล้วเมื่อ ${formatClockTime(otherReadAt)}` };
  }
  if (isLatest) {
    return { read: false, text: `ส่งแล้วเมื่อ ${formatClockTime(message.createdAt)}` };
  }
  return null;
}

export function ChatTab({
  userId,
  myProfile,
  activeRoomId: controlledRoomId,
  onActiveRoomChange,
  onBadgesRefresh,
  onRoomPreview,
  presence,
}: {
  userId: string;
  myProfile?: Profile;
  /** Controlled selection: on desktop the app sidebar picks the room. */
  activeRoomId?: string | null;
  onActiveRoomChange?: (roomId: string | null) => void;
  onBadgesRefresh?: () => void;
  onRoomPreview?: (roomId: string, preview: RoomPreview) => void;
  /** The other person's online status per conversation id. */
  presence?: PresenceMap;
}) {
  const statusOf = (roomId: string) =>
    presenceView(presence?.records[roomId], presence?.offset);
  const [rooms, setRooms] = useState<Conversation[] | null>(null);
  const [localRoomId, setLocalRoomId] = useState<string | null>(null);
  const activeRoomId =
    controlledRoomId !== undefined ? controlledRoomId : localRoomId;
  const setActiveRoomId = useCallback(
    (roomId: string | null) => {
      if (onActiveRoomChange) onActiveRoomChange(roomId);
      else setLocalRoomId(roomId);
    },
    [onActiveRoomChange],
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!userId) return;
    const identity = getOrCreateWebIdentity(userId);
    void ensureDevicePublished(userId, identity);
  }, [userId]);

  const loadRooms = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    try {
      const result = await rpc<{ conversations?: Conversation[] }>(
        'listConversations',
        {},
      );
      setRooms(result.conversations ?? []);
      setError('');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
      if (isManualRefresh) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms(false);
  }, [userId, loadRooms]);

  useEffect(() => {
    if (!userId) return;
    return subscribeRealtime((signal) => {
      if (signal.topic === 'conversations' || signal.topic === 'resync') {
        void loadRooms(false);
      }
    });
  }, [userId, loadRooms]);

  const activeRoom = useMemo(
    () => rooms?.find((r) => r.id === activeRoomId) ?? null,
    [rooms, activeRoomId],
  );

  useEffect(() => {
    if (activeRoomId && rooms && !rooms.some((r) => r.id === activeRoomId)) {
      void loadRooms(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoomId]);

  useEffect(() => {
    if (!activeRoomId) return;
    setRooms((current) =>
      current?.map((r) =>
        r.id === activeRoomId
          ? {
              ...r,
              unreadCounts: { ...r.unreadCounts, [userId]: 0 },
              participantSettings: {
                ...r.participantSettings,
                [userId]: {
                  ...r.participantSettings?.[userId],
                  markedUnread: false,
                },
              },
            }
          : r,
      ) ?? null,
    );
  }, [activeRoomId, userId]);

  const { newMatches, activeChats, unreadTotal } = useMemo(() => {
    if (!rooms) return { newMatches: [], activeChats: [], unreadTotal: 0 };

    const matches: Conversation[] = [];
    const chats: Conversation[] = [];
    let unread = 0;

    rooms.forEach((room) => {
      if (isRoomClosed(room)) return;
      if (getConversationSettings(room, userId).isHidden) return;
      if (isConversationUnread(room, userId)) unread += 1;
      if (!room.lastMessageId && !room.lastMessageAt) {
        matches.push(room);
      } else {
        chats.push(room);
      }
    });

    matches.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    return { newMatches: matches, activeChats: chats, unreadTotal: unread };
  }, [rooms, userId]);

  const visibleChats = useMemo(
    () => filterInboxConversations(activeChats, userId, filterMode, searchQuery),
    [activeChats, userId, filterMode, searchQuery],
  );

  const filterTabs = useMemo(
    () => [
      { id: 'all' as const, label: 'ทั้งหมด' },
      { id: 'unread' as const, label: 'ยังไม่อ่าน', badgeCount: unreadTotal },
    ],
    [unreadTotal],
  );

  const updateRoomSetting = useCallback(
    async (
      conversationId: string,
      settings: Partial<{
        isPinned: boolean;
        isMuted: boolean;
        showPinnedMeetup: boolean;
        markedUnread: boolean;
      }>,
    ) => {
      setRooms((current) =>
        current?.map((r) =>
          r.id === conversationId
            ? {
                ...r,
                participantSettings: {
                  ...r.participantSettings,
                  [userId]: { ...r.participantSettings?.[userId], ...settings },
                },
              }
            : r,
        ) ?? null,
      );
      await rpc('chatSettings', { conversationId, settings });
      onBadgesRefresh?.();
    },
    [userId, onBadgesRefresh],
  );

  const toggleInboxUnread = useCallback(
    async (room: Conversation, nextUnread: boolean) => {
      if (nextUnread) {
        await updateRoomSetting(room.id, { markedUnread: true });
        return;
      }
      setRooms((current) =>
        current?.map((r) =>
          r.id === room.id
            ? {
                ...r,
                unreadCounts: { ...r.unreadCounts, [userId]: 0 },
                participantSettings: {
                  ...r.participantSettings,
                  [userId]: {
                    ...r.participantSettings?.[userId],
                    markedUnread: false,
                  },
                },
              }
            : r,
        ) ?? null,
      );
      await rpc('chatMarkRead', { conversationId: room.id });
      if (getConversationSettings(room, userId).markedUnread) {
        await rpc('chatSettings', {
          conversationId: room.id,
          settings: { markedUnread: false },
        });
      }
      onBadgesRefresh?.();
    },
    [userId, updateRoomSetting, onBadgesRefresh],
  );

  const deleteInboxRoom = useCallback(
    async (room: Conversation) => {
      const peerId = room.participants.find((id) => id !== userId) ?? '';
      if (!peerId) return;
      await rpc('unmatchProfile', { targetUserId: peerId });
      if (activeRoomId === room.id) setActiveRoomId(null);
      await loadRooms(false);
      onBadgesRefresh?.();
    },
    [userId, activeRoomId, setActiveRoomId, loadRooms, onBadgesRefresh],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col md:h-(--cm-app-h) md:flex-row md:overflow-hidden">
      {/* Mobile Inbox Pane (< md; Desktop sidebar lives in AppSidebar) */}
      <aside
        aria-label="รายการแชต"
        className={`min-h-0 shrink-0 flex-col bg-background md:hidden ${
          activeRoom ? 'hidden' : 'flex flex-1'
        }`}
      >
        <div className="space-y-3 border-b border-border/80 bg-card/85 px-4 pb-3 pt-3 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <h2 className="text-[22px] font-black tracking-tight text-foreground">
              ข้อความ
            </h2>
            <button
              type="button"
              onClick={() => void loadRooms(true)}
              aria-label="รีเฟรชรายการแชต"
              className="grid size-9 place-items-center rounded-full bg-muted/80 text-foreground transition hover:bg-muted active:scale-95"
            >
              <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
            </button>
          </div>

          <div className="relative flex h-10 items-center rounded-full bg-muted/80 px-3.5">
            <Search size={16} className="shrink-0 text-muted-foreground" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อหรือข้อความ"
              aria-label="ค้นหาชื่อหรือข้อความ"
              className="min-w-0 flex-1 bg-transparent pl-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="ล้างคำค้นหา"
                className="grid size-6 place-items-center rounded-full bg-muted-foreground/20 text-foreground"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <FilterSegment
            tabs={filterTabs}
            activeId={filterMode}
            onChange={setFilterMode}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-subtle">
          {error && (
            <div className="m-4 flex items-center justify-between gap-2 rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadRooms(true)}
                className="shrink-0 rounded-full bg-destructive px-3 py-1 text-[11px] font-bold text-white"
              >
                ลองใหม่
              </button>
            </div>
          )}

          {loading ? (
            <ChatListSkeleton rows={5} />
          ) : (
            <>
              {/* Horizontal New Matches strip when not filtering unread/searching */}
              {filterMode === 'all' && !searchQuery.trim() && newMatches.length > 0 && (
                <section aria-label="คู่แมตช์ใหม่" className="border-b border-border/60 py-3">
                  <div className="mb-2 flex items-center justify-between px-4">
                    <span className="text-[12px] font-extrabold uppercase tracking-wider text-muted-foreground">
                      คู่แมตช์ใหม่ ({newMatches.length})
                    </span>
                  </div>
                  <div className="flex gap-3 overflow-x-auto px-4 pb-1 scrollbar-subtle">
                    {newMatches.map((room) => {
                      const peerId = room.participants.find((id) => id !== userId) ?? '';
                      const peer = room.participantProfiles?.[peerId];
                      const name = peer?.nickname || peer?.name || 'เพื่อนใหม่';
                      const avatar =
                        peer?.avatarUri ||
                        peer?.photoURL ||
                        peer?.avatarUrl ||
                        peer?.gallery?.[0];
                      const online = statusOf(room.id).isOnline;
                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => setActiveRoomId(room.id)}
                          className="flex w-[68px] shrink-0 flex-col items-center gap-1.5 text-center transition active:scale-95"
                        >
                          <div className="relative rounded-full p-[2px] ring-2 ring-primary/40">
                            <PeerAvatarImage
                              url={avatar}
                              name={name}
                              className="size-14 rounded-full object-cover"
                              fallbackClassName="grid size-14 place-items-center rounded-full bg-primary/15 text-base font-black text-primary"
                            />
                            {online && (
                              <span
                                className="absolute right-0 top-0.5 size-3.5 rounded-full bg-[#45D1A1] ring-[2.5px] ring-background"
                                aria-label="ออนไลน์"
                              />
                            )}
                          </div>
                          <span className="w-full truncate text-xs font-bold text-foreground">
                            {name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Conversation List */}
              {visibleChats.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-8 py-14 text-center">
                  <span className="grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
                    <MessageCircle size={26} />
                  </span>
                  <p className="text-base font-extrabold text-foreground">
                    {searchQuery.trim()
                      ? 'ไม่พบการสนทนาที่ค้นหา'
                      : filterMode === 'unread'
                      ? 'ไม่มีข้อความที่ยังไม่อ่าน'
                      : 'ยังไม่มีข้อความ'}
                  </p>
                  <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                    {searchQuery.trim()
                      ? 'ลองค้นหาด้วยชื่อเล่นหรือข้อความอื่น'
                      : filterMode === 'unread'
                      ? 'แชตทั้งหมดถูกอ่านเรียบร้อยแล้ว'
                      : 'เริ่มปัดเพื่อจับคู่กับเพื่อนในวิทยาเขต หรือทักทายคู่แมตช์ใหม่ด้านบนได้เลย'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-border/40 py-1">
                  {visibleChats.map((room) => (
                    <li key={room.id}>
                      <ChatConversationRow
                        room={room}
                        userId={userId}
                        isOnline={statusOf(room.id).isOnline}
                        selected={room.id === activeRoomId}
                        onSelect={() => setActiveRoomId(room.id)}
                        onTogglePin={(r, nextPinned) =>
                          updateRoomSetting(r.id, { isPinned: nextPinned })
                        }
                        onToggleUnread={(r, nextUnread) =>
                          toggleInboxUnread(r, nextUnread)
                        }
                        onDeleteRoom={(r) => deleteInboxRoom(r)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </aside>

      {/* Right Pane: Active Chat Room or Desktop Placeholder */}
      <section
        aria-label="พื้นที่สนทนา"
        className={
          activeRoom
            ? 'fixed inset-0 z-40 flex min-h-0 min-w-0 flex-1 flex-col bg-background md:static md:z-auto'
            : 'hidden min-h-0 min-w-0 flex-1 flex-col items-center justify-center bg-background/40 p-8 text-center md:flex'
        }
      >
        {activeRoom ? (
          <ChatRoom
            key={activeRoom.id}
            userId={userId}
            myProfile={myProfile}
            conversation={activeRoom}
            status={statusOf(activeRoom.id)}
            onBack={() => {
              setActiveRoomId(null);
              void loadRooms(false);
              onBadgesRefresh?.();
            }}
            onReadMarked={() => onBadgesRefresh?.()}
            onPreviewChange={(preview) => onRoomPreview?.(activeRoom.id, preview)}
            onConversationsRefresh={() => {
              void loadRooms(false);
              onBadgesRefresh?.();
            }}
            onLocalSettingPatch={(patch) => {
              setRooms((current) =>
                current?.map((r) =>
                  r.id === activeRoom.id
                    ? {
                        ...r,
                        participantSettings: {
                          ...r.participantSettings,
                          [userId]: { ...r.participantSettings?.[userId], ...patch },
                        },
                      }
                    : r,
                ) ?? null,
              );
            }}
            onLocalMeetupPatch={(accepted) => {
              setRooms((current) =>
                current?.map((r) => {
                  if (r.id !== activeRoom.id) return r;
                  const prev = r.meetupAcceptedUsers || [];
                  const next = accepted
                    ? Array.from(new Set([...prev, userId]))
                    : prev.filter((id) => id !== userId);
                  return { ...r, meetupAcceptedUsers: next };
                }) ?? null,
              );
            }}
            onMessageSent={(newMsgText) => {
              setRooms((current) =>
                current?.map((r) =>
                  r.id === activeRoom.id
                    ? {
                        ...r,
                        lastMessage: newMsgText,
                        lastMessageAt: Date.now(),
                        lastMessageId: 'temp_local',
                        lastMessageSenderId: userId,
                      }
                    : r,
                ) ?? null,
              );
              onBadgesRefresh?.();
            }}
          />
        ) : (
          <div className="max-w-sm space-y-3 rounded-3xl border border-dashed border-border bg-card/60 p-8">
            <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <MessageCircle size={28} />
            </div>
            <h2 className="text-base font-black text-foreground">
              เลือกห้องแชตทางด้านซ้าย
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              คลิกที่รายชื่อเพื่อนหรือคู่แมตช์ใหม่เพื่อดูและส่งข้อความ
            </p>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-[11px] font-semibold text-secondary-foreground">
              <Lock size={12} />
              เข้ารหัสต้นทางถึงปลายทาง (E2EE)
            </span>
          </div>
        )}
      </section>
    </div>
  );
}

// -------------------------------------------------------------
// KEY RECOVERY MODAL
// -------------------------------------------------------------

function KeyRecoveryBanner({
  userId,
  onRecovered,
  onDismiss,
}: {
  userId: string;
  onRecovered: () => void;
  onDismiss: () => void;
}) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);

  if (done) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await recoverWebIdentityWithPin(pin, userId);
      setDone(true);
      onRecovered();
    } catch (failure) {
      setMessage(errorMessage(failure));
    } finally {
      setBusy(false);
      setPin('');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="กู้คืนกุญแจด้วย PIN"
      className="key-recovery-backdrop"
    >
      <form onSubmit={submit} className="key-recovery-card">
        <button
          type="button"
          onClick={onDismiss}
          aria-label="ปิด"
          className="key-recovery-close"
        >
          <X size={18} />
        </button>
        <div className="key-recovery-icon" aria-hidden="true">
          <Lock size={24} />
        </div>
        <p className="key-recovery-title">กู้คืนกุญแจแชตด้วย PIN</p>
        <p className="key-recovery-desc">
          ข้อความบางส่วนถูกเข้ารหัสด้วยกุญแจจากมือถือ กรอก PIN 6
          หลักที่ตั้งไว้บนมือถือเพื่อปลดล็อกข้อความเก่า
        </p>
        <div className="key-recovery-form">
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            placeholder="PIN 6 หลัก"
            aria-label="PIN กู้คืนกุญแจ"
            className="key-recovery-input"
          />
          {message && (
            <p role="alert" className="key-recovery-error">
              {message}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || pin.length !== 6}
            className="key-recovery-primary"
          >
            {busy ? 'กำลังกู้คืน…' : 'กู้คืน'}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="key-recovery-secondary"
          >
            ไว้ภายหลัง
          </button>
        </div>
      </form>
    </div>
  );
}

// -------------------------------------------------------------
// CHAT ROOM (MOBILE-FAITHFUL UI)
// -------------------------------------------------------------

function ChatRoom({
  userId,
  myProfile,
  conversation,
  onBack,
  onReadMarked,
  onMessageSent,
  onConversationsRefresh,
  onLocalSettingPatch,
  onLocalMeetupPatch,
  status,
  onPreviewChange,
}: {
  userId: string;
  myProfile?: Profile;
  conversation: Conversation;
  onBack: () => void;
  onReadMarked?: () => void;
  onMessageSent: (text: string) => void;
  onConversationsRefresh: () => void;
  onLocalSettingPatch: (
    patch: Partial<{
      showPinnedMeetup: boolean;
      isPinned: boolean;
      isMuted: boolean;
    }>,
  ) => void;
  onLocalMeetupPatch: (accepted: boolean) => void;
  status?: PresenceView;
  onPreviewChange?: (preview: RoomPreview) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [showPeerProfile, setShowPeerProfile] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isPetSheetOpen, setIsPetSheetOpen] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [convKey, setConvKey] = useState<Uint8Array | null>(null);
  const [error, setError] = useState('');
  const [keyRecoveryNonce, setKeyRecoveryNonce] = useState(0);
  const [pinPromptDismissed, setPinPromptDismissed] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [pendingImages, setPendingImages] = useState<
    Array<{ id: string; file: File; previewUrl: string }>
  >([]);
  const pendingImagesRef = useRef(pendingImages);
  pendingImagesRef.current = pendingImages;
  const [actionTarget, setActionTarget] = useState<{
    message: Message;
    anchor: DOMRect;
  } | null>(null);
  const [isPlus, setIsPlus] = useState(false);
  const [canReadReceipts, setCanReadReceipts] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // Recording state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartedAtRef = useRef(0);
  const recordDiscardRef = useRef(false);
  const recordTimerRef = useRef<number | null>(null);
  const sendVoiceRef = useRef<(blob: Blob, seconds: number) => Promise<void>>(
    async () => {},
  );
  const selectImageRef = useRef<(file: File) => void>(() => {});

  const threadScrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);

  useEffect(() => {
    stopTrack();
    setReplyingTo(null);
    setEditingMessage(null);
    setPendingImages((prev) => {
      for (const item of prev) URL.revokeObjectURL(item.previewUrl);
      return [];
    });
    setActionTarget(null);
    setIsSettingsOpen(false);
    setIsPetSheetOpen(false);
    setLightboxSrc(null);
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
  }, [conversation.id]);

  useEffect(
    () => () => {
      stopTrack();
      for (const item of pendingImagesRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
      if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
      recordDiscardRef.current = true;
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    },
    [],
  );

  const peerId = conversation.participants.find((id) => id !== userId) ?? '';
  const peer = conversation.participantProfiles?.[peerId];
  const peerName = peer?.nickname || peer?.name || 'เพื่อน';
  const peerAvatarRaw =
    peer?.avatarUri || peer?.photoURL || peer?.avatarUrl || peer?.gallery?.[0];

  const myChatSettings = getConversationSettings(conversation, userId);
  const streakState = getStreakState(conversation.streak, { isPlus });
  const closed = isRoomClosed(conversation);

  useEffect(() => {
    let active = true;
    const identity = getOrCreateWebIdentity(userId);

    const init = async () => {
      setLoading(true);
      try {
        void rpc('chatMarkRead', { conversationId: conversation.id })
          .then(() => {
            if (active) onReadMarked?.();
          })
          .catch(() => {});

        const key = await ensureConversationKey(conversation, userId, identity);
        if (active) setConvKey(key);

        const res = await rpc<{ messages?: Message[] }>('chatMessages', {
          conversationId: conversation.id,
          limit: 50,
        });
        if (!active) return;
        setMessages((res.messages ?? []).map((m) => toDecryptedMessage(m, key)));
      } catch (failure) {
        if (active) setError(errorMessage(failure));
      } finally {
        if (active) setLoading(false);
      }
    };

    void init();
    return () => {
      active = false;
    };
  }, [conversation.id, userId, keyRecoveryNonce]);

  useEffect(() => {
    if (!convKey) return;
    let active = true;
    const refresh = async () => {
      try {
        const res = await rpc<{ messages?: Message[] }>('chatMessages', {
          conversationId: conversation.id,
          limit: 50,
        });
        if (!active) return;
        setMessages((res.messages ?? []).map((m) => toDecryptedMessage(m, convKey)));
      } catch {
        // Next poll or SSE retries
      }
    };
    const timer = window.setInterval(() => void refresh(), 5000);
    const stopRealtime = subscribeRealtime((signal) => {
      if (signal.topic === 'messages' || signal.topic === 'resync') void refresh();
    });
    return () => {
      active = false;
      window.clearInterval(timer);
      stopRealtime();
    };
  }, [conversation.id, convKey]);

  useEffect(() => {
    if (!onPreviewChange || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    const text = roomPreviewText(latest);
    if (!text || latest.decryptionFailed) return;
    onPreviewChange({
      messageId: latest.id,
      senderId: latest.senderId,
      text,
    });
  }, [messages]);

  useEffect(() => {
    if (isNearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  useEffect(() => {
    let active = true;
    const loadMembership = () => {
      void rpc<{ plus?: boolean; features?: Record<string, boolean> }>('getMembershipState', {})
        .then((membership) => {
          if (!active) return;
          setIsPlus(membership?.plus === true);
          setCanReadReceipts(
            typeof membership?.features?.readReceipts === 'boolean'
              ? membership.features.readReceipts
              : membership?.plus === true,
          );
        })
        .catch(() => undefined);
    };
    loadMembership();
    const stopListening = subscribePlusChanges(loadMembership);
    return () => {
      active = false;
      stopListening();
    };
  }, []);

  const handleThreadScroll = () => {
    const el = threadScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 140;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottom(distanceFromBottom > 240);
  };

  const scrollToLatest = () => {
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const ensureActiveKey = async (): Promise<Uint8Array> => {
    if (convKey) return convKey;
    const key = await ensureConversationKey(
      conversation,
      userId,
      getOrCreateWebIdentity(userId),
    );
    if (!key) throw new Error('ไม่สามารถสร้างกุญแจเข้ารหัสสำหรับห้องแชตนี้ได้');
    setConvKey(key);
    return key;
  };

  const sendEncrypted = async (content: MessageContent) => {
    const key = await ensureActiveKey();
    const replyTarget = replyingTo;
    const payload: MessageContent = replyTarget
      ? { ...content, replyTo: toReplySnapshot(replyTarget) }
      : content;
    const { nonce, ciphertext } = encryptMessage(payload, key);
    const messageId = crypto.randomUUID();
    const now = Date.now();

    await rpc('chatSend', {
      conversationId: conversation.id,
      messageId,
      encrypted: true,
      encryptionVersion: 1,
      nonce,
      ciphertext,
      clientSentAt: now,
      meta: {},
    });

    const optimisticMsg: Message = {
      id: messageId,
      senderId: userId,
      createdAt: now,
      encrypted: true,
      text: payload.text,
      mediaType: payload.mediaType,
      mediaUrl: payload.mediaUrl,
      audioDuration: payload.audioDuration,
      audioMimeType: payload.audioMimeType,
      trackId: payload.trackId,
      trackName: payload.trackName,
      artists: payload.artists,
      albumArt: payload.albumArt,
      previewUrl: payload.previewUrl,
      externalUrl: payload.externalUrl,
      previewStartMs: payload.previewStartMs,
      previewEndMs: payload.previewEndMs,
      replyTo: payload.replyTo,
    };
    isNearBottomRef.current = true;
    setMessages((prev) => [...prev, optimisticMsg]);
    setReplyingTo(null);
    onMessageSent(messagePreviewLabel(optimisticMsg));
    onConversationsRefresh();
  };

  const submitEditMessage = async (target: Message, newText: string) => {
    const trimmed = newText.trim();
    if (!trimmed || trimmed === target.text) {
      setEditingMessage(null);
      setInputText('');
      return;
    }
    const key = await ensureActiveKey();
    const nextContent: MessageContent = target.replyTo
      ? { text: trimmed, replyTo: target.replyTo }
      : { text: trimmed };
    const { nonce, ciphertext } = encryptMessage(nextContent, key);
    const editedAt = Date.now();
    await rpc('chatEdit', {
      conversationId: conversation.id,
      messageId: target.id,
      encrypted: true,
      encryptionVersion: 1,
      nonce,
      ciphertext,
      meta: { isEdited: true, editedAt },
    });
    setMessages((prev) =>
      prev.map((m) =>
        m.id === target.id ? { ...m, text: trimmed, isEdited: true, editedAt } : m,
      ),
    );
    setEditingMessage(null);
    setInputText('');
  };

  const handleSendText = async (rawText: string) => {
    const trimmed = rawText.trim();
    const stagedImages = pendingImages;
    if ((!trimmed && stagedImages.length === 0) || sending || closed) return;
    // Staged images only send on explicit submit, never automatically.
    if (editingMessage && (!trimmed || stagedImages.length > 0)) return;
    setSending(true);
    setError('');
    try {
      if (stagedImages.length > 0) {
        const key = await ensureActiveKey();
        for (const item of stagedImages) {
          const mediaUrl = await uploadEncryptedMedia(
            conversation.id,
            item.file,
            'image',
            key,
          );
          await sendEncrypted({ text: '[รูปภาพ]', mediaType: 'image', mediaUrl });
        }
        if (trimmed) {
          await sendEncrypted({ text: trimmed });
        }
        for (const item of stagedImages) URL.revokeObjectURL(item.previewUrl);
        setPendingImages([]);
        setInputText('');
      } else if (editingMessage) {
        await submitEditMessage(editingMessage, trimmed);
      } else {
        await sendEncrypted({ text: trimmed });
        setInputText('');
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  };

  const sendMediaMessage = async (action: () => Promise<void>) => {
    if (sending || closed) return;
    setSending(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  };

  const handleSelectImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('เลือกไฟล์รูปภาพเท่านั้น');
      return;
    }
    // Stage the image for preview; it is sent only when the user presses send.
    setEditingMessage(null);
    setPendingImages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      },
    ]);
  };
  selectImageRef.current = handleSelectImageFile;

  const handleRemovePendingImage = (id: string) => {
    setPendingImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  // Allow pasting a clipboard image anywhere in the room (outside text fields).
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (closed) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return; // composer textarea handles its own paste
      }
      const images = extractImageFilesFromClipboard(event.clipboardData);
      if (images.length === 0) return;
      event.preventDefault();
      for (const image of images) selectImageRef.current(image);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [closed]);

  const handleSelectGif = (gif: GifResult) => {
    if (!isAllowedGifUrl(gif.url)) {
      setError('ลิงก์ GIF ไม่ปลอดภัย');
      return;
    }
    void sendMediaMessage(() =>
      sendEncrypted({ text: '[GIF]', mediaType: 'gif', mediaUrl: gif.url }),
    );
  };

  const handleSelectTrack = (track: PlayableTrack) => {
    const payload = buildTrackMessagePayload(track);
    if (!payload) {
      setError('ไม่พบข้อมูลเพลงที่เลือก');
      return;
    }
    stopTrack();
    void sendMediaMessage(() => sendEncrypted(payload));
  };

  const sendVoice = async (blob: Blob, seconds: number) => {
    await sendMediaMessage(async () => {
      const key = await ensureActiveKey();
      const mediaUrl = await uploadEncryptedMedia(
        conversation.id,
        blob,
        'audio',
        key,
      );
      await sendEncrypted({
        text: '[ข้อความเสียง]',
        mediaType: 'audio',
        mediaUrl,
        audioDuration: seconds,
        audioMimeType: blob.type || 'audio/mp4',
      });
    });
  };
  sendVoiceRef.current = sendVoice;

  const stopRecording = (discard = false) => {
    recordDiscardRef.current = discard;
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  };

  const startRecording = async () => {
    if (recording || sending || closed) return;
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError('เบราว์เซอร์นี้ไม่รองรับการอัดเสียง');
      return;
    }
    setError('');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('ไม่สามารถเข้าถึงไมโครโฟนได้');
      return;
    }
    const mimeType =
      ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      ) ?? '';
    const recorder = new MediaRecorder(
      stream,
      mimeType ? { mimeType } : undefined,
    );
    recorderRef.current = recorder;
    recordChunksRef.current = [];
    recordDiscardRef.current = false;
    recordStartedAtRef.current = Date.now();
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) recordChunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (recordTimerRef.current !== null) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      setRecording(false);
      setRecordSeconds(0);
      if (recordDiscardRef.current) return;
      const seconds = Math.max(
        1,
        Math.round((Date.now() - recordStartedAtRef.current) / 1000),
      );
      const blob = new Blob(recordChunksRef.current, {
        type: recorder.mimeType || 'audio/mp4',
      });
      void sendVoiceRef.current(blob, seconds);
    };
    recorder.start();
    setRecording(true);
    setRecordSeconds(0);
    recordTimerRef.current = window.setInterval(() => {
      const elapsed = Math.floor(
        (Date.now() - recordStartedAtRef.current) / 1000,
      );
      setRecordSeconds(elapsed);
      if (elapsed >= MAX_RECORDING_SECONDS) stopRecording(false);
    }, 250);
  };

  const toggleReaction = async (target: Message, emoji: string) => {
    const mine = target.reactions?.[userId];
    const desired = mine === emoji ? null : emoji;
    setActionTarget(null);
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== target.id) return m;
        const next = { ...(m.reactions || {}) };
        if (desired) next[userId] = desired;
        else delete next[userId];
        return { ...m, reactions: next };
      }),
    );
    try {
      await rpc('chatReact', {
        conversationId: conversation.id,
        messageId: target.id,
        desiredReaction: desired,
      });
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };

  const handleUnsendMessage = async (target: Message) => {
    setMessages((prev) => prev.filter((m) => m.id !== target.id));
    try {
      await rpc('chatUnsend', {
        conversationId: conversation.id,
        messageId: target.id,
      });
      onConversationsRefresh();
    } catch (failure) {
      setError(errorMessage(failure));
      // Reload fresh messages if unsend failed
      const res = await rpc<{ messages?: Message[] }>('chatMessages', {
        conversationId: conversation.id,
        limit: 50,
      }).catch(() => null);
      if (res?.messages && convKey) {
        setMessages(res.messages.map((m) => toDecryptedMessage(m, convKey)));
      }
    }
  };

  const handleStreakAction = async (kind: 'feed' | 'nudge' | 'restore') => {
    if (closed) return;
    setError('');
    try {
      if (kind === 'restore') {
        await rpc('chatRestoreStreak', { conversationId: conversation.id });
        onConversationsRefresh();
        return;
      }
      await sendEncrypted({ text: pickSparkMessage(kind) });
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };

  const handleToggleChatSetting = async (
    patch: Partial<{
      showPinnedMeetup: boolean;
      isPinned: boolean;
      isMuted: boolean;
    }>,
  ) => {
    onLocalSettingPatch(patch);
    await rpc('chatSettings', {
      conversationId: conversation.id,
      settings: patch,
    });
    onConversationsRefresh();
  };

  const openActions = (message: Message, anchor: HTMLElement) => {
    const bubble = anchor.matches('[data-message-bubble]')
      ? anchor
      : anchor.closest('.group')?.querySelector<HTMLElement>('[data-message-bubble]') ??
        anchor;
    setActionTarget({ message, anchor: bubble.getBoundingClientRect() });
  };

  const otherReadAt = conversation.readReceipts?.[peerId] ?? null;
  const otherUnread = conversation.unreadCounts?.[peerId];
  const icebreakers = useMemo(() => buildIcebreakers(peer || {}), [peer]);
  const subtitle =
    status?.label ||
    [peer?.faculty, peer?.year].filter(Boolean).join(' · ') ||
    'เพื่อนใน CampusMate';

  return (
    <div
      className="flex min-h-0 flex-1 overflow-hidden bg-background"
      role="region"
      aria-label={`ห้องแชตกับ ${peerName}`}
    >
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Mobile-Faithful Room Header */}
        <header className="relative z-30 flex shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-card/85 px-3 py-2 backdrop-blur-xl pt-[calc(env(safe-area-inset-top)+8px)] md:px-4 md:pt-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <button
              type="button"
              onClick={onBack}
              className="grid size-9 shrink-0 place-items-center rounded-full text-foreground transition hover:bg-muted active:scale-95 md:hidden"
              aria-label="กลับ"
            >
              <ChevronLeft size={22} />
            </button>

            <button
              type="button"
              onClick={() => setShowPeerProfile((v) => !v)}
              className="flex min-w-0 items-center gap-2.5 rounded-full py-0.5 pl-0.5 pr-2 text-left transition hover:bg-muted/60 active:scale-[0.99]"
            >
              <div className="relative shrink-0">
                <PeerAvatarImage
                  url={peerAvatarRaw}
                  name={peerName}
                  className="size-[42px] rounded-full object-cover ring-1 ring-border"
                  fallbackClassName="grid size-[42px] place-items-center rounded-full bg-primary/15 text-base font-black text-primary"
                />
                {status?.isOnline && (
                  <span
                    className="absolute right-0 top-0 size-3 rounded-full bg-[#45D1A1] ring-2 ring-card"
                    aria-label="ออนไลน์"
                  />
                )}
                {peer?.isFaceVerified && (
                  <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-primary p-0.5 text-white shadow">
                    <ShieldCheck size={9} />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <p className="truncate text-[15px] font-extrabold leading-tight text-foreground" title={peerName}>
                  {truncateChatName(peerName)}
                </p>
                <p
                  className={`truncate text-[11.5px] font-medium ${
                    status?.isOnline
                      ? 'text-[#27976A] dark:text-[#45D1A1]'
                      : 'text-muted-foreground'
                  }`}
                >
                  {subtitle}
                </p>
              </div>
            </button>

            {streakState.alive && (
              <ChatStreakBadge
                animated
                streak={conversation.streak}
                onPress={() => setIsPetSheetOpen(true)}
              />
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowPeerProfile((v) => !v)}
              aria-expanded={showPeerProfile}
              aria-label={showPeerProfile ? 'ซ่อนโปรไฟล์คู่สนทนา' : 'ดูโปรไฟล์คู่สนทนา'}
              className="grid size-9 place-items-center rounded-full bg-muted/75 text-foreground transition hover:bg-muted active:scale-95"
            >
              {showPeerProfile ? (
                <PanelRightClose size={17} />
              ) : (
                <PanelRightOpen size={17} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="ตั้งค่าแชต"
              className="grid size-9 place-items-center rounded-full bg-muted/75 text-foreground transition hover:bg-muted active:scale-95"
            >
              <MoreHorizontal size={18} />
            </button>
          </div>
        </header>

        {/* Pinned Meetup Card directly under header */}
        <ChatMeetupBanner
          userId={userId}
          conversation={conversation}
          peerId={peerId}
          visible={myChatSettings.showPinnedMeetup}
          onMeetupUpdated={(accepted) => {
            onLocalMeetupPatch(accepted);
            onConversationsRefresh();
          }}
        />

        {/* Scrollable Message Thread */}
        <div
          ref={threadScrollRef}
          onScroll={handleThreadScroll}
          className="relative min-h-0 flex-1 overflow-y-auto px-3.5 py-4 scrollbar-subtle sm:px-5"
        >
          <div className="mx-auto flex max-w-3xl flex-col gap-1 2xl:max-w-4xl">
            <MatchPairIntro myProfile={myProfile} partnerProfile={peer} />
            <E2EEBanner pending={!convKey} />

            {loading ? (
              <div className="flex flex-col items-center gap-3 py-10 text-muted-foreground">
                <span className="size-6 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
                <p className="text-sm">กำลังโหลดข้อความ…</p>
              </div>
            ) : messages.length === 0 ? (
              <ChatEmptyThread
                icebreakers={icebreakers}
                canSend={!closed}
                onSelectIcebreaker={(prompt) => setInputText(prompt)}
              />
            ) : (
              messages.map((m, index) => {
                const isLatest = index === messages.length - 1;
                const showDivider = shouldShowDayDivider(messages, index);
                const showAvatar = shouldShowSenderAvatar(messages, index, userId);
                const receipt =
                  m.senderId === userId
                    ? outgoingReceiptStatus(
                        m,
                        isLatest,
                        otherReadAt,
                        otherUnread,
                        canReadReceipts,
                      )
                    : null;

                return (
                  <div key={m.id}>
                    {showDivider && (
                      <div className="my-3 flex justify-center">
                        <span className="rounded-full bg-muted/70 px-3 py-1 text-[11px] font-semibold text-muted-foreground">
                          {formatDayDividerLabel(m.createdAt)}
                        </span>
                      </div>
                    )}
                    <ChatMessageRow
                      message={m}
                      userId={userId}
                      peerName={peerName}
                      peerAvatarUrl={peerAvatarRaw}
                      showAvatar={showAvatar}
                      conversationKey={convKey}
                      receipt={receipt}
                      onReply={(target) => {
                        setEditingMessage(null);
                        setActionTarget(null);
                        setReplyingTo(target);
                      }}
                      onReact={(target, anchor) => openActions(target, anchor)}
                      onOpenMenu={(target, anchor) => openActions(target, anchor)}
                      onPressSenderProfile={() => setShowPeerProfile(true)}
                      onOpenImage={(src) => setLightboxSrc(src)}
                    />
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} className="h-2" />
          </div>
        </div>

        {/* Floating Scroll-To-Bottom Button */}
        {showScrollBottom && (
          <button
            type="button"
            onClick={scrollToLatest}
            aria-label="เลื่อนลงข้อความล่าสุด"
            className="absolute bottom-24 right-5 z-20 grid size-10 place-items-center rounded-full border border-border bg-card/95 text-primary shadow-lg backdrop-blur-md transition hover:bg-card active:scale-95"
          >
            <ChevronDown size={20} />
          </button>
        )}

        {/* Mobile-Faithful Streak Care Strip & Liquid Glass Composer Capsule */}
        <ChatComposer
          peerName={peerName}
          isClosed={closed}
          sending={sending}
          canSend={!closed}
          draft={inputText}
          onChangeDraft={setInputText}
          onSendText={handleSendText}
          replyingTo={replyingTo}
          onCancelReply={() => setReplyingTo(null)}
          editingMessage={editingMessage}
          onCancelEdit={() => {
            setEditingMessage(null);
            setInputText('');
          }}
          onSelectImage={handleSelectImageFile}
          pendingImages={pendingImages.map(({ id, previewUrl }) => ({ id, previewUrl }))}
          onRemovePendingImage={handleRemovePendingImage}
          onSelectGif={handleSelectGif}
          onSelectTrack={handleSelectTrack}
          recording={recording}
          recordSeconds={recordSeconds}
          onStartRecording={() => void startRecording()}
          onStopRecording={stopRecording}
          userId={userId}
          streak={conversation.streak}
          isPlus={isPlus}
          onStreakAction={handleStreakAction}
          onOpenPet={() => setIsPetSheetOpen(true)}
          error={error}
          onClearError={() => setError('')}
        />
      </div>

      {/* Partner Profile Docked Inspector / Modal */}
      {showPeerProfile && (
        <PeerProfileInspector
          peerId={peerId}
          fallbackProfile={peer}
          onClose={() => setShowPeerProfile(false)}
        />
      )}

      {/* Long-Press / Context Reaction & Edit/Unsend Overlay */}
      {actionTarget && (
        <MessageActionOverlay
          message={actionTarget.message}
          anchor={actionTarget.anchor}
          userId={userId}
          onClose={() => setActionTarget(null)}
          onReact={(emoji) => void toggleReaction(actionTarget.message, emoji)}
          onReply={() => {
            setEditingMessage(null);
            setReplyingTo(actionTarget.message);
            setActionTarget(null);
          }}
          onEdit={(target) => {
            setReplyingTo(null);
            setEditingMessage(target);
            setInputText(target.text || '');
          }}
          onUnsend={handleUnsendMessage}
        />
      )}

      {/* Mobile-Faithful Chat Settings Bottom Sheet */}
      <ChatSettingsModal
        open={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        peerId={peerId}
        peerName={peerName}
        conversationId={conversation.id}
        streakCount={streakState.count}
        showPinnedMeetup={myChatSettings.showPinnedMeetup}
        isPinned={myChatSettings.isPinned}
        isMuted={myChatSettings.isMuted}
        isRoomClosed={closed}
        onToggleSetting={handleToggleChatSetting}
        onOpenProfile={() => setShowPeerProfile(true)}
        onOpenPet={() => setIsPetSheetOpen(true)}
        onSafetyDone={(action) => {
          if (action === 'blocked' || action === 'unmatched') {
            onBack();
          }
        }}
      />

      {/* Mobile-Faithful "บ้านน้องไฟ" Streak Pet Sheet */}
      <ChatPetModal
        open={isPetSheetOpen}
        onClose={() => setIsPetSheetOpen(false)}
        streak={conversation.streak}
        partnerName={peerName}
        isPlus={isPlus}
        onAction={handleStreakAction}
      />

      {/* Fullscreen Image Lightbox */}
      <ChatImageLightbox
        src={lightboxSrc}
        onClose={() => setLightboxSrc(null)}
      />

      {/* PIN Key Recovery Modal */}
      {messages.some((m) => m.decryptionFailed) && !pinPromptDismissed && (
        <KeyRecoveryBanner
          userId={userId}
          onRecovered={() => setKeyRecoveryNonce((n) => n + 1)}
          onDismiss={() => setPinPromptDismissed(true)}
        />
      )}
    </div>
  );
}

// -------------------------------------------------------------
// PARTNER PROFILE INSPECTOR
// -------------------------------------------------------------

function PeerProfileInspector({
  peerId,
  fallbackProfile,
  onClose,
}: {
  peerId: string;
  fallbackProfile?: Profile;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(fallbackProfile || null);

  useEffect(() => {
    let active = true;
    rpc<{ profiles?: Profile[] }>('getVisibleProfiles', { userIds: [peerId] })
      .then((res) => {
        if (!active) return;
        const loaded = res.profiles?.[0];
        if (loaded) setProfile(loaded);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [peerId]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const p = profile || fallbackProfile;
  const name = p?.nickname || p?.name || 'นักศึกษา';
  const [photoIndex, setPhotoIndex] = useState(0);

  const photos = [
    p?.avatarUri,
    p?.photoURL,
    p?.avatarUrl,
    ...(Array.isArray(p?.gallery) ? p.gallery : []),
  ]
    .map(profileImageUrl)
    .filter((u): u is string => Boolean(u));

  useEffect(() => {
    setPhotoIndex(0);
  }, [p?.id, p?.avatarUri]);

  const currentPhoto = photos[photoIndex];
  const additionalPhotos = (Array.isArray(p?.gallery) ? p.gallery : [])
    .map(profileImageUrl)
    .filter((u): u is string => Boolean(u) && u !== currentPhoto);

  const cards = Object.entries(p?.interestCards || {}).filter(
    ([, items]) => Array.isArray(items) && items.length > 0,
  );

  const body = (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl bg-muted shadow-xs">
        {currentPhoto ? (
          <img
            src={currentPhoto}
            alt=""
            onError={() => setPhotoIndex((prev) => prev + 1)}
            className="aspect-[3/4] w-full object-cover"
          />
        ) : (
          <div className="flex aspect-[3/4] w-full items-center justify-center text-5xl font-bold text-muted-foreground">
            {name.slice(0, 1)}
          </div>
        )}
      </div>

      {additionalPhotos.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {additionalPhotos.map((photo, idx) => (
            <img
              key={idx}
              src={photo}
              alt=""
              className="aspect-square w-full rounded-xl bg-muted object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ))}
        </div>
      )}

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xl font-black text-foreground">
            {name}
            {p?.age ? (
              <span className="ml-1.5 text-lg font-normal text-muted-foreground">
                {p.age}
              </span>
            ) : null}
          </h3>
          {p?.isFaceVerified && (
            <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
              <ShieldCheck size={13} />
              ยืนยันใบหน้าแล้ว
            </span>
          )}
        </div>

        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {p?.faculty && (
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white"
              style={{ backgroundColor: facultyColor(p.faculty) }}
            >
              {p.faculty}
            </span>
          )}
          <span className="text-xs font-medium text-muted-foreground">
            {[p?.year, p?.university].filter(Boolean).join(' · ')}
          </span>
        </div>
      </div>

      {p?.bio && (
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            เกี่ยวกับฉัน
          </h4>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-foreground">
            {p.bio}
          </p>
        </div>
      )}

      {cards.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            สิ่งที่สนใจ
          </h4>
          {cards.map(([key, items]) => {
            const cardDef = getInterestCard(key);
            const labels = items
              .map((item) =>
                typeof item === 'string'
                  ? item
                  : (item as { title?: string })?.title || '',
              )
              .filter(Boolean);

            return (
              <div
                key={key}
                className="rounded-2xl border border-border bg-card p-3.5"
              >
                <h5 className="text-xs font-bold text-foreground">
                  {cardDef?.title || key}
                </h5>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {labels.map((lbl) => (
                    <span
                      key={lbl}
                      className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground"
                    >
                      {lbl}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        aria-label={`โปรไฟล์ของ ${name}`}
        className="hidden min-h-0 w-[310px] shrink-0 flex-col border-l border-border bg-card/55 min-[1360px]:flex"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            ข้อมูลคู่สนทนา
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดแผงโปรไฟล์"
            className="grid size-7 place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
          >
            <X size={15} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 scrollbar-subtle">
          {body}
        </div>
      </aside>

      <div
        className="fixed inset-0 z-50 flex flex-col justify-end bg-black/50 backdrop-blur-sm sm:items-center sm:justify-center sm:p-6 min-[1360px]:hidden"
        role="dialog"
        aria-modal="true"
        aria-label={`โปรไฟล์ของ ${name}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-border bg-background shadow-2xl sm:rounded-3xl">
          <div className="flex shrink-0 items-center justify-between border-b border-border bg-card px-5 py-3.5">
            <h2 className="text-base font-bold text-foreground">
              โปรไฟล์ของ {name}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิด"
              className="grid size-8 place-items-center rounded-full bg-muted text-foreground hover:bg-muted/80"
            >
              <X size={18} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5 scrollbar-subtle">
            {body}
          </div>
        </div>
      </div>
    </>
  );
}
