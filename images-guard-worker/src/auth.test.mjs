import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmacToken, verifyHmacToken, verifyMediaAuth } from './auth.js';

const TEST_SECRET = 'c905b4e3a89042b58d601df5e449a03194a28795e1e5e2e8e3f9479b189736f1';
const TEST_PATH = '/profile_gallery/user123/photo.jpg';

test('creates and verifies a valid HMAC token', async () => {
  const token = await createHmacToken({
    path: TEST_PATH,
    secret: TEST_SECRET,
    ttlSeconds: 600,
    uid: 'user123',
  });
  assert.ok(token);

  const claims = await verifyHmacToken(token, TEST_PATH, TEST_SECRET);
  assert.ok(claims);
  assert.equal(claims.uid, 'user123');
  assert.equal(claims.path, TEST_PATH);
});

test('rejects expired HMAC token', async () => {
  const token = await createHmacToken({
    path: TEST_PATH,
    secret: TEST_SECRET,
    ttlSeconds: 10,
    now: Date.now() - 20_000, // Created in the past
  });
  const claims = await verifyHmacToken(token, TEST_PATH, TEST_SECRET, Date.now());
  assert.equal(claims, null);
});

test('rejects HMAC token for different path', async () => {
  const token = await createHmacToken({
    path: TEST_PATH,
    secret: TEST_SECRET,
    ttlSeconds: 600,
  });
  const claims = await verifyHmacToken(token, '/profile_gallery/user999/other.jpg', TEST_SECRET);
  assert.equal(claims, null);
});

test('rejects HMAC token with wrong secret', async () => {
  const token = await createHmacToken({
    path: TEST_PATH,
    secret: TEST_SECRET,
    ttlSeconds: 600,
  });
  const claims = await verifyHmacToken(token, TEST_PATH, 'wrong_secret_1234567890123456789012');
  assert.equal(claims, null);
});

test('verifyMediaAuth extracts token from query parameter', async () => {
  const token = await createHmacToken({
    path: TEST_PATH,
    secret: TEST_SECRET,
    ttlSeconds: 600,
    uid: 'alice',
  });
  const url = new URL(`https://images.getcampusmate.app${TEST_PATH}?token=${token}`);
  const req = new Request(url);
  const result = await verifyMediaAuth(req, url, { MEDIA_SIGNING_KEY: TEST_SECRET });

  assert.ok(result);
  assert.equal(result.type, 'hmac');
  assert.equal(result.uid, 'alice');
});

test('verifyMediaAuth extracts token from Authorization header', async () => {
  const token = await createHmacToken({
    path: TEST_PATH,
    secret: TEST_SECRET,
    ttlSeconds: 600,
    uid: 'bob',
  });
  const url = new URL(`https://images.getcampusmate.app${TEST_PATH}`);
  const req = new Request(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const result = await verifyMediaAuth(req, url, { MEDIA_SIGNING_KEY: TEST_SECRET });

  assert.ok(result);
  assert.equal(result.type, 'hmac');
  assert.equal(result.uid, 'bob');
});

test('verifyMediaAuth returns null when no token is present', async () => {
  const url = new URL(`https://images.getcampusmate.app${TEST_PATH}`);
  const req = new Request(url);
  const result = await verifyMediaAuth(req, url, { MEDIA_SIGNING_KEY: TEST_SECRET });
  assert.equal(result, null);
});
