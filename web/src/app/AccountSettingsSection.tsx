import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useState } from 'react';
import { KeyRound, LogOut, RefreshCw } from 'lucide-react';
import { currentUser, errorMessage, rpc } from './api';
import { getOrCreateWebIdentity } from './crypto';
import { createWebPinBackup, recoverWebIdentityWithPin } from './keyBackup';
import { AdminTestControls } from './AdminTestControls';
import { isSuperAdminEmail } from './testAccess.mjs';

type KeyBackupStatus = { hasBackup?: boolean; isLocked?: boolean; remainingAttempts?: number };

const PIN_PATTERN = /^\d{6}$/;

export function AccountSettingsSection({ onSignOut }: { onSignOut: () => void }) {
  const userId = currentUser()?.uid ?? '';
  const [backup, setBackup] = useState<KeyBackupStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [mode, setMode] = useState<'idle' | 'set' | 'change'>('idle');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  async function refresh() {
    setLoading(true);
    try {
      setBackup(await rpc<KeyBackupStatus>('getKeyBackupStatus', {}));
    } catch (failure) {
      setFeedback({ tone: 'error', text: errorMessage(failure) });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  function resetForm() {
    setMode('idle');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
  }

  async function run(action: () => Promise<string>) {
    setWorking(true);
    setFeedback(null);
    try {
      const text = await action();
      resetForm();
      setFeedback({ tone: 'success', text });
      await refresh();
    } catch (failure) {
      setFeedback({ tone: 'error', text: errorMessage(failure) });
    } finally {
      setWorking(false);
    }
  }

  function validateNewPin(): string | null {
    if (!PIN_PATTERN.test(newPin)) return 'รหัส PIN ต้องเป็นตัวเลข 6 หลัก';
    if (newPin !== confirmPin) return 'รหัส PIN ใหม่ไม่ตรงกัน';
    return null;
  }

  function handleSetPin() {
    const problem = validateNewPin();
    if (problem) {
      setFeedback({ tone: 'error', text: problem });
      return;
    }
    void run(async () => {
      await createWebPinBackup(newPin, userId, getOrCreateWebIdentity(userId));
      return 'ตั้ง PIN สำรองแชตเรียบร้อยแล้ว';
    });
  }

  function handleChangePin() {
    const problem = validateNewPin();
    if (problem) {
      setFeedback({ tone: 'error', text: problem });
      return;
    }
    if (!PIN_PATTERN.test(currentPin)) {
      setFeedback({ tone: 'error', text: 'กรุณากรอก PIN เดิม 6 หลัก' });
      return;
    }
    void run(async () => {
      const identity = await recoverWebIdentityWithPin(currentPin, userId);
      await createWebPinBackup(newPin, userId, identity);
      return 'เปลี่ยน PIN สำรองแชตเรียบร้อยแล้ว';
    });
  }

  const hasBackup = backup?.hasBackup === true;
  const locked = backup?.isLocked === true;

  return (
    <section className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">ตั้งค่าบัญชี</h2>
        <button
          type="button"
          disabled={loading || working}
          onClick={() => void refresh()}
          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-40"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> รีเฟรช
        </button>
      </div>

      {feedback && (
        <p
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl px-3 py-2 text-xs font-semibold ${
            feedback.tone === 'error'
              ? 'bg-destructive/10 text-destructive'
              : 'bg-green-500/10 text-green-600 dark:text-green-400'
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-foreground">
            <KeyRound size={15} className="text-primary" />
            PIN สำรองแชต (กู้คืนข้อความเก่า)
          </div>
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
            {loading ? <Skeleton className="inline-block h-3 w-16 align-middle" /> : hasBackup ? 'ตั้งค่าแล้ว' : 'ยังไม่ได้ตั้งค่า'}
          </span>
        </div>
        {locked && (
          <p className="text-xs text-destructive">PIN ถูกล็อกชั่วคราวจากการกรอกผิดหลายครั้ง กรุณารอสักครู่แล้วลองใหม่</p>
        )}

        {mode === 'idle' && !loading && (
          <div className="flex flex-wrap gap-2">
            {hasBackup ? (
              <button
                type="button"
                disabled={working || locked}
                onClick={() => setMode('change')}
                className="rounded-full border border-border px-4 py-2 text-xs font-bold text-foreground hover:bg-muted disabled:opacity-40"
              >
                เปลี่ยน PIN
              </button>
            ) : (
              <button
                type="button"
                disabled={working}
                onClick={() => setMode('set')}
                className="rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40"
              >
                ตั้ง PIN
              </button>
            )}
          </div>
        )}

        {mode !== 'idle' && (
          <form
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (mode === 'set') handleSetPin();
              else handleChangePin();
            }}
          >
            {mode === 'change' && (
              <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground sm:col-span-2">
                PIN เดิม (6 หลัก)
                <input
                  value={currentPin}
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="off"
                  onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                  className="rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal tracking-widest"
                />
              </label>
            )}
            <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
              PIN ใหม่ (6 หลัก)
              <input
                value={newPin}
                inputMode="numeric"
                maxLength={6}
                autoComplete="new-password"
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                className="rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal tracking-widest"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
              ยืนยัน PIN ใหม่
              <input
                value={confirmPin}
                inputMode="numeric"
                maxLength={6}
                autoComplete="new-password"
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                className="rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal tracking-widest"
              />
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <button
                type="submit"
                disabled={working}
                className="rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40"
              >
                {working ? 'กำลังบันทึก…' : 'บันทึก PIN'}
              </button>
              <button
                type="button"
                disabled={working}
                onClick={resetForm}
                className="rounded-full border border-border px-4 py-2 text-xs font-bold text-muted-foreground disabled:opacity-40"
              >
                ยกเลิก
              </button>
            </div>
          </form>
        )}
      </div>

      {isSuperAdminEmail(currentUser()?.email ?? '') && <AdminTestControls />}

      <div className="border-t border-border pt-4">
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs font-bold text-muted-foreground hover:text-foreground"
        >
          <LogOut size={14} /> ออกจากระบบ
        </button>
      </div>
    </section>
  );
}