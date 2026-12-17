import { SkeletonLines } from '@/components/ui/skeleton';
import { useMemo, useState } from 'react';
import { ChevronRight, Heart, MapPin, MessageCircle, Moon, Search, Settings, ShieldCheck, Sparkles, Sun, Users, X } from 'lucide-react';
import { Mascot } from '@/components/mascot';
import { rpc } from './api';
import { ChatConversationRow } from './ChatConversationRow';
import { FilterSegment } from './ChatMeetupAndSettings';
import {
  filterInboxConversations,
  getConversationSettings,
  isConversationUnread,
} from './chatMobileUtils';
import type { Conversation, Profile } from './ChatTab';
import { presenceView, type PresenceMap } from './presence';
import { isRoomClosed, profileImageUrl } from './shared';

export type AppTab = 'home' | 'likes' | 'chat' | 'places' | 'profile' | 'settings';
type Pane = 'matches' | 'messages';

function peerOf(room: Conversation, userId: string): Profile | undefined {
  const peerId = room.participants.find((id) => id !== userId) ?? '';
  return room.participantProfiles?.[peerId];
}

function peerName(peer?: Profile) {
  return peer?.nickname || peer?.name || 'เพื่อนใหม่';
}

function peerPhoto(peer?: Profile) {
  return profileImageUrl(peer?.avatarUri || peer?.photoURL || peer?.avatarUrl || peer?.gallery?.[0]);
}

function Photo({ src, name, className }: { src?: string; name: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className={`${className} grid place-items-center bg-gradient-to-br from-primary/25 to-coral/25 font-black text-foreground/70`}>
        {name.slice(0, 1).toUpperCase()}
      </div>
    );
  }
  return <img src={src} alt="" className={`${className} object-cover`} onError={() => setFailed(true)} />;
}

/** Desktop left rail in the style of web swipe apps: profile header, then matches / messages. */
export function AppSidebar({
  userId,
  displayTitle,
  subtitle,
  avatar,
  isFaceVerified,
  conversations,
  likesCount,
  likePreview,
  activeTab,
  activeRoomId,
  darkMode,
  onNavigate,
  onOpenRoom,
  onToggleTheme,
  onSignOut: _onSignOut,
  onConversationsRefresh,
  presence,
}: {
  userId: string;
  displayTitle: string;
  subtitle: string;
  avatar?: string;
  isFaceVerified?: boolean;
  conversations: Conversation[] | null;
  likesCount: number;
  likePreview?: string;
  activeTab: AppTab;
  activeRoomId: string | null;
  darkMode: boolean;
  onNavigate: (tab: AppTab) => void;
  onOpenRoom: (roomId: string) => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
  onConversationsRefresh?: () => void;
  /** Status of the other person per conversation id. */
  presence?: PresenceMap;
}) {
  const online = (roomId: string) => presenceView(presence?.records[roomId], presence?.offset).isOnline;
  const [pane, setPane] = useState<Pane>('matches');
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const { newMatches, chats, unreadTotal } = useMemo(() => {
    const matches: Conversation[] = [];
    const active: Conversation[] = [];
    let unread = 0;
    for (const room of conversations ?? []) {
      if (isRoomClosed(room)) continue;
      if (getConversationSettings(room, userId).isHidden) continue;
      if (isConversationUnread(room, userId)) unread += 1;
      if (!room.lastMessageId && !room.lastMessageAt) matches.push(room);
      else active.push(room);
    }
    matches.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    return { newMatches: matches, chats: active, unreadTotal: unread };
  }, [conversations, userId]);

  const visibleChats = useMemo(
    () => filterInboxConversations(chats, userId, filterMode, searchQuery),
    [chats, userId, filterMode, searchQuery],
  );

  const filterTabs = useMemo(
    () => [
      { id: 'all' as const, label: 'ทั้งหมด' },
      { id: 'unread' as const, label: 'ยังไม่อ่าน', badgeCount: unreadTotal },
    ],
    [unreadTotal],
  );

  const handleTogglePin = async (room: Conversation, nextPinned: boolean) => {
    await rpc('chatSettings', { conversationId: room.id, settings: { isPinned: nextPinned } });
    onConversationsRefresh?.();
  };

  const handleToggleUnread = async (room: Conversation, nextUnread: boolean) => {
    if (nextUnread) {
      await rpc('chatSettings', { conversationId: room.id, settings: { markedUnread: true } });
    } else {
      await rpc('chatMarkRead', { conversationId: room.id });
      if (getConversationSettings(room, userId).markedUnread) {
        await rpc('chatSettings', { conversationId: room.id, settings: { markedUnread: false } });
      }
    }
    onConversationsRefresh?.();
  };

  const headerButton =
    'relative grid size-9 shrink-0 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';

  return (
    <aside
      aria-label="แถบนำทางหลักบนคอมพิวเตอร์"
      className="hidden h-(--cm-app-h) w-[300px] shrink-0 flex-col border-r border-border bg-card md:flex lg:w-[340px] xl:w-[372px]"
    >
      {/* Gradient profile header */}
      <div className="flex h-[76px] shrink-0 items-center gap-2 bg-gradient-to-r from-[#2259A6] via-primary to-[#3986E8] px-4 text-white">
        <button
          type="button"
          onClick={() => onNavigate('profile')}
          aria-current={activeTab === 'profile' ? 'page' : undefined}
          title="โปรไฟล์ของฉัน"
          className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-full py-1 pl-1 pr-3 text-left transition hover:bg-white/10 ${
            activeTab === 'profile' ? 'bg-white/15' : ''
          }`}
        >
          <span className="relative shrink-0">
            <Photo src={avatar} name={displayTitle} className="size-10 rounded-full ring-2 ring-white/80" />
            {isFaceVerified && (
              <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-0.5 text-primary shadow">
                <ShieldCheck size={10} />
              </span>
            )}
          </span>
          <span className="hidden min-w-0 lg:block">
            <span className="block truncate text-sm font-extrabold leading-tight">{displayTitle}</span>
            <span className="block truncate text-[11px] font-semibold text-white/75">{subtitle}</span>
          </span>
        </button>

        <nav aria-label="เมนูหลัก" className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            aria-label="หาเพื่อน"
            title="หาเพื่อน"
            aria-current={activeTab === 'home' ? 'page' : undefined}
            className={`${headerButton} ${activeTab === 'home' ? 'bg-white text-primary hover:bg-white' : ''}`}
          >
            <Users size={17} strokeWidth={2.4} />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('places')}
            aria-label="กิจกรรม"
            title="กิจกรรมและจุดนัดพบ"
            aria-current={activeTab === 'places' ? 'page' : undefined}
            className={`${headerButton} ${activeTab === 'places' ? 'bg-white text-primary hover:bg-white' : ''}`}
          >
            <MapPin size={17} strokeWidth={2.4} />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
            title={darkMode ? 'โหมดสว่าง' : 'โหมดมืด'}
            className={headerButton}
          >
            {darkMode ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            aria-label="การตั้งค่า"
            title="การตั้งค่า"
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            className={`${headerButton} ${activeTab === 'settings' ? 'bg-white text-primary hover:bg-white' : ''}`}
          >
            <Settings size={17} strokeWidth={2.4} />
          </button>
        </nav>
      </div>

      {/* Matches / Messages switcher */}
      <div role="tablist" aria-label="แมตช์และข้อความ" className="flex shrink-0 gap-6 border-b border-border px-5">
        {(
          [
            ['matches', 'แมตช์', newMatches.length],
            ['messages', 'ข้อความ', unreadTotal],
          ] as const
        ).map(([key, label, count]) => {
          const active = pane === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPane(key)}
              className={`relative flex items-center gap-1.5 py-3.5 text-sm font-extrabold transition ${
                active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
              {count > 0 && (
                <span
                  className={`grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-black text-white ${
                    key === 'messages' ? 'bg-coral' : 'bg-primary'
                  }`}
                >
                  {count > 99 ? '99+' : count}
                </span>
              )}
              <span
                className={`absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-primary transition-opacity ${
                  active ? 'opacity-100' : 'opacity-0'
                }`}
              />
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-subtle">
        {pane === 'matches' ? (
          <div className="space-y-3 p-3">
            {/* Likes-you feature card */}
            <button
              type="button"
              onClick={() => onNavigate('likes')}
              aria-current={activeTab === 'likes' ? 'page' : undefined}
              aria-label={`มี ${likesCount} คนถูกใจคุณ`}
              className={`group relative flex w-full items-center gap-3 overflow-hidden rounded-2xl p-3.5 text-left text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                activeTab === 'likes'
                  ? 'ring-2 ring-coral ring-offset-2 ring-offset-background'
                  : 'ring-1 ring-white/20'
              }`}
            >
              {likePreview ? (
                <img src={likePreview} alt="" className="absolute inset-0 size-full scale-125 object-cover blur-md" />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-r from-[#F47C6B]/95 via-[#E85D9A]/90 to-[#E59B28]/90" />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-5 -top-6 size-20 rounded-full bg-white/20 blur-xl"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-7 left-10 size-16 rounded-full bg-amber-300/25 blur-lg"
              />

              <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/40 bg-white/20 shadow-inner backdrop-blur-sm">
                {likePreview ? (
                  <img src={likePreview} alt="" className="size-full scale-110 object-cover blur-[4px]" />
                ) : (
                  <Heart size={19} className="fill-white/95 text-white drop-shadow-xs" />
                )}
                {likesCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1 top-1 size-2 rounded-full bg-amber-300 ring-2 ring-[#E85D9A] animate-pulse"
                  />
                )}
              </span>

              <span className="relative min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="text-[13.5px] font-extrabold tracking-tight text-white">ถูกใจคุณ</span>
                  <span className="inline-flex min-w-[22px] items-center justify-center rounded-full bg-white/25 px-2 py-0.5 text-[11px] font-black leading-none text-white backdrop-blur-sm">
                    {likesCount > 99 ? '99+' : likesCount}
                  </span>
                </span>
                <span className="mt-0.5 block truncate text-[11.5px] font-medium text-white/90">
                  {likesCount > 0 ? 'มีเพื่อนรอคุณตอบรับ · แตะเพื่อเปิดดู' : 'คนที่แอบถูกใจคุณจะแสดงตรงนี้'}
                </span>
              </span>

              <span className="relative grid size-7 shrink-0 place-items-center rounded-full bg-white/20 text-white backdrop-blur-sm transition-transform duration-200 group-hover:translate-x-0.5">
                <ChevronRight size={15} />
              </span>
            </button>

            {newMatches.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-bold tracking-wide text-muted-foreground">
                    คู่แมตช์ใหม่
                  </span>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10.5px] font-extrabold text-primary">
                    {newMatches.length}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">

            {newMatches.map((room) => {
              const peer = peerOf(room, userId);
              const name = peerName(peer);
              const selected = activeTab === 'chat' && room.id === activeRoomId;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => onOpenRoom(room.id)}
                  aria-label={`เริ่มคุยกับ ${name}`}
                  className={`group relative aspect-[3/4] overflow-hidden rounded-xl bg-muted text-left shadow-sm ring-2 transition hover:-translate-y-0.5 hover:shadow-md ${
                    selected ? 'ring-primary' : 'ring-transparent'
                  }`}
                >
                  <Photo src={peerPhoto(peer)} name={name} className="absolute inset-0 size-full text-2xl" />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-6">
                    <span className="flex items-center gap-1 truncate text-xs font-extrabold text-white">
                      {online(room.id) && <span className="size-2 shrink-0 rounded-full bg-[#45D1A1] ring-2 ring-black/30" aria-label="ออนไลน์" />}
                      <span className="truncate">{name}</span>
                    </span>
                  </span>
                  <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-coral ring-2 ring-white" aria-hidden />
                </button>
              );
            })}
                </div>
              </div>
            )}

            {conversations !== null && newMatches.length === 0 && (
              <div className="relative overflow-hidden rounded-2xl border border-border/70 bg-gradient-to-b from-primary/[0.05] via-card to-card p-4 text-center shadow-xs">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-8 left-1/2 size-28 -translate-x-1/2 rounded-full bg-primary/10 blur-2xl"
                />

                {/* Visual deck stack + Mascot */}
                <div className="relative mx-auto mb-3 flex h-14 w-28 items-center justify-center">
                  <div
                    aria-hidden="true"
                    className="absolute left-2 h-11 w-9 -rotate-12 rounded-xl border border-coral/25 bg-gradient-to-br from-coral/15 to-rose-400/10 shadow-xs"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute right-2 h-11 w-9 rotate-12 rounded-xl border border-primary/25 bg-gradient-to-br from-primary/15 to-amber-400/10 shadow-xs"
                  />
                  <div className="relative z-10 grid size-12 place-items-center rounded-2xl border border-border/60 bg-card shadow-sm">
                    <Mascot mood="happy" size={38} />
                  </div>
                  <span
                    aria-hidden="true"
                    className="absolute -right-0.5 bottom-0 z-20 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground shadow-xs"
                  >
                    <Sparkles size={11} />
                  </span>
                </div>

                <p className="text-[13px] font-extrabold tracking-tight text-foreground">
                  ยังไม่มีคู่แมตช์ในตอนนี้
                </p>
                <p className="mx-auto mt-1 max-w-[230px] text-[11.5px] leading-relaxed text-muted-foreground">
                  เมื่อคุณและเพื่อนใหม่กดถูกใจกันทั้งสองฝ่าย โปรไฟล์จะมาอยู่ตรงนี้ทันที
                </p>

                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs transition hover:brightness-105 active:scale-[0.99]"
                >
                  <Sparkles size={13} />
                  เริ่มปัดเพื่อหาคู่แมตช์
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col py-2">
            {conversations !== null && chats.length > 0 && (
              <div className="space-y-2.5 border-b border-border/60 px-3 pb-3 pt-1">
                <div className="relative flex h-9 items-center rounded-full bg-muted/80 px-3">
                  <Search size={14} className="shrink-0 text-muted-foreground" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหาชื่อหรือข้อความ"
                    aria-label="ค้นหาชื่อหรือข้อความ"
                    className="min-w-0 flex-1 bg-transparent pl-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="ล้างคำค้นหา"
                      className="grid size-5 place-items-center rounded-full bg-muted-foreground/20 text-foreground"
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
                <FilterSegment tabs={filterTabs} activeId={filterMode} onChange={setFilterMode} />
              </div>
            )}

            <ul className="divide-y divide-border/35 py-1">
              {conversations === null && (
                <li className="p-4"><SkeletonLines lines={4} /></li>
              )}
              {conversations !== null && visibleChats.length === 0 && (
                <li className="flex flex-col items-center gap-2 p-8 text-center">
                  <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
                    <MessageCircle size={22} />
                  </span>
                  <p className="text-sm font-bold text-foreground">
                    {searchQuery.trim()
                      ? 'ไม่พบการสนทนาที่ค้นหา'
                      : filterMode === 'unread'
                      ? 'ไม่มีข้อความที่ยังไม่อ่าน'
                      : 'ยังไม่มีข้อความ'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {searchQuery.trim()
                      ? 'ลองค้นหาด้วยชื่อเล่นหรือข้อความอื่น'
                      : filterMode === 'unread'
                      ? 'แชตทั้งหมดถูกอ่านเรียบร้อยแล้ว'
                      : 'ทักคู่แมตช์ของคุณในแท็บแมตช์เพื่อเริ่มคุย'}
                  </p>
                </li>
              )}
              {visibleChats.map((room) => (
                <li key={room.id}>
                  <ChatConversationRow
                    room={room}
                    userId={userId}
                    isOnline={online(room.id)}
                    selected={activeTab === 'chat' && room.id === activeRoomId}
                    onSelect={() => onOpenRoom(room.id)}
                    onTogglePin={handleTogglePin}
                    onToggleUnread={handleToggleUnread}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </aside>
  );
}
