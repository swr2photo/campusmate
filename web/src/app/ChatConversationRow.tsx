import { useEffect, useRef, useState } from 'react';
import { BellOff, CheckCheck, CircleDot, MoreHorizontal, Pin, PinOff, ShieldCheck, Trash2 } from 'lucide-react';
import { PeerAvatarImage } from './ChatMessageBubble';
import { ChatStreakBadge } from './ChatStreakUI';
import {
  chatReadStatus,
  formatInboxTime,
  getConversationSettings,
  getConversationUnreadCount,
  isConversationUnread,
  truncateChatName,
  type ChatConversation,
} from './chatMobileUtils';

export function ChatConversationRow({
  room,
  userId,
  isOnline,
  selected,
  onSelect,
  onTogglePin,
  onToggleUnread,
  onDeleteRoom,
}: {
  room: ChatConversation;
  userId: string;
  isOnline: boolean;
  selected?: boolean;
  onSelect: () => void;
  onTogglePin?: (room: ChatConversation, nextPinned: boolean) => Promise<void> | void;
  onToggleUnread?: (room: ChatConversation, nextUnread: boolean) => Promise<void> | void;
  onDeleteRoom?: (room: ChatConversation) => Promise<void> | void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) {
      setConfirmDelete(false);
      return;
    }
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const peerId = room.participants.find((id) => id !== userId) ?? '';
  const peer = room.participantProfiles?.[peerId];
  const name = peer?.nickname || peer?.name || 'เพื่อนใหม่';
  const avatar = peer?.avatarUri || peer?.photoURL || peer?.avatarUrl || peer?.gallery?.[0];
  const settings = getConversationSettings(room, userId);
  const unread = isConversationUnread(room, userId);
  const unreadCount = getConversationUnreadCount(room, userId);
  const mine = room.lastMessageSenderId === userId;
  const readStatus = mine ? chatReadStatus(room, userId) : '';
  const rawPreview = room.lastMessage || 'เปิดแชตเพื่ออ่านข้อความ';
  const previewText =
    rawPreview === '[ข้อความที่เข้ารหัส]' || rawPreview === 'ข้อความที่เข้ารหัส'
      ? 'เปิดแชตเพื่ออ่านข้อความ'
      : rawPreview;
  const hasActions = Boolean(onTogglePin || onToggleUnread || onDeleteRoom);

  const runAction = async (action?: () => Promise<void> | void) => {
    if (!action || busy) return;
    setBusy(true);
    try {
      await action();
      setMenuOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`group relative flex items-center transition ${
        selected
          ? 'bg-primary/10'
          : settings.isPinned
          ? 'bg-indigo-500/[0.06] hover:bg-indigo-500/[0.11] dark:bg-indigo-400/[0.08]'
          : 'hover:bg-muted/70'
      }`}
    >
      {selected ? (
        <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-primary" aria-hidden="true" />
      ) : settings.isPinned ? (
        <span className="absolute inset-y-2.5 left-0 w-[3px] rounded-r-full bg-indigo-500 dark:bg-indigo-400" aria-hidden="true" />
      ) : null}

      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left active:bg-muted/80"
      >
        <div className="relative shrink-0">
          <PeerAvatarImage
            url={avatar}
            name={name}
            className="size-14 rounded-full object-cover shadow-2xs ring-1 ring-border"
            fallbackClassName="grid size-14 place-items-center rounded-full bg-gradient-to-br from-primary/20 to-coral/20 text-lg font-black text-foreground/75"
          />
          {isOnline && (
            <span
              className="absolute right-0 top-0.5 size-3.5 rounded-full bg-[#45D1A1] ring-[3px] ring-card"
              aria-label="ออนไลน์"
            />
          )}
          {peer?.isFaceVerified && (
            <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-primary p-0.5 text-white shadow">
              <ShieldCheck size={10} />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[15px] font-extrabold text-foreground" title={name}>{truncateChatName(name)}</span>
              {settings.isPinned && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-indigo-500/14 px-1.5 py-[1px] text-[10px] font-extrabold text-indigo-600 dark:text-indigo-300">
                  <Pin size={9} className="fill-current" />
                  <span>ปักหมุด</span>
                </span>
              )}
              {settings.isMuted && (
                <BellOff size={12} className="shrink-0 text-muted-foreground" aria-label="ปิดเสียงแจ้งเตือน" />
              )}
              <ChatStreakBadge compact streak={room.streak} />
            </div>
            <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
              {formatInboxTime(room.lastMessageAt)}
            </span>
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-2">
            <p
              className={`truncate text-[13px] ${
                unread ? 'font-bold text-foreground' : 'text-muted-foreground'
              }`}
            >
              {mine ? 'คุณ: ' : ''}
              {previewText}
            </p>

            <div className="flex shrink-0 items-center gap-1.5">
              {unreadCount > 0 ? (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[10px] font-extrabold text-primary-foreground">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              ) : unread ? (
                <span
                  aria-label="ยังไม่อ่าน"
                  className="size-2.5 rounded-full bg-indigo-500 dark:bg-indigo-400"
                />
              ) : readStatus ? (
                <span className="hidden text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400 sm:inline">
                  {readStatus}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </button>

      {hasActions && (
        <div ref={menuRef} className="relative pr-2">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            aria-label={`ตัวเลือกแชต ${name}`}
            aria-expanded={menuOpen}
            className={`grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground ${
              menuOpen ? 'opacity-100 bg-muted' : 'opacity-65 group-hover:opacity-100 sm:opacity-0'
            }`}
          >
            <MoreHorizontal size={16} />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label={`จัดการห้องแชต ${name}`}
              onClick={(e) => e.stopPropagation()}
              className="absolute right-2 top-9 z-40 w-56 overflow-hidden rounded-2xl border border-border bg-card/95 py-1 text-xs font-semibold text-foreground shadow-xl backdrop-blur-xl"
            >
              {onTogglePin && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => void runAction(() => onTogglePin(room, !settings.isPinned))}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-muted disabled:opacity-50"
                >
                  {settings.isPinned ? (
                    <PinOff size={15} className="text-indigo-500" />
                  ) : (
                    <Pin size={15} className="text-indigo-500" />
                  )}
                  <span>{settings.isPinned ? 'เลิกปักหมุด' : 'ปักหมุดแชตไว้ด้านบน'}</span>
                </button>
              )}

              {onToggleUnread && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => void runAction(() => onToggleUnread(room, !unread))}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-muted disabled:opacity-50"
                >
                  {unread ? (
                    <CheckCheck size={15} className="text-primary" />
                  ) : (
                    <CircleDot size={15} className="text-primary" />
                  )}
                  <span>
                    {unread ? 'ทำเครื่องหมายว่าอ่านแล้ว' : 'ทำเครื่องหมายว่ายังไม่อ่าน'}
                  </span>
                </button>
              )}

              {onDeleteRoom && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => {
                    if (!confirmDelete) {
                      setConfirmDelete(true);
                      return;
                    }
                    void runAction(() => onDeleteRoom(room));
                  }}
                  className="flex w-full items-center gap-2.5 border-t border-border/70 px-3.5 py-2.5 text-left text-[#E5484D] hover:bg-destructive/10 disabled:opacity-50"
                >
                  <Trash2 size={15} />
                  <span>{confirmDelete ? 'แตะอีกครั้งเพื่อยืนยันการลบ' : 'ลบห้องสนทนา'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
