import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Flame,
  Lock,
  MessageCircle,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { errorMessage, rpc } from './api';
import { isRoomClosed } from './shared';
import {
  ensureConversationKey,
  ensureDevicePublished,
  getOrCreateWebIdentity,
  encryptMessage,
  decryptMessage,
  type ConversationEncryption,
} from './crypto';
import { buildIcebreakers, facultyColor, getInterestCard, profileImageUrl } from './shared';
import { subscribeRealtime } from './realtime';
import { recoverWebIdentityWithPin } from './keyBackup';
import { canCancelMeetup, isMeetupExpired, toggleMeetupAcceptance, type Meetup } from './meetup';
import { SafetyMenu } from './SafetyMenu';

export type Profile = {
  id?: string;
  name?: string;
  nickname?: string;
  avatarUri?: string;
  photoURL?: string;
  avatarUrl?: string;
  gallery?: string[];
  faculty?: string;
  year?: string;
  age?: number;
  university?: string;
  bio?: string;
  interestCards?: Record<string, unknown[]>;
  favoriteTracks?: { name?: string }[];
  isFaceVerified?: boolean;
  meetup?: Meetup | null;
};

export type Conversation = {
  id: string;
  participants: string[];
  participantProfiles?: Record<string, Profile>;
  participantSettings?: Record<string, { isMuted?: boolean; isHidden?: boolean }>;
  unreadCounts?: Record<string, number>;
  streak?: { count?: number; longest?: number } | null;
  lastMessage?: string | null;
  lastMessageId?: string | null;
  lastMessageSenderId?: string | null;
  lastMessageAt?: number | null;
  active?: boolean;
  createdAt?: number;
  updatedAt?: number;
  encryption?: ConversationEncryption | null;
  encryptionRevision?: number;
  meetupAcceptedUsers?: string[];
};

export type Message = {
  id: string;
  senderId: string;
  createdAt: number;
  encrypted?: boolean;
  encryptionVersion?: number;
  nonce?: string;
  ciphertext?: string;
  text?: string;
  decryptionFailed?: boolean;
};

function formatChatTime(timestamp?: number | null): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isToday) {
    return date.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
}

function PeerAvatarImage({
  url,
  name,
  className,
  fallbackClassName,
}: {
  url?: string;
  name: string;
  className: string;
  fallbackClassName: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = profileImageUrl(url);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return <div className={fallbackClassName}>{(name || 'C').slice(0, 1)}</div>;
  }

  return (
    <img
      src={src}
      alt=""
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function ChatTab({
  userId,
  activeRoomId: controlledRoomId,
  onActiveRoomChange,
  onBadgesRefresh,
}: {
  userId: string;
  /** Controlled selection: on desktop the app sidebar picks the room. */
  activeRoomId?: string | null;
  onActiveRoomChange?: (roomId: string | null) => void;
  onBadgesRefresh?: () => void;
}) {
  const [rooms, setRooms] = useState<Conversation[] | null>(null);
  const [localRoomId, setLocalRoomId] = useState<string | null>(null);
  const activeRoomId = controlledRoomId !== undefined ? controlledRoomId : localRoomId;
  const setActiveRoomId = useCallback(
    (roomId: string | null) => {
      if (onActiveRoomChange) onActiveRoomChange(roomId);
      else setLocalRoomId(roomId);
    },
    [onActiveRoomChange],
  );
  const [searchQuery, setSearchQuery] = useState('');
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
      const result = await rpc<{ conversations?: Conversation[] }>('listConversations', {});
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
      if (signal.topic === 'conversations' || signal.topic === 'resync') void loadRooms(false);
    });
  }, [userId, loadRooms]);

  const activeRoom = useMemo(
    () => rooms?.find((r) => r.id === activeRoomId) ?? null,
    [rooms, activeRoomId],
  );

  // A room picked from the sidebar may be newer than our list (e.g. a fresh match).
  useEffect(() => {
    if (activeRoomId && rooms && !rooms.some((r) => r.id === activeRoomId)) void loadRooms(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoomId]);

  // Opening a room from outside clears its unread badge locally too.
  useEffect(() => {
    if (!activeRoomId) return;
    setRooms((current) =>
      current?.map((r) =>
        r.id === activeRoomId && r.unreadCounts?.[userId]
          ? { ...r, unreadCounts: { ...r.unreadCounts, [userId]: 0 } }
          : r,
      ) ?? null,
    );
  }, [activeRoomId, userId]);

  const { newMatches, activeChats } = useMemo(() => {
    if (!rooms) return { newMatches: [], activeChats: [] };

    const matches: Conversation[] = [];
    const chats: Conversation[] = [];

    rooms.forEach((room) => {
      if (isRoomClosed(room)) return;
      if (!room.lastMessageId && !room.lastMessageAt) {
        matches.push(room);
      } else {
        chats.push(room);
      }
    });

    matches.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    chats.sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0));

    return { newMatches: matches, activeChats: chats };
  }, [rooms]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeChats;
    return activeChats.filter((room) => {
      const peerId = room.participants.find((id) => id !== userId) ?? '';
      const peer = room.participantProfiles?.[peerId];
      const name = (peer?.nickname || peer?.name || '').toLowerCase();
      const lastMsg = (room.lastMessage || '').toLowerCase();
      return name.includes(q) || lastMsg.includes(q);
    });
  }, [activeChats, searchQuery, userId]);

  function openRoom(roomId: string) {
    setActiveRoomId(roomId);
    setRooms((current) =>
      current?.map((r) =>
        r.id === roomId && r.unreadCounts
          ? { ...r, unreadCounts: { ...r.unreadCounts, [userId]: 0 } }
          : r,
      ) ?? null,
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col md:h-dvh md:flex-row md:overflow-hidden">
      {/* Left Pane: New Matches & Conversation List */}
      <aside
        aria-label="รายการแชต"
        className={`min-h-0 shrink-0 flex-col bg-background md:hidden ${activeRoom ? 'hidden' : 'flex flex-1'}`}
      >
        {/* Search Header */}
        <div className="flex items-center gap-2 border-b border-border bg-card/60 p-3.5">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาเพื่อนหรือข้อความ…"
              className="w-full rounded-2xl border border-border bg-background py-2 pl-9 pr-8 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="ล้างการค้นหา"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => void loadRooms(true)}
            aria-label="รีเฟรชรายการแชต"
            title="รีเฟรชรายการแชต"
            className="grid size-9 shrink-0 place-items-center rounded-2xl border border-border bg-background text-muted-foreground transition hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-subtle">
          {error && (
            <p role="alert" className="p-4 text-sm text-destructive">
              {error}
            </p>
          )}
          {loading && (
            <p className="p-6 text-center text-sm text-muted-foreground">กำลังโหลดแชตและคู่แมตช์…</p>
          )}

          {!loading && (
            <>
              {/* New Matches Row */}
              {newMatches.length > 0 && !searchQuery && (
                <section className="border-b border-border py-3.5">
                  <div className="mb-2.5 flex items-center justify-between px-4">
                    <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      <Sparkles size={13} className="text-primary" />
                      คู่แมตช์ใหม่ ({newMatches.length})
                    </h2>
                  </div>
                  <div className="flex gap-3.5 overflow-x-auto px-4 pb-1 scrollbar-none">
                    {newMatches.map((room) => {
                      const peerId = room.participants.find((id) => id !== userId) ?? '';
                      const peer = room.participantProfiles?.[peerId];
                      const name = peer?.nickname || peer?.name || 'เพื่อนใหม่';
                      const avatar = peer?.avatarUri || peer?.photoURL || peer?.gallery?.[0];
                      const selected = room.id === activeRoomId;

                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => openRoom(room.id)}
                          className={`group flex shrink-0 flex-col items-center gap-1.5 rounded-2xl p-1 transition active:scale-95 ${
                            selected ? 'bg-primary/10 ring-1 ring-primary/30' : ''
                          }`}
                        >
                          <div className="relative">
                            <div className="size-14 rounded-full bg-gradient-to-tr from-primary to-blue-400 p-0.5 shadow-sm transition group-hover:shadow-md">
                              <PeerAvatarImage
                                url={avatar}
                                name={name}
                                className="size-full rounded-full bg-background object-cover"
                                fallbackClassName="flex size-full items-center justify-center rounded-full bg-muted text-base font-bold text-muted-foreground"
                              />
                            </div>
                            {peer?.isFaceVerified && (
                              <div className="absolute -bottom-0.5 -right-0.5 rounded-full bg-primary p-0.5 text-primary-foreground shadow">
                                <ShieldCheck size={11} />
                              </div>
                            )}
                          </div>
                          <span className="max-w-[68px] truncate text-center text-[11px] font-semibold">
                            {name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Conversations Section */}
              <section className="flex flex-col">
                <div className="px-4 pb-1.5 pt-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    ข้อความ {filteredChats.length > 0 && `(${filteredChats.length})`}
                  </h2>
                </div>

                {filteredChats.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
                    <p className="text-xs leading-relaxed">
                      {newMatches.length > 0
                        ? 'แตะที่คู่แมตช์ใหม่ด้านบนเพื่อเริ่มทักทาย'
                        : 'ยังไม่มีข้อความสนทนา เมื่อจับคู่สำเร็จแชตจะปรากฏที่นี่'}
                    </p>
                  </div>
                ) : (
                  <ul className="flex flex-col divide-y divide-border/70">
                    {filteredChats.map((room) => {
                      const peerId = room.participants.find((id) => id !== userId) ?? '';
                      const peer = room.participantProfiles?.[peerId];
                      const name = peer?.nickname || peer?.name || 'ผู้ใช้ CampusMate';
                      const avatar = peer?.avatarUri || peer?.photoURL || peer?.gallery?.[0];
                      const unread = room.unreadCounts?.[userId] ?? 0;
                      const streakCount = room.streak?.count ?? 0;
                      const selected = room.id === activeRoomId;

                      return (
                        <li key={room.id}>
                          <button
                            type="button"
                            onClick={() => openRoom(room.id)}
                            aria-current={selected ? 'true' : undefined}
                            className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${
                              selected
                                ? 'bg-primary/10 ring-inset ring-1 ring-primary/20'
                                : 'hover:bg-card/85 active:bg-card'
                            }`}
                          >
                            <div className="relative shrink-0">
                              <div className="size-12 overflow-hidden rounded-full">
                                <PeerAvatarImage
                                  url={avatar}
                                  name={name}
                                  className="size-12 rounded-full object-cover"
                                  fallbackClassName="flex size-12 items-center justify-center rounded-full bg-muted font-bold text-muted-foreground"
                                />
                              </div>
                              {peer?.isFaceVerified && (
                                <div className="absolute -bottom-0.5 -right-0.5 rounded-full bg-primary p-0.5 text-primary-foreground shadow">
                                  <ShieldCheck size={11} />
                                </div>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <p className="truncate text-sm font-bold text-foreground">{name}</p>
                                <span className="shrink-0 text-[11px] text-muted-foreground">
                                  {formatChatTime(room.lastMessageAt)}
                                </span>
                              </div>
                              <div className="mt-0.5 flex items-center justify-between gap-2">
                                <p
                                  className={`truncate text-xs ${
                                    unread > 0 ? 'font-bold text-foreground' : 'text-muted-foreground'
                                  }`}
                                >
                                  {room.lastMessage || 'ไม่มีข้อความ'}
                                </p>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {streakCount > 0 && (
                                    <span
                                      className="flex items-center gap-0.5 rounded-full bg-orange-500/10 px-2 py-0.5 text-[11px] font-bold text-orange-600 dark:text-orange-400"
                                      title={`ไฟแชตต่อเนื่อง ${streakCount} วัน`}
                                    >
                                      <Flame size={11} className="fill-current text-orange-500" />
                                      {streakCount}
                                    </span>
                                  )}
                                  {unread > 0 && (
                                    <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                                      {unread > 99 ? '99+' : unread}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </aside>

      {/* Right Pane: Active Chat Thread or Desktop Empty Placeholder */}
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
            conversation={activeRoom}
            onBack={() => {
              setActiveRoomId(null);
              void loadRooms(false);
              onBadgesRefresh?.();
            }}
            onReadMarked={() => onBadgesRefresh?.()}
            onMessageSent={(newMsgText) => {
              setRooms((current) =>
                current?.map((r) =>
                  r.id === activeRoom.id
                    ? {
                        ...r,
                        lastMessage: newMsgText,
                        lastMessageAt: Date.now(),
                        lastMessageId: 'temp_local',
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
            <h2 className="text-base font-black text-foreground">เลือกห้องแชตทางด้านซ้าย</h2>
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
// CHAT ROOM UI
// -------------------------------------------------------------

function KeyRecoveryBanner({ userId, onRecovered }: { userId: string; onRecovered: () => void }) {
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
    <form
      onSubmit={submit}
      className="mx-auto flex w-full max-w-md flex-col gap-2 rounded-2xl border border-primary/30 bg-primary/5 p-3 text-xs"
    >
      <p className="font-bold text-foreground">กู้คืนกุญแจแชตด้วย PIN</p>
      <p className="text-muted-foreground">
        ข้อความบางส่วนถูกเข้ารหัสด้วยกุญแจจากมือถือ กรอก PIN 6 หลักที่ตั้งไว้บนมือถือเพื่อปลดล็อกข้อความเก่า
      </p>
      <div className="flex gap-2">
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          placeholder="PIN 6 หลัก"
          aria-label="PIN กู้คืนกุญแจ"
          className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <button
          type="submit"
          disabled={busy || pin.length !== 6}
          className="rounded-xl bg-primary px-3 py-2 font-semibold text-primary-foreground disabled:opacity-50"
        >
          {busy ? 'กำลังกู้คืน…' : 'กู้คืน'}
        </button>
      </div>
      {message && <p role="alert" className="text-destructive">{message}</p>}
    </form>
  );
}
function ChatRoom({
  userId,
  conversation,
  onBack,
  onReadMarked,
  onMessageSent,
}: {
  userId: string;
  conversation: Conversation;
  onBack: () => void;
  onReadMarked?: () => void;
  onMessageSent: (text: string) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [showPeerProfile, setShowPeerProfile] = useState(false);
  const [convKey, setConvKey] = useState<Uint8Array | null>(null);
  const [error, setError] = useState('');
  const [keyRecoveryNonce, setKeyRecoveryNonce] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const peerId = conversation.participants.find((id) => id !== userId) ?? '';
  const peer = conversation.participantProfiles?.[peerId];
  const peerName = peer?.nickname || peer?.name || 'เพื่อน';
  const peerAvatarRaw = peer?.avatarUri || peer?.photoURL || peer?.gallery?.[0];
  const streakCount = conversation.streak?.count ?? 0;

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
        const rawMsgs = res.messages ?? [];
        const decrypted = rawMsgs.map((m) => {
          const dec = decryptMessage(m, key);
          return { ...m, text: dec.text, decryptionFailed: dec.failed };
        });

        setMessages(decrypted);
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
        setMessages((res.messages ?? []).map((m) => {
          const dec = decryptMessage(m, convKey);
          return { ...m, text: dec.text, decryptionFailed: dec.failed };
        }));
      } catch {
        // Next poll retries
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
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (textToSend: string) => {
    const text = textToSend.trim();
    if (!text || sending || isRoomClosed(conversation)) return;

    setSending(true);
    setError('');
    try {
      const identity = getOrCreateWebIdentity(userId);
      let activeKey = convKey;

      if (!activeKey) {
        activeKey = await ensureConversationKey(conversation, userId, identity);
        setConvKey(activeKey);
      }

      if (!activeKey) {
        throw new Error('ไม่สามารถสร้างกุญแจเข้ารหัสสำหรับห้องแชตนี้ได้');
      }

      const { nonce, ciphertext } = encryptMessage(text, activeKey);
      const messageId = crypto.randomUUID();

      await rpc('chatSend', {
        conversationId: conversation.id,
        messageId,
        encrypted: true,
        encryptionVersion: 1,
        nonce,
        ciphertext,
        clientSentAt: Date.now(),
        meta: {},
      });

      const optimisticMsg: Message = {
        id: messageId,
        senderId: userId,
        createdAt: Date.now(),
        text,
        encrypted: true,
      };

      setMessages((prev) => [...prev, optimisticMsg]);
      setInputText('');
      onMessageSent(text);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSending(false);
    }
  };

  const icebreakers = useMemo(() => buildIcebreakers(peer || {}), [peer]);

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-background" role="region" aria-label={`ห้องแชตกับ ${peerName}`}>
      {/* Center Thread Column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Room Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-border bg-card/90 px-3 py-2.5 backdrop-blur pt-[calc(env(safe-area-inset-top)+8px)] min-[900px]:px-5 min-[900px]:pt-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="grid size-9 shrink-0 place-items-center rounded-full text-foreground hover:bg-muted active:scale-95 md:hidden"
              aria-label="กลับ"
            >
              <ChevronLeft size={22} />
            </button>

            <button
              type="button"
              onClick={() => setShowPeerProfile((v) => !v)}
              className="flex min-w-0 items-center gap-2.5 rounded-full p-1 text-left transition hover:bg-muted/60 active:scale-98"
            >
              <div className="relative shrink-0">
                <div className="size-10 overflow-hidden rounded-full">
                  <PeerAvatarImage
                    url={peerAvatarRaw}
                    name={peerName}
                    className="size-10 rounded-full object-cover"
                    fallbackClassName="flex size-10 items-center justify-center rounded-full bg-muted text-sm font-bold text-muted-foreground"
                  />
                </div>
                {peer?.isFaceVerified && (
                  <div className="absolute -bottom-0.5 -right-0.5 rounded-full bg-primary p-0.5 text-primary-foreground shadow">
                    <ShieldCheck size={10} />
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-bold text-foreground">{peerName}</span>
                  {streakCount > 0 && (
                    <span className="flex items-center text-xs font-bold text-orange-500">
                      <Flame size={12} className="fill-current" />
                      {streakCount}
                    </span>
                  )}
                </div>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {peer?.faculty ? `${peer.faculty} · ` : ''}คลิกเพื่อดูโปรไฟล์
                </span>
              </div>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <SafetyMenu
              target={{
                userId: peerId,
                name: peerName,
                conversationId: conversation.id,
                canUnmatch: true,
                onDone: () => onBack(),
              }}
            />
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[10px] font-bold text-secondary-foreground">
              <Lock size={11} />
              E2EE
            </span>
            <button
              type="button"
              onClick={() => setShowPeerProfile((v) => !v)}
              aria-expanded={showPeerProfile}
              aria-label={showPeerProfile ? 'ซ่อนโปรไฟล์คู่สนทนา' : 'ดูโปรไฟล์คู่สนทนา'}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted"
            >
              <span className="hidden min-[1360px]:inline-flex items-center gap-1">
                {showPeerProfile ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
                โปรไฟล์
              </span>
              <span className="inline-flex min-[1360px]:hidden items-center gap-1">
                <User size={14} />
                โปรไฟล์
              </span>
            </button>
          </div>
        </header>

        {/* Messages Thread */}
        <div
          role="log"
          aria-label="ประวัติข้อความ"
          className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 min-[900px]:p-6 scrollbar-subtle"
        >
          {error && (
            <div className="rounded-xl bg-destructive/10 p-3 text-center text-xs text-destructive">
              {error}
            </div>
          )}

          <MeetupBanner userId={userId} conversation={conversation} peerId={peerId} />

          {messages.some((m) => m.decryptionFailed) && (
            <KeyRecoveryBanner userId={userId} onRecovered={() => setKeyRecoveryNonce((n) => n + 1)} />
          )}

          {loading ? (
            <p className="p-8 text-center text-xs text-muted-foreground">กำลังโหลดข้อความ…</p>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="relative mb-3">
                <div className="size-20 overflow-hidden rounded-full shadow-md">
                  <PeerAvatarImage
                    url={peerAvatarRaw}
                    name={peerName}
                    className="size-20 rounded-full object-cover"
                    fallbackClassName="flex size-20 items-center justify-center rounded-full bg-muted text-2xl font-bold text-muted-foreground"
                  />
                </div>
                {peer?.isFaceVerified && (
                  <div className="absolute bottom-0 right-0 rounded-full bg-primary p-1 text-primary-foreground shadow">
                    <ShieldCheck size={14} />
                  </div>
                )}
              </div>
              <h3 className="text-base font-bold">แมตช์กับ {peerName} แล้ว!</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                เริ่มต้นบทสนทนาด้วยข้อความทักทายด้านล่าง
              </p>

              <div className="mt-6 flex max-w-md flex-wrap justify-center gap-2">
                {icebreakers.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void handleSend(chip)}
                    disabled={sending}
                    className="rounded-full border border-primary/20 bg-primary/5 px-3.5 py-1.5 text-xs font-medium text-primary transition hover:bg-primary/10 active:scale-95 disabled:opacity-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-3xl flex-col space-y-3">
              {messages.map((m) => {
                const isMe = m.senderId === userId;
                return (
                  <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[78%] min-[900px]:max-w-[68%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                        isMe
                          ? 'rounded-br-sm bg-primary text-primary-foreground'
                          : 'rounded-bl-sm border border-border bg-card text-foreground'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words leading-relaxed">{m.text}</p>
                    </div>
                    <span className="mt-1 px-1 text-[10px] text-muted-foreground">
                      {formatChatTime(m.createdAt)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Composer */}
        {isRoomClosed(conversation) ? (
          <footer className="shrink-0 border-t border-border bg-card/95 p-4 text-center text-sm text-muted-foreground">
            ไม่สามารถส่งข้อความได้เนื่องจากยกเลิกการแมตช์แล้ว ต้องแมตช์กันใหม่อีกครั้งจึงจะสนทนาต่อได้
          </footer>
        ) : (
        <footer className="shrink-0 border-t border-border bg-card/95 p-3 pb-[calc(env(safe-area-inset-bottom)+8px)] backdrop-blur min-[900px]:px-6 min-[900px]:py-3.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend(inputText);
            }}
            className="mx-auto flex w-full max-w-3xl items-center gap-2.5"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={`ส่งข้อความถึง ${peerName}…`}
              className="flex-1 rounded-full border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || sending}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow transition active:scale-95 disabled:opacity-40"
              aria-label="ส่งข้อความ"
            >
              <Send size={18} />
            </button>
          </form>
        </footer>
        )}
      </div>

      {/* Right Peer Inspector: Docked Panel on Wide Desktop (>= 1360px) or Modal (< 1360px) */}
      {showPeerProfile && (
        <PeerProfileInspector
          peerId={peerId}
          fallbackProfile={peer}
          onClose={() => setShowPeerProfile(false)}
        />
      )}
    </div>
  );
}

// -------------------------------------------------------------
// PEER FULL PROFILE INSPECTOR (SIDE DRAWER ON WIDE DESKTOP / MODAL ON SMALLER VIEWPORTS)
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
            {p?.age ? <span className="ml-1.5 text-lg font-normal text-muted-foreground">{p.age}</span> : null}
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
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">เกี่ยวกับฉัน</h4>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-foreground">{p.bio}</p>
        </div>
      )}

      {cards.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">สิ่งที่สนใจ</h4>
          {cards.map(([key, items]) => {
            const cardDef = getInterestCard(key);
            const labels = items
              .map((item) => (typeof item === 'string' ? item : (item as { title?: string })?.title || ''))
              .filter(Boolean);

            return (
              <div key={key} className="rounded-2xl border border-border bg-card p-3.5">
                <h5 className="text-xs font-bold text-foreground">{cardDef?.title || key}</h5>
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
      {/* Wide Desktop Docked Right Column (>= 1360px) */}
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
        <div className="min-h-0 flex-1 overflow-y-auto p-4 scrollbar-subtle">{body}</div>
      </aside>

      {/* Modal Overlay (< 1360px) */}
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
            <h2 className="text-base font-bold text-foreground">โปรไฟล์ของ {name}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิด"
              className="grid size-8 place-items-center rounded-full bg-muted text-foreground hover:bg-muted/80"
            >
              <X size={18} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5 scrollbar-subtle">{body}</div>
        </div>
      </div>
    </>
  );
}

type Appointment = { id: string; hostId: string; guestId: string; status: string; meetup?: Meetup | null; scheduledFor?: number | null };

function MeetupBanner({ userId, conversation, peerId }: { userId: string; conversation: Conversation; peerId: string }) {
  const [meetup, setMeetup] = useState<Meetup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const accepted = (conversation.meetupAcceptedUsers || []).includes(userId);

  const peerMeetup = conversation.participantProfiles?.[peerId]?.meetup ?? null;

  useEffect(() => {
    let active = true;
    void rpc<{ appointments?: Appointment[] }>('listAppointments', {})
      .then((res) => {
        if (!active) return;
        const found = (res.appointments ?? []).find(
          (item) => item.status === 'active' && item.hostId === peerId && item.guestId === userId,
        );
        setMeetup(found?.meetup ?? peerMeetup);
      })
      .catch(() => {
        if (active) setMeetup(peerMeetup);
      });
    return () => {
      active = false;
    };
  }, [conversation.id, peerId, userId, accepted, peerMeetup]);

  if (!meetup || !meetup.name) return null;
  const expired = isMeetupExpired(meetup);
  const cancel = canCancelMeetup(meetup);
  const disabled = busy || (!accepted && expired) || (accepted && !cancel.allowed);

  const onToggle = async () => {
    if (disabled) return;
    setBusy(true);
    setError('');
    try {
      const identity = getOrCreateWebIdentity(userId);
      const key = await ensureConversationKey(conversation, userId, identity);
      if (!key) throw new Error('ไม่สามารถเปิดกุญแจของห้องแชตนี้ได้');
      await toggleMeetupAcceptance({
        conversationId: conversation.id,
        hostUserId: peerId,
        spotName: meetup.name,
        conversationKey: key,
        shouldAccept: !accepted,
      });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const scheduleText = meetup.scheduledAt || (meetup.schedule?.date && meetup.schedule?.startTime
    ? `${meetup.schedule.date} · ${meetup.schedule.startTime}${meetup.schedule.endTime ? `–${meetup.schedule.endTime}` : ''}`
    : '');

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 rounded-2xl border border-primary/30 bg-primary/5 p-3.5 text-sm">
      <p className="text-[11px] font-bold uppercase tracking-wider text-primary">นัดหมาย</p>
      <p className="font-bold text-foreground">{meetup.name}</p>
      {scheduleText && <p className="text-xs text-muted-foreground">{scheduleText}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <button
        type="button"
        onClick={() => void onToggle()}
        disabled={disabled}
        className={`self-start rounded-full px-4 py-2 text-xs font-bold transition active:scale-95 disabled:opacity-40 ${accepted ? 'border border-border bg-card text-foreground' : 'bg-primary text-primary-foreground'}`}
      >
        {busy ? 'กำลังบันทึก…' : accepted ? 'ยกเลิกการตอบรับ' : expired ? 'นัดนี้เลยเวลาแล้ว' : 'ตอบรับนัดหมาย'}
      </button>
    </div>
  );
}