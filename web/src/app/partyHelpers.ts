import {
  BookOpen,
  Coffee,
  Dumbbell,
  Flame,
  Landmark,
  LayoutGrid,
  Leaf,
  MapPin,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { canonicalPlaceCategory } from '../../../src/components/activities/categories.js';
import { profileImageUrl } from './shared';
import { rpc } from './api';

export type PlacePhoto = {
  url?: string;
  thumbnailUrl?: string;
  credit?: string;
  sourceUrl?: string;
  license?: string;
};

export type SpotLocation = {
  kind?: string;
  placeId?: string;
  spotId?: string;
  name?: string;
  scope?: string;
  offCampus?: boolean;
  campusId?: string;
  campusName?: string;
  category?: string;
  categoryLabel?: string;
  latitude?: number | string;
  longitude?: number | string;
  placePhoto?: PlacePhoto | null;
};

export type PartySpotOption = {
  id: string;
  name: string;
  category?: string;
  categoryLabel?: string;
  emoji?: string;
  description?: string;
  campusId?: string;
  campusName?: string;
  latitude?: number | string;
  longitude?: number | string;
  placePhoto?: PlacePhoto | null;
  location?: SpotLocation;
};

export type CampusInfo = {
  id?: string;
  name?: string;
  universityName?: string;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  offCampusRadiusMeters?: number;
};

export type PartyMember = {
  id: string;
  name?: string;
  avatarUri?: string;
};

export type PartyItem = {
  id: string;
  hostId: string;
  host?: {
    name?: string;
    avatarUri?: string;
    faculty?: string;
    year?: string;
  };
  location?: SpotLocation;
  placePhoto?: PlacePhoto | null;
  categoryLabel?: string;
  schedule?: {
    date?: string;
    startTime?: string;
    endTime?: string;
    startsAt?: number;
    endsAt?: number;
    message?: string;
  };
  maxPeople?: number;
  status?: string;
  isVip?: boolean;
  isPinned?: boolean;
  memberIds?: string[];
  members?: PartyMember[];
  memberCount?: number;
  createdAt?: number;
};

export type PartyRequestItem = {
  partyId: string;
  requesterId: string;
  hostId?: string;
  requesterName?: string;
  avatarUri?: string;
  requesterAvatarUri?: string;
  status: string;
  createdAt?: number;
  updatedAt?: number;
};

export type PartyModalTab = 'open' | 'mine' | 'requests' | 'create';

export type PartyUrgencyInfo = {
  isPast: boolean;
  isFull: boolean;
  remaining: number;
  urgent: boolean;
  tone: 'critical' | 'urgent' | null;
  badge: string | null;
  bgColor: string | null;
  textColor: string | null;
  startMs: number;
};

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

export function bangkokDateOf(ms: number): string {
  return new Date(ms + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

export function parsePartyStartMs(party: PartyItem): number {
  if (typeof party.schedule?.startsAt === 'number' && Number.isFinite(party.schedule.startsAt)) {
    return party.schedule.startsAt;
  }
  const date = party.schedule?.date;
  const startTime = party.schedule?.startTime || '00:00';
  if (!date) return 0;
  const parsed = Date.parse(`${date}T${startTime}:00+07:00`);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function partyMemberCount(party: PartyItem): number {
  return Number(party.memberCount || party.memberIds?.length || party.members?.length || 1);
}

export function partyCapacity(party: PartyItem): number {
  return Math.max(2, Number(party.maxPeople || 2));
}

/** Exact urgency classification matching mobile `PartyFinderSection.js`. */
export function getPartyUrgencyInfo(party: PartyItem, nowMs = Date.now()): PartyUrgencyInfo {
  const startMs = parsePartyStartMs(party);
  const memberCount = partyMemberCount(party);
  const maxPeople = partyCapacity(party);
  const remaining = Math.max(0, maxPeople - memberCount);
  const isFull = remaining === 0;
  const isPast = (startMs > 0 && startMs <= nowMs) || party.status !== 'open';
  const empty: PartyUrgencyInfo = {
    isPast,
    isFull,
    remaining,
    urgent: false,
    tone: null,
    badge: null,
    bgColor: null,
    textColor: null,
    startMs,
  };
  if (isPast || isFull || !startMs) return empty;

  const hoursLeft = (startMs - nowMs) / (1000 * 60 * 60);
  const partyDate = party.schedule?.date || bangkokDateOf(startMs);
  const todayDate = bangkokDateOf(nowMs);
  const tomorrowDate = bangkokDateOf(nowMs + 24 * 60 * 60 * 1000);

  if (partyDate === todayDate) {
    return {
      ...empty,
      urgent: true,
      tone: 'critical',
      badge: `วันนี้นัดแล้ว! ว่างอีก ${remaining} ที่`,
      bgColor: '#FFE5E5',
      textColor: '#FF3B30',
    };
  }
  if (partyDate === tomorrowDate || hoursLeft <= 36) {
    return {
      ...empty,
      urgent: true,
      tone: 'urgent',
      badge: `วันสุดท้าย! ว่างอีก ${remaining} ที่`,
      bgColor: '#FFF0D6',
      textColor: '#FF9500',
    };
  }
  return empty;
}

/** Exact sorting/pinning ranking matching mobile `sortAndRefitMeetups`. */
export function sortAndRefitMeetups(parties: PartyItem[], nowMs = Date.now()): PartyItem[] {
  if (!Array.isArray(parties)) return [];
  const enriched = parties.map((party) => {
    const info = getPartyUrgencyInfo(party, nowMs);
    let rank = 4;
    if (!info.isPast && party.status === 'open') {
      if (!info.isFull) {
        rank = info.urgent ? 1 : 2;
      } else {
        rank = 3;
      }
    }
    return { party, rank, startMs: info.startMs || Number.MAX_SAFE_INTEGER };
  });

  enriched.sort((a, b) => {
    const aVip = a.party.isVip || a.party.isPinned ? 1 : 0;
    const bVip = b.party.isVip || b.party.isPinned ? 1 : 0;
    if (aVip !== bVip) return bVip - aVip;
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.startMs !== b.startMs) return a.startMs - b.startMs;
    return (b.party.createdAt || 0) - (a.party.createdAt || 0);
  });

  return enriched.map((entry) => entry.party);
}

export function resolvePartySpot(party: PartyItem, spots: PartySpotOption[]): PartySpotOption | null {
  const spotId = party.location?.spotId;
  if (spotId) {
    const byId = spots.find((item) => item.id === spotId);
    if (byId) return byId;
  }
  const name = party.location?.name;
  if (name) {
    const byName = spots.find((item) => item.name === name);
    if (byName) return byName;
  }
  return null;
}

export function getPartyPhotoUrl(party: PartyItem, spot?: PartySpotOption | null): string | undefined {
  const raw =
    party.location?.placePhoto?.url ||
    party.location?.placePhoto?.thumbnailUrl ||
    party.placePhoto?.url ||
    party.placePhoto?.thumbnailUrl ||
    spot?.placePhoto?.url ||
    spot?.placePhoto?.thumbnailUrl;
  return profileImageUrl(raw);
}

export function getPartyPhotoCredit(party: PartyItem, spot?: PartySpotOption | null): string | undefined {
  return party.location?.placePhoto?.credit || party.placePhoto?.credit || spot?.placePhoto?.credit || undefined;
}

export function formatPartyDate(party: PartyItem): string {
  const startMs = parsePartyStartMs(party);
  if (startMs > 0) {
    try {
      return new Intl.DateTimeFormat('th-TH', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone: 'Asia/Bangkok',
      }).format(new Date(startMs));
    } catch {
      // Fallback below
    }
  }
  return party.schedule?.date || '';
}

export function formatPartyScheduleLine(party: PartyItem): string {
  const dateText = formatPartyDate(party);
  const start = party.schedule?.startTime || '--:--';
  const end = party.schedule?.endTime || '--:--';
  if (!dateText) return `${start}–${end} น.`;
  return `${dateText} · ${start}–${end} น.`;
}

export function partyStatusBadge(
  party: PartyItem,
  myUid: string,
  reqStatus?: string,
  nowMs = Date.now(),
): { text: string; dotColor: string; urgency: PartyUrgencyInfo } {
  const urgency = getPartyUrgencyInfo(party, nowMs);
  const memberIds = party.memberIds || (party.members || []).map((m) => m.id);
  const isHost = Boolean(myUid && party.hostId === myUid);
  const isMember = Boolean(myUid && !isHost && memberIds.includes(myUid));

  if (party.status === 'cancelled') {
    return { text: 'ยกเลิกแล้ว', dotColor: '#FF6B6B', urgency };
  }
  if (isHost) {
    return { text: 'ตี้ของคุณ', dotColor: '#5AAEFF', urgency };
  }
  if (isMember) {
    return { text: 'เข้าร่วมแล้ว', dotColor: '#18A878', urgency };
  }
  if (reqStatus === 'pending') {
    return { text: 'รออนุมัติ', dotColor: '#F59E0B', urgency };
  }
  if (reqStatus === 'rejected') {
    return { text: 'คำขอไม่ได้รับอนุมัติ', dotColor: '#FF6B6B', urgency };
  }
  if (urgency.isPast) {
    return { text: 'หมดเวลานัด', dotColor: '#9CA3AF', urgency };
  }
  if (urgency.isFull) {
    return { text: 'ตี้เต็มแล้ว', dotColor: '#F59E0B', urgency };
  }
  if (urgency.tone === 'critical') {
    return { text: 'นัดวันนี้', dotColor: '#FF3B30', urgency };
  }
  if (urgency.tone === 'urgent') {
    return { text: 'นัดพรุ่งนี้', dotColor: '#FF9500', urgency };
  }
  return { text: `ว่าง ${urgency.remaining} ที่`, dotColor: '#18A878', urgency };
}

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  all: LayoutGrid,
  popular: Flame,
  sport: Dumbbell,
  sports: Dumbbell,
  gym: Dumbbell,
  running: Dumbbell,
  club_and_union: Users,
  coworking_and_study: BookOpen,
  study: BookOpen,
  recreation_and_park: Leaf,
  chill: Leaf,
  auditorium_and_hall: Landmark,
  canteen_and_market: Coffee,
  cafe: Coffee,
};

export function categoryLucideIcon(id?: string): LucideIcon {
  if (!id) return MapPin;
  return CATEGORY_ICONS[id] || CATEGORY_ICONS[canonicalPlaceCategory(id)] || MapPin;
}

export async function fetchHostedPartyRequests(
  parties: Array<{ id: string; hostId?: string; status?: string }>,
  myUid: string,
  limit = 40,
): Promise<PartyRequestItem[]> {
  if (!myUid) return [];
  const hostedOpenIds = parties
    .filter((p) => p.hostId === myUid && p.status === 'open')
    .map((p) => p.id);
  if (hostedOpenIds.length === 0) return [];
  const batches = await Promise.all(
    hostedOpenIds.map((partyId) =>
      rpc<{ requests?: PartyRequestItem[] }>('listPartyRequests', {
        scope: 'hosted',
        partyId,
        limit,
      }).catch(() => ({ requests: [] })),
    ),
  );
  return batches.flatMap((batch) => batch.requests || []);
}
