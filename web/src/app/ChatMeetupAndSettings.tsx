import { useEffect, useState, type ReactNode } from 'react';
import {
  Ban,
  BellOff,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Flag,
  Flame,
  Hand,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  UserRound,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { errorMessage, rpc } from './api';
import { ensureConversationKey, getOrCreateWebIdentity } from './crypto';
import {
  canCancelMeetup,
  isMeetupExpired,
  toggleMeetupAcceptance,
  type Meetup,
} from './meetup';
import { REPORT_REASONS } from './SafetyMenu';
import { PeerAvatarImage } from './ChatMessageBubble';
import {
  formatReadableDate,
  type ChatConversation,
  type ChatProfile,
} from './chatMobileUtils';

const MEETUP_COLLAPSE_KEY = 'campusmate_chat_meetup_collapsed';

export function FilterSegment<T extends string>({
  tabs,
  activeId,
  onChange,
}: {
  tabs: ReadonlyArray<{ id: T; label: string; badgeCount?: number }>;
  activeId: T;
  onChange: (id: T) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="ตัวกรองข้อความ"
      className="grid h-10 grid-cols-2 rounded-full bg-muted p-1"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        const count = Number(tab.badgeCount || 0);
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`flex items-center justify-center gap-1.5 rounded-full text-[13px] font-bold transition ${
              active
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <span>{tab.label}</span>
            {count > 0 && (
              <span
                className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold ${
                  active
                    ? 'bg-white/25 text-white'
                    : 'bg-coral text-white'
                }`}
              >
                {count > 99 ? '99+' : count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Matches mobile `src/components/match/MatchPairIntro.js`. */
export function MatchPairIntro({
  myProfile,
  partnerProfile,
}: {
  myProfile?: ChatProfile;
  partnerProfile?: ChatProfile;
}) {
  const myName = myProfile?.nickname || myProfile?.name || 'คุณ';
  const partnerName = partnerProfile?.nickname || partnerProfile?.name || 'เพื่อน';
  const myAvatar = myProfile?.avatarUri || myProfile?.photoURL || myProfile?.avatarUrl || myProfile?.gallery?.[0];
  const partnerAvatar =
    partnerProfile?.avatarUri ||
    partnerProfile?.photoURL ||
    partnerProfile?.avatarUrl ||
    partnerProfile?.gallery?.[0];
  const bio = typeof partnerProfile?.bio === 'string' ? partnerProfile.bio.trim() : '';

  return (
    <div className="mx-auto w-full max-w-[400px] rounded-[20px] border border-border bg-card px-5 py-6 text-center shadow-2xs">
      <div className="mb-3.5 flex items-center justify-center">
        <div className="size-[76px] overflow-hidden rounded-full bg-muted ring-[3px] ring-card shadow-xs">
          <PeerAvatarImage
            url={myAvatar}
            name={myName}
            className="size-full object-cover"
            fallbackClassName="grid size-full place-items-center bg-primary/15 text-2xl font-black text-primary"
          />
        </div>
        <div className="-ml-[18px] size-[76px] overflow-hidden rounded-full bg-muted ring-[3px] ring-card shadow-xs">
          <PeerAvatarImage
            url={partnerAvatar}
            name={partnerName}
            className="size-full object-cover"
            fallbackClassName="grid size-full place-items-center bg-coral/15 text-2xl font-black text-coral"
          />
        </div>
      </div>

      <h3 className="text-[19px] font-extrabold tracking-tight text-foreground">
        จับคู่กับ {partnerName} แล้ว
      </h3>
      <p
        className={`mt-1.5 line-clamp-3 text-[13.5px] leading-relaxed ${
          bio ? 'text-muted-foreground' : 'text-muted-foreground/75'
        }`}
      >
        {bio || 'ยังไม่มีข้อความแนะนำตัว'}
      </p>
    </div>
  );
}

/** Matches mobile `e2eeBanner` pill in `ChatRoomScreen.ios.js:2243-2266`. */
export function E2EEBanner({ pending }: { pending?: boolean }) {
  return (
    <div className="my-2 flex justify-center">
      <div
        className={`inline-flex items-center gap-2 rounded-[14px] px-3 py-1.5 text-[12px] font-medium ${
          pending
            ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
            : 'bg-muted/70 text-muted-foreground'
        }`}
      >
        <ShieldCheck size={14} className="shrink-0" />
        <span>
          {pending
            ? 'กำลังเตรียมความปลอดภัยให้แชตนี้ ส่งข้อความได้เลย'
            : 'แชตนี้เข้ารหัสแบบต้นทางถึงปลายทาง'}
        </span>
      </div>
    </div>
  );
}

/** Matches mobile empty room prompt (`ChatRoomScreen.ios.js:2290-2316`) + quick icebreakers. */
export function ChatEmptyThread({
  icebreakers,
  canSend,
  onSelectIcebreaker,
}: {
  icebreakers: string[];
  canSend: boolean;
  onSelectIcebreaker: (text: string) => void;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-8 text-center">
      <div className="mb-3 grid size-14 place-items-center rounded-full bg-muted/70 text-muted-foreground">
        <Hand size={28} />
      </div>
      <h3 className="text-[18px] font-bold text-foreground">เริ่มทักทายได้เลย</h3>
      <p className="mt-1 text-[14px] text-muted-foreground">
        ส่งข้อความแรกเพื่อเริ่มทำความรู้จักกัน
      </p>

      {icebreakers.length > 0 && canSend && (
        <div className="mt-5 flex max-w-md flex-wrap justify-center gap-2">
          {icebreakers.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectIcebreaker(prompt)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground shadow-2xs transition hover:border-primary/40 hover:bg-primary/5 active:scale-95"
            >
              <Sparkles size={12} className="shrink-0 text-primary" />
              <span>{prompt}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type AppointmentRecord = {
  id: string;
  conversationId: string;
  status?: string;
  meetup?: Meetup | null;
};

/** Exact mobile `ChatMeetupBanner` (`src/screens/ChatRoomScreen.ios.js:3889-4015`). */
export function ChatMeetupBanner({
  userId,
  conversation,
  peerId,
  visible,
  onMeetupUpdated,
}: {
  userId: string;
  conversation: ChatConversation;
  peerId: string;
  visible: boolean;
  onMeetupUpdated?: (accepted: boolean) => void;
}) {
  const [meetup, setMeetup] = useState<Meetup | null>(
    conversation.participantProfiles?.[peerId]?.meetup ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(() => {
    try {
      return localStorage.getItem(MEETUP_COLLAPSE_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const peerMeetup = conversation.participantProfiles?.[peerId]?.meetup ?? null;
  const accepted = (conversation.meetupAcceptedUsers || []).includes(userId);

  useEffect(() => {
    let active = true;
    if (peerMeetup) setMeetup(peerMeetup);
    void rpc<{ appointments?: AppointmentRecord[] }>('listAppointments', {})
      .then((res) => {
        if (!active) return;
        const found = (res.appointments ?? []).find(
          (item) => item.conversationId === conversation.id && item.status !== 'cancelled',
        );
        if (found?.meetup) setMeetup(found.meetup);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [conversation.id, peerMeetup]);

  if (!visible || !meetup) return null;

  const toggleExpand = () => {
    setExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MEETUP_COLLAPSE_KEY, next ? '0' : '1');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const maxPeople = Number(meetup.schedule?.maxPeople ?? 2) || 2;
  const acceptedCount = Math.max(
    (conversation.meetupAcceptedUsers || []).length,
    accepted ? 1 : 0,
  );
  const isFull = !accepted && acceptedCount >= maxPeople;
  const isExpired = !accepted && isMeetupExpired(meetup);
  const cancelCheck = accepted ? canCancelMeetup(meetup) : { allowed: true };
  const actionDisabled =
    busy || (!accepted && (isExpired || isFull)) || (accepted && !cancelCheck.allowed);

  const onToggleAccept = async () => {
    if (isExpired && !accepted) {
      setError('นัดหมายนี้เลยกำหนดเวลาแล้ว ไม่สามารถตอบรับได้');
      return;
    }
    if (actionDisabled) return;
    setBusy(true);
    setError('');
    try {
      const identity = getOrCreateWebIdentity(userId);
      const key = await ensureConversationKey(conversation, userId, identity);
      if (!key) throw new Error('ไม่สามารถสร้างกุญแจเข้ารหัสสำหรับนัดหมายได้');
      const nextAccepted = await toggleMeetupAcceptance({
        conversationId: conversation.id,
        hostUserId: peerId,
        spotName: meetup.name,
        conversationKey: key,
        shouldAccept: !accepted,
      });
      onMeetupUpdated?.(nextAccepted);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const dateLabel = meetup.schedule?.date ? formatReadableDate(meetup.schedule.date) : '';
  const timeRange =
    meetup.schedule?.startTime && meetup.schedule?.endTime
      ? `${meetup.schedule.startTime}–${meetup.schedule.endTime} น.`
      : '';

  return (
    <div className="mx-3 mt-2 mb-1 shrink-0 rounded-[16px] border border-border bg-card px-3 py-2.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
            <MapPin size={14} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-primary">นัดหมาย</span>
              {isFull ? (
                <span className="rounded-full bg-[#FF453A]/15 px-1.5 py-[1px] text-[9px] font-extrabold text-[#FF453A]">
                  เต็ม
                </span>
              ) : (
                <span className="rounded-full bg-primary/12 px-1.5 py-[1px] text-[9px] font-extrabold text-primary">
                  {acceptedCount}/{maxPeople} คน
                </span>
              )}
            </div>
            <p className="truncate text-[14px] font-bold text-foreground">{meetup.name}</p>
            {!expanded && (dateLabel || timeRange) && (
              <p className="truncate text-[11px] font-medium text-muted-foreground">
                {[dateLabel, timeRange].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={actionDisabled}
            onClick={() => void onToggleAccept()}
            className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-bold transition active:scale-95 disabled:opacity-55 ${
              accepted
                ? 'border border-[#34C759]/30 bg-[#34C759]/12 text-[#248A3D] dark:text-[#34C759]'
                : isExpired || isFull
                ? 'bg-muted text-muted-foreground'
                : 'bg-primary text-primary-foreground shadow-2xs hover:brightness-105'
            }`}
          >
            {accepted ? (
              <CheckCircle2 size={12} />
            ) : isExpired ? (
              <Clock size={12} />
            ) : isFull ? (
              <XCircle size={12} />
            ) : (
              <UserPlus size={12} />
            )}
            <span>
              {busy
                ? '...'
                : accepted
                ? 'ตอบรับแล้ว'
                : isExpired
                ? 'เลยกำหนดแล้ว'
                : isFull
                ? 'เต็ม'
                : 'ยอมรับ'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleExpand}
            aria-label={expanded ? 'ย่อนัดหมาย' : 'ขยายนัดหมาย'}
            className="grid size-7 place-items-center rounded-full bg-muted text-muted-foreground transition hover:bg-muted/80 hover:text-foreground"
          >
            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-2.5 space-y-1.5 border-t border-border/60 pt-2.5">
          {dateLabel && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Calendar size={13} className="shrink-0" />
              <span>วันที่: {dateLabel}</span>
            </div>
          )}
          {timeRange && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Clock size={13} className="shrink-0" />
              <span>เวลา: {timeRange}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Users size={13} className="shrink-0 text-muted-foreground" />
            <span>
              ผู้เข้าร่วม: {acceptedCount}/{maxPeople} คน
            </span>
          </div>

          {accepted && !cancelCheck.allowed && (
            <div className="flex items-center gap-1.5 pt-0.5 text-[11px] font-medium text-muted-foreground">
              <Lock size={11} className="shrink-0" />
              <span>ไม่อนุญาตให้ยกเลิกก่อนวันนัดจริง 1 วัน</span>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={actionDisabled}
            onClick={() => void onToggleAccept()}
            className={`mt-1 flex h-9 w-full items-center justify-center gap-1.5 rounded-full text-xs font-bold transition active:scale-[0.99] disabled:opacity-55 ${
              accepted
                ? 'border border-[#34C759]/35 bg-[#34C759]/12 text-[#248A3D] dark:text-[#34C759]'
                : isExpired || isFull
                ? 'bg-muted text-muted-foreground'
                : 'bg-primary text-primary-foreground shadow-xs hover:brightness-105'
            }`}
          >
            {accepted ? (
              <CheckCircle2 size={14} />
            ) : isExpired ? (
              <Clock size={14} />
            ) : (
              <UserPlus size={14} />
            )}
            <span>
              {accepted
                ? 'ยอมรับนัดหมายแล้ว (แตะเพื่อยกเลิก)'
                : isExpired
                ? 'นัดหมายนี้เลยกำหนดเวลาแล้ว'
                : isFull
                ? 'นัดหมายเต็มจำนวนแล้ว'
                : 'ยอมรับนัดหมาย'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function SheetToggleRow({
  icon,
  tintClass,
  label,
  description,
  value,
  busy,
  onChange,
  divider,
}: {
  icon: ReactNode;
  tintClass: string;
  label: string;
  description: string;
  value: boolean;
  busy?: boolean;
  onChange: (next: boolean) => void;
  divider?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      disabled={busy}
      onClick={() => onChange(!value)}
      className={`flex min-h-[58px] w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-muted/50 disabled:opacity-60 ${
        divider ? 'border-b border-border/70' : ''
      }`}
    >
      <span className={`grid size-8 shrink-0 place-items-center rounded-[10px] ${tintClass}`}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-foreground">{label}</span>
        <span className="mt-0.5 block text-[12px] text-muted-foreground">{description}</span>
      </span>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
          value ? 'bg-primary' : 'bg-muted-foreground/30'
        }`}
      >
        <span
          className={`size-5 rounded-full bg-white shadow transition-transform ${
            value ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

function SheetActionRow({
  icon,
  tintClass,
  label,
  danger,
  busy,
  onPress,
  divider,
}: {
  icon: ReactNode;
  tintClass: string;
  label: string;
  danger?: boolean;
  busy?: boolean;
  onPress: () => void;
  divider?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onPress}
      className={`flex min-h-[54px] w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-muted/50 disabled:opacity-60 ${
        divider ? 'border-b border-border/70' : ''
      }`}
    >
      <span className={`grid size-8 shrink-0 place-items-center rounded-[10px] ${tintClass}`}>
        {icon}
      </span>
      <span
        className={`min-w-0 flex-1 text-[15px] font-semibold ${
          danger ? 'text-[#E5484D]' : 'text-foreground'
        }`}
      >
        {label}
      </span>
      {!danger && <ChevronRight size={16} className="shrink-0 text-muted-foreground/70" />}
    </button>
  );
}

/** Matches mobile `src/components/ChatSettingsSheet.js`. */
export function ChatSettingsModal({
  open,
  onClose,
  peerId,
  peerName,
  conversationId,
  streakCount,
  showPinnedMeetup,
  isPinned,
  isMuted,
  isRoomClosed,
  onToggleSetting,
  onOpenProfile,
  onOpenPet,
  onSafetyDone,
}: {
  open: boolean;
  onClose: () => void;
  peerId: string;
  peerName: string;
  conversationId: string;
  streakCount: number;
  showPinnedMeetup: boolean;
  isPinned: boolean;
  isMuted: boolean;
  isRoomClosed: boolean;
  onToggleSetting: (
    patch: Partial<{ showPinnedMeetup: boolean; isPinned: boolean; isMuted: boolean }>,
  ) => Promise<void>;
  onOpenProfile: () => void;
  onOpenPet: () => void;
  onSafetyDone: (action: 'blocked' | 'unmatched' | 'reported') => void;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [mode, setMode] = useState<'main' | 'report'>('main');
  const [confirmAction, setConfirmAction] = useState<'block' | 'unmatch' | null>(null);
  const [reason, setReason] = useState<string>(REPORT_REASONS[0].id);
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setMode('main');
      setConfirmAction(null);
      setError('');
      setDetails('');
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const runToggle = async (
    key: 'showPinnedMeetup' | 'isPinned' | 'isMuted',
    value: boolean,
  ) => {
    if (busyKey) return;
    setBusyKey(key);
    setError('');
    try {
      await onToggleSetting({ [key]: value });
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusyKey(null);
    }
  };

  const runSafetyAction = async (kind: 'block' | 'unmatch' | 'report') => {
    if (busyKey) return;
    if ((kind === 'block' || kind === 'unmatch') && confirmAction !== kind) {
      setConfirmAction(kind);
      return;
    }
    setBusyKey(kind);
    setError('');
    try {
      if (kind === 'block') {
        await rpc('blockUser', { targetUserId: peerId });
        onClose();
        onSafetyDone('blocked');
      } else if (kind === 'unmatch') {
        await rpc('unmatchProfile', { targetUserId: peerId });
        onClose();
        onSafetyDone('unmatched');
      } else {
        await rpc('submitReport', {
          reportedUserId: peerId,
          conversationId,
          reason,
          details: details.trim(),
        });
        onClose();
        onSafetyDone('reported');
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ตั้งค่าห้องสนทนา"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[1050] flex flex-col justify-end bg-black/45 backdrop-blur-xs sm:items-center sm:justify-center sm:p-5"
    >
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] border border-border bg-background shadow-2xl sm:rounded-[28px]">
        <div className="flex justify-center pt-2.5 pb-1.5 sm:hidden">
          <span className="h-1.5 w-10 rounded-full bg-muted-foreground/25" />
        </div>

        <div className="flex items-center gap-3 px-5 pb-3.5 pt-2 sm:pt-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-[19px] font-extrabold text-foreground">ตั้งค่าห้องสนทนา</h2>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              ใช้เฉพาะแชตกับ {peerName} · เปลี่ยนแล้วบันทึกให้ทันที
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-6 scrollbar-subtle">
          {error && (
            <p
              role="alert"
              className="rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive"
            >
              {error}
            </p>
          )}

          {mode === 'report' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runSafetyAction('report');
              }}
              className="space-y-3 rounded-[20px] border border-border bg-card p-4"
            >
              <p className="text-sm font-bold text-foreground">รายงาน {peerName}</p>
              <div className="space-y-2">
                {REPORT_REASONS.map((item) => (
                  <label
                    key={item.id}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border/60 px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/40"
                  >
                    <input
                      type="radio"
                      name="chat-report-reason"
                      value={item.id}
                      checked={reason === item.id}
                      onChange={() => setReason(item.id)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
              <textarea
                value={details}
                maxLength={500}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ)"
                rows={3}
                className="w-full rounded-xl border border-border bg-background p-2.5 text-xs text-foreground outline-none focus:border-primary"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMode('main')}
                  className="rounded-xl px-3.5 py-2 text-xs font-bold text-muted-foreground hover:bg-muted"
                >
                  ย้อนกลับ
                </button>
                <button
                  type="submit"
                  disabled={busyKey === 'report'}
                  className="rounded-xl bg-[#E5484D] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {busyKey === 'report' ? 'กำลังส่ง...' : 'ส่งรายงาน'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="overflow-hidden rounded-[20px] border border-border bg-card">
                <SheetToggleRow
                  icon={<MapPin size={16} />}
                  tintClass="bg-primary/14 text-primary"
                  label="แสดงจุดนัดหมายด้านบน"
                  description={
                    showPinnedMeetup
                      ? 'เห็นสถานที่และเวลานัดไว้บนสุดของแชต'
                      : 'ซ่อนไว้ ให้มีพื้นที่อ่านข้อความมากขึ้น'
                  }
                  value={showPinnedMeetup}
                  busy={busyKey === 'showPinnedMeetup'}
                  onChange={(next) => void runToggle('showPinnedMeetup', next)}
                  divider
                />
                <SheetToggleRow
                  icon={<Flame size={16} />}
                  tintClass="bg-indigo-500/14 text-indigo-500"
                  label="ปักหมุดแชตนี้ไว้ด้านบน"
                  description={isPinned ? 'แสดงไว้บนสุดของรายการแชต' : 'เรียงตามข้อความล่าสุด'}
                  value={isPinned}
                  busy={busyKey === 'isPinned'}
                  onChange={(next) => void runToggle('isPinned', next)}
                  divider
                />
                <SheetToggleRow
                  icon={<BellOff size={16} />}
                  tintClass="bg-amber-500/15 text-amber-600 dark:text-amber-400"
                  label="ปิดการแจ้งเตือนแชตนี้"
                  description={
                    isMuted ? 'ข้อความใหม่จะเข้ามาเงียบ ๆ' : 'รับการแจ้งเตือนตามปกติ'
                  }
                  value={isMuted}
                  busy={busyKey === 'isMuted'}
                  onChange={(next) => void runToggle('isMuted', next)}
                />
              </div>

              <div className="overflow-hidden rounded-[20px] border border-border bg-card">
                <SheetActionRow
                  icon={<UserRound size={16} />}
                  tintClass="bg-primary/14 text-primary"
                  label={`ดูโปรไฟล์ของ ${peerName}`}
                  onPress={() => {
                    onClose();
                    onOpenProfile();
                  }}
                  divider
                />
                <SheetActionRow
                  icon={<Flame size={16} />}
                  tintClass="bg-orange-500/15 text-orange-500"
                  label={
                    streakCount > 0
                      ? `เปิดบ้านน้องไฟ (${streakCount} วัน)`
                      : 'เปิดบ้านน้องไฟ'
                  }
                  onPress={() => {
                    onClose();
                    onOpenPet();
                  }}
                />
              </div>

              <p className="px-1.5 pt-1 text-[12px] font-bold text-muted-foreground">
                ความปลอดภัย
              </p>
              <div className="overflow-hidden rounded-[20px] border border-border bg-card">
                <SheetActionRow
                  danger
                  icon={<Flag size={16} />}
                  tintClass="bg-[#E5484D]/12 text-[#E5484D]"
                  label="รายงานผู้ใช้นี้"
                  onPress={() => setMode('report')}
                  divider
                />
                <SheetActionRow
                  danger
                  icon={<Ban size={16} />}
                  tintClass="bg-[#E5484D]/12 text-[#E5484D]"
                  label={
                    confirmAction === 'block'
                      ? `แตะอีกครั้งเพื่อบล็อก ${peerName}`
                      : 'บล็อกผู้ใช้นี้'
                  }
                  busy={busyKey === 'block'}
                  onPress={() => void runSafetyAction('block')}
                  divider={!isRoomClosed}
                />
                {!isRoomClosed && (
                  <SheetActionRow
                    danger
                    icon={<Trash2 size={16} />}
                    tintClass="bg-[#E5484D]/12 text-[#E5484D]"
                    label={
                      confirmAction === 'unmatch'
                        ? 'แตะอีกครั้งเพื่อยืนยันการลบ'
                        : 'ยกเลิกการจับคู่และลบห้องสนทนา'
                    }
                    busy={busyKey === 'unmatch'}
                    onPress={() => void runSafetyAction('unmatch')}
                  />
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
