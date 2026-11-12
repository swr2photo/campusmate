import { useEffect, useState } from 'react';
import { Crown, Loader2, X } from 'lucide-react';
import { errorMessage, notifyPlusChanged, rpc, subscribePlusChanges, subscribePlusRequests } from './api';

type Package = 'monthly' | 'term';

const BENEFITS = [
  'ปัดถูกใจและ Super Like ได้ไม่จำกัด',
  'ย้อนกลับ (Rewind) คนที่กดไม่เลือกได้ไม่จำกัด',
  'ดูว่าใครกดถูกใจคุณได้ทันที',
  'ตัวกรองคณะ ชั้นปี และเวลาว่าง',
  'ไม่มีโฆษณาและสิทธิ์ Plus badge',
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

  useEffect(
    () =>
      subscribePlusRequests(({ feature: requested }) => {
        setFeature(requested);
        setError('');
        setWaiting(false);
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

  const checkout = async () => {
    setBusy(true);
    setError('');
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
          {BENEFITS.map((benefit) => (
            <li key={benefit} className="flex gap-2">
              <span className="text-amber">•</span>
              {benefit}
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
      </div>
    </div>
  );
}
