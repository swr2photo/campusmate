export { buildIcebreakers } from '../../../src/services/greetingIcebreakers.mjs';
export { GREETING_MAX_LENGTH, normalizeGreeting } from '../../../src/services/greetingMessage.mjs';
export { getInterestCard } from '../../../src/data/profileInterestCards.js';
import { profileGalleryCdnUrl } from './profile-gallery-url.mjs';

const PROFILE_R2_HOST = 'pub-73287d4af57d4e788f89d95e71d2ea70.r2.dev';
const PROFILE_CDN_HOST = 'images.getcampusmate.app';

export function profileImageUrl(url: string | undefined): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return undefined;
  const legacyGallery = profileGalleryCdnUrl(trimmed);
  if (legacyGallery) return legacyGallery;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== PROFILE_R2_HOST ||
      (!parsed.pathname.startsWith('/users/') && !parsed.pathname.startsWith('/profile_gallery/'))
    ) {
      return trimmed;
    }
    if (/[?&](?:x-amz-signature|signature|sig)=/i.test(trimmed)) return trimmed;
    parsed.hostname = PROFILE_CDN_HOST;
    parsed.port = '';
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export const FACULTY_COLORS = [
  '#5B8DEF',
  '#E8734A',
  '#2FA36B',
  '#B57BEE',
  '#E85D9A',
  '#12A5A5',
  '#D8901B',
  '#6C63FF',
];

export function facultyColor(name?: string): string {
  if (!name) return '#2869C7';
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return FACULTY_COLORS[hash % FACULTY_COLORS.length];
}

export const QUICK_ACTIVITIES = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'study', label: 'ติวสอบ' },
  { id: 'food', label: 'ทานอาหาร' },
  { id: 'gym', label: 'ฟิตเนส' },
  { id: 'chill', label: 'คาเฟ่ & ชิล' },
  { id: 'gaming', label: 'บอร์ดเกม' },
  { id: 'running', label: 'วิ่ง' },
  { id: 'sports', label: 'กีฬา' },
] as const;
export { isRoomClosed } from '../../../src/utils/matchState.js';
