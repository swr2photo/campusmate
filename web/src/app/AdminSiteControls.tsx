import { useEffect, useState } from 'react';
import { errorMessage } from './api';
import {
  clearClientCaches,
  formatBangkok,
  fromBangkokInput,
  loadAdminSystemState,
  saveMaintenance,
  saveWebSystem,
  toBangkokInput,
  type AdminSystemState,
} from './siteStatus';

export function AdminSiteControls() {
  const [state, setState] = useState<AdminSystemState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [countdown, setCountdown] = useState('');
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  async function load() {
    try {
      const next = await loadAdminSystemState();
      setState(next);
      setTitle(next.maintenance.title ?? '');
      setMessage(next.maintenance.message ?? '');
      setEndsAt(toBangkokInput(next.maintenance.endsAt));
      setCountdown(toBangkokInput(next.webSystem.countdownTargetIso));
      setLoadError(null);
    } catch (failure) {
      setLoadError(errorMessage(failure));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function run(label: string, action: () => Promise<unknown>) {
    setWorking(true);
    setFeedback(null);
    try {
      await action();
      setFeedback({ tone: 'success', text: label });
      await load();
    } catch (failure) {
      setFeedback({ tone: 'error', text: errorMessage(failure) });
    } finally {
      setWorking(false);
    }
  }

  const saveMaintenanceSwitch = (nextEnabled: boolean) =>
    run(nextEnabled ? 'เปิดโหมดปรับปรุงเว็บไซต์แล้ว' : 'ปิดโหมดปรับปรุงเว็บไซต์แล้ว', async () => {
      if (!state) throw new Error('ยังไม่ได้โหลดสถานะ');
      await saveMaintenance(state, {
        enabled: nextEnabled,
        title: title.trim(),
        message: message.trim(),
        endsAt: fromBangkokInput(endsAt),
      });
    });

  const saveCountdown = () =>
    run('บันทึกเวลาเป้าหมายแล้ว', async () => {
      if (!state) throw new Error('ยังไม่ได้โหลดสถานะ');
      const iso = fromBangkokInput(countdown);
      if (!iso) throw new Error('กรุณาระบุเวลาเป้าหมาย');
      await saveWebSystem(state, { countdownTargetIso: iso });
    });

  const forceReset = () => {
    if (!window.confirm('สั่งรีเซ็ตหน้าเว็บของผู้ใช้ทั้งหมด? ผู้ใช้จะถูกรีโหลดและล้างแคชอัตโนมัติ')) return;
    void run('สั่งรีเซ็ตหน้าเว็บผู้ใช้ทั้งหมดแล้ว', async () => {
      if (!state) throw new Error('ยังไม่ได้โหลดสถานะ');
      await saveWebSystem(state, { bumpClientReset: true });
    });
  };

  const resetThisDevice = () => {
    void clearClientCaches().finally(() => window.location.reload());
  };

  const maintenanceLive = Boolean(state?.maintenance.enabled);

  return (
    <div className="space-y-4 rounded-2xl border border-dashed border-border p-4">
      <p className="text-xs font-bold text-foreground">ควบคุมระบบเว็บไซต์ (เฉพาะแอดมิน)</p>
      {loadError && <p role="alert" className="text-xs font-semibold text-destructive">โหลดสถานะไม่สำเร็จ: {loadError}</p>}
      {state && (
        <p role="status" className="text-xs text-muted-foreground">
          {maintenanceLive ? 'สถานะ: กำลังปิดปรับปรุงอยู่' : 'สถานะ: เปิดให้ใช้งานปกติ'} · รีเซ็ตเวอร์ชันปัจจุบัน {state.webSystem.clientResetVersion ?? 0}
        </p>
      )}

      <div className="space-y-2">
        <p className="text-xs font-bold text-foreground">โหมดปรับปรุงเว็บไซต์ (Maintenance Mode)</p>
        <input
          aria-label="หัวข้อการปิดปรับปรุง"
          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
          placeholder="หัวข้อ เช่น ปิดปรับปรุงชั่วคราว"
          maxLength={80}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <textarea
          aria-label="ข้อความแจ้งผู้ใช้"
          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs"
          placeholder="ขณะนี้เว็บไซต์กำลังปิดปรับปรุงระบบชั่วคราว กรุณากลับมาใหม่ภายหลัง"
          maxLength={600}
          rows={3}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          เวลาที่คาดว่าจะเสร็จ (เวลาไทย)
          <input type="datetime-local" className="rounded-xl border border-border bg-background px-3 py-2 text-xs" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={working || !state} onClick={() => void saveMaintenanceSwitch(!maintenanceLive)} className={`rounded-full px-4 py-2 text-xs font-bold disabled:opacity-40 ${maintenanceLive ? 'border border-border text-foreground' : 'bg-destructive text-white'}`}>
            {maintenanceLive ? 'ปิดโหมดปรับปรุง' : 'เปิดโหมดปรับปรุง'}
          </button>
          {maintenanceLive && (
            <button type="button" disabled={working || !state} onClick={() => void saveMaintenanceSwitch(true)} className="rounded-full border border-border px-4 py-2 text-xs font-bold text-muted-foreground disabled:opacity-40">
              บันทึกข้อความ
            </button>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">ผู้ใช้ทั่วไปจะเห็นหน้าปิดปรับปรุงเต็มจอ แอดมินยังเข้าใช้งานได้ตามปกติ</p>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <p className="text-xs font-bold text-foreground">เวลานับถอยหลังการยืนยันใบหน้า (Countdown)</p>
        <input type="datetime-local" aria-label="เวลาเป้าหมายการนับถอยหลัง" className="rounded-xl border border-border bg-background px-3 py-2 text-xs" value={countdown} onChange={(event) => setCountdown(event.target.value)} />
        {state?.webSystem.countdownTargetIso && <p className="text-[11px] text-muted-foreground">ปัจจุบัน: {formatBangkok(state.webSystem.countdownTargetIso)}</p>}
        <div>
          <button type="button" disabled={working || !state} onClick={() => void saveCountdown()} className="rounded-full border border-border px-4 py-2 text-xs font-bold text-muted-foreground disabled:opacity-40">
            บันทึกเวลาเป้าหมาย
          </button>
        </div>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <p className="text-xs font-bold text-foreground">รีเซ็ตหน้าเว็บ (Force Reload & Clear Cache)</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={working || !state} onClick={forceReset} className="rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40">
            สั่งรีเซ็ตหน้าเว็บผู้ใช้ทั้งหมด (Force Reload & Clear Cache)
          </button>
          <button type="button" disabled={working} onClick={resetThisDevice} className="rounded-full border border-border px-4 py-2 text-xs font-bold text-muted-foreground disabled:opacity-40">
            รีเซ็ตเฉพาะเครื่องนี้
          </button>
        </div>
        <p className="text-[11px] text-muted-foreground">ล้างแคชและ Service Worker โดยไม่ล้างการเข้าสู่ระบบของคุณ</p>
      </div>

      {feedback && <p role="alert" className={`text-xs font-semibold ${feedback.tone === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>{feedback.text}</p>}
    </div>
  );
}
