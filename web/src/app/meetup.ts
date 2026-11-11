import { rpc } from './api';
import { encryptMessage } from './crypto';
import { bangkokMillis, formatScheduleText } from './meetup-rules.mjs';

export {
  MEETUP_DURATION_OPTIONS,
  MEETUP_PEOPLE_MAX,
  MEETUP_PEOPLE_MIN,
  canCancelMeetup,
  endTimeFor,
  isMeetupExpired,
  startTimeOptions,
  upcomingDays,
  validateMeetupSchedule,
} from './meetup-rules.mjs';

export type MeetupSchedule = {
  date: string;
  startTime: string;
  endTime: string;
  maxPeople: number;
  message?: string;
  scheduledFor?: number;
};

export type MeetupSpot = {
  id: string;
  name: string;
  category?: string;
  categoryLabel?: string;
  emoji?: string;
  description?: string;
  busyTime?: string;
  latitude?: number | string;
  longitude?: number | string;
};

export type Meetup = MeetupSpot & {
  schedule?: Partial<MeetupSchedule>;
  scheduledAt?: string;
  scheduledFor?: number;
};

export async function saveMyMeetup(spot: MeetupSpot | null, schedule: MeetupSchedule | null) {
  if (!spot || !schedule) {
    await rpc('saveMyProfile', { patch: { meetup: null } });
    return null;
  }
  const scheduledFor = bangkokMillis(schedule.date, schedule.startTime);
  const meetup: Meetup = {
    ...spot,
    schedule: { ...schedule, scheduledFor },
    scheduledAt: formatScheduleText(schedule),
  };
  await rpc('saveMyProfile', { patch: { meetup } });
  return meetup;
}

function createClientMessageId() {
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function toggleMeetupAcceptance(params: {
  conversationId: string;
  hostUserId: string;
  spotName: string;
  conversationKey: Uint8Array;
  shouldAccept: boolean;
}) {
  const safeSpotName = String(params.spotName || 'จุดนัดพบ').slice(0, 200);
  const text = params.shouldAccept
    ? `ตอบรับนัดหมายที่ ${safeSpotName} แล้ว`
    : `ยกเลิกการตอบรับนัดหมายที่ ${safeSpotName}`;
  const encrypted = encryptMessage(text, params.conversationKey);
  const result = await rpc<{ accepted?: boolean }>('chatToggleMeetup', {
    conversationId: params.conversationId,
    hostUserId: params.hostUserId,
    shouldAccept: params.shouldAccept,
    messageId: createClientMessageId(),
    clientSentAt: Date.now(),
    encrypted: true,
    encryptionVersion: 1,
    nonce: encrypted.nonce,
    ciphertext: encrypted.ciphertext,
  });
  return result?.accepted === true;
}