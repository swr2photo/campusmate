import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowUp,
  Camera,
  Check,
  Image as ImageIcon,
  Mic,
  Music,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { searchGifs } from './chatMedia';
import { canSubmitComposer, extractImageFilesFromClipboard } from './chat-ui-rules.mjs';
import { StreakCareBar } from './ChatStreakUI';
import { ChatTrackPickerModal } from './ChatTrackPickerModal';
import { formatQuotedPreview } from './chat-track-rules.mjs';
import {
  formatAudioDuration,
  type ChatMessage,
  type StreakData,
} from './chatMobileUtils';
import type { PlayableTrack } from './trackPreview';

type GifResult = Awaited<ReturnType<typeof searchGifs>>[number];

const REC_BAR_PATTERN = [10, 18, 24, 14, 22, 26, 16, 20, 12, 24, 18, 14, 22, 16, 20, 12];

export function ChatComposer({
  peerName,
  isClosed,
  sending,
  canSend,
  draft,
  onChangeDraft,
  onSendText,
  replyingTo,
  onCancelReply,
  editingMessage,
  onCancelEdit,
  onSelectImage,
  pendingImages,
  onRemovePendingImage,
  onSelectGif,
  onSelectTrack,
  recording,
  recordSeconds,
  onStartRecording,
  onStopRecording,
  userId,
  streak,
  isPlus,
  onStreakAction,
  onOpenPet,
  error,
  onClearError,
}: {
  peerName: string;
  isClosed: boolean;
  sending: boolean;
  canSend: boolean;
  draft: string;
  onChangeDraft: (text: string) => void;
  onSendText: (text: string) => Promise<void> | void;
  replyingTo: ChatMessage | null;
  onCancelReply: () => void;
  editingMessage: ChatMessage | null;
  onCancelEdit: () => void;
  onSelectImage: (file: File) => void;
  pendingImages?: Array<{ id: string; previewUrl: string }>;
  onRemovePendingImage?: (id: string) => void;
  onSelectGif: (gif: GifResult) => void;
  onSelectTrack: (track: PlayableTrack) => void;
  recording: boolean;
  recordSeconds: number;
  onStartRecording: () => void;
  onStopRecording: (discard?: boolean) => void;
  userId: string;
  streak?: StreakData | null;
  isPlus?: boolean;
  onStreakAction: (kind: 'feed' | 'nudge' | 'restore') => Promise<void> | void;
  onOpenPet: () => void;
  error?: string;
  onClearError?: () => void;
}) {
  const [plusOpen, setPlusOpen] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [trackPickerOpen, setTrackPickerOpen] = useState(false);
  const [gifQuery, setGifQuery] = useState('');
  const [gifResults, setGifResults] = useState<GifResult[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [gifError, setGifError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  // Auto-resize composer textarea cleanly like mobile expanding TextInput.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draft]);

  useEffect(() => {
    if (isClosed) {
      setPlusOpen(false);
      setGifOpen(false);
      setTrackPickerOpen(false);
    }
  }, [isClosed]);

  useEffect(() => {
    if (replyingTo || editingMessage) {
      textareaRef.current?.focus();
    }
  }, [replyingTo, editingMessage]);

  useEffect(() => {
    if (!plusOpen) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(event.target as Node)) {
        setPlusOpen(false);
      }
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setPlusOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [plusOpen]);

  useEffect(() => {
    if (!gifOpen) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setGifLoading(true);
      setGifError('');
      searchGifs(gifQuery)
        .then((res) => {
          if (active) setGifResults(res);
        })
        .catch(() => {
          if (active) setGifError('โหลด GIF ไม่สำเร็จ');
        })
        .finally(() => {
          if (active) setGifLoading(false);
        });
    }, 280);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [gifOpen, gifQuery]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onSelectImage(file);
  };

  // Paste an image from the clipboard (Ctrl+V / screenshot) to stage it for preview before send.
  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!canSend || sending || isClosed) return;
    const images = extractImageFilesFromClipboard(event.clipboardData);
    if (images.length === 0) return;
    event.preventDefault();
    for (const image of images) onSelectImage(image);
  };

  const handleSubmit = (event?: FormEvent) => {
    event?.preventDefault();
    if (
      !canSubmitComposer({
        draft,
        stagedImageCount: pendingImages?.length ?? 0,
        sending,
        canSend,
      })
    )
      return;
    void onSendText(draft);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const hasText = draft.trim().length > 0;
  const hasStagedImages = (pendingImages?.length ?? 0) > 0;
  const showSendButton = hasText || hasStagedImages || Boolean(editingMessage);

  return (
    // Same column as the thread (max-w-3xl / 2xl:max-w-4xl) plus the mx-4 gutters, so wide screens line up.
    <div className="relative z-20 mx-auto w-full max-w-[50rem] shrink-0 pb-[calc(env(safe-area-inset-bottom)+6px)] pt-1 2xl:max-w-[58rem]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Inline Room Error */}
      {error && (
        <div
          role="alert"
          className="mx-4 mb-1.5 flex items-center justify-between gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive backdrop-blur-md"
        >
          <span className="min-w-0 flex-1">{error}</span>
          {onClearError && (
            <button
              type="button"
              onClick={onClearError}
              aria-label="ปิดข้อผิดพลาด"
              className="grid size-5 shrink-0 place-items-center rounded-full hover:bg-destructive/15"
            >
              <X size={13} />
            </button>
          )}
        </div>
      )}

      {/* Streak Care Bar above Composer */}
      {!isClosed && (
        <StreakCareBar
          streak={streak}
          partnerName={peerName}
          isPlus={isPlus}
          onAction={onStreakAction}
          onOpenPet={onOpenPet}
        />
      )}

      {/* Mobile-style GIF Picker Sheet docked above capsule */}
      {gifOpen && !isClosed && (
        <div className="mx-4 mb-2 overflow-hidden rounded-[22px] border border-border bg-card/95 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center gap-2 border-b border-border/80 px-3 py-2.5">
            <Search size={15} className="shrink-0 text-muted-foreground" />
            <input
              type="search"
              value={gifQuery}
              onChange={(e) => setGifQuery(e.target.value)}
              placeholder="ค้นหา GIF สติกเกอร์..."
              autoFocus
              className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setGifOpen(false)}
              aria-label="ปิด GIF"
              className="grid size-7 place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
            >
              <X size={15} />
            </button>
          </div>
          {gifLoading ? (
            <div className="py-8 text-center text-xs text-muted-foreground">กำลังโหลด GIF...</div>
          ) : gifError ? (
            <div className="py-8 text-center text-xs text-destructive">{gifError}</div>
          ) : gifResults.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">ไม่พบ GIF ที่ค้นหา</div>
          ) : (
            <div className="grid max-h-56 grid-cols-3 gap-1.5 overflow-y-auto p-2.5 scrollbar-subtle sm:grid-cols-4">
              {gifResults.map((gif) => (
                <button
                  key={gif.id}
                  type="button"
                  onClick={() => {
                    setGifOpen(false);
                    onSelectGif(gif);
                  }}
                  aria-label={`ส่ง GIF ${gif.title}`}
                  className="overflow-hidden rounded-xl bg-muted transition hover:opacity-90 active:scale-95"
                >
                  <img
                    src={gif.preview}
                    alt={gif.title}
                    loading="lazy"
                    className="h-24 w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reply / Edit Banner directly above capsule */}
      {!isClosed && (replyingTo || editingMessage) && (
        <div className="mx-4 mb-1.5 flex items-center gap-2 rounded-[16px] border border-border/80 bg-card/90 px-3 py-2 shadow-sm backdrop-blur-xl">
          <div className="min-w-0 flex-1 rounded-xl bg-muted/60 px-2.5 py-1.5">
            {editingMessage ? (
              <>
                <div className="flex items-center gap-1 text-[12px] font-bold text-primary">
                  <Pencil size={12} />
                  <span>แก้ไขข้อความ</span>
                </div>
                <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                  {editingMessage.text}
                </p>
              </>
            ) : (
              <>
                <p className="text-[12px] font-bold text-primary">
                  ตอบกลับ {replyingTo?.senderId === userId ? 'คุณ' : peerName}
                </p>
                <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                  {formatQuotedPreview(replyingTo)}
                </p>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={editingMessage ? onCancelEdit : onCancelReply}
            aria-label={editingMessage ? 'ยกเลิกการแก้ไข' : 'ยกเลิกการตอบกลับ'}
            className="grid size-7 shrink-0 place-items-center rounded-full bg-muted/80 text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Staged image previews: sent only when the user presses send */}
      {!isClosed && hasStagedImages && (
        <div className="mx-4 mb-1.5 flex items-center gap-2 overflow-x-auto rounded-[16px] border border-border/80 bg-card/90 px-3 py-2 shadow-sm backdrop-blur-xl scrollbar-subtle">
          {pendingImages?.map((item) => (
            <div key={item.id} className="relative shrink-0">
              <img
                src={item.previewUrl}
                alt="รูปที่รอส่ง"
                className="size-16 rounded-xl border border-border/60 object-cover"
              />
              {onRemovePendingImage && (
                <button
                  type="button"
                  onClick={() => onRemovePendingImage(item.id)}
                  aria-label="นำรูปออก"
                  className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-foreground/85 text-background shadow-sm transition hover:bg-foreground"
                >
                  <X size={11} strokeWidth={3} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Room Closed Notice OR Active Floating Liquid Glass Composer */}
      {isClosed ? (
        <div className="mx-4 mb-2 rounded-2xl border border-border bg-muted/60 px-4 py-3 text-center text-[13px] text-muted-foreground">
          ไม่สามารถส่งข้อความได้เนื่องจากยกเลิกการแมตช์แล้ว ต้องแมตช์กันใหม่อีกครั้งจึงจะสนทนาต่อได้
        </div>
      ) : recording ? (
        /* Mobile #3B5AFE Voice Wave Recording Capsule */
        <div className="mx-4 mb-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onStopRecording(true)}
            aria-label="ยกเลิกการอัดเสียง"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-[#3B5AFE] text-white shadow-md shadow-[#3B5AFE]/30 transition hover:brightness-110 active:scale-95"
          >
            <X size={18} strokeWidth={2.5} />
          </button>

          <div className="flex h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-[22px] bg-[#3B5AFE] px-2.5 text-white shadow-lg shadow-[#3B5AFE]/25">
            <button
              type="button"
              onClick={() => onStopRecording(false)}
              aria-label="หยุดและส่งข้อความเสียง"
              className="grid size-7 shrink-0 place-items-center rounded-full bg-white text-[#3B5AFE] shadow-xs transition active:scale-95"
            >
              <Square size={11} className="fill-current" />
            </button>

            <div className="flex flex-1 items-center justify-center gap-[3px] overflow-hidden">
              {REC_BAR_PATTERN.map((h, i) => (
                <span
                  key={i}
                  className="w-[3px] animate-pulse rounded-full bg-white/90"
                  style={{
                    height: `${h}px`,
                    animationDelay: `${i * 75}ms`,
                  }}
                />
              ))}
            </div>

            <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[12px] font-extrabold tabular-nums text-[#3B5AFE]">
              {formatAudioDuration(recordSeconds)}
            </span>
          </div>

          <button
            type="button"
            disabled={sending}
            onClick={() => onStopRecording(false)}
            aria-label="ส่งข้อความเสียง"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-[#3B5AFE] text-white shadow-md shadow-[#3B5AFE]/30 transition hover:brightness-110 active:scale-95 disabled:opacity-50"
          >
            <ArrowUp size={18} strokeWidth={2.75} />
          </button>
        </div>
      ) : (
        /* Floating iOS 26 Liquid Glass Capsule */
        <form onSubmit={handleSubmit} className="mx-4 mb-2">
          <div className="relative flex min-h-[46px] items-end gap-1.5 rounded-[24px] border border-black/10 bg-white/92 px-2 py-[5px] shadow-[0_4px_20px_rgba(15,23,42,0.06)] backdrop-blur-xl transition dark:border-white/20 dark:bg-white/12">
            {/* Left '+' Anchored Menu */}
            <div ref={menuWrapRef} className="relative shrink-0">
              {plusOpen && (
                <div
                  role="menu"
                  aria-label="เพิ่มสื่อในแชต"
                  className="absolute bottom-[48px] left-0 z-40 w-[196px] overflow-hidden rounded-[18px] border border-border/80 bg-card/95 shadow-2xl backdrop-blur-2xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPlusOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex min-h-[46px] w-full items-center gap-3 px-4 text-left text-[15px] font-semibold text-foreground transition hover:bg-muted/80"
                  >
                    <ImageIcon size={18} className="text-primary" />
                    <span>รูปภาพ</span>
                  </button>
                  <div className="mx-3 h-px bg-border/70" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPlusOpen(false);
                      setTrackPickerOpen(false);
                      setGifOpen(true);
                    }}
                    className="flex min-h-[46px] w-full items-center gap-3 px-4 text-left text-[15px] font-semibold text-foreground transition hover:bg-muted/80"
                  >
                    <Sparkles size={18} className="text-amber-500" />
                    <span>GIF สติกเกอร์</span>
                  </button>
                  <div className="mx-3 h-px bg-border/70" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPlusOpen(false);
                      setGifOpen(false);
                      setTrackPickerOpen(true);
                    }}
                    className="flex min-h-[46px] w-full items-center gap-3 px-4 text-left text-[15px] font-semibold text-foreground transition hover:bg-muted/80"
                  >
                    <Music size={18} className="text-emerald-500" />
                    <span>ส่งเพลง Spotify</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={!canSend || sending}
                onClick={() => setPlusOpen((v) => !v)}
                aria-label="เพิ่มสื่อ"
                aria-expanded={plusOpen}
                className="grid size-9 place-items-center rounded-full bg-black/[0.06] text-foreground transition hover:bg-black/10 active:scale-95 disabled:opacity-40 dark:bg-white/15 dark:hover:bg-white/22"
              >
                <Plus
                  size={20}
                  className={`transition-transform duration-200 ${plusOpen ? 'rotate-45' : ''}`}
                />
              </button>
            </div>

            {/* Expandable Borderless Textarea */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              onChange={(e) => onChangeDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              disabled={!canSend || sending}
              maxLength={1000}
              placeholder={
                canSend ? `ส่งข้อความถึง ${peerName}...` : 'กำลังเตรียมกุญแจแชต...'
              }
              aria-label="พิมพ์ข้อความ"
              className="max-h-[120px] min-h-[36px] flex-1 resize-none border-0 bg-transparent px-1 py-[7px] text-[15px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50 sm:text-[16px]"
            />

            {/* Right Morphing Trailing Slot: Camera+Mic -> Blue Send Pill */}
            <div className="flex h-9 shrink-0 items-center justify-end gap-0.5">
              {showSendButton ? (
                <button
                  type="submit"
                  disabled={!canSend || sending || (!hasText && !hasStagedImages)}
                  aria-label={editingMessage ? 'บันทึกการแก้ไข' : 'ส่งข้อความ'}
                  className={`grid size-9 place-items-center rounded-full text-white shadow-sm transition hover:brightness-110 active:scale-95 disabled:opacity-45 ${
                    editingMessage ? 'bg-[#18A878]' : 'bg-[#2563EB]'
                  }`}
                >
                  {editingMessage ? (
                    <Check size={17} strokeWidth={2.8} />
                  ) : (
                    <ArrowUp size={18} strokeWidth={2.75} />
                  )}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!canSend || sending}
                    onClick={() => cameraInputRef.current?.click()}
                    aria-label="เลือกรูปหรือถ่ายภาพ"
                    className="grid size-9 place-items-center rounded-full text-foreground/85 transition hover:bg-black/[0.06] active:scale-95 disabled:opacity-40 dark:hover:bg-white/15"
                  >
                    <Camera size={20} />
                  </button>
                  <button
                    type="button"
                    disabled={!canSend || sending}
                    onClick={onStartRecording}
                    aria-label="อัดข้อความเสียง"
                    className="grid size-9 place-items-center rounded-full text-foreground/85 transition hover:bg-black/[0.06] active:scale-95 disabled:opacity-40 dark:hover:bg-white/15"
                  >
                    <Mic size={20} />
                  </button>
                </>
              )}
            </div>
          </div>
        </form>
      )}

      <ChatTrackPickerModal
        open={trackPickerOpen && !isClosed}
        sending={sending}
        onClose={() => setTrackPickerOpen(false)}
        onSelectTrack={(track) => {
          setTrackPickerOpen(false);
          onSelectTrack(track);
        }}
      />
    </div>
  );
}
