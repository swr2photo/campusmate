import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Check,
  Crown,
  ExternalLink,
  Flame,
  Loader2,
  MapPin,
  MessageSquare,
  UserPlus,
  X,
} from 'lucide-react';
import { categoryMeta } from '../../../src/components/activities/categories.js';
import { externalMapUrl, getSpotCoordinates } from '../../../src/utils/mapCoordinates.js';
import { profileImageUrl } from './shared';
import { PartyPhoto } from './PartyPhoto';
import {
  categoryLucideIcon,
  formatPartyScheduleLine,
  getPartyPhotoCredit,
  getPartyPhotoUrl,
  getPartyUrgencyInfo,
  partyCapacity,
  partyMemberCount,
  type PartyItem,
  type PartyRequestItem,
  type PartySpotOption,
} from './partyHelpers';

type PartyDetailModalProps = {
  party: PartyItem | null;
  spot: PartySpotOption | null;
  myUid: string;
  myRequestStatus?: string;
  hostedPendingRequests: PartyRequestItem[];
  busyKey: string | null;
  onClose: () => void;
  onJoin: (partyId: string) => void | Promise<void>;
  onWithdraw: (partyId: string) => void | Promise<void>;
  onLeave: (partyId: string) => void | Promise<void>;
  onCancel: (partyId: string) => void | Promise<void>;
  onApprove: (req: PartyRequestItem) => void | Promise<void>;
  onReject: (req: PartyRequestItem) => void | Promise<void>;
};

/**
 * 100% parity port of mobile `PartyDetailModal` (`src/components/PartyFinderSection.js` L164-440).
 */
export function PartyDetailModal({
  party,
  spot,
  myUid,
  myRequestStatus,
  hostedPendingRequests,
  busyKey,
  onClose,
  onJoin,
  onWithdraw,
  onLeave,
  onCancel,
  onApprove,
  onReject,
}: PartyDetailModalProps) {
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    setConfirmCancel(false);
  }, [party?.id]);

  useEffect(() => {
    if (!party) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [party, onClose]);

  if (!party) return null;

  const isHost = Boolean(myUid && party.hostId === myUid);
  const members = party.members || [];
  const memberIds = party.memberIds || members.map((m) => m.id);
  const isMember = Boolean(myUid && !isHost && memberIds.includes(myUid));
  const memberCount = partyMemberCount(party);
  const maxPeople = partyCapacity(party);
  const fillPct = Math.min(100, Math.round((memberCount / maxPeople) * 100));
  const openSlots = Math.max(0, maxPeople - Math.max(memberCount, members.length));

  const spotName = spot?.name || party.location?.name || 'จุดนัดหมาย';
  const categoryId = party.location?.category || spot?.category;
  const catMeta = categoryMeta(categoryId) as { color?: string; label?: string };
  const categoryLabel =
    party.categoryLabel || party.location?.categoryLabel || spot?.categoryLabel || catMeta?.label || '';
  const CatIcon = categoryLucideIcon(categoryId);

  const photoUrl = getPartyPhotoUrl(party, spot);
  const photoCredit = getPartyPhotoCredit(party, spot);
  const hostPhoto = profileImageUrl(party.host?.avatarUri);
  const urgency = getPartyUrgencyInfo(party);
  const isVip = Boolean(party.isVip || party.isPinned);

  const hostSub =
    [party.location?.campusName || spot?.campusName, party.host?.faculty, party.host?.year]
      .filter(Boolean)
      .join(' · ') || 'นักศึกษา';

  const coordsTarget = spot || party.location;
  const coords = coordsTarget ? getSpotCoordinates(coordsTarget) : null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="party-detail-title"
      className="fixed inset-0 z-[75] flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="cm-fade-up flex max-h-[92dvh] w-full max-w-[540px] flex-col overflow-hidden rounded-t-[28px] bg-background shadow-2xl sm:max-h-[88dvh] sm:rounded-[28px]">
        {/* Header Bar */}
        <header className="flex shrink-0 items-center gap-2.5 border-b border-border bg-background px-4 py-3.5">
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-primary">
            <MapPin size={17} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 id="party-detail-title" className="truncate text-[17px] font-extrabold text-foreground">
              {spotName}
            </h3>
            {urgency.badge ? (
              <span
                className="mt-0.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
                style={{ backgroundColor: urgency.bgColor || undefined, color: urgency.textColor || undefined }}
              >
                <Flame size={11} />
                {urgency.badge}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดรายละเอียดตี้"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-foreground transition hover:bg-muted/80"
          >
            <X size={18} />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 scrollbar-subtle sm:p-5">
          {/* Place Photo */}
          <PartyPhoto
            photoUrl={photoUrl}
            credit={photoCredit}
            spotName={spotName}
            category={categoryId}
            className="aspect-[16/10] w-full rounded-[18px]"
          />

          {/* Host Card */}
          <div className="flex items-center gap-3 rounded-[18px] border border-border bg-card p-3.5">
            <div className="relative size-[46px] shrink-0 overflow-hidden rounded-full bg-secondary">
              {hostPhoto ? (
                <img src={hostPhoto} alt={party.host?.name || 'โฮสต์'} className="size-full object-cover" />
              ) : (
                <span className="grid size-full place-items-center text-[17px] font-black text-primary">
                  {(party.host?.name || 'พ').slice(0, 1)}
                </span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="truncate text-[16px] font-extrabold text-foreground">
                  {party.host?.name || 'เพื่อนใน ม.อ.'}
                </p>
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-extrabold text-primary">
                  {isHost ? 'ตี้ของคุณ' : 'โฮสต์'}
                </span>
                {isVip ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[10.5px] font-extrabold text-white">
                    <Crown size={10} />
                    VIP
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">{hostSub}</p>
            </div>
          </div>

          {/* Meta Pills */}
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[12.5px] font-bold text-foreground">
              <Calendar size={13} className="text-primary" />
              {formatPartyScheduleLine(party)}
            </span>
            {categoryLabel ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[12.5px] font-bold text-foreground">
                <CatIcon size={13} style={{ color: catMeta?.color || 'var(--primary)' }} />
                {categoryLabel}
              </span>
            ) : null}
          </div>

          {/* Members & Capacity Slot Box */}
          <div className="space-y-3 rounded-[18px] border border-border bg-card p-4">
            <div className="flex items-center justify-between">
              <p className="text-[15px] font-extrabold text-foreground">สมาชิกในตี้</p>
              <span className="text-[14px] font-extrabold text-primary tabular-nums">
                {memberCount}/{maxPeople} คน
              </span>
            </div>

            <div className="h-1.5 overflow-hidden rounded-[3px] bg-muted">
              <div
                className="h-full rounded-[3px] bg-primary transition-all duration-300"
                style={{ width: `${fillPct}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {members.map((member) => {
                const mPhoto = profileImageUrl(member.avatarUri);
                const label =
                  member.id === party.hostId
                    ? `${member.name || party.host?.name || 'โฮสต์'} (โฮสต์)`
                    : member.name || 'สมาชิก';
                return (
                  <span
                    key={member.id}
                    className="inline-flex items-center gap-2 rounded-full bg-secondary/85 py-1 pl-1 pr-3 text-[12.5px] font-bold text-foreground"
                  >
                    <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-full bg-card text-[11px] font-extrabold text-primary">
                      {mPhoto ? (
                        <img src={mPhoto} alt={label} className="size-full object-cover" />
                      ) : (
                        label.slice(0, 1)
                      )}
                    </span>
                    <span className="max-w-[160px] truncate">{label}</span>
                  </span>
                );
              })}
              {Array.from({ length: openSlots }, (_, index) => (
                <span
                  key={`slot-${index}`}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-3 py-1.5 text-[12px] font-semibold text-muted-foreground"
                >
                  <UserPlus size={12} />
                  ว่าง
                </span>
              ))}
            </div>
          </div>

          {/* Pending Requests Box (Host Only) */}
          {isHost && hostedPendingRequests.length > 0 ? (
            <div className="space-y-2.5 rounded-[18px] border border-coral/35 bg-coral-soft/45 p-4">
              <p className="text-[15px] font-extrabold text-foreground">
                คำขอเข้าร่วม ({hostedPendingRequests.length} คน)
              </p>
              <div className="space-y-2">
                {hostedPendingRequests.map((req) => {
                  const reqPhoto = profileImageUrl(req.avatarUri || req.requesterAvatarUri);
                  const approveBusy = busyKey === `approve:${req.partyId}:${req.requesterId}`;
                  const rejectBusy = busyKey === `reject:${req.partyId}:${req.requesterId}`;
                  return (
                    <div
                      key={`${req.partyId}-${req.requesterId}`}
                      className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3"
                    >
                      <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-[13px] font-extrabold text-muted-foreground">
                        {reqPhoto ? (
                          <img
                            src={reqPhoto}
                            alt={req.requesterName || 'ผู้ขอเข้าร่วม'}
                            className="size-full object-cover"
                          />
                        ) : (
                          (req.requesterName || 'พ').slice(0, 1)
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14.5px] font-bold text-foreground">
                          {req.requesterName || 'เพื่อนใน ม.อ.'}
                        </p>
                        <p className="text-[12px] text-muted-foreground">ขอร่วมตี้</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => void onApprove(req)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-primary px-3.5 text-[13px] font-extrabold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
                        >
                          {approveBusy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                          อนุมัติ
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => void onReject(req)}
                          aria-label="ปฏิเสธคำขอ"
                          className="grid size-9 place-items-center rounded-full bg-coral-soft text-coral transition hover:opacity-85 disabled:opacity-50"
                        >
                          {rejectBusy ? <Loader2 size={14} className="animate-spin" /> : <X size={15} />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Host Announcement Quote */}
          {party.schedule?.message ? (
            <div className="rounded-[16px] bg-secondary/75 px-4 py-3 text-[14px] leading-relaxed text-foreground">
              “{party.schedule.message}”
            </div>
          ) : null}

          {/* Map Link */}
          {coords ? (
            <a
              href={externalMapUrl(coordsTarget)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-border bg-card px-4 text-[14px] font-bold text-primary transition hover:bg-muted"
            >
              <MapPin size={16} />
              <span>ดูตำแหน่งบนแผนที่ ม.อ.</span>
              <ExternalLink size={14} />
            </a>
          ) : null}
        </div>

        {/* Sticky Action Footer */}
        <footer className="shrink-0 space-y-2.5 border-t border-border bg-card p-4">
          {(isHost || isMember) && party.status !== 'cancelled' ? (
            <div className="flex items-center justify-center gap-1.5 rounded-xl bg-muted/75 px-3 py-2 text-[12px] font-semibold text-muted-foreground">
              <MessageSquare size={14} className="text-primary" />
              <span>แชตกลุ่มตี้พร้อมใช้งานในแอปมือถือ CampusMate</span>
            </div>
          ) : null}

          {confirmCancel ? (
            <div className="space-y-2 rounded-2xl border border-destructive/30 bg-destructive/10 p-3">
              <p className="text-[13px] font-bold text-foreground">
                สมาชิกจะไม่สามารถส่งคำขอเข้าร่วมตี้นี้ได้อีก ยืนยันยกเลิกตี้?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => setConfirmCancel(false)}
                  className="flex-1 rounded-full bg-card py-2.5 text-[13.5px] font-bold text-foreground ring-1 ring-border"
                >
                  กลับ
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={() => void onCancel(party.id)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-destructive py-2.5 text-[13.5px] font-extrabold text-destructive-foreground disabled:opacity-50"
                >
                  {busyKey === `cancel:${party.id}` ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : null}
                  ยกเลิกตี้
                </button>
              </div>
            </div>
          ) : party.status === 'cancelled' ? (
            <button
              type="button"
              disabled
              className="h-[50px] w-full rounded-full bg-muted text-[15px] font-extrabold text-muted-foreground opacity-70"
            >
              ยกเลิกแล้ว
            </button>
          ) : myRequestStatus === 'pending' ? (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={() => void onWithdraw(party.id)}
              className="flex h-[50px] w-full items-center justify-center gap-2 rounded-full bg-coral-soft text-[15px] font-extrabold text-coral transition hover:opacity-90 disabled:opacity-50"
            >
              {busyKey === `withdraw:${party.id}` ? <Loader2 size={17} className="animate-spin" /> : null}
              ถอนคำขอเข้าร่วม
            </button>
          ) : myRequestStatus === 'rejected' ? (
            <button
              type="button"
              disabled
              className="h-[50px] w-full rounded-full bg-muted text-[15px] font-extrabold text-muted-foreground opacity-75"
            >
              คำขอไม่ได้รับอนุมัติ
            </button>
          ) : isHost && party.status === 'open' ? (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={() => setConfirmCancel(true)}
              className="flex h-[50px] w-full items-center justify-center gap-2 rounded-full bg-coral-soft text-[15px] font-extrabold text-coral transition hover:opacity-90 disabled:opacity-50"
            >
              ยกเลิกตี้นี้
            </button>
          ) : isMember ? (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={() => void onLeave(party.id)}
              className="flex h-[50px] w-full items-center justify-center gap-2 rounded-full bg-muted text-[15px] font-extrabold text-foreground transition hover:bg-muted/80 disabled:opacity-50"
            >
              {busyKey === `leave:${party.id}` ? <Loader2 size={17} className="animate-spin" /> : null}
              ออกจากตี้นี้
            </button>
          ) : urgency.isPast ? (
            <button
              type="button"
              disabled
              className="h-[50px] w-full rounded-full bg-muted text-[15px] font-extrabold text-muted-foreground opacity-70"
            >
              หมดเวลานัดแล้ว
            </button>
          ) : urgency.isFull ? (
            <button
              type="button"
              disabled
              className="h-[50px] w-full rounded-full bg-muted text-[15px] font-extrabold text-muted-foreground opacity-70"
            >
              ตี้เต็มแล้ว
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={() => void onJoin(party.id)}
              className="flex h-[50px] w-full items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-extrabold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-[0.99] disabled:opacity-50"
            >
              {busyKey === `join:${party.id}` ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <UserPlus size={18} />
              )}
              <span>ขอร่วมตี้กับคุณ {party.host?.name || 'เพื่อน'}</span>
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
