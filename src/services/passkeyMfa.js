import * as WebBrowser from 'expo-web-browser';
import * as Crypto from 'expo-crypto';

const HEX = /^[0-9a-f]{64}$/;
const random = () => Array.from(Crypto.getRandomBytes(32), byte => byte.toString(16).padStart(2, '0')).join('');

// The browser receives a limited ceremony ticket. Session/refresh credentials
// are returned only by exchange to the initiating app, after PKCE verification.
export async function performPasskeyMfa(challenge, request, { origin, mode, isCurrent = () => true } = {}) {
  const url = new URL(challenge?.url);
  if (!origin || url.protocol !== 'https:' || url.origin !== origin || url.pathname !== '/v1/mfa/page' || url.search || url.hash || url.username || url.password
    || !HEX.test(challenge?.ticket || '') || !['login', 'enroll', 'add_passkey', 'disable'].includes(challenge.kind)) throw new Error('คำขอยืนยันสองชั้นไม่ถูกต้อง');
  const verifier = random(), state = random();
  const proof = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier);
  if (!isCurrent()) throw Object.assign(new Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่'), { code: 'account-changed' });
  const hashParams = { ticket: challenge.ticket, proof, state, kind: challenge.kind };
  if (mode === 'hybrid') hashParams.mode = 'hybrid';
  if (challenge?.methods && typeof challenge.methods === 'object') {
    const flags = [];
    if (challenge.methods.passkey) flags.push('p');
    if (challenge.methods.totp) flags.push('t');
    if (challenge.methods.appApproval) flags.push('a');
    if (challenge.methods.emailRecovery) flags.push('e');
    hashParams.m = flags.join(',');
  }
  if (Number.isFinite(challenge?.expiresIn) && challenge.expiresIn > 0) {
    hashParams.exp = String(Date.now() + Math.min(challenge.expiresIn, 300) * 1000);
  }
  url.hash = new URLSearchParams(hashParams).toString();
  const result = await WebBrowser.openAuthSessionAsync(url.toString(), 'campusmate://mfa-callback');
  if (!isCurrent()) throw Object.assign(new Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่'), { code: 'account-changed' });
  if (result.type !== 'success') throw Object.assign(new Error('ยกเลิกการยืนยันสองชั้นแล้ว'), { code: 'auth/cancelled' });
  const callback = new URL(result.url);
  if (callback.protocol !== 'campusmate:' || callback.hostname !== 'mfa-callback' || callback.username || callback.password || callback.port || callback.hash || !['', '/'].includes(callback.pathname)
    || callback.searchParams.getAll('state').length !== 1 || callback.searchParams.getAll('code').length !== 1
    || callback.searchParams.get('state') !== state || !HEX.test(callback.searchParams.get('code') || '')) throw new Error('ผลยืนยันสองชั้นไม่ตรงกับคำขอนี้ กรุณาเริ่มใหม่');
  return request('/v1/mfa/exchange', { method: 'POST', body: { code: callback.searchParams.get('code'), verifier } });
}
