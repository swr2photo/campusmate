export const EDIT_WINDOW_MS: number;

export interface ConversationSettingsView {
  isPinned: boolean;
  isMuted: boolean;
  isHidden: boolean;
  markedUnread: boolean;
  showPinnedMeetup: boolean;
  historyClearedAt: number | null;
}

export function getConversationSettings(conversation: any, userId: string): ConversationSettingsView;
export function isConversationUnread(conversation: any, userId: string): boolean;
export function getConversationUnreadCount(conversation: any, userId: string): number;
export function compareConversationsForInbox(a: any, b: any, userId: string): number;
export function filterInboxConversations<T>(conversations: T[], userId: string, filterMode?: 'all' | 'unread', searchQuery?: string): T[];
export function canEditMessage(message: any, userId: string, now?: number): boolean;
export function shouldShowSenderAvatar(messages: any[], index: number, userId: string): boolean;
export function shouldShowDayDivider(messages: any[], index: number): boolean;
export function formatClockTime(timestamp?: number | null): string;
export function formatAudioDuration(seconds?: number | null): string;
export function extractImageFilesFromClipboard(clipboardData?: DataTransfer | null): File[];
export function canSubmitComposer(options: {
  draft?: string | null;
  stagedImageCount?: number;
  sending?: boolean;
  canSend?: boolean;
}): boolean;
export function formatDayDividerLabel(timestamp?: number | null, now?: number): string;
export function formatInboxTime(timestamp?: number | null, now?: number): string;
