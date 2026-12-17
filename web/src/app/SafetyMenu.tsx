import { useEffect, useState } from 'react';
import { Ban, Flag, MoreHorizontal, UserX } from 'lucide-react';
import { errorMessage, rpc } from './api';

export const REPORT_REASONS = [
  { id: 'nudity', label: 'ภาพลามกอนาจาร / โป๊เปลือย' },
  { id: 'harassment', label: 'การคุกคาม / ข่มขู่ / กลั่นแกล้ง' },
  { id: 'scam', label: 'สแปม / หลอกลวง / โฆษณา' },
  { id: 'violence', label: 'ความรุนแรง / สิ่งผิดกฎหมาย' },
  { id: 'other', label: 'พฤติกรรมไม่เหมาะสมอื่นๆ' },
] as const;

export type SafetyTarget = {
  userId: string;
  name: string;
  conversationId?: string;
  canUnmatch: boolean;
  onDone: (action: 'blocked' | 'unmatched' | 'reported') => void;
};

export function SafetyMenu({ target }: { target: SafetyTarget }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'menu' | 'report'>('menu');
  const [reason, setReason] = useState<string>(REPORT_REASONS[0].id);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  function close() {
    setOpen(false);
    setMode('menu');
    setError('');
    setDetails('');
  }

  async function run(action: () => Promise<void>, kind: 'blocked' | 'unmatched' | 'reported', message: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
      setNotice(message);
      close();
      target.onDone(kind);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const block = () =>
    run(
      async () => {
        await rpc('blockUser', { targetUserId: target.userId });
      },
      'blocked',
      `บล็อก ${target.name} แล้ว`,
    );

  const unmatch = () =>
    run(
      async () => {
        await rpc('unmatchProfile', { targetUserId: target.userId });
      },
      'unmatched',
      `ยกเลิกการแมตช์กับ ${target.name} แล้ว`,
    );

  const report = () =>
    run(
      async () => {
        await rpc('submitReport', {
          reportedUserId: target.userId,
          conversationId: target.conversationId,
          reason,
          details: details.trim(),
        });
      },
      'reported',
      `ส่งรายงาน ${target.name} แล้ว ทีมงานจะตรวจสอบ`,
    );

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label="เมนูความปลอดภัย"
        aria-expanded={open}
        title="บล็อก / รายงาน"
        className="grid size-9 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
      >
        <MoreHorizontal size={18} />
      </button>

      {notice && !open && (
        <p role="status" className="absolute right-0 top-11 z-20 w-56 rounded-xl bg-card p-2 text-xs shadow-lg">
          {notice}
        </p>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="ความปลอดภัยของผู้ใช้"
          className="absolute right-0 top-11 z-[1000] w-72 rounded-2xl border border-[#e2e8f0] bg-[#ffffff] p-3 text-sm text-foreground shadow-[0_12px_32px_rgba(15,23,42,0.16)]"
        >
          {mode === 'menu' ? (
            <div className="flex flex-col gap-1">
              {target.canUnmatch && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void unmatch()}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-muted disabled:opacity-50"
                >
                  <UserX size={16} /> ยกเลิกการแมตช์
                </button>
              )}
              <button
                type="button"
                onClick={() => setMode('report')}
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-muted"
              >
                <Flag size={16} /> รายงานผู้ใช้
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void block()}
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-destructive hover:bg-destructive/10 disabled:opacity-50"
              >
                <Ban size={16} /> บล็อกผู้ใช้
              </button>
            </div>
          ) : (
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void report();
              }}
            >
              <p className="font-bold text-foreground">รายงาน {target.name}</p>
              {REPORT_REASONS.map((item) => (
                <label key={item.id} className="flex items-center gap-2 text-xs">
                  <input
                    type="radio"
                    name="report-reason"
                    value={item.id}
                    checked={reason === item.id}
                    onChange={() => setReason(item.id)}
                  />
                  {item.label}
                </label>
              ))}
              <textarea
                value={details}
                maxLength={500}
                onChange={(event) => setDetails(event.target.value)}
                placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ)"
                rows={3}
                className="rounded-xl border border-border bg-background p-2 text-xs outline-none focus:border-primary"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setMode('menu')} className="rounded-xl px-3 py-1.5 text-xs">
                  ย้อนกลับ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-destructive px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  {busy ? 'กำลังส่ง…' : 'ส่งรายงาน'}
                </button>
              </div>
            </form>
          )}
          {error && (
            <p role="alert" className="mt-2 text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}