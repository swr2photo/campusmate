import { stringifyPushData } from './pushMessage.js';

export function detectNewDevices(beforeDevices = {}, afterDevices = {}) {
  const beforeKeys = new Set(Object.keys(beforeDevices || {}));
  return Object.keys(afterDevices || {}).filter((id) => !beforeKeys.has(id));
}

export function buildSilentPeerKeyMessage(expoPushToken, { conversationId, targetUserId, newDeviceId }, platform) {
  if (!expoPushToken || !conversationId || !targetUserId || !newDeviceId) return null;
  return {
    to: expoPushToken,
    // Expo maps normal to APNs priority 5; unknown legacy registrations must
    // also be safe for iOS. Do not put raw APNs headers in the Expo JSON body.
    priority: platform === 'android' ? 'high' : 'normal',
    contentAvailable: true,
    data: stringifyPushData({
      type: 'peer_key_request',
      conversationId,
      targetUserId,
      newDeviceId,
    }),
  };
}

export async function dispatchPeerKeyRecovery({ db, expo, userId, newDeviceId, maxConversations = 30 }) {
  if (!db || !userId || !newDeviceId) return { sentCount: 0, peerCount: 0 };

  const conversationsSnap = await db.collection('conversations')
    .where('participants', 'array-contains', userId)
    .orderBy('updatedAt', 'desc')
    .limit(maxConversations)
    .get()
    .catch(() => null);

  if (!conversationsSnap || conversationsSnap.empty) {
    return { sentCount: 0, peerCount: 0 };
  }

  const messages = [];
  const contactedPeers = new Set();

  for (const convDoc of conversationsSnap.docs) {
    const conv = convDoc.data() || {};
    const participants = Array.isArray(conv.participants) ? conv.participants : [];
    if (participants.length !== 2) continue;

    // If newDeviceId already has an envelope, skip
    if (conv.encryption?.keyEnvelopes?.[userId]?.[newDeviceId]) continue;

    const peerId = participants.find((id) => id !== userId);
    if (!peerId) continue;

    const tokensSnap = await db.collection('pushTokens')
      .where('userId', '==', peerId)
      .limit(5)
      .get()
      .catch(() => null);

    if (!tokensSnap || tokensSnap.empty) continue;

    for (const tokenDoc of tokensSnap.docs) {
      const reg = tokenDoc.data();
      const msg = buildSilentPeerKeyMessage(reg?.expoPushToken, {
        conversationId: convDoc.id,
        targetUserId: userId,
        newDeviceId,
      }, reg?.platform);
      if (msg) {
        messages.push(msg);
        contactedPeers.add(peerId);
      }
    }
  }

  if (messages.length > 0 && expo && typeof expo.sendPushNotificationsAsync === 'function') {
    try {
      await expo.sendPushNotificationsAsync(messages);
    } catch (err) {
      console.warn('[PeerKeyRecovery] Failed to send silent peer recovery push:', err);
    }
  }

  return { sentCount: messages.length, peerCount: contactedPeers.size };
}
