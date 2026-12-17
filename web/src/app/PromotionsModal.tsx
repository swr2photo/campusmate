import { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Gift,
  Loader2,
  QrCode,
  ScanLine,
  Sparkles,
  X,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { notifyPlusChanged } from './api';
import { CampusQrCard } from './CampusQrCard';
import { CampusQrScannerBody } from './CampusQrScannerModal';
import {
  formatRemainingPlusWindow,
  formatThaiDateTime,
  getPromotionHub,
  redeemCampusQr,
  type PromotionHubData,
  type RecommendedPromoItem,
} from './promoApi';

interface PromotionsModalProps {
  open: boolean;
  onClose: () => void;
  initialQrToken?: string | null;
}

type PromoModeTab = 'myQr' | 'scan' | 'history';

/** Special Promotions Hub for Web with 3 tabs: My QR (+ Recommended Promos), Scanner, and Active/Expired History. */
export function PromotionsModal({ open, onClose, initialQrToken }: PromotionsModalProps) {
  const [hub, setHub] = useState<PromotionHubData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PromoModeTab>('myQr');
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimNotice, setClaimNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadHub = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getPromotionHub();
      setHub(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลโปรโมชั่นได้');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setClaimNotice(null);
    void loadHub();
    if (initialQrToken) {
      setPendingToken(initialQrToken);
      setActiveTab('scan');
    } else {
      setPendingToken(null);
      setActiveTab('myQr');
    }
  }, [open, initialQrToken, loadHub]);

  const handleClaimRecommended = async (promo: RecommendedPromoItem) => {
    if (claimingId || promo.alreadyClaimed) return;
    setClaimingId(promo.id);
    setClaimNotice(null);
    try {
      const res = await redeemCampusQr(promo.qrPayload || promo.code);
      notifyPlusChanged();
      setClaimNotice({
        type: 'ok',
        text: `รับสิทธิ์ "${res.title}" (+${res.grantedDays} วัน) สำเร็จแล้ว`,
      });
      await loadHub();
    } catch (err) {
      setClaimNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ไม่สามารถรับสิทธิ์โปรโมชั่นนี้ได้',
      });
    } finally {
      setClaimingId(null);
    }
  };

  if (!open) return null;

  const nowMs = Date.now();
  const activePromo =
    hub?.promoGrant && hub.promoGrant.activeUntil > nowMs ? hub.promoGrant : null;
  const recommendedPromos = hub?.recommendedPromos ?? [];

  // Split history items into Active (กำลังใช้งาน) vs Expired (หมดอายุแล้ว)
  const allHistoryItems: Array<{
    key: string;
    title: string;
    subtitle: string;
    grantedDays: number;
    untilMs: number;
    isActive: boolean;
    kind: 'referral' | 'promo';
  }> = [];

  if (hub?.claimedReferral) {
    const refActive =
      hub.claimedReferral.isActive ?? hub.claimedReferral.newUntilMs > nowMs;
    allHistoryItems.push({
      key: `ref-${hub.claimedReferral.claimedAtMs}`,
      title: `คำเชิญจาก ${hub.claimedReferral.referrer.displayName}`,
      subtitle: `รับเมื่อ ${formatThaiDateTime(hub.claimedReferral.claimedAtMs)}`,
      grantedDays: hub.claimedReferral.grantedDays,
      untilMs: hub.claimedReferral.newUntilMs,
      isActive: refActive,
      kind: 'referral',
    });
  }

  for (const r of hub?.redemptions ?? []) {
    const isAct = r.isActive ?? r.newUntilMs > nowMs;
    allHistoryItems.push({
      key: r.id,
      title: r.title,
      subtitle: `${r.code} · รับเมื่อ ${formatThaiDateTime(r.createdAtMs)}`,
      grantedDays: r.grantedDays,
      untilMs: r.newUntilMs,
      isActive: isAct,
      kind: 'promo',
    });
  }

  const activeHistoryItems = allHistoryItems.filter((i) => i.isActive);
  const expiredHistoryItems = allHistoryItems.filter((i) => !i.isActive);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="โปรโมชั่นพิเศษ"
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-[#F4F5F8] shadow-2xl dark:border-[#342D27] dark:bg-[#171411]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-5 py-3.5 dark:border-[#2C2621] dark:bg-[#1F1B17]">
          <div className="flex items-center gap-2.5">
            <Gift size={20} className="shrink-0 text-rose-500 dark:text-rose-400" />
            <h2 className="text-base font-extrabold text-foreground">โปรโมชั่นพิเศษ</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดโปรโมชั่นพิเศษ"
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Toggle: คิวอาร์ของฉัน <-> สแกนคิวอาร์ <-> ประวัติรับสิทธิ์ */}
        <div className="border-b border-slate-200/80 bg-white/80 px-4 py-2.5 dark:border-[#2C2621] dark:bg-[#1B1714] sm:px-5">
          <div
            role="tablist"
            aria-label="เลือกมุมมองโปรโมชั่น"
            className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200/80 bg-[#EAECEF] p-1 dark:border-[#2B2520] dark:bg-[#120F0D]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'myQr'}
              onClick={() => setActiveTab('myQr')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
                activeTab === 'myQr'
                  ? 'bg-white text-primary shadow-sm dark:bg-[#2D2722] dark:text-[#FF787E]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#ABA198] dark:hover:text-white'
              }`}
            >
              <QrCode size={14} />
              <span className="truncate">คิวอาร์ของฉัน</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'scan'}
              onClick={() => setActiveTab('scan')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
                activeTab === 'scan'
                  ? 'bg-white text-primary shadow-sm dark:bg-[#2D2722] dark:text-[#FF787E]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#ABA198] dark:hover:text-white'
              }`}
            >
              <ScanLine size={14} />
              <span className="truncate">สแกนคิวอาร์</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'history'}
              onClick={() => setActiveTab('history')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
                activeTab === 'history'
                  ? 'bg-white text-primary shadow-sm dark:bg-[#2D2722] dark:text-[#FF787E]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#ABA198] dark:hover:text-white'
              }`}
            >
              <Clock size={14} />
              <span className="truncate">ประวัติรับสิทธิ์</span>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {claimNotice && (
            <div
              className={`flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold ${
                claimNotice.type === 'ok'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-destructive/12 text-destructive'
              }`}
            >
              <span>{claimNotice.text}</span>
              <button
                type="button"
                onClick={() => setClaimNotice(null)}
                className="opacity-70 hover:opacity-100"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {activeTab === 'scan' ? (
            <CampusQrScannerBody
              active={open && activeTab === 'scan'}
              initialToken={pendingToken}
              doneLabel="ดูประวัติรับสิทธิ์"
              onDone={() => {
                setPendingToken(null);
                setActiveTab('history');
              }}
              onSuccess={() => {
                void loadHub();
              }}
            />
          ) : loading && !hub ? (
            <div role="status" aria-busy="true" className="space-y-4">
              <span className="sr-only">กำลังโหลดสิทธิ์โปรโมชั่น…</span>
              <div className="flex flex-col items-center gap-3 rounded-3xl border border-slate-200/80 bg-white p-6 dark:border-[#2F2924] dark:bg-[#221E1A]">
                <Skeleton className="h-5 w-36 rounded-full" />
                <Skeleton className="size-44 rounded-2xl" />
                <Skeleton className="h-8 w-32 rounded-xl" />
              </div>
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-center">
              <p className="text-sm font-bold text-destructive">{error}</p>
              <button
                type="button"
                onClick={() => void loadHub()}
                className="mt-2 rounded-xl bg-primary px-4 py-1.5 text-xs font-extrabold text-primary-foreground"
              >
                ลองใหม่
              </button>
            </div>
          ) : hub ? (
            activeTab === 'history' ? (
              <div className="space-y-4">
                {/* Section 1: กำลังใช้งาน (Active) — Unified Clean Card without Icon Background Box */}
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-foreground">กำลังใช้งาน</p>

                  <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-[#322C26] dark:bg-[#221E1A]">
                    {activePromo ? (
                      <div className="flex items-center justify-between gap-3 border-b border-emerald-100 bg-emerald-50/90 px-4 py-3 dark:border-emerald-500/20 dark:bg-emerald-950/35">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                            สิทธิ์ Plus พิเศษ
                          </p>
                          <p className="truncate text-[11px] text-emerald-700 dark:text-emerald-400">
                            ใช้ได้ถึง {formatThaiDateTime(activePromo.activeUntil)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-extrabold text-white">
                          {formatRemainingPlusWindow(activePromo.activeUntil)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <p className="text-xs font-semibold text-muted-foreground">
                          ไม่มีโปรโมชั่นที่กำลังใช้งาน
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('scan')}
                          className="shrink-0 rounded-xl bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"
                        >
                          สแกน QR
                        </button>
                      </div>
                    )}

                    {activeHistoryItems.length > 0 && (
                      <div className="divide-y divide-slate-200/70 px-4 dark:divide-[#322C26]">
                        {activeHistoryItems.map((item) => (
                          <div
                            key={item.key}
                            className="flex items-center justify-between gap-3 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-foreground">{item.title}</p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {item.subtitle}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full bg-emerald-500/12 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                              +{item.grantedDays} วัน
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Section 2: หมดอายุแล้ว (Expired) */}
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-muted-foreground">หมดอายุแล้ว</p>
                  {expiredHistoryItems.length > 0 ? (
                    <div className="divide-y divide-slate-200/70 overflow-hidden rounded-2xl border border-slate-200/70 bg-white/85 px-4 dark:divide-[#322C26] dark:border-[#322C26] dark:bg-[#221E1A]/85">
                      {expiredHistoryItems.map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-3 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-foreground">{item.title}</p>
                            <p className="truncate text-[11px] text-muted-foreground">{item.subtitle}</p>
                          </div>
                          <span className="shrink-0 rounded-full bg-slate-200/70 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                            +{item.grantedDays} วัน
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : hub.expiredPromoGrant ? (
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white/85 px-4 py-2.5 dark:border-[#322C26] dark:bg-[#221E1A]/85">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-foreground">
                          {hub.expiredPromoGrant.campaignTitle || 'สิทธิ์ทดลอง CampusMate Plus'}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          ถึง {formatThaiDateTime(hub.expiredPromoGrant.activeUntil)}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-200/70 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                        หมดอายุ
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200/70 bg-white/60 px-4 py-3 text-center text-xs text-muted-foreground dark:border-[#322C26] dark:bg-[#221E1A]/60">
                      ไม่มีรายการที่หมดอายุ
                    </div>
                  )}
                </div>

                {hub.invitedFriends.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-extrabold text-muted-foreground">
                      เพื่อนที่ใช้คำเชิญของคุณ ({hub.referralCount})
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {hub.invitedFriends.slice(0, 4).map((f) => (
                        <div
                          key={f.uid}
                          className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-2.5 dark:border-[#322C26] dark:bg-[#221E1A]"
                        >
                          <img
                            src={f.photoUrl || '/icon.png'}
                            alt={f.displayName}
                            className="size-8 rounded-full bg-muted object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-foreground">{f.displayName}</p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {f.university || 'CampusMate'}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* My QR + Recommended Promotions */
              <div className="space-y-4">
                {recommendedPromos.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                        <Sparkles size={13} className="text-rose-500" /> โปรโมชั่นแนะนำ
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        กดรับสิทธิ์ได้ทันที
                      </span>
                    </div>
                    <div className="space-y-2">
                      {recommendedPromos.map((promo) => (
                        <div
                          key={promo.id}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/90 via-white to-rose-50/90 px-3.5 py-2.5 dark:border-indigo-500/30 dark:from-indigo-950/40 dark:via-[#221E1A] dark:to-rose-950/30"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-extrabold text-foreground">
                                {promo.title}
                              </p>
                              <span className="shrink-0 rounded-full bg-rose-500/12 px-2 py-0.5 text-[10px] font-black text-rose-600 dark:text-rose-300">
                                +{promo.plusDays} วัน
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              {promo.remaining !== null
                                ? `คงเหลือ ${promo.remaining.toLocaleString('th-TH')} สิทธิ์`
                                : 'สิทธิ์ไม่จำกัด'}
                              {promo.expiresAtMs
                                ? ` · ${formatRemainingPlusWindow(promo.expiresAtMs)}`
                                : ''}
                            </p>
                          </div>
                          {promo.alreadyClaimed ? (
                            <span className="shrink-0 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                              รับแล้ว
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={claimingId === promo.id}
                              onClick={() => void handleClaimRecommended(promo)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-gradient-to-r from-indigo-600 to-rose-500 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-xs transition hover:opacity-95 disabled:opacity-55"
                            >
                              {claimingId === promo.id ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : null}
                              รับสิทธิ์
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <CampusQrCard
                  value={hub.referralQrPayload}
                  code={hub.referralCode}
                  title="CAMPUSMATE PASS"
                  subtitle={`เพื่อนสแกนรับ Plus +${hub.referralDays} วัน`}
                  badgeText={hub.referralCount > 0 ? `ชวนแล้ว ${hub.referralCount}` : 'VIP PASS'}
                  qrSize={192}
                  downloadFileName={`campusmate-invite-${hub.referralCode}`}
                />
              </div>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
