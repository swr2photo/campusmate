export function restoreInboxCache(previous, uid, cached) {
  if (!cached || previous.uid !== uid || previous.serverSeen || previous.rows.length) return previous;
  return { ...previous, rows: Array.isArray(cached.rows) ? cached.rows : [], count: Math.max(0, Number(cached.count) || 0), offline: true, loading: false };
}

export function mergeInboxSnapshot(previous, uid, rows, hasMore, offline) {
  const sameAccount = previous.uid === uid;
  return { ...(sameAccount ? previous : { count: 0 }), uid,
    rows: offline && !rows.length && sameAccount ? previous.rows : rows,
    serverSeen: (sameAccount && previous.serverSeen) || !offline,
    hasMore, offline, loading: false, error: null };
}

export function overlayInboxReadReceipts(rows, receipts) {
  const pending = new Map(receipts.map(receipt => [receipt.id, receipt.readAt]));
  return rows.map(row => row.readAt || !pending.has(row.id) ? row : {
    ...row, readAt: { seconds: Math.floor(pending.get(row.id) / 1000) },
  });
}

const readTime = value => value?.toMillis?.() ?? (typeof value === 'number' ? value : Number(value?.seconds || 0) * 1000);
export function beginInboxBulkRead(uid, rows, count) {
  return { uid, ids: rows.filter(row => !row.readAt).map(row => row.id), count: Math.max(0, count || 0),
    before: Math.max(0, ...rows.map(row => readTime(row.createdAt))), readAt: Date.now() };
}
function bulkTargets(row, bulk) {
  return bulk.ids.includes(row.id) || (readTime(row.createdAt) > 0 && readTime(row.createdAt) < bulk.before);
}
export function overlayInboxBulkRead(rows, bulk) {
  if (!bulk) return rows;
  return rows.map(row => row.readAt || !bulkTargets(row, bulk) ? row : {
    ...row, readAt: { seconds: Math.floor(bulk.readAt / 1000) },
  });
}
export function inboxBulkUnreadCount(count, rows, bulk) {
  if (!bulk) return count;
  const newUnread = rows.filter(row => !row.readAt && !bulkTargets(row, bulk)).length;
  return Math.max(0, count - bulk.count, newUnread);
}
