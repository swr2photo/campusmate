import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { categoryMeta } from '../../../src/components/activities/categories.js';
import { categoryLucideIcon } from './partyHelpers';

type PartyPhotoProps = {
  photoUrl?: string;
  credit?: string;
  spotName?: string;
  category?: string;
  compact?: boolean;
  showCredit?: boolean;
  className?: string;
  placeholderLabel?: string;
};

/**
 * Matches mobile `PartyPhoto` (`PartyFinderSection.js`) + `PlacePhoto` (`PlacePhoto.js`):
 * renders real spot photos with error fallback and credit badge, or a clean card placeholder.
 */
export function PartyPhoto({
  photoUrl,
  credit,
  spotName,
  category,
  compact = false,
  showCredit = true,
  className = '',
  placeholderLabel = 'ยังไม่มีภาพของสถานที่นี้',
}: PartyPhotoProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  const meta = categoryMeta(category) as { color?: string };
  const tintColor = meta?.color || 'var(--primary)';
  const Icon = compact ? categoryLucideIcon(category) : MapPin;

  if (photoUrl && !failed) {
    return (
      <div className={`relative overflow-hidden bg-muted ${className}`}>
        <img
          src={photoUrl}
          alt={spotName || 'สถานที่นัดหมาย'}
          loading="lazy"
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
        {!compact && showCredit && credit ? (
          <span className="pointer-events-none absolute bottom-2 right-2.5 z-10 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur-sm">
            ภาพ: {credit}
          </span>
        ) : null}
      </div>
    );
  }

  if (compact) {
    return (
      <div
        className={`flex items-center justify-center bg-muted ${className}`}
        style={{ backgroundColor: meta?.color ? `${meta.color}1F` : undefined }}
      >
        <Icon size={20} style={{ color: tintColor }} />
      </div>
    );
  }

  return (
    <div className={`relative flex flex-col items-center justify-center gap-1.5 bg-muted px-4 text-center ${className}`}>
      <div className="grid size-14 place-items-center rounded-full bg-card text-primary shadow-sm ring-1 ring-border/60">
        <MapPin size={26} />
      </div>
      <p className="line-clamp-1 max-w-[240px] text-[15px] font-extrabold text-foreground">
        {spotName || 'จุดนัดหมาย'}
      </p>
      <p className="text-[12px] font-medium text-muted-foreground">{placeholderLabel}</p>
    </div>
  );
}
