const assert = require('node:assert/strict'), babel = require('@babel/core');
const br = require('node:module').createRequire(require.resolve('babel-preset-expo'));
const code = babel.transformFileSync('src/services/rust/auth.js', { babelrc: false, configFile: false, plugins: [br.resolve('@babel/plugin-transform-modules-commonjs')] }).code;
const calls = [];
const client = { user: { uid: 'old', email: 'old@psu.ac.th', emailVerified: false }, async signIn(email) { calls.push(['signin', email]); this.user = { uid: 'new', email, emailVerified: false }; return this.user; } };
const moduleValue = { exports: {} };
new Function('require', 'module', 'exports', code)(name => {
  if (name === './backend') return { rustClient: () => client, rpc: async name => { calls.push([name, client.user.email]); return {}; } };
  if (name === '../dbService') return { firebaseApp: null };
  if (name === './events') return { resetBackendEvents() {} };
  if (name === 'firebase/auth') return {};
  throw Error(name);
}, moduleValue, moduleValue.exports);
(async () => {
  await moduleValue.exports.resendEmailVerification('student@cmu.ac.th', 'test-password-only');
  assert.deepEqual(calls, [['signin', 'student@cmu.ac.th'], ['sendBrandedEmailVerification', 'student@cmu.ac.th']]);
  calls.length = 0;
  client.user.emailVerified = true;
  assert.deepEqual(await moduleValue.exports.resendEmailVerification('student@cmu.ac.th', 'test-password-only'), { alreadyVerified: true });
  assert.deepEqual(calls, []);
  console.log('Resend switches the university account before queueing and skips verified accounts: PASS');
})().catch(error => { console.error(error); process.exitCode = 1; });
