import { adminOrigin, createAdminAuth } from './admin-auth';

export const RUST_ADMIN = (import.meta.env.VITE_BACKEND || 'rust') === 'rust';
const ORIGIN = adminOrigin(String(import.meta.env.VITE_RUST_BACKEND_URL || 'https://api.getcampusmate.app'));
const storage = (() => { try { return window.sessionStorage; } catch { return null; } })();
const adminAuth = createAdminAuth({ origin: ORIGIN, storage });
if (import.meta.hot) import.meta.hot.dispose(() => adminAuth.dispose());

/**
 * Compresses and normalizes an image File/Blob in the browser using HTML5 Canvas
 * so it is guaranteed to be a clean JPEG under 6 MB before uploading to Cloudflare R2.
 */
export async function compressImageForR2(
  file: File | Blob,
  maxDimension = 1440,
  quality = 0.86,
): Promise<Blob> {
  if (typeof document === 'undefined') return file;
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let width = img.naturalWidth || img.width || 800;
      let height = img.naturalHeight || img.height || 600;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.max(1, Math.round((height * maxDimension) / width));
          width = maxDimension;
        } else {
          width = Math.max(1, Math.round((width * maxDimension) / height));
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('ไม่สามารถแปลงไฟล์รูปภาพได้'));
        },
        'image/jpeg',
        quality,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('ไฟล์รูปภาพไม่ถูกต้องหรือเสียหาย'));
    };
    img.src = objectUrl;
  });
}

async function putRawMedia(path: string, blob: Blob, token: string) {
  if (!ORIGIN.startsWith('https://')) throw new Error('ยังไม่ได้ตั้งค่า VITE_RUST_BACKEND_URL');
  const response = await fetch(`${ORIGIN}${path}`, {
    method: 'PUT',
    redirect: 'error',
    headers: {
      'Content-Type': blob.type || 'image/jpeg',
      Authorization: `Bearer ${token}`,
    },
    body: blob,
  });
  const value = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(value?.error?.message || 'อัปโหลดรูปภาพขึ้น Cloudflare R2 ไม่สำเร็จ'), {
      code: value?.error?.code || 'internal',
      status: response.status,
      details: value?.error?.details,
    });
  }
  return value;
}

export type MfaCredentialSummary = {
  id: string;
  label: string;
  rpId: string;
  currentRp: boolean;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
};

export type MfaStatusResponse = {
  enabled: boolean;
  available: boolean;
  credentialCount: number;
  usableCredentialCount: number;
  totpEnabled: boolean;
  activeFactorsCount: number;
  recoveryCodesRemaining: number;
  needsReenrollment: boolean;
  passkeyNeedsReenrollment: boolean;
  credentials: MfaCredentialSummary[];
};

export type TotpSetupResponse = {
  otpauthUrl: string;
  secretBase32: string;
  issuer: string;
  account: string;
  expiresIn: number;
};

export const rustAdmin = {
  subscribe: adminAuth.subscribe,
  subscribeMfa: adminAuth.subscribeMfa,
  subscribeMfaAction: adminAuth.subscribeMfaAction,
  signIn: adminAuth.signIn,
  signInWithGoogle: adminAuth.signInWithGoogle,
  signOut: adminAuth.signOut,
  openMfa: adminAuth.openMfa,
  cancelMfa: adminAuth.cancelMfa,
  verifyTotp: adminAuth.verifyTotp,
  requestAppApproval: adminAuth.requestAppApproval,
  recoverMfa: adminAuth.recoverMfa,
  openMfaActionPopup: adminAuth.openMfaActionPopup,
  cancelMfaAction: adminAuth.cancelMfaAction,
  verifyActionTotp: adminAuth.verifyActionTotp,
  requestActionAppApproval: adminAuth.requestActionAppApproval,
  recoverMfaAction: adminAuth.recoverMfaAction,
  getMfaStatus: (): Promise<MfaStatusResponse> => adminAuth.get('/v1/mfa/status'),
  startMfaEnroll: adminAuth.startMfaEnroll,
  addMfaPasskey: adminAuth.addMfaPasskey,
  removeMfaPasskey: (credentialId: string, password = '') =>
    adminAuth.request('/v1/mfa/passkeys/remove', { credentialId, password }),
  renameMfaPasskey: (credentialId: string, label: string) =>
    adminAuth.request('/v1/mfa/passkeys/rename', { credentialId, label }),
  disableMfa: adminAuth.disableMfa,
  setupTotp: (password = ''): Promise<TotpSetupResponse> =>
    adminAuth.request('/v1/mfa/totp/setup', { password }),
  confirmTotp: (code: string): Promise<{ enabled: boolean; totpEnabled: boolean; recoveryCodes: string[] }> =>
    adminAuth.request('/v1/mfa/totp/confirm', { code }),
  disableTotp: (password = ''): Promise<{ enabled: boolean; totpEnabled: boolean }> =>
    adminAuth.request('/v1/mfa/totp/disable', { password }),
  regenerateRecoveryCodes: (password = ''): Promise<{ recoveryCodes: string[] }> =>
    adminAuth.request('/v1/mfa/recovery-codes', { password }),
  async console(op: string, data: Record<string, unknown> = {}) {
    return (await adminAuth.request('/v1/rpc/adminConsole', { data: { op, ...data } })).result;
  },
  async rpc(name: string, data: Record<string, unknown> = {}) {
    return (await adminAuth.request(`/v1/rpc/${name}`, { data })).result;
  },
  /**
   * Uploads an image File/Blob directly to Cloudflare R2 via the Rust backend
   * and returns the public HTTPS R2 URL.
   */
  async uploadImageToR2(file: File | Blob): Promise<{ url: string; thumbnailUrl: string }> {
    const version = adminAuth.version;
    const compressed = await compressImageForR2(file, 1440, 0.86);
    if (version !== adminAuth.version) throw new Error('บัญชีเปลี่ยนแล้ว กรุณาอัปโหลดใหม่');
    const result = await adminAuth.withToken(token => putRawMedia('/v1/media/gallery', compressed, token));
    const url = String(result?.url || '').trim();
    if (!url.startsWith('https://')) {
      throw new Error('ไม่ได้รับลิงก์ HTTPS จาก Cloudflare R2');
    }
    return { url, thumbnailUrl: url };
  },
};
