import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  Download,
  Lock,
  Mic,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Reply,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { isAllowedGifUrl, loadDecryptedMedia } from './chatMedia';
import { profileImageUrl } from './shared';
import {
  canEditMessage,
  formatAudioDuration,
  formatClockTime,
  type ChatMessage,
} from './chatMobileUtils';
import { TrackArtwork } from './ChatTrackPickerModal';
import {
  formatQuotedPreview,
  isTrackMessage,
  toPlayableTrackFromMessage,
} from './chat-track-rules.mjs';
import { TrackPlayButton } from './TrackPlayButton';
import { getTrackListenUrl } from './trackPreview';

export { isTrackMessage };

export const REACTION_EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🙏'] as const;
const MEDIA_PLACEHOLDER_TEXT = new Set(['[รูปภาพ]', '[GIF]', '[ข้อความเสียง]', '[วิดีโอ]']);
const WAVEFORM_HEIGHTS = [8, 14, 22, 16, 26, 12, 18, 28, 20, 14, 24, 18, 10, 16, 22, 12];
const LONG_PRESS_MS = 380;

export function isGifMessage(message: Pick<ChatMessage, 'mediaType' | 'text'>): boolean {
  return message.mediaType === 'gif' || message.text?.trim().toUpperCase() === '[GIF]';
}

function ChatTrackCard({
  message,
  className = '',
}: {
  message: ChatMessage;
  className?: string;
}) {
  const playable = toPlayableTrackFromMessage(message);
  const title = playable.name || 'Spotify';
  const artists = playable.artists || 'Spotify';

  return (
    <div
      className={`flex min-h-[72px] w-[264px] max-w-full items-center gap-3 rounded-[20px] border border-white/10 bg-[#202738] p-2.5 text-white shadow-xs ${className}`}
    >
      <TrackArtwork
        albumArt={playable.albumArt}
        title={title}
        sizeClass="size-[52px] rounded-[14px]"
        iconSize={22}
        fallbackClassName="bg-slate-700 text-white/80"
      />
      <div className="min-w-0 flex-1 text-left">
        <p className="truncate text-[14.5px] font-bold leading-snug text-white">{title}</p>
        <p className="mt-0.5 truncate text-[12px] font-medium text-white/75">{artists}</p>
      </div>
      <div
        className="shrink-0"
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <TrackPlayButton track={playable} size={36} tone="glass" />
      </div>
    </div>
  );
}

export function PeerAvatarImage({
  url,
  name,
  className,
  fallbackClassName,
}: {
  url?: string;
  name: string;
  className: string;
  fallbackClassName: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = profileImageUrl(url);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return <div className={fallbackClassName}>{(name || 'C').slice(0, 1)}</div>;
  }

  return <img src={src} alt="" onError={() => setFailed(true)} className={className} />;
}

/** Voice note bubble matching mobile `VoiceMessageBubble.js`. */
function VoiceMessageBubble({
  message,
  mine,
  conversationKey,
}: {
  message: ChatMessage;
  mine: boolean;
  conversationKey: Uint8Array | null;
}) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const bindAudio = (url: string) => {
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.ontimeupdate = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : message.audioDuration || 1;
      setCurrentTime(audio.currentTime);
      setProgress(Math.min(1, Math.max(0, audio.currentTime / dur)));
    };
    audio.onended = () => {
      setPlaying(false);
      setProgress(0);
      setCurrentTime(0);
    };
    audio.onerror = () => {
      setPlaying(false);
      setFailed(true);
    };
    return audio;
  };

  const togglePlay = async () => {
    if (loading || !message.mediaUrl) return;
    setFailed(false);

    let audio = audioRef.current;
    if (!audio) {
      if (!conversationKey) {
        setFailed(true);
        return;
      }
      setLoading(true);
      try {
        const resolved =
          audioUrl ||
          (await loadDecryptedMedia(
            message.mediaUrl,
            'audio',
            conversationKey,
            message.audioMimeType,
          ));
        setAudioUrl(resolved);
        audio = bindAudio(resolved);
      } catch {
        setFailed(true);
        setLoading(false);
        return;
      } finally {
        setLoading(false);
      }
    }

    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setFailed(true);
        setPlaying(false);
      }
    }
  };

  const duration = message.audioDuration || 0;
  const displayTime = playing && currentTime > 0 ? currentTime : duration;

  if (failed) {
    return <p className="text-xs opacity-80">ไม่สามารถโหลดเสียงได้</p>;
  }

  return (
    <div className="flex min-w-[172px] items-center gap-2.5 py-0.5">
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          void togglePlay();
        }}
        aria-label={playing ? 'หยุดเล่นเสียง' : 'เล่นข้อความเสียง'}
        className={`grid size-9 shrink-0 place-items-center rounded-full transition active:scale-95 ${
          mine
            ? 'bg-white/22 text-white hover:bg-white/30'
            : 'bg-primary/12 text-primary hover:bg-primary/20'
        }`}
      >
        {loading ? (
          <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : playing ? (
          <Pause size={15} className="fill-current" />
        ) : (
          <Play size={15} className="ml-0.5 fill-current" />
        )}
      </button>

      <div className="flex flex-1 flex-col justify-center gap-1">
        <div className="flex h-[28px] items-center gap-[2.5px]">
          {WAVEFORM_HEIGHTS.map((height, idx) => {
            const filled = progress >= (idx + 1) / WAVEFORM_HEIGHTS.length;
            return (
              <span
                key={idx}
                className="w-[3px] rounded-[1.5px] transition-colors"
                style={{
                  height: `${Math.max(6, Math.round(height * 0.85))}px`,
                  backgroundColor: filled
                    ? mine
                      ? '#FFFFFF'
                      : 'var(--primary)'
                    : mine
                    ? 'rgba(255,255,255,0.4)'
                    : 'var(--border)',
                }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[11px] font-semibold">
          <span className={mine ? 'text-white/95' : 'text-foreground'}>
            {formatAudioDuration(displayTime)}
          </span>
          <Mic size={11} className={mine ? 'text-white/70' : 'text-muted-foreground'} />
        </div>
      </div>
    </div>
  );
}

/** Decrypted image / GIF media renderer matching mobile `ChatMessageBubble.js`. */
function VisualMediaContent({
  message,
  conversationKey,
  onOpenImage,
  roundedClass = 'rounded-xl',
}: {
  message: ChatMessage;
  conversationKey: Uint8Array | null;
  onOpenImage: (src: string) => void;
  roundedClass?: string;
}) {
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const gifUrl =
    isGifMessage(message) && message.mediaUrl && isAllowedGifUrl(message.mediaUrl)
      ? message.mediaUrl
      : null;

  useEffect(() => {
    if (gifUrl || !message.mediaUrl || message.mediaType !== 'image' || !conversationKey) return;
    let active = true;
    loadDecryptedMedia(message.mediaUrl, 'image', conversationKey)
      .then((url) => {
        if (active) setSource(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [gifUrl, message.mediaUrl, message.mediaType, conversationKey]);

  if (gifUrl) {
    return (
      <img
        src={gifUrl}
        alt="GIF"
        loading="lazy"
        className={`max-h-60 w-full max-w-[230px] object-cover ${roundedClass}`}
      />
    );
  }

  if (failed) {
    return <p className="px-3 py-2 text-xs opacity-80">ไม่สามารถโหลดรูปภาพได้</p>;
  }

  if (!source) {
    return <Skeleton className={`h-44 w-52 ${roundedClass}`} />;
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpenImage(source);
      }}
      aria-label="ดูรูปภาพขนาดเต็ม"
      className="block overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <img
        src={source}
        alt="รูปภาพในแชต"
        className={`max-h-72 w-full max-w-[240px] object-cover transition hover:brightness-95 ${roundedClass}`}
      />
    </button>
  );
}

/** Matches mobile `ReactionBadge` in `ChatMessageBubble.js`. */
function ReactionBadge({
  reactions,
  mine,
}: {
  reactions?: Record<string, string>;
  mine: boolean;
}) {
  const list = useMemo(() => Object.values(reactions || {}).filter(Boolean), [reactions]);
  if (list.length === 0) return null;

  const unique: string[] = [];
  for (const emoji of list) {
    if (!unique.includes(emoji) && unique.length < 3) unique.push(emoji);
  }

  return (
    <div
      className={`relative z-[2] -mt-[6px] inline-flex h-[22px] items-center gap-0.5 rounded-full border-2 border-card bg-card px-1.5 shadow-xs ${
        mine ? 'mr-1.5 self-end' : 'ml-1.5 self-start'
      }`}
    >
      {unique.map((emoji) => (
        <span key={emoji} className="text-[11px] leading-none">
          {emoji}
        </span>
      ))}
      {list.length > 1 && (
        <span className="pl-0.5 text-[9px] font-extrabold text-muted-foreground">
          {list.length}
        </span>
      )}
    </div>
  );
}

export function ChatMessageRow({
  message,
  userId,
  peerName,
  peerAvatarUrl,
  showAvatar,
  conversationKey,
  receipt,
  onReply,
  onReact,
  onOpenMenu,
  onPressSenderProfile,
  onOpenImage,
}: {
  message: ChatMessage;
  userId: string;
  peerName: string;
  peerAvatarUrl?: string;
  showAvatar: boolean;
  conversationKey: Uint8Array | null;
  receipt?: { read: boolean; text: string } | null;
  onReply: (message: ChatMessage) => void;
  onReact: (message: ChatMessage, anchor: HTMLElement) => void;
  onOpenMenu: (message: ChatMessage, anchor: HTMLElement) => void;
  onPressSenderProfile: () => void;
  onOpenImage: (src: string) => void;
}) {
  const longPressRef = useRef<number | null>(null);
  const mine = message.senderId === userId;

  const clearLongPress = () => {
    if (longPressRef.current !== null) {
      window.clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  };

  useEffect(() => clearLongPress, []);

  if (message.isSystem) {
    return (
      <div className="my-1.5 flex justify-center px-4">
        <span className="rounded-full border border-border/60 bg-muted/60 px-3 py-1 text-center text-[11px] font-medium text-muted-foreground">
          {message.text}
        </span>
      </div>
    );
  }

  const quoted = message.replyTo;
  const normalizedText = (message.text ?? '').trim().toUpperCase();
  const isTrack = isTrackMessage(message) && !message.decryptionFailed;
  const showsText =
    Boolean(message.text) &&
    !isTrack &&
    !(message.mediaUrl && MEDIA_PLACEHOLDER_TEXT.has(normalizedText));
  const hasVisualMedia =
    Boolean(message.mediaUrl) && (message.mediaType === 'image' || isGifMessage(message));
  const mediaOnly = (hasVisualMedia || isTrack) && !showsText && !quoted;
  const isAudio = message.mediaType === 'audio';
  const hasReactions = Object.values(message.reactions || {}).filter(Boolean).length > 0;

  const bindBubbleGestures = {
    onTouchStart: (event: TouchEvent<HTMLDivElement>) => {
      clearLongPress();
      const target = event.currentTarget;
      longPressRef.current = window.setTimeout(() => {
        longPressRef.current = null;
        onOpenMenu(message, target);
      }, LONG_PRESS_MS);
    },
    onTouchMove: clearLongPress,
    onTouchEnd: clearLongPress,
    onTouchCancel: clearLongPress,
    onContextMenu: (event: MouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      clearLongPress();
      onOpenMenu(message, event.currentTarget);
    },
  };

  return (
    <div
      className={`group flex w-full items-end gap-[7px] ${
        mine ? 'justify-end' : 'justify-start'
      } ${hasReactions ? 'mb-2' : 'mb-1.5'}`}
    >
      {/* Left incoming sender avatar column (28px, aligned to bottom of bubble) */}
      {!mine && (
        <div className="mb-4 w-7 shrink-0">
          {showAvatar && (
            <button
              type="button"
              onClick={onPressSenderProfile}
              aria-label={`ดูโปรไฟล์ของ ${peerName}`}
              className="block size-7 overflow-hidden rounded-full transition hover:opacity-90 active:scale-95"
            >
              <PeerAvatarImage
                url={peerAvatarUrl}
                name={peerName}
                className="size-7 rounded-full object-cover"
                fallbackClassName="grid size-7 place-items-center rounded-full bg-primary/15 text-[11px] font-black text-primary"
              />
            </button>
          )}
        </div>
      )}

      {/* Outgoing hover actions on left side */}
      {mine && (
        <div className="mb-4 flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:hidden">
          <button
            type="button"
            onClick={(event) => onReact(message, event.currentTarget)}
            aria-label="แสดงอีโมจิ"
            className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <Smile size={14} />
          </button>
          <button
            type="button"
            onClick={() => onReply(message)}
            aria-label="ตอบกลับ"
            className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <Reply size={14} />
          </button>
          <button
            type="button"
            onClick={(event) => onOpenMenu(message, event.currentTarget)}
            aria-label="ตัวเลือกข้อความ"
            className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <MoreHorizontal size={14} />
          </button>
        </div>
      )}

      {/* Message Stack (Bubble + Overlapping Reaction Pill + Time/Receipt) */}
      <div className={`flex max-w-[78%] flex-col sm:max-w-[70%] ${mine ? 'items-end' : 'items-start'}`}>
        <div
          {...bindBubbleGestures}
          data-message-bubble="1"
          className={`relative overflow-hidden select-text ${
            mediaOnly
              ? `${isTrack ? 'rounded-[20px]' : 'rounded-[18px]'} bg-transparent shadow-xs`
              : `rounded-[18px] ${
                  mine
                    ? 'rounded-br-[4px] bg-primary text-primary-foreground shadow-xs'
                    : 'rounded-bl-[4px] border border-border bg-card text-foreground shadow-2xs'
                } ${isTrack ? 'px-2.5 py-2' : isAudio ? 'px-3 py-2' : 'px-[14px] py-[9px]'}`
          }`}
        >
          {mediaOnly ? (
            isTrack ? (
              <ChatTrackCard message={message} />
            ) : (
              <VisualMediaContent
                message={message}
                conversationKey={conversationKey}
                onOpenImage={onOpenImage}
                roundedClass="rounded-[18px]"
              />
            )
          ) : (
            <>
              {quoted && (
                <div
                  className={`mb-1.5 flex items-start gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[11.5px] leading-snug ${
                    mine
                      ? 'bg-white/18 text-white/95'
                      : 'bg-black/5 text-muted-foreground dark:bg-white/10'
                  }`}
                >
                  <Reply size={11} className="mt-0.5 shrink-0 opacity-80" />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10.5px] font-bold opacity-85">
                      {quoted.senderId === userId ? 'คุณ' : peerName}
                    </span>
                    <span className="block truncate">{formatQuotedPreview(quoted)}</span>
                  </div>
                </div>
              )}

              {hasVisualMedia && (
                <div className="-mx-[14px] -mt-[9px] mb-1.5 overflow-hidden">
                  <VisualMediaContent
                    message={message}
                    conversationKey={conversationKey}
                    onOpenImage={onOpenImage}
                    roundedClass="rounded-none"
                  />
                </div>
              )}

              {isTrack && <ChatTrackCard message={message} className="w-[248px] max-w-full" />}

              {isAudio && (
                <VoiceMessageBubble
                  message={message}
                  mine={mine}
                  conversationKey={conversationKey}
                />
              )}

              {showsText && (
                <p
                  className={`whitespace-pre-wrap break-words text-[14.5px] leading-[20px] ${
                    message.decryptionFailed
                      ? 'flex items-center gap-1.5 text-xs italic opacity-75'
                      : ''
                  }`}
                >
                  {message.decryptionFailed && <Lock size={12} />}
                  {message.text}
                </p>
              )}
            </>
          )}
        </div>

        <ReactionBadge reactions={message.reactions} mine={mine} />

        {/* Timestamp, Edited label & Receipt Row */}
        <div
          className={`mt-1 flex items-center gap-1.5 px-1 text-[10.5px] ${
            mine ? 'text-muted-foreground' : 'text-muted-foreground'
          }`}
        >
          <span>{formatClockTime(message.createdAt)}</span>
          {(message.isEdited || Boolean(message.editedAt)) && (
            <span className="opacity-80">· แก้ไขแล้ว</span>
          )}
          {mine && receipt && (
            <span
              className={`inline-flex items-center gap-0.5 font-semibold ${
                receipt.read ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
              }`}
            >
              {receipt.read ? <CheckCheck size={12} /> : <Check size={12} />}
              {receipt.text}
            </span>
          )}
        </div>
      </div>

      {/* Incoming hover actions on right side */}
      {!mine && (
        <div className="mb-4 flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:hidden">
          <button
            type="button"
            onClick={(event) => onReact(message, event.currentTarget)}
            aria-label="แสดงอีโมจิ"
            className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <Smile size={14} />
          </button>
          <button
            type="button"
            onClick={() => onReply(message)}
            aria-label="ตอบกลับ"
            className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <Reply size={14} />
          </button>
          <button
            type="button"
            onClick={(event) => onOpenMenu(message, event.currentTarget)}
            aria-label="ตัวเลือกข้อความ"
            className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <MoreHorizontal size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

/** Mobile-style long-press / context overlay matching `InstagramMessageOverlay.js`. */
export function MessageActionOverlay({
  message,
  anchor,
  userId,
  onClose,
  onReact,
  onReply,
  onEdit,
  onUnsend,
}: {
  message: ChatMessage;
  anchor: DOMRect;
  userId: string;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onEdit: (message: ChatMessage) => void;
  onUnsend: (message: ChatMessage) => Promise<void> | void;
}) {
  const [confirmUnsend, setConfirmUnsend] = useState(false);
  const [busy, setBusy] = useState(false);
  const mine = message.senderId === userId;
  const myReaction = message.reactions?.[userId];
  const editable = canEditMessage(message, userId);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const width = 272;
  const left = Math.min(
    Math.max(10, mine ? anchor.right - width : anchor.left),
    window.innerWidth - width - 10,
  );
  const top =
    anchor.top > 200
      ? Math.max(12, anchor.top - 140)
      : Math.min(anchor.bottom + 8, window.innerHeight - 240);

  const copyText = () => {
    if (message.text) void navigator.clipboard?.writeText(message.text).catch(() => undefined);
    onClose();
  };

  const handleUnsend = async () => {
    if (!confirmUnsend) {
      setConfirmUnsend(true);
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await onUnsend(message);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1100] bg-black/25 backdrop-blur-[2px]"
      onClick={onClose}
      onContextMenu={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div
        role="menu"
        aria-label="ตัวเลือกข้อความ"
        onClick={(event) => event.stopPropagation()}
        style={{ left, top, width }}
        className="fixed flex flex-col gap-2"
      >
        <div className="flex items-center justify-between gap-1 rounded-full border border-border bg-card/95 px-2 py-1.5 shadow-xl backdrop-blur-xl">
          {REACTION_EMOJIS.map((emoji) => {
            const active = myReaction === emoji;
            return (
              <button
                key={emoji}
                type="button"
                role="menuitem"
                aria-label={`รีแอค ${emoji}`}
                onClick={() => onReact(emoji)}
                className={`grid size-9 place-items-center rounded-full text-lg transition active:scale-90 ${
                  active ? 'bg-primary/15 ring-2 ring-primary/40' : 'hover:bg-muted'
                }`}
              >
                {emoji}
              </button>
            );
          })}
        </div>

        <div className="overflow-hidden rounded-[18px] border border-border bg-card/95 text-sm font-medium text-foreground shadow-2xl backdrop-blur-xl">
          <button
            type="button"
            role="menuitem"
            onClick={onReply}
            className="flex w-full items-center gap-2.5 px-4 py-3 text-left transition hover:bg-muted"
          >
            <Reply size={16} className="text-muted-foreground" />
            <span>ตอบกลับ</span>
          </button>

          {message.text &&
            !message.decryptionFailed &&
            !isTrackMessage(message) &&
            !MEDIA_PLACEHOLDER_TEXT.has(message.text.trim()) && (
              <button
                type="button"
                role="menuitem"
                onClick={copyText}
                className="flex w-full items-center gap-2.5 border-t border-border/70 px-4 py-3 text-left transition hover:bg-muted"
              >
                <Copy size={16} className="text-muted-foreground" />
                <span>คัดลอก</span>
              </button>
            )}

          {isTrackMessage(message) &&
            !message.decryptionFailed &&
            (() => {
              const listenUrl = getTrackListenUrl(toPlayableTrackFromMessage(message));
              if (!listenUrl) return null;
              return (
                <a
                  href={listenUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  onClick={onClose}
                  className="flex w-full items-center gap-2.5 border-t border-border/70 px-4 py-3 text-left transition hover:bg-muted"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="shrink-0 text-emerald-500"
                    aria-hidden="true"
                  >
                    <path d="M9 18V5l12-2v13" />
                    <circle cx="6" cy="18" r="3" />
                    <circle cx="18" cy="16" r="3" />
                  </svg>
                  <span>เปิดใน Spotify</span>
                </a>
              );
            })()}

          {editable && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onEdit(message);
                onClose();
              }}
              className="flex w-full items-center gap-2.5 border-t border-border/70 px-4 py-3 text-left transition hover:bg-muted"
            >
              <Pencil size={16} className="text-muted-foreground" />
              <span>แก้ไขข้อความ</span>
            </button>
          )}

          {mine && (
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => void handleUnsend()}
              className="flex w-full items-center gap-2.5 border-t border-border/70 px-4 py-3 text-left text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
            >
              <Trash2 size={16} />
              <span>{confirmUnsend ? 'แตะอีกครั้งเพื่อยกเลิกการส่ง' : 'ยกเลิกการส่ง'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ChatImageLightbox({
  src,
  onClose,
}: {
  src: string | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!src) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ดูรูปภาพ"
      onClick={onClose}
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
    >
      <div className="fixed right-4 top-4 flex items-center gap-2">
        <a
          href={src}
          download="campusmate-chat.jpg"
          onClick={(e) => e.stopPropagation()}
          aria-label="บันทึกรูปภาพ"
          className="grid size-10 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
        >
          <Download size={18} />
        </a>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดรูปภาพ"
          className="grid size-10 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
        >
          <X size={20} />
        </button>
      </div>
      <img
        src={src}
        alt="รูปภาพในแชต"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88dvh] max-w-[94vw] rounded-2xl object-contain shadow-2xl"
      />
    </div>
  );
}
