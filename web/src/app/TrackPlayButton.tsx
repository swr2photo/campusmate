import { ExternalLink, Loader2, Pause, Play } from 'lucide-react';
import { useTrackPlayer, type PlayableTrack } from './trackPreview';

/**
 * Round play/stop button for a song's 30-second preview, with a progress ring.
 * When no preview exists it turns into a link to the song on Spotify.
 */
export function TrackPlayButton({
  track,
  size = 36,
  tone = 'solid',
}: {
  track: PlayableTrack;
  size?: number;
  tone?: 'solid' | 'glass';
}) {
  const { phase, progress, toggle, listenUrl } = useTrackPlayer(track);
  const name = track.name || 'เพลง';

  if (phase === 'unavailable' || phase === 'error') {
    return listenUrl ? (
      <a
        href={listenUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        title={phase === 'error' ? 'เล่นตัวอย่างไม่สำเร็จ · เปิดใน Spotify' : 'ไม่มีตัวอย่างเพลง · เปิดใน Spotify'}
        aria-label={`ฟัง ${name} ใน Spotify`}
        style={{ width: size, height: size }}
        className={`grid shrink-0 place-items-center rounded-full transition ${
          tone === 'glass' ? 'bg-white/20 text-white backdrop-blur-md hover:bg-white/30' : 'bg-[#1DB954] text-white hover:bg-[#1AA34A]'
        }`}
      >
        <ExternalLink size={Math.round(size * 0.42)} />
      </a>
    ) : null;
  }

  const ring = 2 * Math.PI * 15.5;
  const playing = phase === 'playing';
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        toggle();
      }}
      aria-label={playing ? `หยุด ${name}` : `ฟังตัวอย่าง ${name}`}
      aria-pressed={playing}
      title={playing ? 'หยุด' : 'ฟังตัวอย่างเพลง 30 วินาที'}
      style={{ width: size, height: size }}
      className={`relative grid shrink-0 place-items-center rounded-full transition active:scale-90 ${
        tone === 'glass' ? 'bg-white/20 text-white backdrop-blur-md hover:bg-white/30' : 'bg-primary text-primary-foreground shadow-sm shadow-primary/30 hover:bg-primary/90'
      }`}
    >
      {playing && (
        <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="2.5" />
          <circle cx="18" cy="18" r="15.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${progress * ring} ${ring}`} />
        </svg>
      )}
      {phase === 'loading' ? (
        <Loader2 size={Math.round(size * 0.45)} className="animate-spin" />
      ) : playing ? (
        <Pause size={Math.round(size * 0.42)} className="fill-current" />
      ) : (
        <Play size={Math.round(size * 0.42)} className="translate-x-[1px] fill-current" />
      )}
    </button>
  );
}
