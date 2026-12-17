import type { ChatMessage } from './chatMobileUtils';
import type { MessageContent, ReplySnapshot } from './crypto';
import type { PlayableTrack } from './trackPreview';

export function isTrackMessage(
  message?: Pick<ChatMessage, 'mediaType'> | null,
): boolean;

export function buildTrackMessagePayload(
  track: PlayableTrack | null | undefined,
  fallbackListenUrl?: string,
): MessageContent | null;

export function toPlayableTrackFromMessage(message: ChatMessage): PlayableTrack;

export function trackPreviewLabel(
  message?: Pick<ChatMessage, 'trackName'> | null,
): string;

export function trackRoomPreviewText(
  message?: Pick<ChatMessage, 'trackName'> | null,
): string;

export function formatQuotedPreview(
  reply?: Pick<ReplySnapshot | ChatMessage, 'mediaType' | 'trackName' | 'text'> | null,
): string;
