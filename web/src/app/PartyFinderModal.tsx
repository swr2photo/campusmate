import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  Calendar,
  Check,
  ChevronRight,
  Compass,
  Crown,
  Flame,
  Inbox,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Mascot } from '@/components/mascot';
import { SPOT_CATEGORIES, categoryMeta } from '../../../src/components/activities/categories.js';
import { currentUser, errorMessage, rpc } from './api';
import { preparePartyApprovalGrants } from './partyCrypto';
import { profileImageUrl } from './shared';
import { PartyDetailModal } from './PartyDetailModal';
import { PartyPhoto } from './PartyPhoto';
import {
  categoryLucideIcon,
  fetchHostedPartyRequests,
  formatPartyScheduleLine,
  getPartyPhotoCredit,
  getPartyPhotoUrl,
  partyCapacity,
  partyMemberCount,
  partyStatusBadge,
  resolvePartySpot,
  sortAndRefitMeetups,
  type CampusInfo,
  type PartyItem,
  type PartyModalTab,
  type PartyRequestItem,
  type PartySpotOption,
} from './partyHelpers';

export { fetchHostedPartyRequests, type PartyModalTab, type PartySpotOption };

type PartyFinderModalProps = {
  open: boolean;
  initialTab: PartyModalTab;
  spots: PartySpotOption[];
  campus?: CampusInfo | null;
  defaultSpotId?: string;
  refreshKey?: number;
  onClose: () => void;
  onOpenComposer?: (spot?: PartySpotOption | null) => void;
  onCountsChange?: (counts: { openCount: number; pendingHostedCount: number }) => void;
};

/**
 * 100% parity port of mobile `app/party-finder.js` + `src/components/PartyFinderSection.js`
 * + `src/components/LiquidGlassSegmentedControl.js`.
 */
export function PartyFinderModal({
  open,
  initialTab,
  spots,
  campus = null,
  defaultSpotId,
  refreshKey = 0,
  onClose,
  onOpenComposer,
  onCountsChange,
}: PartyFinderModalProps) {
  const normalizedInitial = initialTab === 'create' ? 'open' : initialTab;
  const [tab, setTab] = useState<'open' | 'requests' | 'mine'>(normalizedInitial);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [openParties, setOpenParties] = useState<PartyItem[]>([]);
  const [myParties, setMyParties] = useState<PartyItem[]>([]);
  const [hasMoreOpen, setHasMoreOpen] = useState(false);
  const [openLimit, setOpenLimit] = useState(30);
  const [myRequests, setMyRequests] = useState<PartyRequestItem[]>([]);
  const [hostedRequests, setHostedRequests] = useState<PartyRequestItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [detailPartyId, setDetailPartyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [nowClock, setNowClock] = useState(() => Date.now());

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const myUid = currentUser()?.uid ?? '';

  useEffect(() => {
    if (!open) return;
    setTab(initialTab === 'create' ? 'open' : initialTab);
    setSelectedCategory('all');
    setFeedback(null);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setNowClock(Date.now()), 30000);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !detailPartyId) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(timer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, detailPartyId, onClose]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [openRes, mineRes, myReqRes] = await Promise.all([
        rpc<{ parties?: PartyItem[]; hasMore?: boolean }>('listParties', {
          scope: 'open',
          limit: openLimit,
        }),
        rpc<{ parties?: PartyItem[] }>('listParties', { scope: 'mine', limit: 30 }),
        rpc<{ requests?: PartyRequestItem[] }>('listPartyRequests', { scope: 'mine', limit: 40 }).catch(
          () => ({ requests: [] }),
        ),
      ]);
      const nextOpen = openRes.parties || [];
      const nextMine = mineRes.parties || [];
      const nextHosted = await fetchHostedPartyRequests(nextMine, myUid, 40);
      setOpenParties(nextOpen);
      setHasMoreOpen(Boolean(openRes.hasMore));
      setMyParties(nextMine);
      setMyRequests(myReqRes.requests || []);
      setHostedRequests(nextHosted);
      onCountsChange?.({
        openCount: nextOpen.filter((p) => p.status === 'open').length,
        pendingHostedCount: nextHosted.length,
      });
    } catch (err) {
      setFeedback({ tone: 'error', text: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, [myUid, onCountsChange, openLimit]);

  useEffect(() => {
    if (open) void loadAll();
  }, [open, refreshKey, loadAll]);

  const spotById = useMemo(() => {
    const map = new Map<string, PartySpotOption>();
    for (const s of spots) map.set(s.id, s);
    return map;
  }, [spots]);

  const defaultSpot = useMemo(
    () => (defaultSpotId ? spotById.get(defaultSpotId) || null : null),
    [defaultSpotId, spotById],
  );

  const myRequestByParty = useMemo(() => {
    const map = new Map<string, PartyRequestItem>();
    for (const r of myRequests) map.set(r.partyId, r);
    return map;
  }, [myRequests]);

  const hostedRequestsByParty = useMemo(() => {
    const map = new Map<string, PartyRequestItem[]>();
    for (const r of hostedRequests) {
      const list = map.get(r.partyId) || [];
      list.push(r);
      map.set(r.partyId, list);
    }
    return map;
  }, [hostedRequests]);

  const partyById = useMemo(() => {
    const map = new Map<string, PartyItem>();
    for (const p of [...myParties, ...openParties]) map.set(p.id, p);
    return map;
  }, [myParties, openParties]);

  const sortedOpenParties = useMemo(() => sortAndRefitMeetups(openParties, nowClock), [openParties, nowClock]);
  const sortedMyParties = useMemo(() => sortAndRefitMeetups(myParties, nowClock), [myParties, nowClock]);

  const requestedParties = useMemo(() => {
    const list: PartyItem[] = [];
    for (const req of myRequests) {
      const matched = partyById.get(req.partyId);
      if (matched) list.push(matched);
    }
    return sortAndRefitMeetups(list, nowClock);
  }, [myRequests, partyById, nowClock]);

  const pendingBadgeCount = useMemo(() => {
    const outgoingPending = myRequests.filter((r) => r.status === 'pending').length;
    return hostedRequests.length + outgoingPending;
  }, [hostedRequests.length, myRequests]);

  const tabBaseParties = useMemo(() => {
    if (tab === 'open') return sortedOpenParties;
    if (tab === 'mine') return sortedMyParties;
    return requestedParties;
  }, [tab, sortedOpenParties, sortedMyParties, requestedParties]);

  const availableCategories = useMemo(() => {
    const seen = new Map<string, { id: string; label: string; color?: string }>();
    for (const party of tabBaseParties) {
      const spot = resolvePartySpot(party, spots);
      const catId = party.location?.category || spot?.category;
      if (!catId || catId === 'all') continue;
      if (!seen.has(catId)) {
        const meta = categoryMeta(catId) as { id?: string; label?: string; color?: string };
        const fallback = SPOT_CATEGORIES.find((c) => c.id === catId);
        seen.set(catId, {
          id: catId,
          label: party.location?.categoryLabel || spot?.categoryLabel || fallback?.label || meta?.label || catId,
          color: meta?.color,
        });
      }
    }
    return Array.from(seen.values());
  }, [tabBaseParties, spots]);

  const filterParties = useCallback(
    (list: PartyItem[]) => {
      const q = searchQuery.trim().toLowerCase();
      return list.filter((party) => {
        const spot = resolvePartySpot(party, spots);
        const catId = party.location?.category || spot?.category || '';
        if (selectedCategory !== 'all' && catId !== selectedCategory) return false;
        if (!q) return true;
        const hay = [
          spot?.name,
          party.location?.name,
          party.location?.campusName,
          party.location?.categoryLabel,
          spot?.categoryLabel,
          party.host?.name,
          party.host?.faculty,
          party.schedule?.message,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    },
    [searchQuery, selectedCategory, spots],
  );

  const visibleParties = useMemo(() => filterParties(tabBaseParties), [filterParties, tabBaseParties]);

  const visibleHostedRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hostedRequests.filter((req) => {
      const party = partyById.get(req.partyId);
      const spot = party ? resolvePartySpot(party, spots) : null;
      const catId = party?.location?.category || spot?.category || '';
      if (selectedCategory !== 'all' && catId !== selectedCategory) return false;
      if (!q) return true;
      const hay = [req.requesterName, spot?.name, party?.location?.name, party?.host?.faculty]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [hostedRequests, partyById, spots, searchQuery, selectedCategory]);

  const detailParty = detailPartyId ? partyById.get(detailPartyId) || null : null;
  const detailSpot = detailParty ? resolvePartySpot(detailParty, spots) : null;
  const detailReqStatus = detailParty ? myRequestByParty.get(detailParty.id)?.status : undefined;
  const detailHostedReqs = detailParty ? hostedRequestsByParty.get(detailParty.id) || [] : [];

  async function runAction(key: string, successText: string, fn: () => Promise<void>) {
    setBusyKey(key);
    setFeedback(null);
    try {
      await fn();
      setFeedback({ tone: 'success', text: successText });
      await loadAll();
    } catch (err) {
      setFeedback({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleJoin(partyId: string) {
    await runAction(`join:${partyId}`, 'ส่งคำขอเข้าร่วมตี้แล้ว รอเจ้าของตี้อนุมัติ', async () => {
      await rpc('requestJoinParty', { partyId });
    });
  }

  async function handleWithdraw(partyId: string) {
    await runAction(`withdraw:${partyId}`, 'ถอนคำขอเข้าร่วมตี้แล้ว', async () => {
      await rpc('withdrawPartyRequest', { partyId });
    });
  }

  async function handleLeave(partyId: string) {
    await runAction(`leave:${partyId}`, 'ออกจากตี้เรียบร้อยแล้ว', async () => {
      await rpc('leaveParty', { partyId });
    });
  }

  async function handleCancel(partyId: string) {
    await runAction(`cancel:${partyId}`, 'ยกเลิกตี้แล้ว', async () => {
      await rpc('cancelParty', { partyId });
      setDetailPartyId(null);
    });
  }

  async function handleApprove(req: PartyRequestItem) {
    const party = partyById.get(req.partyId);
    if (!party) return;
    await runAction(
      `approve:${req.partyId}:${req.requesterId}`,
      `อนุมัติ ${req.requesterName || 'เพื่อนใหม่'} เข้าตี้แล้ว`,
      async () => {
        const memberIds = party.memberIds?.length
          ? party.memberIds
          : (party.members || []).map((m) => m.id).filter(Boolean);
        const grants = await preparePartyApprovalGrants({
          partyId: party.id,
          hostId: party.hostId || myUid,
          memberIds: memberIds.length ? memberIds : [myUid],
          requesterId: req.requesterId,
        });
        await rpc('approvePartyRequest', {
          partyId: req.partyId,
          requesterId: req.requesterId,
          ...grants,
        });
      },
    );
  }

  async function handleReject(req: PartyRequestItem) {
    await runAction(`reject:${req.partyId}:${req.requesterId}`, 'ปฏิเสธคำขอแล้ว', async () => {
      await rpc('rejectPartyRequest', { partyId: req.partyId, requesterId: req.requesterId });
    });
  }

  function renderPartyCard(party: PartyItem) {
    const spot = resolvePartySpot(party, spots);
    const isHost = Boolean(myUid && party.hostId === myUid);
    const members = party.members || [];
    const memberIds = party.memberIds || members.map((m) => m.id);
    const isMember = Boolean(myUid && !isHost && memberIds.includes(myUid));
    const myReq = myRequestByParty.get(party.id);
    const reqStatus = myReq?.status;
    const hostedForParty = hostedRequestsByParty.get(party.id) || [];
    const memberCount = partyMemberCount(party);
    const maxP = partyCapacity(party);
    const fillPct = Math.min(100, Math.round((memberCount / maxP) * 100));
    const status = partyStatusBadge(party, myUid, reqStatus, nowClock);
    const urgency = status.urgency;

    const isVip = Boolean(party.isVip || party.isPinned);
    const spotName = spot?.name || party.location?.name || 'จุดนัดหมาย';
    const categoryId = party.location?.category || spot?.category;
    const catMeta = categoryMeta(categoryId) as { label?: string };
    const categoryLabel =
      party.categoryLabel || party.location?.categoryLabel || spot?.categoryLabel || catMeta?.label || '';

    const photoUrl = getPartyPhotoUrl(party, spot);
    const photoCredit = getPartyPhotoCredit(party, spot);
    const hostPhoto = profileImageUrl(party.host?.avatarUri);
    const hostSub =
      [party.location?.campusName || spot?.campusName, party.host?.faculty, party.host?.year]
        .filter(Boolean)
        .join(' · ') || 'นักศึกษา';

    return (
      <article
        key={party.id}
        className={`overflow-hidden rounded-[24px] border bg-card shadow-xs transition hover:shadow-md ${
          isVip
            ? 'border-amber-400/60 ring-1 ring-amber-400/20 dark:border-amber-500/45'
            : 'border-border/80'
        }`}
      >
        {/* Top Clickable Hero Area + Card Body */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setDetailPartyId(party.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setDetailPartyId(party.id);
            }
          }}
          className="cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {/* 16:10 Place Photo with Mobile Overlay Pills */}
          <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
            <PartyPhoto
              photoUrl={photoUrl}
              credit={photoCredit}
              spotName={spotName}
              category={categoryId}
              className="size-full"
            />
            {photoUrl ? (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/60"
              />
            ) : null}

            {/* Top Overlays: VIP HOST + Status Pill + Category Pill */}
            <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-10 flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {isVip ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B] px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm">
                    <Crown size={11} />
                    VIP HOST
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[rgba(17,20,26,0.68)] px-2.5 py-1 text-[11.5px] font-bold text-white backdrop-blur-md">
                  <span
                    className="size-[7px] shrink-0 rounded-full"
                    style={{ backgroundColor: status.dotColor }}
                  />
                  {status.text}
                </span>
              </div>

              {categoryLabel ? (
                <span className="max-w-[140px] truncate rounded-full bg-[rgba(17,20,26,0.62)] px-2.5 py-1 text-[11px] font-bold text-white/95 backdrop-blur-md">
                  {categoryLabel}
                </span>
              ) : null}
            </div>

            {/* Bottom Schedule Overlay */}
            <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 flex max-w-[calc(100%-96px)] items-center">
              <span className="inline-flex items-center gap-1.5 truncate rounded-full bg-[rgba(17,20,26,0.7)] px-3 py-1 text-[12px] font-bold text-white backdrop-blur-md">
                <Calendar size={12} className="shrink-0" />
                <span className="truncate">{formatPartyScheduleLine(party)}</span>
              </span>
            </div>
          </div>

          {/* Card Body matching `styles.cardBody` */}
          <div className="space-y-3 p-4">
            <div>
              <h3 className="text-[19px] font-extrabold leading-snug text-foreground">{spotName}</h3>
              {urgency.badge ? (
                <span
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-extrabold"
                  style={{
                    backgroundColor: urgency.bgColor || undefined,
                    color: urgency.textColor || undefined,
                  }}
                >
                  <Flame size={12} />
                  {urgency.badge}
                </span>
              ) : null}
            </div>

            {party.schedule?.message ? (
              <p className="line-clamp-3 text-[14px] leading-relaxed text-muted-foreground">
                “{party.schedule.message}”
              </p>
            ) : null}

            {/* Host Row */}
            <div className="flex items-center gap-2.5">
              <div className="relative size-[34px] shrink-0 overflow-hidden rounded-full bg-secondary ring-1 ring-border">
                {hostPhoto ? (
                  <img
                    src={hostPhoto}
                    alt={party.host?.name || 'โฮสต์'}
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="grid size-full place-items-center text-[13px] font-black text-primary">
                    {(party.host?.name || 'พ').slice(0, 1)}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-bold text-foreground">
                  {party.host?.name || 'เพื่อนใน ม.อ.'}
                </p>
                <p className="truncate text-[12px] text-muted-foreground">{hostSub}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[13px] font-extrabold text-primary tabular-nums">
                <Users size={13} />
                {memberCount}/{maxP}
              </span>
            </div>

            {/* Capacity Progress Bar + Remaining Text */}
            <div className="space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-[3px] bg-muted">
                <div
                  className="h-full rounded-[3px] bg-primary transition-all duration-300"
                  style={{ width: `${fillPct}%` }}
                />
              </div>
              <p className="text-[12px] font-semibold text-muted-foreground">
                {urgency.remaining > 0 ? `รับอีก ${urgency.remaining} คน` : 'ครบทีมแล้ว'}
              </p>
            </div>

            {/* Host Pending Request Alert Banner */}
            {isHost && hostedForParty.length > 0 ? (
              <div className="flex items-center gap-2 rounded-xl bg-coral-soft px-3 py-2 text-[12.5px] font-bold text-coral">
                <Bell size={14} className="shrink-0" />
                <span>มี {hostedForParty.length} คำขอรออนุมัติ · แตะเพื่อจัดการ</span>
              </div>
            ) : null}
          </div>
        </div>

        {/* Action Row matching `styles.actionRow` */}
        <div className="flex items-center gap-2.5 border-t border-border/70 px-3.5 py-3">
          {party.status === 'cancelled' ? (
            <button
              type="button"
              disabled
              className="h-11 flex-1 rounded-full bg-muted text-[14px] font-extrabold text-muted-foreground opacity-70"
            >
              ยกเลิกแล้ว
            </button>
          ) : isHost ? (
            <button
              type="button"
              onClick={() => setDetailPartyId(party.id)}
              className={`flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-[14px] font-extrabold transition active:scale-[0.98] ${
                hostedForParty.length > 0
                  ? 'bg-coral text-white hover:opacity-90'
                  : 'bg-secondary text-primary hover:bg-secondary/80'
              }`}
            >
              {hostedForParty.length > 0 ? `จัดการคำขอ (${hostedForParty.length})` : 'ดูรายละเอียดตี้'}
            </button>
          ) : isMember ? (
            <button
              type="button"
              onClick={() => setDetailPartyId(party.id)}
              className="flex h-11 flex-1 items-center justify-center rounded-full bg-secondary text-[14px] font-extrabold text-primary transition hover:bg-secondary/80 active:scale-[0.98]"
            >
              ดูรายละเอียดตี้
            </button>
          ) : reqStatus === 'pending' ? (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={() => void handleWithdraw(party.id)}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-coral-soft text-[14px] font-extrabold text-coral transition hover:opacity-85 disabled:opacity-50"
            >
              {busyKey === `withdraw:${party.id}` ? <Loader2 size={15} className="animate-spin" /> : null}
              ถอนคำขอ
            </button>
          ) : reqStatus === 'rejected' ? (
            <button
              type="button"
              disabled
              className="h-11 flex-1 rounded-full bg-muted text-[14px] font-extrabold text-muted-foreground opacity-75"
            >
              คำขอไม่ได้รับอนุมัติ
            </button>
          ) : urgency.isPast ? (
            <button
              type="button"
              disabled
              className="h-11 flex-1 rounded-full bg-muted text-[14px] font-extrabold text-muted-foreground opacity-70"
            >
              หมดเวลานัดแล้ว
            </button>
          ) : urgency.isFull ? (
            <button
              type="button"
              disabled
              className="h-11 flex-1 rounded-full bg-muted text-[14px] font-extrabold text-muted-foreground opacity-70"
            >
              ตี้เต็มแล้ว
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={() => void handleJoin(party.id)}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary text-[14px] font-extrabold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-[0.98] disabled:opacity-50"
            >
              {busyKey === `join:${party.id}` ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <UserPlus size={16} />
              )}
              <span>ขอร่วมตี้</span>
            </button>
          )}

          <button
            type="button"
            aria-label="ดูรายละเอียดตี้"
            onClick={() => setDetailPartyId(party.id)}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-muted text-foreground transition hover:bg-muted/80 active:scale-95"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </article>
    );
  }

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="party-finder-modal-title"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="cm-fade-up flex max-h-[94dvh] w-full max-w-[580px] flex-col overflow-hidden rounded-t-[28px] bg-background shadow-2xl sm:max-h-[90dvh] sm:rounded-[28px]">
        {/* Header matching mobile `app/party-finder.js` + Actions */}
        <header className="shrink-0 space-y-3 border-b border-border/70 bg-card/95 px-4 pb-3 pt-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 id="party-finder-modal-title" className="truncate text-[18px] font-extrabold text-foreground">
                หาตี้ใน ม.อ.
              </h2>
              {campus?.name ? (
                <p className="truncate text-[12px] font-semibold text-muted-foreground">
                  {campus.name}
                </p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {onOpenComposer ? (
                <button
                  type="button"
                  onClick={() => onOpenComposer(defaultSpot)}
                  className="inline-flex h-9 items-center gap-1 rounded-full bg-primary px-3.5 text-[13px] font-extrabold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-95"
                >
                  <Plus size={15} strokeWidth={2.5} />
                  <span>เปิดตี้ใหม่</span>
                </button>
              ) : null}
              <button
                type="button"
                aria-label="ค้นหาตี้"
                onClick={() => {
                  setSearchOpen((prev) => !prev);
                  window.setTimeout(() => searchInputRef.current?.focus(), 60);
                }}
                className={`grid size-9 place-items-center rounded-full transition ${
                  searchOpen || searchQuery
                    ? 'bg-secondary text-primary'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                }`}
              >
                <Search size={16} />
              </button>
              <button
                type="button"
                aria-label="รีเฟรชรายการตี้"
                onClick={() => void loadAll()}
                className="grid size-9 place-items-center rounded-full bg-muted text-muted-foreground transition hover:text-foreground"
              >
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>
              <button
                type="button"
                aria-label="ปิดหน้าหาตี้"
                onClick={onClose}
                className="grid size-9 place-items-center rounded-full bg-muted text-muted-foreground transition hover:text-foreground"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {/* SearchField when opened */}
          {searchOpen || searchQuery ? (
            <label className="flex h-10 items-center gap-2 rounded-full bg-muted px-3.5 ring-1 ring-border/70 focus-within:bg-card focus-within:ring-2 focus-within:ring-primary">
              <Search size={15} className="shrink-0 text-muted-foreground" />
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="ค้นหาชื่อสถานที่ คณะ หรือข้อความ"
                className="min-w-0 flex-1 bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted-foreground"
              />
              {searchQuery ? (
                <button
                  type="button"
                  aria-label="ล้างคำค้นหา"
                  onClick={() => setSearchQuery('')}
                  className="grid size-5 shrink-0 place-items-center rounded-full bg-muted-foreground/25 text-card"
                >
                  <X size={11} strokeWidth={3} />
                </button>
              ) : null}
            </label>
          ) : null}

          {/* LiquidGlassSegmentedControl: เปิดรับ | คำขอ | ตี้ของฉัน */}
          <div
            role="tablist"
            aria-label="มุมมองหาตี้"
            className="grid grid-cols-3 gap-1 rounded-[16px] border border-border/70 bg-muted/85 p-1"
          >
            {[
              { id: 'open' as const, label: 'เปิดรับ', icon: Compass, badge: 0 },
              { id: 'requests' as const, label: 'คำขอ', icon: Inbox, badge: pendingBadgeCount },
              { id: 'mine' as const, label: 'ตี้ของฉัน', icon: Users, badge: 0 },
            ].map((item) => {
              const active = tab === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => {
                    setTab(item.id);
                    setSelectedCategory('all');
                  }}
                  className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-[12px] px-2 text-[13.5px] transition ${
                    active
                      ? 'bg-primary font-extrabold text-primary-foreground shadow-sm'
                      : 'font-bold text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon size={14} className="shrink-0" />
                  <span>{item.label}</span>
                  {item.badge > 0 ? (
                    <span
                      className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10.5px] font-extrabold leading-none ${
                        active ? 'bg-white text-primary' : 'bg-coral text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Dynamic Category Chips matching mobile `PartyFinderSection.js` */}
          {availableCategories.length > 0 ? (
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-0.5 scrollbar-none">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`min-h-[36px] shrink-0 rounded-full border px-3.5 text-[12.5px] font-bold transition ${
                  selectedCategory === 'all'
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:bg-muted'
                }`}
              >
                ทั้งหมด
              </button>
              {availableCategories.map((cat) => {
                const active = selectedCategory === cat.id;
                const Icon = categoryLucideIcon(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-bold transition ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background text-foreground hover:bg-muted'
                    }`}
                  >
                    <Icon
                      size={13}
                      style={{ color: active ? 'currentColor' : cat.color || 'var(--muted-foreground)' }}
                    />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </header>

        {/* Feedback Banner */}
        {feedback ? (
          <div
            role="status"
            className={`mx-4 mt-3 flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-[13px] font-bold ${
              feedback.tone === 'error'
                ? 'bg-destructive/12 text-destructive'
                : 'bg-green-soft text-green'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" aria-label="ซ่อนข้อความ" onClick={() => setFeedback(null)}>
              <X size={14} />
            </button>
          </div>
        ) : null}

        {/* Scrollable Feed */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 scrollbar-subtle">
          {loading && openParties.length === 0 && myParties.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-16 text-muted-foreground">
              <Loader2 size={26} className="animate-spin text-primary" />
              <p className="text-[13.5px] font-semibold">กำลังโหลดตี้ในวิทยาเขต…</p>
            </div>
          ) : tab === 'requests' ? (
            visibleHostedRequests.length === 0 && visibleParties.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-[24px] border border-border bg-card px-6 py-12 text-center">
                <Mascot mood="calm" size={68} />
                <p className="text-[16px] font-extrabold text-foreground">ยังไม่มีคำขอเข้าร่วมตี้</p>
                <p className="max-w-xs text-[13px] text-muted-foreground">
                  คำขอเข้าร่วมตี้ที่คุณได้รับหรือส่งไปจะแสดงอยู่ที่นี่
                </p>
                {onOpenComposer ? (
                  <button
                    type="button"
                    onClick={() => onOpenComposer(defaultSpot)}
                    className="mt-1 inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-primary px-5 text-[13.5px] font-extrabold text-primary-foreground shadow-sm"
                  >
                    <Plus size={15} />
                    เปิดตี้ใหม่
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-5">
                {visibleHostedRequests.length > 0 ? (
                  <section className="space-y-2.5">
                    <h3 className="text-[13px] font-extrabold text-muted-foreground">
                      คำขอเข้าร่วมตี้ของคุณ ({visibleHostedRequests.length} คน)
                    </h3>
                    {visibleHostedRequests.map((req) => {
                      const party = partyById.get(req.partyId);
                      const spot = party ? resolvePartySpot(party, spots) : null;
                      const reqPhoto = profileImageUrl(req.avatarUri || req.requesterAvatarUri);
                      const approveBusy = busyKey === `approve:${req.partyId}:${req.requesterId}`;
                      const rejectBusy = busyKey === `reject:${req.partyId}:${req.requesterId}`;
                      return (
                        <div
                          key={`${req.partyId}-${req.requesterId}`}
                          className="flex items-center gap-3 rounded-[20px] border border-border bg-card p-3.5 shadow-2xs"
                        >
                          <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary text-[14px] font-black text-primary">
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
                          <button
                            type="button"
                            onClick={() => party && setDetailPartyId(party.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate text-[15px] font-extrabold text-foreground">
                              {req.requesterName || 'เพื่อนใน ม.อ.'}
                            </p>
                            <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                              ขอร่วมตี้ {spot?.name || party?.location?.name || ''}
                              {party ? ` · ${formatPartyScheduleLine(party)}` : ''}
                            </p>
                          </button>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => void handleApprove(req)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-primary px-3.5 text-[13px] font-extrabold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
                            >
                              {approveBusy ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <Check size={14} />
                              )}
                              อนุมัติ
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={() => void handleReject(req)}
                              aria-label="ปฏิเสธคำขอ"
                              className="grid size-9 place-items-center rounded-full bg-coral-soft text-coral transition hover:opacity-85 disabled:opacity-50"
                            >
                              {rejectBusy ? <Loader2 size={14} className="animate-spin" /> : <X size={15} />}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </section>
                ) : null}

                {visibleParties.length > 0 ? (
                  <section className="space-y-3">
                    <h3 className="text-[13px] font-extrabold text-muted-foreground">
                      คำขอที่คุณส่งไป ({visibleParties.length})
                    </h3>
                    <div className="space-y-4">{visibleParties.map(renderPartyCard)}</div>
                  </section>
                ) : null}
              </div>
            )
          ) : visibleParties.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-[24px] border border-border bg-card px-6 py-12 text-center">
              <Mascot mood="calm" size={70} />
              <p className="text-[16px] font-extrabold text-foreground">
                {searchQuery.trim()
                  ? `ไม่พบตี้ที่ตรงกับ "${searchQuery.trim()}"`
                  : tab === 'mine'
                    ? 'คุณยังไม่มีตี้ที่เปิดหรือเข้าร่วม'
                    : 'ยังไม่มีตี้ในหมวดนี้'}
              </p>
              <p className="max-w-xs text-[13px] text-muted-foreground">
                ชวนเพื่อนในวิทยาเขตทำกิจกรรมด้วยกัน ตั้งเวลา จุดนัด และจำนวนคนได้ทันที
              </p>
              {onOpenComposer ? (
                <button
                  type="button"
                  onClick={() => onOpenComposer(defaultSpot)}
                  className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary px-5 text-[14px] font-extrabold text-primary-foreground shadow-sm transition hover:bg-primary/90"
                >
                  <Plus size={16} />
                  เปิดตี้ใหม่
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              {visibleParties.map(renderPartyCard)}
              {tab === 'open' && hasMoreOpen ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setOpenLimit((prev) => prev + 30)}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-full border border-border bg-card text-[13.5px] font-bold text-primary transition hover:bg-muted disabled:opacity-50"
                >
                  {loading ? 'กำลังโหลดเพิ่มเติม…' : 'ดูตี้เพิ่มเติม'}
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* PartyDetailModal matching mobile PartyDetailModal */}
      <PartyDetailModal
        party={detailParty}
        spot={detailSpot}
        myUid={myUid}
        myRequestStatus={detailReqStatus}
        hostedPendingRequests={detailHostedReqs}
        busyKey={busyKey}
        onClose={() => setDetailPartyId(null)}
        onJoin={handleJoin}
        onWithdraw={handleWithdraw}
        onLeave={handleLeave}
        onCancel={handleCancel}
        onApprove={handleApprove}
        onReject={handleReject}
      />
    </div>,
    document.body,
  );
}
