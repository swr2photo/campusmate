import assert from 'node:assert/strict';
import test from 'node:test';
import { messageContextPolicy } from '../src/utils/messageContextPolicy.mjs';
import { auxiliaryActionAllowed, auxiliaryMessageMenu } from '../src/utils/auxiliaryMessageMenu.mjs';

const flatten = menu => (menu.menuItems || []).flatMap(row => row.menuItems ? flatten(row) : [row]);
test('native actions preserve ownership, forward targets, image readiness and no external sharing', () => {
  const own = { senderId: 'me', mediaType: 'image', mediaUrl: 'private.enc', text: 'คำบรรยาย' };
  const policy = messageContextPolicy(own, 'me');
  const options = { forwardTargets: [{ id: 'room-a', name: 'เพื่อน' }], canReport: true, imageReady: false };
  const actions = flatten(auxiliaryMessageMenu(policy, options));
  assert(actions.some(a => a.actionKey === 'forward:0'));
  assert(actions.find(a => a.actionKey === 'copy-image').menuAttributes.includes('disabled'));
  assert(!actions.some(a => /share|edit|report/.test(a.actionKey)));
  assert(auxiliaryActionAllowed('unsend', policy, options));
  assert(auxiliaryActionAllowed('forward:0', policy, options));
  assert(!auxiliaryActionAllowed('forward:1', policy, options));
  assert(!auxiliaryActionAllowed('copy-image', policy, options));
  assert(auxiliaryActionAllowed('copy-image', policy, { ...options, imageReady: true }));
  const peer = messageContextPolicy({ ...own, senderId: 'peer' }, 'me');
  assert(!auxiliaryActionAllowed('unsend', peer, options));
  assert(auxiliaryActionAllowed('report', peer, options));
});
test('once and replay native menus cannot expose media export or forwarding', () => {
  for (const mode of ['once', 'replay']) for (const type of ['image', 'video']) {
    const policy = messageContextPolicy({ senderId: 'me', mediaType: type, mediaUrl: 'private.enc', viewMode: mode, videoMode: mode }, 'me');
    const options = { imageReady: true, forwardTargets: [{ id: 'room-a' }] };
    assert(!flatten(auxiliaryMessageMenu(policy, options)).some(a => /forward|image/.test(a.actionKey)));
    for (const key of ['forward', 'forward:0', 'copy-image', 'save-image', 'share']) assert(!auxiliaryActionAllowed(key, policy, options));
    assert.equal(policy.previewMediaUrl, null);
  }
});
test('stale native menu callbacks are rechecked after pending/deleted state changes', () => {
  for (const extra of [{ unsent: true }, { isDeleted: true }, { pendingSync: true }]) {
    const policy = messageContextPolicy({ senderId: 'me', text: 'Hello', createdAt: Date.now(), ...extra }, 'me');
    for (const key of ['reply', 'delete', 'unsend', 'copy', 'edit']) assert(!auxiliaryActionAllowed(key, policy, { canEdit: true }), key);
  }
});
