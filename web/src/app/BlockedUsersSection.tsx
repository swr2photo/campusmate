import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useState } from 'react';
import { Ban, UserRound } from 'lucide-react';
import { errorMessage, listBlockedProfiles, unblockUser } from './api';
import { facultyColor, profileImageUrl } from './shared';

type BlockedEntry = { id: string; name: string; faculty?: string; photo?: string };

export function BlockedUsersSection() {
  const [entries, setEntries] = useState<BlockedEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

    async function load() {
    setLoading(true);
    setError('');
    try {
      const profiles = await listBlockedProfiles();
      setEntries(
        profiles.map((profile, index) => ({
          id: profile.id,
          name: profile.nickname || profile.name || `บัญชีที่บล็อก ${index + 1}`,
          faculty: profile.faculty || undefined,
          photo: profileImageUrl(profile.avatarUri || profile.photoURL || profile.avatarUrl || undefined),
        })),
      );
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  }
useEffect(() => {
    void load();
  }, []);

  async function unblock(entry: BlockedEntry) {
    if (busyId) return;
    if (!window.confirm(`เลิกบล็อก ${entry.name}?\nเมื่อเลิกบล็อก การมองเห็นและการติดต่อจะเป็นไปตามการตั้งค่าความเป็นส่วนตัวของทั้งสองฝ่าย`)) return;
    setBusyId(entry.id);
    setError('');
    setNotice('');
    try {
      const result = await unblockUser(entry.id);
      setEntries((current) => current.filter((item) => item.id !== entry.id));
      setNotice(
        result?.chatRestored
          ? `เลิกบล็อก ${entry.name} แล้ว แชตเดิมกลับมาแล้ว คุยต่อได้ในหน้าแชต`
          : `เลิกบล็อก ${entry.name} แล้ว`,
      );
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusyId('');
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">บัญชีที่บล็อก</h2>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
          {loading ? <Skeleton className="inline-block h-3 w-14 align-middle" /> : `${entries.length} บัญชี`}
        </span>
      </div>

      {error && (
        <p role="alert" className="rounded-2xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-2xl bg-green-soft px-3 py-2 text-xs font-semibold text-green">
          {notice}
        </p>
      )}

      {!loading && entries.length === 0 && (
        <p className="text-xs text-muted-foreground">ยังไม่มีบัญชีที่บล็อก</p>
      )}

      {entries.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
          {entries.map((entry) => (
            <li key={entry.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-muted">
                {entry.photo ? (
                  <img src={entry.photo} alt="" className="size-full object-cover" />
                ) : (
                  <UserRound size={18} className="text-muted-foreground" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-foreground">{entry.name}</p>
                {entry.faculty && (
                  <p className="truncate text-[11px] font-semibold" style={{ color: facultyColor(entry.faculty) }}>{entry.faculty}</p>
                )}
              </div>
              <button
                type="button"
                disabled={!!busyId}
                onClick={() => void unblock(entry)}
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted disabled:opacity-40"
              >
                <Ban size={13} /> {busyId === entry.id ? 'กำลังดำเนินการ…' : 'เลิกบล็อก'}
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] text-muted-foreground">เลือกบัญชีที่ต้องการเลิกบล็อก คุณบล็อกอีกครั้งได้จากโปรไฟล์หรือห้องแชต</p>
    </section>
  );
}
