import nacl from 'tweetnacl';
import { rpc } from './api';
import {
  base64ToBytes,
  bytesToBase64,
  ensureDevicePublished,
  getOrCreateWebIdentity,
  unwrapConversationKey,
  wrapConversationKey,
  type ConversationEncryption,
  type EncryptionIdentity,
  type KeyEnvelope,
} from './crypto';

type EncryptionDeviceMap = Record<string, { publicKey: string }>;
type PartyEncryptionProfile = { id: string; encryptionDevices?: EncryptionDeviceMap };
type GroupChatSummary = { partyId?: string; epochCount?: number; currentEpoch?: number; rekeyRequired?: boolean };
type GroupEpochRecord = ConversationEncryption & { epoch: number };

function devicesForUser(
  profile: PartyEncryptionProfile | undefined,
  userId: string,
  currentUserId: string,
  identity: EncryptionIdentity
): EncryptionDeviceMap {
  const merged: EncryptionDeviceMap = { ...(profile?.encryptionDevices || {}) };
  if (userId === currentUserId) {
    merged[identity.deviceId] = { publicKey: bytesToBase64(identity.publicKey) };
  }
  return merged;
}

function wrapGrants(
  key: Uint8Array,
  userIds: string[],
  profileMap: Map<string, PartyEncryptionProfile>,
  currentUserId: string,
  identity: EncryptionIdentity
): Record<string, Record<string, KeyEnvelope>> {
  const grants: Record<string, Record<string, KeyEnvelope>> = {};
  for (const userId of userIds) {
    const devices = devicesForUser(profileMap.get(userId), userId, currentUserId, identity);
    const deviceIds = Object.keys(devices);
    if (deviceIds.length === 0) {
      throw new Error('สมาชิกยังไม่มีกุญแจสำหรับแชตกลุ่ม กรุณาให้ผู้ใช้เปิดแอปก่อน');
    }
    grants[userId] = {};
    for (const deviceId of deviceIds) {
      try {
        grants[userId][deviceId] = wrapConversationKey(key, base64ToBytes(devices[deviceId].publicKey), identity);
      } catch {
        // Ignore malformed device public key so other valid devices stay reachable.
      }
    }
    if (Object.keys(grants[userId]).length === 0) {
      throw new Error('กุญแจอุปกรณ์ของสมาชิกไม่ถูกต้อง');
    }
  }
  return grants;
}

/**
 * Prepares E2EE key envelopes required by `approvePartyRequest` on the Rust backend.
 */
export async function preparePartyApprovalGrants(params: {
  partyId: string;
  hostId: string;
  memberIds: string[];
  requesterId: string;
}): Promise<{ initialGrants?: Record<string, Record<string, KeyEnvelope>>; epochGrants?: Record<string, Record<string, KeyEnvelope>> }> {
  const { partyId, hostId, memberIds, requesterId } = params;
  const identity = getOrCreateWebIdentity(hostId);
  await ensureDevicePublished(hostId, identity);

  const uniqueMembers = Array.from(new Set([...memberIds, requesterId]));
  const profilesRes = await rpc<{ profiles?: PartyEncryptionProfile[] }>('getPartyEncryptionProfiles', {
    partyId,
    userIds: uniqueMembers,
  });
  const profileMap = new Map((profilesRes.profiles || []).map((p) => [p.id, p]));

  const chatRes = await rpc<{ chats?: GroupChatSummary[] }>('listGroupChats', { partyId });
  const chat = chatRes.chats?.[0] || null;

  if (!chat) {
    const key = nacl.randomBytes(nacl.secretbox.keyLength);
    return {
      initialGrants: wrapGrants(key, uniqueMembers, profileMap, hostId, identity),
    };
  }

  const page = await rpc<{ epochs?: Array<ConversationEncryption & { epoch: number | string }> }>('groupMessages', {
    partyId,
  });
  const epochs: GroupEpochRecord[] = (page.epochs || [])
    .map((entry) => ({ ...entry, epoch: Number(entry.epoch) }))
    .sort((a, b) => a.epoch - b.epoch);

  const expectedCount = Number(chat.epochCount || 0);
  if (!expectedCount || epochs.length !== expectedCount || epochs.some((item, idx) => item.epoch !== idx)) {
    throw new Error('ประวัติกุญแจกลุ่มไม่ครบ กรุณาอนุมัติจากอุปกรณ์หลักของคุณ');
  }

  const epochGrants: Record<string, Record<string, KeyEnvelope>> = {};
  for (const item of epochs) {
    const key = unwrapConversationKey(item, hostId, identity);
    if (!key) {
      throw new Error('ไม่สามารถปลดล็อกกุญแจแชตกลุ่มจากเบราว์เซอร์นี้ได้ กรุณากู้คืนคีย์สำรองหรืออนุมัติในแอปมือถือ');
    }
    const wrapped = wrapGrants(key, [requesterId], profileMap, hostId, identity);
    epochGrants[String(item.epoch)] = wrapped[requesterId];
  }

  return { epochGrants };
}
