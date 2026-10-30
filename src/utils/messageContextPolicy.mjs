import { isChatMediaPlaceholder, isGifMessage } from './chatMediaLayout.js';
import { isProtectedMedia } from './chatVideoPolicy.js';

export function messageContextPolicy(item, currentUserId, now = Date.now()) {
  const protectedMedia = isProtectedMedia(item);
  const mine = item?.sender === 'me' || Boolean(currentUserId && item?.senderId === currentUserId);
  const text = String(item?.text || '');
  const hasText = Boolean(text && !isChatMediaPlaceholder(text) && !text.startsWith('[รูปภาพ '));
  const hasImage = !item?.audioUrl && Boolean(item?.mediaUrl || item?.mediaUrls?.length)
    && (['image', 'gif'].includes(item?.mediaType) || isGifMessage(item) || !item?.mediaType);
  const timestamp = item?.createdAt || item?.time;
  let sentAt = NaN;
  try {
    sentAt = timestamp?.toDate ? timestamp.toDate().getTime()
      : typeof timestamp?.seconds === 'number' ? timestamp.seconds * 1000
        : typeof timestamp === 'number' ? (timestamp < 1e11 ? timestamp * 1000 : timestamp)
          : new Date(timestamp).getTime();
  } catch { /* Malformed cached timestamps cannot enable editing. */ }
  const age = now - sentAt;
  const pending = Boolean(item?.pendingSync || item?.isUploading || item?.sendStatus === 'failed');
  const available = Boolean(item && !item.unsent && !item.isDeleted);
  return {
    mine, protectedMedia, hasImage, hasText, pending, available,
    canEdit: available && !pending && mine && hasText && !hasImage && (!item?.mediaType || item.mediaType === 'text')
      && Number.isFinite(age) && age >= 0 && age <= 5 * 60 * 1000,
    canForward: available && !pending && !protectedMedia && !['video', 'call'].includes(item?.mediaType),
    canExportImage: available && !pending && hasImage && !protectedMedia,
    canShare: available && !protectedMedia && (hasText || hasImage),
    // Never resolve protected bytes while building a context preview.
    previewMediaUrl: available && hasImage && !protectedMedia ? (item.mediaUrl || item.mediaUrls?.[0]) : null,
  };
}
