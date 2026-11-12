import { SkeletonLines } from '@/components/ui/skeleton';
import { useMemo, useState } from 'react';
import { Flame, Heart, LogOut, MapPin, MessageCircle, Moon, ShieldCheck, Sparkles, Sun, Users } from 'lucide-react';
import type { Conversation, Profile } from './ChatTab';
import { presenceView, type PresenceMap } from './presence';
import { isRoomClosed, profileImageUrl } from './shared';

export type AppTab = 'home' | 'likes' | 'chat' | 'places' | 'profile';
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
  onSignOut,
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
  /** Status of the other person per conversation id. */
  presence?: PresenceMap;
}) {
  const online = (roomId: string) => presenceView(presence?.records[roomId], presence?.offset).isOnline;
  const [pane, setPane] = useState<Pane>('matches');

  const { newMatches, chats, unreadTotal } = useMemo(() => {
    const matches: Conversation[] = [];
    const active: Conversation[] = [];
    let unread = 0;
    for (const room of conversations ?? []) {
      if (isRoomClosed(room)) continue;
      unread += room.unreadCounts?.[userId] ?? 0;
      if (!room.lastMessageId && !room.lastMessageAt) matches.push(room);
      else active.push(room);
    }
    matches.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    active.sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0));
    return { newMatches: matches, chats: active, unreadTotal: unread };
  }, [conversations, userId]);

  const headerButton =
    'relative grid size-9 shrink-0 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';

  return (
    <aside
      aria-label="แถบนำทางหลักบนคอมพิวเตอร์"
      className="hidden h-dvh w-[300px] shrink-0 flex-col border-r border-border bg-card md:flex lg:w-[340px] xl:w-[372px]"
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
          <button type="button" onClick={onSignOut} aria-label="ออกจากระบบ" title="ออกจากระบบ" className={headerButton}>
            <LogOut size={16} />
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
          <div className="grid grid-cols-3 gap-2 p-3">
            {/* Likes-you tile */}
            <button
              type="button"
              onClick={() => onNavigate('likes')}
              aria-current={activeTab === 'likes' ? 'page' : undefined}
              aria-label={`มี ${likesCount} คนถูกใจคุณ`}
              className={`group relative aspect-[3/4] overflow-hidden rounded-xl text-left shadow-sm ring-2 transition hover:-translate-y-0.5 hover:shadow-md ${
                activeTab === 'likes' ? 'ring-coral' : 'ring-transparent'
              }`}
            >
              {likePreview ? (
                <img src={likePreview} alt="" className="absolute inset-0 size-full scale-125 object-cover blur-md" />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-br from-[#F47C6B]/90 via-[#E85D9A]/80 to-[#D8901B]/85" />
              <div className="relative flex h-full flex-col items-center justify-center gap-1.5 p-2 text-center text-white">
                <span className="grid size-9 place-items-center rounded-full border-2 border-white/80 bg-white/20 text-sm font-black backdrop-blur">
                  {likesCount > 99 ? '99+' : likesCount}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold leading-tight">
                  <Heart size={11} className="fill-current" />
                  ถูกใจคุณ
                </span>
              </div>
            </button>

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

            {conversations !== null && newMatches.length === 0 && (
              <div className="col-span-2 flex flex-col justify-center gap-1 rounded-xl border border-dashed border-border p-3">
                <Sparkles size={18} className="text-primary" />
                <p className="text-xs font-bold text-foreground">เริ่มปัดเพื่อหาคู่แมตช์</p>
                <p className="text-[11px] leading-snug text-muted-foreground">
                  เมื่อถูกใจกันทั้งสองฝ่าย เพื่อนใหม่จะมาอยู่ตรงนี้
                </p>
              </div>
            )}
          </div>
        ) : (
          <ul className="py-1">
            {conversations === null && (
              <li className="p-4"><SkeletonLines lines={4} /></li>
            )}
            {conversations !== null && chats.length === 0 && (
              <li className="flex flex-col items-center gap-2 p-8 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
                  <MessageCircle size={22} />
                </span>
                <p className="text-sm font-bold text-foreground">ยังไม่มีข้อความ</p>
                <p className="text-xs text-muted-foreground">ทักคู่แมตช์ของคุณในแท็บแมตช์เพื่อเริ่มคุย</p>
              </li>
            )}
            {chats.map((room) => {
              const peer = peerOf(room, userId);
              const name = peerName(peer);
              const unread = room.unreadCounts?.[userId] ?? 0;
              const selected = activeTab === 'chat' && room.id === activeRoomId;
              const mine = room.lastMessageSenderId === userId;
              const streak = room.streak?.count ?? 0;
              return (
                <li key={room.id}>
                  <button
                    type="button"
                    onClick={() => onOpenRoom(room.id)}
                    aria-current={selected ? 'true' : undefined}
                    className={`relative flex w-full items-center gap-3 px-4 py-2.5 text-left transition ${
                      selected ? 'bg-primary/10' : 'hover:bg-muted/70'
                    }`}
                  >
                    {selected && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-primary" aria-hidden />}
                    <span className="relative shrink-0">
                      <Photo src={peerPhoto(peer)} name={name} className="size-14 rounded-full" />
                      {online(room.id) && (
                        <span className="absolute right-0 top-0.5 size-3.5 rounded-full bg-[#45D1A1] ring-[3px] ring-card" aria-label="ออนไลน์" />
                      )}
                      {peer?.isFaceVerified && (
                        <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-primary p-0.5 text-white shadow">
                          <ShieldCheck size={10} />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-extrabold text-foreground">{name}</span>
                        {streak > 0 && (
                          <span className="inline-flex shrink-0 items-center text-[11px] font-bold text-orange-500">
                            <Flame size={11} className="fill-current" />
                            {streak}
                          </span>
                        )}
                      </span>
                      <span
                        className={`mt-0.5 block truncate text-xs ${
                          unread > 0 ? 'font-bold text-foreground' : 'text-muted-foreground'
                        }`}
                      >
                        {mine ? 'คุณ: ' : ''}
                        {room.lastMessage || 'ข้อความเข้ารหัส'}
                      </span>
                    </span>
                    {unread > 0 && (
                      <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-coral px-1.5 text-[10px] font-black text-white">
                        {unread > 99 ? '99+' : unread}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
