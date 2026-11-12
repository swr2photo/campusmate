import { useEffect, useState } from 'react';
import { currentUser, errorMessage, notifyPlusChanged, rpc, subscribePlusChanges } from './api';

const PLUS_TEST_DAYS = 30;

type MembershipSnapshot = { plus?: boolean; plan?: string; isAdmin?: boolean; record?: { source?: string | null } | null };

export function AdminTestControls() {
  const user = currentUser();
  const [working, setWorking] = useState(false);
  const [membership, setMembership] = useState<MembershipSnapshot | null>(null);
  const [membershipError, setMembershipError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  async function loadMembership() {
    try {
      setMembership(await rpc<MembershipSnapshot>('getMembershipState', {}));
      setMembershipError(null);
    } catch (failure) {
      setMembershipError(errorMessage(failure));
    }
  }

  useEffect(() => {
    void loadMembership();
    return subscribePlusChanges(() => void loadMembership());
  }, []);

  async function run(label: string, action: () => Promise<void>) {
    setWorking(true);
    setFeedback(null);
    try {
      await action();
      notifyPlusChanged();
      await loadMembership();
      setFeedback({ tone: 'success', text: label });
    } catch (failure) {
      await loadMembership();
      setFeedback({ tone: 'error', text: errorMessage(failure) });
    } finally {
      setWorking(false);
    }
  }

  const grantPlus = () => rpc('adminConsole', { op: 'grantPlus', uid: user?.uid, activeUntil: Date.now() + PLUS_TEST_DAYS * 24 * 60 * 60 * 1000, note: 'test access from app' });
  const revokePlus = () => rpc('adminConsole', { op: 'revokePlus', uid: user?.uid, note: 'test access from app' });
  const setAdmin = (next: boolean) => rpc<{ isAdmin?: boolean }>('switchAdminMode', { isAdmin: next });

  const useFreeMode = () => run('สลับเป็นผู้ใช้ปกติ (Free) แล้ว', async () => {
    await revokePlus();
    await setAdmin(false);
  });

  const useVipMode = () => run('สลับเป็นผู้ใช้ VIP (Plus) แล้ว', async () => {
    await grantPlus();
    await setAdmin(false);
  });

  const useAdminMode = () => run('สลับเป็นโหมดแอดมิน (Admin) แล้ว', async () => {
    await setAdmin(true);
    await grantPlus();
  });

  const statusText = membershipError ? `โหลดสถานะไม่สำเร็จ: ${membershipError}` : membership
    ? `isPlus: ${membership.plus === true} · isAdmin: ${membership.isAdmin === true} · แผน: ${membership.plan ?? '-'} · แหล่งสิทธิ์: ${membership.record?.source ?? 'ไม่มี'}`
    : 'กำลังโหลดสถานะ…';

  return (
    <div className="space-y-3 rounded-2xl border border-dashed border-border p-4">
      <p className="text-xs font-bold text-foreground">ตั้งค่าทดสอบ (เฉพาะบัญชีซูเปอร์แอดมิน)</p>
      <p role="status" className="text-xs text-muted-foreground">{statusText}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={working} onClick={useFreeMode} className="rounded-full border border-border px-4 py-2 text-xs font-bold text-muted-foreground disabled:opacity-40">
          โหมดผู้ใช้ปกติ (Free)
        </button>
        <button type="button" disabled={working} onClick={useVipMode} className="rounded-full border border-border px-4 py-2 text-xs font-bold text-muted-foreground disabled:opacity-40">
          โหมดผู้ใช้ VIP (Plus)
        </button>
        <button type="button" disabled={working} onClick={useAdminMode} className="rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40">
          โหมดแอดมิน (Admin)
        </button>
      </div>
      {feedback && (
        <p role="alert" className={`text-xs font-semibold ${feedback.tone === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>{feedback.text}</p>
      )}
    </div>
  );
}