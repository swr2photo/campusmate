import { useEffect, useState } from 'react';
import { Crown, Gift, Loader2, X } from 'lucide-react';
import { errorMessage, notifyPlusChanged, rpc, subscribePlusChanges, subscribePlusRequests } from './api';
import { openPromotionsModal } from './promoApi';
import { webAnalyticsManager } from '../lib/analytics-manager';

type Package = 'monthly' | 'term';

const BENEFIT_ITEMS: { key: string; label: string }[] = [
  { key: 'superLike', label: 'ส่ง Super Like ให้คนที่สนใจเป็นพิเศษ' },
  { key: 'unlimitedRewind', label: 'ย้อนกลับ (Rewind) คนที่กดไม่เลือกได้ไม่จำกัด' },
  { key: 'incomingLikeProfiles', label: 'ดูว่าใครกดถูกใจคุณได้ทันที' },
  { key: 'profileBoost', label: 'Boost โปรไฟล์ขึ้นอันดับแรก 1 วัน / สัปดาห์' },
  { key: 'advancedFilters', label: 'ตัวกรองคณะ ชั้นปี และโหมดแนะนำขั้นสูง' },
  { key: 'campusPassport', label: 'Campus Passport สำรวจเพื่อนต่างวิทยาเขต' },
  { key: 'incognito', label: 'โหมดไม่ระบุตัวตน (Incognito)' },
  { key: 'readReceipts', label: 'ดูเวลาที่อีกฝ่ายอ่านข้อความแชต' },
  { key: 'partyVip', label: 'สิทธิ์ VIP ตี้และปักหมุดกิจกรรม' },
  { key: 'noAds', label: 'ไม่มีโฆษณาคั่นตลอดการใช้งาน' },
  { key: 'vipBadge', label: 'กรอบทองและป้ายสถานะ Plus พิเศษ' },
];

const PACKAGES: { id: Package; label: string; note: string }[] = [
  { id: 'monthly', label: 'รายเดือน', note: 'ต่ออายุทุกเดือน ยกเลิกได้ทุกเมื่อ' },
  { id: 'term', label: 'รายเทอม', note: 'ใช้งานตลอดภาคการศึกษา' },
];

/** Opens the CampusMate Plus purchase sheet; a verified membership change closes it. */
export function PlusModal() {
  const [feature, setFeature] = useState<string | null>(null);
  const [selected, setSelected] = useState<Package>('monthly');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [plusConfig, setPlusConfig] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    const loadConfig = () => {
      void rpc<{ plusConfig?: Record<string, boolean> }>('getMembershipState', {})
        .then((state) => {
          if (active && state?.plusConfig && typeof state.plusConfig === 'object') {
            setPlusConfig(state.plusConfig);
          }
        })
        .catch(() => undefined);
    };
    if (feature) loadConfig();
    const stop = subscribePlusChanges(loadConfig);
    return () => {
      active = false;
      stop();
    };
  }, [feature]);

  useEffect(
    () =>
      subscribePlusRequests(({ feature: requested }) => {
        setFeature(requested);
        setError('');
        setWaiting(false);
        webAnalyticsManager.track('plus_paywall_viewed', { feature: requested }, 'plus-modal');
      }),
    [],
  );

  useEffect(
    () =>
      subscribePlusChanges(() => {
        setWaiting(false);
        setFeature(null);
      }),
    [],
  );

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      void rpc<{ plus?: boolean }>('syncMembership', {})
        .then((state) => {
          if (state.plus) notifyPlusChanged();
        })
        .catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [waiting]);

  if (!feature) return null;

  const visibleBenefits = BENEFIT_ITEMS.filter((item) => plusConfig[item.key] !== false);

  const checkout = async () => {
    setBusy(true);
    setError('');
    webAnalyticsManager.track('begin_checkout', { package: selected, feature: feature || 'plus' }, 'plus-modal');
    try {
      const result = await rpc<{ url: string }>('createWebCheckout', { package: selected });
      window.open(result.url, '_blank', 'noopener,noreferrer');
      setWaiting(true);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="CampusMate Plus" className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4">
      <div className="relative w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl">
        <button type="button" onClick={() => setFeature(null)} aria-label="ปิด" className="absolute right-4 top-4 grid size-8 place-items-center rounded-full hover:bg-muted">
          <X size={18} />
        </button>
        <div className="flex items-center gap-2 text-amber">
          <Crown size={22} />
          <h2 className="text-lg font-extrabold text-foreground">CampusMate Plus</h2>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">ฟีเจอร์นี้ต้องเป็นสมาชิก Plus</p>
        <ul className="mt-4 space-y-2 text-sm text-foreground">
          {visibleBenefits.map((benefit) => (
            <li key={benefit.key} className="flex gap-2">
              <span className="text-amber">•</span>
              {benefit.label}
            </li>
          ))}
        </ul>
        <div role="radiogroup" aria-label="เลือกแพ็กเกจ" className="mt-5 grid grid-cols-2 gap-2">
          {PACKAGES.map((pkg) => (
            <button
              key={pkg.id}
              type="button"
              role="radio"
              aria-checked={selected === pkg.id}
              onClick={() => setSelected(pkg.id)}
              className={`rounded-2xl border p-3 text-left transition active:scale-95 ${selected === pkg.id ? 'border-amber bg-amber/10' : 'border-border bg-background'}`}
            >
              <p className="text-sm font-bold text-foreground">{pkg.label}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{pkg.note}</p>
            </button>
          ))}
        </div>
        {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
        {waiting && <p className="mt-3 text-xs text-muted-foreground">รอยืนยันการชำระเงินจากเซิร์ฟเวอร์…</p>}
        <button
          type="button"
          onClick={() => void checkout()}
          disabled={busy || waiting}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-amber px-5 py-3 text-sm font-bold text-white shadow active:scale-95 disabled:opacity-50"
        >
          {busy && <Loader2 size={16} className="animate-spin" />}
          สมัคร CampusMate Plus ผ่านเว็บ
        </button>
        <button
          type="button"
          onClick={() => {
            setFeature(null);
            openPromotionsModal();
          }}
          className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs font-extrabold text-indigo-700 transition hover:bg-indigo-100/70 dark:border-indigo-500/30 dark:bg-indigo-950/40 dark:text-indigo-300"
        >
          <Gift size={14} />
          สแกน QR โปรโมชั่น / ชวนเพื่อนรับ Plus ฟรี
        </button>
      </div>
    </div>
  );
}
