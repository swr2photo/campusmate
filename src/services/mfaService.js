import { getRustBackendClient } from './rustBackendClient';
import { performPasskeyMfa } from './passkeyMfa';
import { RUST_BACKEND } from './rust/backend';

async function scopedClient() {
  if (!RUST_BACKEND) throw Error('การยืนยันสองชั้นยังไม่พร้อมสำหรับระบบบัญชีรุ่นนี้');
  const client = getRustBackendClient(), version = client.sessionVersion;
  await client.ready();
  if (client.sessionVersion !== version) throw Object.assign(Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่'), { code: 'account-changed' });
  const owner = client.user?.uid;
  if (!owner) throw Error('กรุณาเข้าสู่ระบบก่อนตั้งค่าการยืนยันสองชั้น');
  const isCurrent = () => client.user?.uid === owner && client.sessionVersion === version;
  const request = (path, options) => {
    if (!isCurrent()) throw Object.assign(Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่'), { code: 'account-changed' });
    return client.request(path, options);
  };
  return { client, request, isCurrent };
}

export async function getMfaStatus() {
  const { request, isCurrent } = await scopedClient();
  const status = await request('/v1/mfa/status', { method: 'GET' });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  if (typeof status?.enabled !== 'boolean' || typeof status?.available !== 'boolean') throw Error('ตรวจสอบสถานะการยืนยันสองชั้นไม่ได้');
  return status;
}

export async function enrollMfa({ password = '', label = '', mode } = {}) {
  const { client, request, isCurrent } = await scopedClient();
  const body = { password };
  if (label && String(label).trim()) body.label = String(label).trim();
  const challenge = await request('/v1/mfa/enroll', {
    method: 'POST',
    body,
  });

  const exchangeResult = await performPasskeyMfa(challenge, request, {
    origin: client.origin, mode, isCurrent,
  });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  if (exchangeResult?.enabled !== true || !Array.isArray(exchangeResult.recoveryCodes) || exchangeResult.recoveryCodes.length !== 10) throw Error('ยังยืนยันการเปิดใช้งานไม่ได้ กรุณาตรวจสอบสถานะอีกครั้ง');
  return {
    enabled: true,
    recoveryCodes: Array.isArray(exchangeResult?.recoveryCodes) ? exchangeResult.recoveryCodes : [],
  };
}

export async function addPasskey({ password = '', label = '', mode } = {}) {
  const { client, request, isCurrent } = await scopedClient();
  const body = { password };
  if (label && String(label).trim()) body.label = String(label).trim();
  const challenge = await request('/v1/mfa/passkeys/add', {
    method: 'POST',
    body,
  });

  const exchangeResult = await performPasskeyMfa(challenge, request, {
    origin: client.origin, mode, isCurrent,
  });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  if (exchangeResult?.added !== true) throw Error('ยังยืนยันการเพิ่ม passkey ไม่ได้ กรุณาตรวจสอบสถานะอีกครั้ง');
  return exchangeResult;
}

export async function removePasskey(credentialId, { password = '' } = {}) {
  const { request, isCurrent } = await scopedClient();
  const res = await request('/v1/mfa/passkeys/remove', {
    method: 'POST',
    body: { credentialId, password },
  });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  return res;
}

export async function renamePasskey(credentialId, label) {
  const { request, isCurrent } = await scopedClient();
  const res = await request('/v1/mfa/passkeys/rename', {
    method: 'POST',
    body: { credentialId, label },
  });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  return res;
}

export async function setupTotp({ password = '' } = {}) {
  const { request, isCurrent } = await scopedClient();
  const res = await request('/v1/mfa/totp/setup', {
    method: 'POST',
    body: { password },
  });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  if (typeof res?.otpauthUrl !== 'string' || typeof res?.secretBase32 !== 'string') {
    throw Error('สร้างรหัสตั้งค่า Authenticator ไม่สำเร็จ กรุณาลองใหม่');
  }
  return res;
}

export async function confirmTotp(code) {
  const { request, isCurrent } = await scopedClient();
  const res = await request('/v1/mfa/totp/confirm', {
    method: 'POST',
    body: { code },
  });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  if (res?.totpEnabled !== true) throw Error('เปิดใช้แอป Authenticator ไม่สำเร็จ');
  return res;
}

export async function disableTotp({ password = '' } = {}) {
  const { request, isCurrent } = await scopedClient();
  const res = await request('/v1/mfa/totp/disable', {
    method: 'POST',
    body: { password },
  });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  return res;
}

// The old codes stop working at once; the new ten are shown only now.
export async function regenerateRecoveryCodes({ password = '' } = {}) {
  const { request, isCurrent } = await scopedClient();
  const result = await request('/v1/mfa/recovery-codes', {
    method: 'POST',
    body: { password },
  });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  if (!Array.isArray(result?.recoveryCodes) || result.recoveryCodes.length !== 10) throw Error('สร้างรหัสสำรองชุดใหม่ไม่สำเร็จ กรุณาลองใหม่');
  return result.recoveryCodes;
}

export async function disableMfa() {
  const { client, request, isCurrent } = await scopedClient();
  const challenge = await request('/v1/mfa/disable', {
    method: 'POST',
  });

  const exchangeResult = await performPasskeyMfa(challenge, request, {
    origin: client.origin, isCurrent,
  });

  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  if (exchangeResult?.enabled !== false) throw Error('ยังยืนยันการปิดใช้งานไม่ได้ กรุณาตรวจสอบสถานะอีกครั้ง');
  return { enabled: false, result: exchangeResult };
}

export async function getPendingApprovals() {
  const { request, isCurrent } = await scopedClient();
  const res = await request('/v1/mfa/approvals/pending', { method: 'GET' });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  return Array.isArray(res?.approvals) ? res.approvals : [];
}

export async function respondToApproval(approvalId, decision) {
  if (!/^[0-9a-f-]{36}$/i.test(String(approvalId || ''))) {
    throw Error('รหัสคำขอยืนยันไม่ถูกต้อง');
  }
  const { request, isCurrent } = await scopedClient();
  const res = await request(`/v1/mfa/approvals/${approvalId}/respond`, {
    method: 'POST',
    body: { decision },
  });
  if (!isCurrent()) throw Error('บัญชีเปลี่ยนแล้ว กรุณาเริ่มใหม่');
  return res;
}
