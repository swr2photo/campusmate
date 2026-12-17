export const DEFAULT_GA4_MEASUREMENT_ID = 'G-L9V90P7FW1';
export const GA4_CONSENT_STORAGE_KEY = 'campusmate_pdpa_analytics_consent_v1';

const PLACEHOLDER_IDS = new Set(['G-CAMPUSMATE01', 'G-XXXXXXXXXX']);
const MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{6,20}$/i;
const SENSITIVE_KEY_PATTERN = /password|token|secret|otp|email|phone|credit|card|ciphertext|recipient|student_?id/i;
const EMAIL_VALUE_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Resolves a valid GA4 measurement ID, rejecting placeholder defaults so
 * remote config stubs never override the real Firebase property.
 */
export function resolveGa4MeasurementId(candidate) {
  const cleaned = String(candidate || '').trim().toUpperCase();
  if (cleaned && !PLACEHOLDER_IDS.has(cleaned) && MEASUREMENT_ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return DEFAULT_GA4_MEASUREMENT_ID;
}

/**
 * Strict PDPA opt-in policy for GA4:
 * - Explicit 'denied' always blocks GA4 (right to withdraw consent).
 * - Explicit 'granted' enables GA4.
 * - On /app, an existing profile PDPA acceptance enables GA4 unless opted out.
 * - Unauthenticated landing visitors without consent never load GA4.
 */
export function shouldEnableGa4ForProfile({ storedConsent, hasProfilePdpaConsent }) {
  if (storedConsent === 'denied') return false;
  if (storedConsent === 'granted') return true;
  return Boolean(hasProfilePdpaConsent);
}

/**
 * Strips PII and enforces GA4-safe primitive parameter values.
 */
export function sanitizeGa4Params(params = {}) {
  if (!params || typeof params !== 'object') return {};
  const clean = {};
  for (const [key, value] of Object.entries(params)) {
    if (!key || SENSITIVE_KEY_PATTERN.test(key)) continue;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed || EMAIL_VALUE_PATTERN.test(trimmed)) continue;
      clean[key] = trimmed.slice(0, 100);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value;
    } else if (typeof value === 'boolean') {
      clean[key] = value;
    }
  }
  return clean;
}
