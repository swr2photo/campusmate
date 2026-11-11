import { useEffect, useState } from 'react';
import {
  Heart,
  Sparkles,
  X,
  MessageCircle,
  ShieldCheck,
  UserCheck,
  RefreshCw,
} from 'lucide-react';
import { errorMessage, rpc } from './api';
import { facultyColor, profileImageUrl } from './shared';

export type IncomingLike = {
  decisionId: string;
  isSuperLike?: boolean;
  likeMessage?: string | null;
  createdAt?: number;
  profile?: {
    id: string;
    name?: string;
    nickname?: string;
    avatarUri?: string;
    photoURL?: string;
    gallery?: string[];
    age?: number;
    faculty?: string;
    year?: string;
    university?: string;
    bio?: string;
    isFaceVerified?: boolean;
  };
};

type LikeSummary = {
  pendingCount?: number;
  pendingLikes?: IncomingLike[];
  identitiesAvailable?: boolean;
};

export function LikesTab({
  onNavigateToChat,
  onLikesChanged,
}: {
  onNavigateToChat?: () => void;
  onLikesChanged?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<LikeSummary | null>(null);
  const [actionNotice, setActionNotice] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [selectedLike, setSelectedLike] = useState<IncomingLike | null>(null);

  const loadLikes = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await rpc<LikeSummary>('getIncomingLikeSummary', {});
      setSummary(res);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLikes();
  }, []);

  async function respond(targetUserId: string, accept: boolean, name: string) {
    if (processingId) return;
    setProcessingId(targetUserId);
    try {
      await rpc('respondToIncomingLike', {
        targetUserId,
        accept,
      });
      setSummary((prev) => {
        if (!prev) return prev;
        const nextList = (prev.pendingLikes || []).filter(
          (item) => item.profile?.id !== targetUserId,
        );
        return {
          ...prev,
          pendingCount: Math.max(0, (prev.pendingCount ?? 1) - 1),
          pendingLikes: nextList,
        };
      });
      if (selectedLike?.profile?.id === targetUserId) {
        setSelectedLike(null);
      }
      if (accept) {
        setActionNotice(`🎉 แมตช์กับ ${name} แล้ว! สามารถเริ่มคุยในหน้าแชตได้ทันที`);
      }
      onLikesChanged?.();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setProcessingId(null);
    }
  }

  const likes = summary?.pendingLikes ?? [];
  const count = summary?.pendingCount ?? likes.length;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col p-4 pb-28 md:p-6 md:pb-10 lg:px-8 lg:py-6">
      {/* Header Banner */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black text-foreground">
            <Heart size={22} className="fill-coral text-coral" />
            คนที่ถูกใจคุณ
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            มี {count} คนที่ส่งความรู้สึกดีๆ มาให้คุณ
          </p>
        </div>

        <div className="flex items-center gap-2">
          {count > 0 && (
            <span className="rounded-full bg-coral/15 px-3 py-1 text-xs font-bold text-coral">
              {count} รายการ
            </span>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadLikes()}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-bold text-foreground shadow-2xs transition hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            รีเฟรช
          </button>
        </div>
      </div>

      {actionNotice && (
        <div className="mb-5 flex flex-col items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/10 p-4 text-center sm:flex-row sm:text-left">
          <p className="text-sm font-bold text-primary">{actionNotice}</p>
          {onNavigateToChat && (
            <button
              type="button"
              onClick={onNavigateToChat}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95"
            >
              <MessageCircle size={14} />
              ไปที่หน้าแชต
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-2xl bg-destructive/10 p-3 text-center text-xs text-destructive">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
          <div className="size-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-xs font-medium text-muted-foreground">กำลังโหลดรายการถูกใจ…</p>
        </div>
      ) : likes.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-card/40 px-4 py-16 text-center">
          <div className="mb-4 flex size-20 items-center justify-center rounded-full bg-coral/10 text-coral">
            <Heart size={36} className="fill-current" />
          </div>
          <h3 className="text-base font-bold text-foreground">ยังไม่มีคนส่งถูกใจในตอนนี้</h3>
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
            ลองอัปเดตข้อมูลแนะนำตัว เลือกการ์ดความสนใจ หรือส่งความรู้สึกทักทายเพื่อนๆ ในหน้าหาเพื่อนดูสิ!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {likes.map((item) => {
            const p = item.profile;
            if (!p) return null;
            const name = p.nickname || p.name || 'เพื่อนใหม่';
            const avatar = profileImageUrl(p.avatarUri || p.photoURL || p.gallery?.[0]);
            const busy = processingId === p.id;
            const tagColor = facultyColor(p.faculty);

            return (
              <div
                key={item.decisionId || p.id}
                className="group relative flex flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-xs transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <button
                  type="button"
                  onClick={() => setSelectedLike(item)}
                  className="relative aspect-[4/5] w-full overflow-hidden bg-muted text-left"
                  aria-label={`ดูรายละเอียดของ ${name}`}
                >
                  {avatar ? (
                    <img
                      src={avatar}
                      alt=""
                      className="size-full object-cover transition duration-300 group-hover:scale-105"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-4xl font-black text-muted-foreground">
                      {name.slice(0, 1)}
                    </div>
                  )}

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4 pt-12 text-white">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-lg font-black">{name}</span>
                      {p.age ? <span className="text-sm font-normal opacity-90">{p.age}</span> : null}
                      {p.isFaceVerified && (
                        <div className="rounded-full bg-primary p-0.5 text-white">
                          <ShieldCheck size={12} />
                        </div>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {p.faculty && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow-xs"
                          style={{ backgroundColor: tagColor }}
                        >
                          {p.faculty}
                        </span>
                      )}
                      {p.year && <span className="text-[11px] opacity-85">{p.year}</span>}
                      {p.university && <span className="text-[11px] opacity-75">· {p.university}</span>}
                    </div>

                    {item.isSuperLike && (
                      <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-blue-500/90 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                        <Sparkles size={11} />
                        Super Like
                      </div>
                    )}
                  </div>
                </button>

                {item.likeMessage ? (
                  <div className="border-b border-border/60 bg-muted/40 px-4 py-2.5">
                    <p className="line-clamp-2 text-xs font-medium italic text-foreground">
                      &ldquo;{item.likeMessage}&rdquo;
                    </p>
                  </div>
                ) : p.bio ? (
                  <div className="border-b border-border/60 px-4 py-2.5">
                    <p className="line-clamp-2 text-xs text-muted-foreground">{p.bio}</p>
                  </div>
                ) : null}

                <div className="mt-auto flex items-center gap-2 p-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void respond(p.id, false, name)}
                    aria-label="ข้าม"
                    className="flex flex-1 items-center justify-center gap-1 rounded-full border border-border bg-background py-2.5 text-xs font-bold text-muted-foreground transition hover:border-destructive/40 hover:text-destructive active:scale-95 disabled:opacity-50"
                  >
                    <X size={16} />
                    ข้าม
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void respond(p.id, true, name)}
                    aria-label="ยอมรับแมตช์"
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-primary py-2.5 text-xs font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 active:scale-95 disabled:opacity-50"
                  >
                    <UserCheck size={16} />
                    แมตช์
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedLike?.profile && (
        <LikeProfileModal
          item={selectedLike}
          busy={processingId === selectedLike.profile.id}
          onClose={() => setSelectedLike(null)}
          onSkip={() => {
            const p = selectedLike.profile!;
            void respond(p.id, false, p.nickname || p.name || 'เพื่อนใหม่');
          }}
          onMatch={() => {
            const p = selectedLike.profile!;
            void respond(p.id, true, p.nickname || p.name || 'เพื่อนใหม่');
          }}
        />
      )}
    </div>
  );
}

function LikeProfileModal({
  item,
  busy,
  onClose,
  onSkip,
  onMatch,
}: {
  item: IncomingLike;
  busy: boolean;
  onClose: () => void;
  onSkip: () => void;
  onMatch: () => void;
}) {
  const p = item.profile!;
  const name = p.nickname || p.name || 'เพื่อนใหม่';
  const primaryPhoto = profileImageUrl(p.avatarUri || p.photoURL || p.gallery?.[0]);
  const extraPhotos = (Array.isArray(p.gallery) ? p.gallery : [])
    .map(profileImageUrl)
    .filter((u): u is string => Boolean(u) && u !== primaryPhoto);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`โปรไฟล์ของ ${name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-border bg-card shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h3 className="text-base font-bold text-foreground">{name}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 scrollbar-subtle">
          <div className="overflow-hidden rounded-2xl bg-muted aspect-[4/5] max-h-80 mx-auto">
            {primaryPhoto ? (
              <img src={primaryPhoto} alt="" className="size-full object-cover" />
            ) : (
              <div className="flex size-full items-center justify-center text-5xl font-black text-muted-foreground">
                {name.slice(0, 1)}
              </div>
            )}
          </div>

          {extraPhotos.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {extraPhotos.map((uri, i) => (
                <img
                  key={i}
                  src={uri}
                  alt=""
                  className="aspect-square w-full rounded-xl object-cover bg-muted border border-border/60"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ))}
            </div>
          )}

          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-black text-foreground">
                {name}
                {p.age ? <span className="ml-2 text-lg font-normal text-muted-foreground">{p.age}</span> : null}
              </h2>
              {p.isFaceVerified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">
                  <ShieldCheck size={13} />
                  ยืนยันใบหน้าแล้ว
                </span>
              )}
            </div>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              {[p.faculty, p.year, p.university].filter(Boolean).join(' · ')}
            </p>
          </div>

          {item.likeMessage && (
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3.5">
              <p className="text-[11px] font-bold text-primary">ข้อความทักทาย</p>
              <p className="mt-1 text-sm font-medium text-foreground">&ldquo;{item.likeMessage}&rdquo;</p>
            </div>
          )}

          {p.bio && (
            <div className="rounded-2xl border border-border bg-background/60 p-3.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">เกี่ยวกับฉัน</p>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-foreground">{p.bio}</p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-border bg-card p-4">
          <button
            type="button"
            disabled={busy}
            onClick={onSkip}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-border py-2.5 text-xs font-bold text-muted-foreground hover:text-destructive"
          >
            <X size={16} />
            ข้าม
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onMatch}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-primary py-2.5 text-xs font-bold text-primary-foreground shadow-sm"
          >
            <UserCheck size={16} />
            ยอมรับแมตช์
          </button>
        </div>
      </div>
    </div>
  );
}
