/**
 * Single source of truth for CampusMate plans and what each plan unlocks.
 *
 * The matrix mirrors the user-facing CampusMate Plus comparison (MembershipScreen)
 * and the server copy in functions/plusEntitlements.js (PLAN_FEATURES). Keep the
 * two in sync; functions/planFeatures.test.js fails if they drift.
 *
 * Pure module (no React Native imports) so it can be unit-tested with node.
 */

export const PLAN_FREE = 'free';
export const PLAN_PLUS = 'plus';
export const PLUS_ENTITLEMENT_ID = 'campusmate_plus';

export const FEATURE_NO_ADS = 'noAds';
export const FEATURE_ADVANCED_FILTERS = 'advancedFilters';
export const FEATURE_INCOMING_LIKE_PROFILES = 'incomingLikeProfiles';
export const FEATURE_UNLIMITED_REWIND = 'unlimitedRewind';
export const FEATURE_INCOGNITO = 'incognito';
export const FEATURE_CAMPUS_PASSPORT = 'campusPassport';
export const FEATURE_PROFILE_BOOST = 'profileBoost';
export const FEATURE_SUPER_LIKE = 'superLike';
export const FEATURE_PARTY_VIP = 'partyVip';
export const FEATURE_READ_RECEIPTS = 'readReceipts';
export const FEATURE_VIP_BADGE = 'vipBadge';

export const PLAN_FEATURES = Object.freeze({
  [PLAN_FREE]: Object.freeze({
    [FEATURE_NO_ADS]: false,
    [FEATURE_ADVANCED_FILTERS]: false,
    [FEATURE_INCOMING_LIKE_PROFILES]: false,
    [FEATURE_UNLIMITED_REWIND]: false,
    [FEATURE_INCOGNITO]: false,
    [FEATURE_CAMPUS_PASSPORT]: false,
    [FEATURE_PROFILE_BOOST]: false,
    [FEATURE_SUPER_LIKE]: false,
    [FEATURE_PARTY_VIP]: false,
    [FEATURE_READ_RECEIPTS]: false,
    [FEATURE_VIP_BADGE]: false,
  }),
  [PLAN_PLUS]: Object.freeze({
    [FEATURE_NO_ADS]: true,
    [FEATURE_ADVANCED_FILTERS]: true,
    [FEATURE_INCOMING_LIKE_PROFILES]: true,
    [FEATURE_UNLIMITED_REWIND]: true,
    [FEATURE_INCOGNITO]: true,
    [FEATURE_CAMPUS_PASSPORT]: true,
    [FEATURE_PROFILE_BOOST]: true,
    [FEATURE_SUPER_LIKE]: true,
    [FEATURE_PARTY_VIP]: true,
    [FEATURE_READ_RECEIPTS]: true,
    [FEATURE_VIP_BADGE]: true,
  }),
});

/** Paywall copy, one row per Plus feature (shown on the CampusMate Plus screen). */
export const PLUS_BENEFITS = Object.freeze([
  { feature: 'noAds', icon: 'sparkles', label: 'ใช้งานโดยไม่มีโฆษณา' },
  { feature: 'advancedFilters', icon: 'slider.horizontal.3', label: 'ตัวกรองคณะ ชั้นปี เวลาและจังหวะกิจกรรม' },
  { feature: 'incomingLikeProfiles', icon: 'heart.fill', label: 'ดูว่าใครกดถูกใจคุณ' },
  { feature: 'unlimitedRewind', icon: 'arrow.uturn.backward', label: 'ย้อนกลับคนที่กดไม่เลือกได้ไม่จำกัด' },
  { feature: 'incognito', icon: 'eye.slash.fill', label: 'ให้เฉพาะคนที่คุณถูกใจและคนที่จับคู่แล้วเห็นโปรไฟล์' },
  { feature: 'campusPassport', icon: 'globe.asia.australia.fill', label: 'Campus Passport: ค้นหาเพื่อนข้ามสถาบันทั่วประเทศแบบไร้ขีดจำกัด' },
  { feature: 'profileBoost', icon: 'bolt.fill', label: 'Weekly Boost: ดันโปรไฟล์ขึ้นอันดับแรกในฟีดสัปดาห์ละ 1 ครั้ง' },
  { feature: 'superLike', icon: 'star.fill', label: 'Super Like: ส่งความรู้สึกพิเศษพร้อมข้อความทักทายแรก' },
  { feature: 'partyVip', icon: 'flame.fill', label: 'Meetup VIP: สิทธิ์ปักหมุดกิจกรรมด้านบนสุด พร้อมเครื่องหมาย VIP' },
  { feature: 'readReceipts', icon: 'checkmark.bubble.fill', label: 'Chat Read Receipts: เช็คสถานะข้อความว่าเพื่อนเปิดอ่านหรือยังแบบ Real-time' },
  { feature: 'vipBadge', icon: 'crown.fill', label: 'Exclusive Plus Badge: เข็มกลัดและกรอบโปรไฟล์ Liquid Glass สีทอง' },
]);

const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

/** Unknown plans, unknown features and the loading state (plan == null) never unlock anything. */
export function hasFeature(plan, feature) {
  if (typeof plan !== 'string' || !own(PLAN_FEATURES, plan)) return false;
  const features = PLAN_FEATURES[plan];
  return typeof feature === 'string' && own(features, feature) && features[feature] === true;
}

export function featuresForPlan(plan) {
  const base = PLAN_FEATURES[PLAN_FREE];
  return Object.fromEntries(Object.keys(base).map((feature) => [feature, hasFeature(plan, feature)]));
}

/** Applies admin-configured Plus feature flags onto a base plan or server feature snapshot. */
export function resolveFeatures(plan, serverFeatures, plusConfig, isAdmin = false) {
  const base = featuresForPlan(isAdmin ? PLAN_PLUS : plan);
  const out = {};
  for (const key of Object.keys(base)) {
    const adminAllowed = plusConfig && typeof plusConfig === 'object' && own(plusConfig, key)
      ? plusConfig[key] !== false
      : true;
    const enabledForUser = isAdmin
      ? true
      : serverFeatures && typeof serverFeatures === 'object' && own(serverFeatures, key)
        ? serverFeatures[key] === true
        : base[key];
    out[key] = adminAllowed && enabledForUser;
  }
  return out;
}

/** Client mirror of the server's isPlusActive(): server-verified RevenueCat entitlement that has not expired. */
export function isPlusRecord(record, now = Date.now()) {
  return Boolean(record)
    && (record.source === 'revenuecat' || record.source === 'admin_grant' || record.source === 'promo_grant')
    && record.entitlementId === PLUS_ENTITLEMENT_ID
    && Number.isSafeInteger(record.activeUntil) && record.activeUntil > now
    && Number.isSafeInteger(record.verifiedAt) && record.verifiedAt > 0;
}

export function planForRecord(record, now = Date.now()) {
  return isPlusRecord(record, now) ? PLAN_PLUS : PLAN_FREE;
}

// Matching preferences that only CampusMate Plus may use
// ("ตัวกรองคณะ ชั้นปี เวลาและจังหวะกิจกรรม").
export const FREE_MATCHING_DEFAULTS = Object.freeze({
  university: 'own',
  faculty: 'all',
  sameFacultyOnly: false,
  years: [],
  paces: [],
  availabilityPeriods: [],
  weekdays: [],
  requireAvailability: false,
});
export const ADVANCED_MATCHING_KEYS = Object.freeze(Object.keys(FREE_MATCHING_DEFAULTS));

/** Preferences that may be applied right now (paid keys reset to free defaults when not allowed). */
export function stripPaidMatchingPreferences(preferences, allowAdvanced) {
  const source = preferences && typeof preferences === 'object' ? preferences : {};
  if (allowAdvanced === true) return source;
  return { ...source, ...FREE_MATCHING_DEFAULTS };
}

/**
 * Preferences to persist. Without the advanced-filters entitlement, paid keys keep
 * their previously stored values (so an expired or still-loading subscriber does
 * not lose them) and cannot be changed.
 */
export function keepPaidMatchingPreferences(next, previous, allowAdvanced) {
  const result = { ...(next && typeof next === 'object' ? next : {}) };
  if (allowAdvanced === true) return result;
  const stored = previous && typeof previous === 'object' ? previous : {};
  for (const key of ADVANCED_MATCHING_KEYS) {
    if (own(stored, key)) result[key] = stored[key];
    else result[key] = FREE_MATCHING_DEFAULTS[key];
  }
  return result;
}
