import { useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, Loader2, Mail, ShieldAlert, Trash2, X } from 'lucide-react';
import { currentUser, errorMessage, rpc, signOut } from './api';

type DeleteAccountModalProps = {
  open: boolean;
  email: string;
  onClose: () => void;
};

function maskEmail(raw: string): string {
  const value = raw.trim();
  const at = value.indexOf('@');
  if (at <= 1) return value;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  return `${local.slice(0, 2)}${'*'.repeat(Math.max(2, local.length - 2))}@${domain}`;
}

function clearLocalAppStorage() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('campusmate_')) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage restriction errors.
  }
}

export function DeleteAccountModal({ open, email, onClose }: DeleteAccountModalProps) {
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmedUnderstand, setConfirmedUnderstand] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPassword('');
      setOtp('');
      setOtpSent(false);
      setCooldown(0);
      setConfirmedUnderstand(false);
      setError(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  if (!open) return null;

  const accountEmail = email || currentUser()?.email || '';

  async function handleSendOtp() {
    setSendingOtp(true);
    setError(null);
    try {
      await rpc<{ sent?: boolean; email?: string }>('sendAccountDeletionOtp', {});
      setOtpSent(true);
      setCooldown(60);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleConfirmDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmedUnderstand) {
      setError('กรุณายืนยันว่าคุณเข้าใจว่าการลบบัญชีไม่สามารถย้อนกลับได้');
      return;
    }
    if (!password.trim()) {
      setError('กรุณากรอกรหัสผ่านบัญชีของคุณ');
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('กรุณากรอกรหัส OTP 6 หลักที่ส่งไปยังอีเมลสถาบันของคุณ');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await rpc('verifyPassword', { password });
      await rpc('verifyAccountDeletionOtp', { code: otp.trim() });
      await rpc('deleteUserData', {});
      clearLocalAppStorage();
      await signOut().catch(() => undefined);
    } catch (err) {
      setError(errorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ยืนยันการลบบัญชีผู้ใช้ถาวร"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] border border-destructive/30 bg-background p-5 shadow-2xl sm:rounded-[28px] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-destructive/15 text-destructive">
              <ShieldAlert size={20} />
            </span>
            <div>
              <h2 className="text-base font-black text-foreground">ลบบัญชีผู้ใช้ถาวร</h2>
              <p className="text-xs text-muted-foreground">การดำเนินการนี้ไม่สามารถกู้คืนได้</p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="grid size-8 place-items-center rounded-full border border-border/60 text-muted-foreground transition hover:text-foreground disabled:opacity-50"
          >
            <X size={15} />
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-destructive/25 bg-destructive/8 p-3.5 text-xs leading-relaxed text-foreground">
          <p className="flex items-center gap-1.5 font-extrabold text-destructive">
            <AlertTriangle size={14} />
            ข้อมูลที่จะถูกลบออกอย่างถาวร
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
            <li>โปรไฟล์ รูปภาพ ความสนใจ และการยืนยันตัวตน</li>
            <li>ประวัติการถูกใจ คู่แมตช์ และข้อความแชตทั้งหมด</li>
            <li>การเข้าร่วมตี้ นัดหมายกิจกรรม และสิทธิ์การใช้งานต่าง ๆ</li>
          </ul>
        </div>

        <form onSubmit={(e) => void handleConfirmDelete(e)} className="mt-4 space-y-4">
          {accountEmail && (
            <div className="flex items-center gap-2 rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              <Mail size={14} className="shrink-0 text-primary" />
              <span>บัญชีที่จะลบ:</span>
              <span className="font-bold text-foreground">{maskEmail(accountEmail)}</span>
            </div>
          )}

          {/* Step 1: Send email OTP */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-foreground">
              1. ขอรหัส OTP 6 หลักทางอีเมลสถาบัน
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="รหัส OTP 6 หลัก"
                className="min-w-0 flex-1 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm font-bold tracking-widest text-foreground outline-none focus:border-destructive"
              />
              <button
                type="button"
                disabled={sendingOtp || cooldown > 0 || submitting}
                onClick={() => void handleSendOtp()}
                className="shrink-0 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs font-extrabold text-foreground transition hover:bg-muted disabled:opacity-50"
              >
                {sendingOtp
                  ? 'กำลังส่ง...'
                  : cooldown > 0
                    ? `ส่งอีกครั้ง (${cooldown}s)`
                    : otpSent
                      ? 'ส่งรหัสใหม่'
                      : 'ส่งรหัส OTP'}
              </button>
            </div>
            {otpSent && (
              <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                ส่งรหัส OTP ไปยัง {maskEmail(accountEmail)} แล้ว (มีอายุ 10 นาที)
              </p>
            )}
          </div>

          {/* Step 2: Current password */}
          <div className="space-y-1.5">
            <label className="block text-xs font-extrabold text-foreground">
              2. กรอกรหัสผ่านปัจจุบันเพื่อยืนยันตัวตน
            </label>
            <div className="relative">
              <KeyRound size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="รหัสผ่านของคุณ"
                autoComplete="current-password"
                className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-3.5 text-sm text-foreground outline-none focus:border-destructive"
              />
            </div>
          </div>

          {/* Step 3: Acknowledge irreversibility */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-card p-3">
            <input
              type="checkbox"
              checked={confirmedUnderstand}
              onChange={(e) => setConfirmedUnderstand(e.target.checked)}
              className="mt-0.5 size-4 rounded border-border accent-destructive"
            />
            <span className="text-xs leading-snug text-muted-foreground">
              ฉันเข้าใจและยอมรับว่าบัญชีและข้อมูลทั้งหมดจะถูกลบถาวรและไม่สามารถกู้คืนกลับมาได้อีก
            </span>
          </label>

          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="flex-1 rounded-2xl border border-border bg-card py-3 text-xs font-extrabold text-foreground transition hover:bg-muted disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-destructive py-3 text-xs font-extrabold text-white shadow-xs transition hover:brightness-105 disabled:opacity-50"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
              ยืนยันลบบัญชี
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
