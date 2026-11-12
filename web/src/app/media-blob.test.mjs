import test from 'node:test';
import assert from 'node:assert/strict';
import { decryptedMediaBlob } from './mediaBlob.mjs';

test('decrypted media blob contains only the plaintext view, not nacl padding', async () => {
  const padded = new Uint8Array(40).fill(0xee);
  const plain = new Uint8Array(padded.buffer, 32, 8);
  plain.set([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const blob = decryptedMediaBlob(plain, 'image/jpeg');
  assert.equal(blob.size, 8);
  assert.equal(blob.type, 'image/jpeg');
  assert.deepEqual(Array.from(new Uint8Array(await blob.arrayBuffer())), [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
});