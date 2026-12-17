import AsyncStorage from '@react-native-async-storage/async-storage';
import { extractCampusQrCandidate } from './qrCode';

const PENDING_PROMO_STORAGE_KEY = '@campusmate:pending_promo_v1';
const PENDING_PROMO_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Extracts a validated CampusMate QR token or manual promo/referral code from
 * an incoming deep-link URL or raw token string. Returns null for unrelated URLs.
 */
export function extractPromoTokenFromUrl(rawUrl) {
  const checked = extractCampusQrCandidate(rawUrl);
  return checked.valid && checked.value ? checked.value : null;
}

/**
 * Extracts a validated promo/referral token from Expo Router search params.
 */
export function extractPromoTokenFromParams(params) {
  if (!params || typeof params !== 'object') return null;
  for (const key of ['promo', 'qr', 'token', 'cmqr', 'ref', 'd']) {
    const raw = Array.isArray(params[key]) ? params[key][0] : params[key];
    const token = extractPromoTokenFromUrl(raw);
    if (token) return token;
  }
  return null;
}

/**
 * Stores a pending promo/referral token across login, campus-email verification,
 * and first-time profile setup so Smart Handoff links don't lose their payload.
 */
export async function savePendingPromo(rawTokenOrUrl) {
  const token = extractPromoTokenFromUrl(rawTokenOrUrl);
  if (!token) return null;
  try {
    await AsyncStorage.setItem(
      PENDING_PROMO_STORAGE_KEY,
      JSON.stringify({ token, savedAt: Date.now() }),
    );
    return token;
  } catch {
    return null;
  }
}

/**
 * Reads the persisted pending promo/referral token if still within its 24h TTL.
 */
export async function readPendingPromo() {
  try {
    const raw = await AsyncStorage.getItem(PENDING_PROMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const token = extractPromoTokenFromUrl(parsed?.token);
    const savedAt = Number(parsed?.savedAt || 0);
    if (!token || !Number.isFinite(savedAt) || Date.now() - savedAt > PENDING_PROMO_TTL_MS) {
      await AsyncStorage.removeItem(PENDING_PROMO_STORAGE_KEY).catch(() => {});
      return null;
    }
    return token;
  } catch {
    return null;
  }
}

/**
 * Clears any stored pending promo/referral token once consumed or finished.
 */
export async function clearPendingPromo() {
  try {
    await AsyncStorage.removeItem(PENDING_PROMO_STORAGE_KEY);
  } catch {}
}
