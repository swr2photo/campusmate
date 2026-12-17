export const EDIT_WINDOW_MS = 5 * 60 * 1000;
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getConversationSettings(conversation, userId) {
  const raw = (userId && conversation?.participantSettings?.[userId]) || {};
  return {
    isPinned: raw.isPinned === true,
    isMuted: raw.isMuted === true,
    isHidden: raw.isHidden === true,
    markedUnread: raw.markedUnread === true,
    showPinnedMeetup: raw.showPinnedMeetup !== false,
    historyClearedAt: typeof raw.historyClearedAt === 'number' ? raw.historyClearedAt : null,
  };
}

export function isConversationUnread(conversation, userId) {
  if (!conversation || !userId) return false;
  const count = Number(conversation.unreadCounts?.[userId] ?? 0);
  const { markedUnread } = getConversationSettings(conversation, userId);
  return (Number.isFinite(count) && count > 0) || markedUnread;
}

export function getConversationUnreadCount(conversation, userId) {
  if (!conversation || !userId) return 0;
  const count = Number(conversation.unreadCounts?.[userId] ?? 0);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

export function compareConversationsForInbox(a, b, userId) {
  const aPinned = getConversationSettings(a, userId).isPinned ? 1 : 0;
  const bPinned = getConversationSettings(b, userId).isPinned ? 1 : 0;
  if (aPinned !== bPinned) return bPinned - aPinned;
  const aTime = Number(a?.lastMessageAt ?? a?.createdAt ?? 0) || 0;
  const bTime = Number(b?.lastMessageAt ?? b?.createdAt ?? 0) || 0;
  return bTime - aTime;
}

export function filterInboxConversations(conversations, userId, filterMode = 'all', searchQuery = '') {
  if (!Array.isArray(conversations)) return [];
  const q = String(searchQuery || '').trim().toLowerCase();

  return conversations
    .filter((room) => {
      if (!room || room.active === false) return false;
      const settings = getConversationSettings(room, userId);
      if (settings.isHidden) return false;
      if (filterMode === 'unread' && !isConversationUnread(room, userId)) return false;
      if (!q) return true;
      const peerId = (room.participants || []).find((id) => id !== userId) ?? '';
      const peer = room.participantProfiles?.[peerId];
      const name = String(peer?.nickname || peer?.name || '').toLowerCase();
      const lastMsg = String(room.lastMessage || '').toLowerCase();
      return name.includes(q) || lastMsg.includes(q);
    })
    .sort((a, b) => compareConversationsForInbox(a, b, userId));
}

export function canEditMessage(message, userId, now = Date.now()) {
  if (!message || !userId) return false;
  if (message.senderId !== userId) return false;
  if (message.decryptionFailed || message.mediaType) return false;
  if (!String(message.text || '').trim()) return false;
  const createdAt = Number(message.createdAt || 0);
  if (!Number.isFinite(createdAt) || createdAt <= 0) return false;
  return Math.max(0, now - createdAt) <= EDIT_WINDOW_MS;
}

export function shouldShowSenderAvatar(messages, index, userId) {
  if (!Array.isArray(messages) || index < 0 || index >= messages.length) return false;
  const current = messages[index];
  if (!current || current.senderId === userId) return false;
  const next = messages[index + 1];
  if (!next || next.senderId !== current.senderId) return true;
  const currentAt = Number(current.createdAt || 0);
  const nextAt = Number(next.createdAt || 0);
  return Math.abs(nextAt - currentAt) > 5 * 60 * 1000;
}

export function shouldShowDayDivider(messages, index) {
  if (!Array.isArray(messages) || index < 0 || index >= messages.length) return false;
  if (index === 0) return true;
  const prevAt = Number(messages[index - 1]?.createdAt || 0);
  const currAt = Number(messages[index]?.createdAt || 0);
  if (!prevAt || !currAt) return false;
  const prevDay = new Date(prevAt + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
  const currDay = new Date(currAt + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
  return prevDay !== currDay;
}

export function formatClockTime(timestamp) {
  if (!timestamp || !Number.isFinite(Number(timestamp))) return '';
  const date = new Date(Number(timestamp) + BANGKOK_OFFSET_MS);
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatAudioDuration(seconds) {
  const safe = Number.isFinite(Number(seconds)) && Number(seconds) > 0 ? Math.floor(Number(seconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

// Extract image files from a paste/drop clipboard payload. Falls back to
// `items` when `files` is empty (some browsers only populate one of them).
export function extractImageFilesFromClipboard(clipboardData) {
  if (!clipboardData) return [];
  const direct = Array.from(clipboardData.files || []);
  const fromItems = Array.from(clipboardData.items || [])
    .filter((item) => item && item.kind === 'file')
    .map((item) => (typeof item.getAsFile === 'function' ? item.getAsFile() : null))
    .filter(Boolean);
  const seen = new Set();
  const images = [];
  for (const file of [...direct, ...fromItems]) {
    if (!file || !String(file.type || '').startsWith('image/')) continue;
    const key = `${file.type}|${file.size}|${file.name || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    images.push(file);
  }
  return images;
}

// Composer submit gate: staged images alone are enough to send, even with
// no typed text. Blocked while sending or when the room/key is not ready.
export function canSubmitComposer({ draft, stagedImageCount = 0, sending = false, canSend = true }) {
  if (sending || !canSend) return false;
  return String(draft || '').trim().length > 0 || stagedImageCount > 0;
}

export function formatDayDividerLabel(timestamp, now = Date.now()) {
  if (!timestamp || !Number.isFinite(Number(timestamp))) return '';
  const ts = Number(timestamp);
  const todayStr = new Date(now + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
  const yesterdayStr = new Date(now - 86400000 + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
  const msgStr = new Date(ts + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
  if (msgStr === todayStr) return 'วันนี้';
  if (msgStr === yesterdayStr) return 'เมื่อวาน';
  return new Date(ts).toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Bangkok',
  });
}

export function formatInboxTime(timestamp, now = Date.now()) {
  if (!timestamp || !Number.isFinite(Number(timestamp))) return '';
  const ts = Number(timestamp);
  const todayStr = new Date(now + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
  const msgStr = new Date(ts + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
  if (msgStr === todayStr) return formatClockTime(ts);
  return new Date(ts).toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Bangkok',
  });
}
