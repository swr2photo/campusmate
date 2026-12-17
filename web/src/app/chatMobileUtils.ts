import * as streakModule from '../../../src/utils/chatStreak.js';
import * as inboxModule from '../../../src/utils/inboxPresentation.js';
import * as formatterModule from '../../../src/utils/formatters.js';
import type { Meetup } from './meetup';
import type { ConversationEncryption, ReplySnapshot } from './crypto';
import {
  canEditMessage,
  compareConversationsForInbox,
  extractImageFilesFromClipboard,
  filterInboxConversations,
  formatAudioDuration,
  formatClockTime,
  formatDayDividerLabel,
  formatInboxTime,
  getConversationSettings,
  getConversationUnreadCount,
  isConversationUnread,
  shouldShowDayDivider,
  shouldShowSenderAvatar,
} from './chat-ui-rules.mjs';

export {
  canEditMessage,
  compareConversationsForInbox,
  extractImageFilesFromClipboard,
  filterInboxConversations,
  formatAudioDuration,
  formatClockTime,
  formatDayDividerLabel,
  formatInboxTime,
  getConversationSettings,
  getConversationUnreadCount,
  isConversationUnread,
  shouldShowDayDivider,
  shouldShowSenderAvatar,
};

export type StreakTier = 'forming' | 'orange' | 'pink' | 'purple' | 'cyan_gold' | 'out';

export type StreakPalette = {
  icon: string;
  color: string;
  accentColor?: string;
  bgColor: string;
  borderColor: string;
  label: string;
  flame: {
    outer: [string, string];
    mid: [string, string];
    core: [string, string];
  };
  glow: string;
  sky: [string, string];
};

export type StreakData = {
  count?: number;
  streakCount?: number;
  longest?: number;
  lastCompletedDate?: string | null;
  brokenCount?: number | null;
  brokenAt?: number | null;
  restoresUsedThisMonth?: number;
  userALastDate?: string | null;
  userBLastDate?: string | null;
  myLastDate?: string | null;
  peerLastDate?: string | null;
};

export type StreakState = {
  phase: 'egg' | 'alive' | 'out';
  alive: boolean;
  count: number;
  storedCount: number;
  longest: number;
  tier: StreakTier;
  today: string;
  lastCompleted: string | null;
  fedToday: boolean;
  meFed: boolean;
  peerFed: boolean;
  expiring: boolean;
  minutesLeft: number;
  nextDay: number;
  restorable: boolean;
  brokenCount: number;
  restoreHoursLeft: number;
  recoverableLater: boolean;
};

export type PetStage = {
  key: 'egg' | 'spark' | 'kid' | 'fox' | 'wing' | 'legend';
  min: number;
  name: string;
  blurb: string;
  index: number;
  next: { key: string; min: number; name: string; blurb: string } | null;
  daysToNext: number;
  progress: number;
};

export type PetMood = 'joy' | 'waiting' | 'hungry' | 'weak' | 'sleep' | 'idle' | 'warm';

export type PetState = {
  stage: PetStage;
  mood: PetMood;
  fullness: number;
  tier: StreakTier;
};

export type PetCopy = {
  title: string;
  line: string;
  action: { kind: 'feed' | 'nudge' | 'restore'; label: string } | null;
  tone: 'danger' | 'warm' | 'muted' | 'happy';
};

export type CareHistoryDay = {
  date: string;
  isToday: boolean;
  status: 'lit' | 'half' | 'ash' | 'empty';
};

export type ParticipantChatSettings = {
  isMuted?: boolean;
  isHidden?: boolean;
  isPinned?: boolean;
  markedUnread?: boolean;
  showPinnedMeetup?: boolean;
  historyClearedAt?: number | null;
};

export type ChatProfile = {
  id?: string;
  nickname?: string;
  name?: string;
  age?: number;
  avatarUri?: string;
  photoURL?: string;
  avatarUrl?: string;
  gallery?: string[];
  faculty?: string;
  year?: string;
  university?: string;
  bio?: string;
  isFaceVerified?: boolean;
  interestCards?: Record<string, Array<string | { title?: string }>>;
  meetup?: Meetup | null;
};

export type ChatConversation = {
  id: string;
  participants: string[];
  participantProfiles?: Record<string, ChatProfile>;
  participantSettings?: Record<string, ParticipantChatSettings>;
  unreadCounts?: Record<string, number>;
  readReceipts?: Record<string, number | null>;
  streak?: StreakData | null;
  lastMessage?: string | null;
  lastMessageId?: string | null;
  lastMessageSenderId?: string | null;
  lastMessageAt?: number | null;
  lastMessageType?: string | null;
  active?: boolean;
  createdAt?: number;
  encryption?: ConversationEncryption | null;
  encryptionRevision?: number;
  meetupAcceptedUsers?: string[];
};

export type ChatMessage = {
  id: string;
  senderId: string;
  text?: string;
  createdAt: number;
  editedAt?: number;
  isEdited?: boolean;
  isSystem?: boolean;
  encrypted?: boolean;
  nonce?: string;
  ciphertext?: string;
  decryptionFailed?: boolean;
  mediaType?: string;
  mediaUrl?: string;
  audioDuration?: number;
  audioMimeType?: string;
  trackId?: string;
  trackName?: string;
  artists?: string;
  albumArt?: string;
  previewUrl?: string;
  externalUrl?: string;
  previewStartMs?: number;
  previewEndMs?: number;
  replyTo?: ReplySnapshot;
  reactions?: Record<string, string>;
};

export const STREAK_PALETTES = streakModule.STREAK_PALETTES as Record<StreakTier, StreakPalette>;
export const PET_STAGES = streakModule.PET_STAGES as Array<{
  key: 'egg' | 'spark' | 'kid' | 'fox' | 'wing' | 'legend';
  min: number;
  name: string;
  blurb: string;
}>;
export const getStreakState = streakModule.getStreakState as (
  streak?: StreakData | null,
  options?: { now?: Date; isPlus?: boolean },
) => StreakState;
export const getPetState = streakModule.getPetState as (state: StreakState) => PetState;
export const shouldShowCareBar = streakModule.shouldShowCareBar as (state: StreakState, pet: PetState) => boolean;
export const describePet = streakModule.describePet as (
  state: StreakState,
  pet: PetState,
  partnerName?: string,
) => PetCopy;
export const getCareHistory = streakModule.getCareHistory as (state: StreakState, days?: number) => CareHistoryDay[];
export const pickSparkMessage = streakModule.pickSparkMessage as (kind?: 'feed' | 'nudge') => string;

export const chatReadStatus = inboxModule.chatReadStatus as (
  conversation: ChatConversation,
  uid: string,
  now?: number,
) => string;

export const truncateChatName = inboxModule.truncateChatName as (
  value?: string | null,
  maxChars?: number,
) => string;

export const formatReadableDate = formatterModule.formatReadableDate as (dateStr?: string | null) => string;
