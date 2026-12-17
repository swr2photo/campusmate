import test from 'node:test';
import assert from 'node:assert/strict';
import { detectNewDevices, buildSilentPeerKeyMessage, dispatchPeerKeyRecovery } from './peerKeyRecovery.js';

test('detectNewDevices finds newly added devices only', () => {
  const before = { 'dev-1': { publicKey: 'k1' } };
  const after = { 'dev-1': { publicKey: 'k1' }, 'dev-2': { publicKey: 'k2' } };
  assert.deepEqual(detectNewDevices(before, after), ['dev-2']);
});

test('detectNewDevices returns empty array if no new devices', () => {
  const before = { 'dev-1': { publicKey: 'k1' } };
  const after = { 'dev-1': { publicKey: 'k1' } };
  assert.deepEqual(detectNewDevices(before, after), []);
});

test('buildSilentPeerKeyMessage uses high priority on Android and normal on iOS', () => {
  const msg = buildSilentPeerKeyMessage('ExponentPushToken[abc]', {
    conversationId: 'room-1',
    targetUserId: 'user-a',
    newDeviceId: 'device-new',
  }, 'android');
  assert.ok(msg);
  assert.equal(msg.to, 'ExponentPushToken[abc]');
  assert.equal(msg.priority, 'high');
  assert.equal(msg.contentAvailable, true);
  assert.equal(msg.title, undefined); // Silent!
  assert.equal(msg.body, undefined);  // Silent!
  assert.equal(msg.sound, undefined);
  assert.equal(msg.badge, undefined);
  assert.equal(buildSilentPeerKeyMessage('ExponentPushToken[abc]', { conversationId: 'room-1', targetUserId: 'user-a', newDeviceId: 'device-new' }).priority, 'normal');
  assert.equal(buildSilentPeerKeyMessage('ExponentPushToken[abc]', { conversationId: 'room-1', targetUserId: 'user-a', newDeviceId: 'device-new' }, 'ios').priority, 'normal');
  assert.equal(msg.data.type, 'peer_key_request');
  assert.equal(msg.data.conversationId, 'room-1');
  assert.equal(msg.data.targetUserId, 'user-a');
  assert.equal(msg.data.newDeviceId, 'device-new');
});

test('dispatchPeerKeyRecovery skips rooms that already have envelope for new device', async () => {
  const mockDb = {
    collection: (name) => {
      if (name === 'conversations') {
        return {
          where: () => ({
            orderBy: () => ({
              limit: () => ({
                get: async () => ({
                  empty: false,
                  docs: [
                    {
                      id: 'room-already-has-key',
                      data: () => ({
                        participants: ['user-a', 'user-b'],
                        encryption: {
                          keyEnvelopes: {
                            'user-a': { 'dev-new': { ciphertext: 'exists' } },
                          },
                        },
                      }),
                    },
                    {
                      id: 'room-needs-key',
                      data: () => ({
                        participants: ['user-a', 'user-c'],
                        encryption: {
                          keyEnvelopes: {
                            'user-a': { 'dev-old': { ciphertext: 'exists' } },
                          },
                        },
                      }),
                    },
                  ],
                }),
              }),
            }),
          }),
        };
      }
      if (name === 'pushTokens') {
        return {
          where: (field, op, val) => ({
            limit: () => ({
              get: async () => ({
                empty: false,
                docs: [
                  {
                    data: () => ({ expoPushToken: `Token-${val}` }),
                  },
                ],
              }),
            }),
          }),
        };
      }
    },
  };

  const sentMessages = [];
  const mockExpo = {
    sendPushNotificationsAsync: async (msgs) => {
      sentMessages.push(...msgs);
    },
  };

  const result = await dispatchPeerKeyRecovery({
    db: mockDb,
    expo: mockExpo,
    userId: 'user-a',
    newDeviceId: 'dev-new',
  });

  assert.equal(result.peerCount, 1);
  assert.equal(result.sentCount, 1);
  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].data.conversationId, 'room-needs-key');
  assert.equal(sentMessages[0].data.targetUserId, 'user-a');
  assert.equal(sentMessages[0].data.newDeviceId, 'dev-new');
  assert.equal(sentMessages[0].to, 'Token-user-c');
});
