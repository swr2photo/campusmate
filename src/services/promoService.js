import { Platform } from 'react-native';
import { rpc } from './rust/backend';

const PLATFORM_NAME = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';

export async function getPromotionHub() {
  return rpc('getPromotionHub', {});
}

export async function searchReferrers(query, limit = 8) {
  const res = await rpc('searchReferrers', { query, limit });
  return Array.isArray(res?.items) ? res.items : [];
}

export async function previewCampusQr(qrData) {
  return rpc('previewCampusQr', { qrData, platform: PLATFORM_NAME });
}

export async function redeemCampusQr(qrData) {
  return rpc('redeemCampusQr', { qrData, platform: PLATFORM_NAME });
}

export async function claimReferrer({ referrerUid, qrData, code }) {
  return rpc('claimReferrer', { referrerUid, qrData, code, platform: PLATFORM_NAME });
}
