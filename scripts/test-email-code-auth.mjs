// In-app email verification on the native client: signing in reports a
// reused email, the six-digit code confirms the pending session, and a link
// opened elsewhere is noticed without signing in again.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const presetRequire = createRequire(require.resolve('babel-preset-expo'));
const code = babel.transformFileSync('src/services/rust/auth.js', {
  babelrc: false,
  configFile: false,
  plugins: [presetRequire.resolve('@babel/plugin-transform-modules-commonjs')],
}).code;

function load({ rpcResult = {}, verifiedAfterCode = true } = {}) {
  const calls = [];
  const client = {
    user: null,
    async signIn(email) {
      calls.push(['signin', email]);
      this.user = { uid: 'u1', email, emailVerified: false };
      return this.user;
    },
    async refreshUser() {
      calls.push(['me']);
      return this.user;
    },
  };
  const rpc = async (name, data) => {
    calls.push([name, data]);
    if (name === 'verifyEmailCode' && verifiedAfterCode) client.user = { ...client.user, emailVerified: true };
    return typeof rpcResult === 'function' ? rpcResult(name, data) : rpcResult;
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)((name) => {
    if (name === './backend') return { rustClient: () => client, rpc, publicRpc: rpc };
    if (name === '../dbService') return { firebaseApp: null };
    if (name === './events') return { resetBackendEvents() {} };
    if (name === 'firebase/auth') return {};
    throw Error(name);
  }, module, module.exports);
  return { auth: module.exports, calls, client };
}

test('signing in again reports the email that is still valid instead of a new one', async () => {
  const { auth, calls } = load({ rpcResult: { sent: false, sentAt: 1700000000000 } });
  const result = await auth.signInWithEmail('student@psu.ac.th', 'pw');
  assert.equal(result.verificationSent, 'reused');
  assert.equal(result.verificationSentAt, 1700000000000);
  assert.deepEqual(calls[1], ['sendBrandedEmailVerification', undefined]);
});

test('the code confirms the pending session and returns the verified user', async () => {
  const { auth, calls, client } = load();
  await auth.signInWithEmail('student@psu.ac.th', 'pw');
  calls.length = 0;
  const result = await auth.verifyEmailCode('student@psu.ac.th', 'pw', '123456');
  assert.equal(result.user.emailVerified, true);
  assert.deepEqual(calls, [['verifyEmailCode', { code: '123456' }], ['me']]);
  assert.equal(client.user.email, 'student@psu.ac.th');
});

test('a code for another address signs that account in first', async () => {
  const { auth, calls } = load();
  await auth.signInWithEmail('old@psu.ac.th', 'pw');
  calls.length = 0;
  await auth.verifyEmailCode('new@psu.ac.th', 'pw', '654321');
  assert.deepEqual(calls[0], ['signin', 'new@psu.ac.th']);
  assert.deepEqual(calls[1], ['verifyEmailCode', { code: '654321' }]);
});

test('the automatic check only reads the pending account and never signs in', async () => {
  const { auth, calls, client } = load();
  assert.equal(await auth.refreshPendingVerification('student@psu.ac.th'), null);
  await auth.signInWithEmail('student@psu.ac.th', 'pw');
  calls.length = 0;
  assert.equal(await auth.refreshPendingVerification('other@psu.ac.th'), null);
  assert.equal(await auth.refreshPendingVerification('student@psu.ac.th'), null);
  client.user = { ...client.user, emailVerified: true };
  const user = await auth.refreshPendingVerification('Student@psu.ac.th ');
  assert.equal(user.emailVerified, true);
  assert.ok(!calls.some(([name]) => name === 'signin'));
});

test('"ส่งอีกครั้ง" asks the server to replace the email when allowed', async () => {
  const { auth, calls } = load({ rpcResult: (name) => (name === 'sendBrandedEmailVerification' ? { sent: false, sentAt: 5 } : {}) });
  await auth.signInWithEmail('student@psu.ac.th', 'pw');
  calls.length = 0;
  const result = await auth.resendEmailVerification('student@psu.ac.th', 'pw');
  assert.deepEqual(calls, [['sendBrandedEmailVerification', { force: true }]]);
  assert.deepEqual(result, { success: true, sent: false, sentAt: 5 });
});
