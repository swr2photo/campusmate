import nacl from 'tweetnacl';
import { rpc } from './api';

export type EncryptionIdentity = {
  deviceId: string;
  publicKey: Uint8Array;
  secretKey: Uint8Array;
};

export type KeyEnvelope = {
  senderDeviceId: string;
  senderPublicKey: string;
  nonce: string;
  ciphertext: string;
};

export type ConversationEncryption = {
  version: number;
  algorithm: string;
  keyEnvelopes: Record<string, Record<string, KeyEnvelope>>;
};

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const STORAGE_PREFIX = 'campusmate_web_e2ee_identity_';

export function getOrCreateWebIdentity(userId: string): EncryptionIdentity {
  const key = `${STORAGE_PREFIX}${userId}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.deviceId && parsed.publicKey && parsed.secretKey) {
        return {
          deviceId: parsed.deviceId,
          publicKey: base64ToBytes(parsed.publicKey),
          secretKey: base64ToBytes(parsed.secretKey),
        };
      }
    }
  } catch {
    /* Fallback to generating a fresh key */
  }

  const keyPair = nacl.box.keyPair();
  const randomBytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randomBytes);
  } else {
    randomBytes.set(nacl.randomBytes(6));
  }
  const randomSuffix = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const deviceId = `web_${Date.now().toString(36)}_${randomSuffix}`;
  const identity: EncryptionIdentity = {
    deviceId,
    publicKey: keyPair.publicKey,
    secretKey: keyPair.secretKey,
  };

  try {
    localStorage.setItem(
      key,
      JSON.stringify({
        deviceId: identity.deviceId,
        publicKey: bytesToBase64(identity.publicKey),
        secretKey: bytesToBase64(identity.secretKey),
      })
    );
  } catch {
    /* LocalStorage may be unavailable */
  }

  return identity;
}

const publishedSet = new Set<string>();

export async function ensureDevicePublished(userId: string, identity: EncryptionIdentity): Promise<void> {
  const cacheKey = `${userId}:${identity.deviceId}`;
  if (publishedSet.has(cacheKey)) return;

  try {
    await rpc('publishEncryptionDevice', {
      deviceId: identity.deviceId,
      publicKey: bytesToBase64(identity.publicKey),
    });
    publishedSet.add(cacheKey);
  } catch (error: any) {
    if (error?.code === 'already-exists') {
      publishedSet.add(cacheKey);
      return;
    }
    // If device limit exceeded, attempt to prune old web devices
    if (error?.code === 'resource-exhausted') {
      try {
        const list = await rpc<{ devices: { deviceId: string; updatedAt: number }[] }>('listMyEncryptionDevices', {});
        const others = (list.devices || []).filter((d) => d.deviceId !== identity.deviceId);
        const oldWeb = others.find((d) => d.deviceId.startsWith('web_')) ?? [...others].sort((a, b) => a.updatedAt - b.updatedAt)[0];
        if (oldWeb) {
          await rpc('removeEncryptionDevice', { deviceId: oldWeb.deviceId });
          await rpc('publishEncryptionDevice', {
            deviceId: identity.deviceId,
            publicKey: bytesToBase64(identity.publicKey),
          });
          publishedSet.add(cacheKey);
        }
      } catch {
        // Keep non-fatal
      }
    }
  }
}

export function wrapConversationKey(
  conversationKey: Uint8Array,
  recipientPublicKey: Uint8Array,
  senderIdentity: EncryptionIdentity
): KeyEnvelope {
  const sharedKey = nacl.box.before(recipientPublicKey, senderIdentity.secretKey);
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const ciphertext = nacl.secretbox(conversationKey, nonce, sharedKey);
  return {
    senderDeviceId: senderIdentity.deviceId,
    senderPublicKey: bytesToBase64(senderIdentity.publicKey),
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
  };
}

export function unwrapConversationKey(
  encryption: ConversationEncryption | null | undefined,
  userId: string,
  identity: EncryptionIdentity
): Uint8Array | null {
  const envelope = encryption?.keyEnvelopes?.[userId]?.[identity.deviceId];
  if (!envelope?.senderPublicKey || !envelope?.nonce || !envelope?.ciphertext) {
    return null;
  }
  try {
    const senderPublicKey = base64ToBytes(envelope.senderPublicKey);
    const nonce = base64ToBytes(envelope.nonce);
    const ciphertext = base64ToBytes(envelope.ciphertext);
    const sharedKey = nacl.box.before(senderPublicKey, identity.secretKey);
    const key = nacl.secretbox.open(ciphertext, nonce, sharedKey);
    if (!key || key.length !== nacl.secretbox.keyLength) return null;
    return key;
  } catch {
    return null;
  }
}

const keyCache = new Map<string, Uint8Array>();

export function getCachedKey(conversationId: string): Uint8Array | null {
  return keyCache.get(conversationId) || null;
}

export function setCachedKey(conversationId: string, key: Uint8Array): void {
  keyCache.set(conversationId, key);
}

export async function ensureConversationKey(
  conversation: {
    id: string;
    participants: string[];
    encryption?: ConversationEncryption | null;
    encryptionRevision?: number;
  },
  userId: string,
  identity: EncryptionIdentity
): Promise<Uint8Array | null> {
  const cached = getCachedKey(conversation.id);
  if (cached) return cached;

  // 1. Try unwrapping existing envelope for this device
  const existingKey = unwrapConversationKey(conversation.encryption, userId, identity);
  if (existingKey) {
    setCachedKey(conversation.id, existingKey);
    return existingKey;
  }

  // 2. If no encryption exists yet (fresh match before any message), create fresh conversationKey
  if (!conversation.encryption || !Object.keys(conversation.encryption.keyEnvelopes || {}).length) {
    try {
      await ensureDevicePublished(userId, identity);
      const profilesRes = await rpc<{
        profiles: { id: string; encryptionDevices: Record<string, { publicKey: string }> }[];
      }>('getConversationEncryptionProfiles', {
        conversationId: conversation.id,
        userIds: conversation.participants,
      });

      const conversationKey = nacl.randomBytes(nacl.secretbox.keyLength);
      const keyEnvelopes: Record<string, Record<string, KeyEnvelope>> = {};

      for (const participantId of conversation.participants) {
        keyEnvelopes[participantId] = {};
        const profile = (profilesRes.profiles || []).find((p) => p.id === participantId);
        const devices = profile?.encryptionDevices || {};

        if (participantId === userId) {
          // Wrap for current device
          keyEnvelopes[userId][identity.deviceId] = wrapConversationKey(
            conversationKey,
            identity.publicKey,
            identity
          );
        }

        for (const [deviceId, device] of Object.entries(devices)) {
          if (participantId === userId && deviceId === identity.deviceId) continue;
          try {
            const pubKey = base64ToBytes(device.publicKey);
            keyEnvelopes[participantId][deviceId] = wrapConversationKey(conversationKey, pubKey, identity);
          } catch {
            /* skip invalid device key */
          }
        }
      }

      const encryptionPayload = {
        version: 1,
        algorithm: 'x25519-xsalsa20-poly1305.v1',
        keyEnvelopes,
      };

      await rpc('chatSaveEncryption', {
        conversationId: conversation.id,
        revision: conversation.encryptionRevision ?? 0,
        encryption: encryptionPayload,
      });

      setCachedKey(conversation.id, conversationKey);
      return conversationKey;
    } catch {
      return null;
    }
  }

  return null;
}

/** Plaintext envelope shared with the mobile client (text, media, track, reply snapshot). */
export type MessageContent = {
  text: string;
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
};

export type ReplySnapshot = {
  id: string;
  senderId: string;
  text: string;
  mediaType?: string;
  mediaUrl?: string;
  trackName?: string;
};

export function encryptMessage(
  content: string | MessageContent,
  conversationKey: Uint8Array
): { nonce: string; ciphertext: string } {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const envelope: MessageContent = typeof content === 'string' ? { text: content } : content;
  const payload = new TextEncoder().encode(JSON.stringify(envelope));
  const ciphertext = nacl.secretbox(payload, nonce, conversationKey);
  return {
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
  };
}

export function decryptMessage(
  message: { encrypted?: boolean; nonce?: string; ciphertext?: string; text?: string },
  conversationKey: Uint8Array | null
): { text: string; failed?: boolean; content?: MessageContent } {
  if (!message.encrypted) {
    return { text: message.text || '' };
  }
  if (!conversationKey || !message.nonce || !message.ciphertext) {
    return { text: 'ข้อความที่เข้ารหัส', failed: true };
  }
  try {
    const nonce = base64ToBytes(message.nonce);
    const ciphertext = base64ToBytes(message.ciphertext);
    const plaintext = nacl.secretbox.open(ciphertext, nonce, conversationKey);
    if (!plaintext) throw new Error('Decryption failed');
    const content = JSON.parse(new TextDecoder().decode(plaintext)) as MessageContent;
    return {
      text: typeof content.text === 'string' ? content.text : '',
      failed: false,
      content,
    };
  } catch {
    return { text: 'ไม่สามารถถอดรหัสข้อความได้', failed: true };
  }
}

/** Media blob layout matches mobile `encryptMediaBytes`: nonce (24 bytes) followed by secretbox ciphertext. */
export function encryptMediaBytes(bytes: Uint8Array, conversationKey: Uint8Array): Uint8Array {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const ciphertext = nacl.secretbox(bytes, nonce, conversationKey);
  const packed = new Uint8Array(nonce.length + ciphertext.length);
  packed.set(nonce, 0);
  packed.set(ciphertext, nonce.length);
  return packed;
}

export function decryptMediaBytes(packed: Uint8Array, conversationKey: Uint8Array): Uint8Array {
  if (packed.length <= nacl.secretbox.nonceLength) throw new Error('ข้อมูลไฟล์สื่อที่เข้ารหัสไม่สมบูรณ์');
  const nonce = packed.slice(0, nacl.secretbox.nonceLength);
  const plaintext = nacl.secretbox.open(packed.slice(nacl.secretbox.nonceLength), nonce, conversationKey);
  if (!plaintext) throw new Error('ไม่สามารถถอดรหัสไฟล์สื่อได้');
  return plaintext;
}
