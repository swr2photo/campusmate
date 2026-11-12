// These pure checks run before importing/initializing the native Ads SDK.
export function mayRequestNativeAd({ enabled, platformConfigured, membershipReady, serverConfirmed, plus }) {
  return enabled === true && platformConfigured === true && membershipReady === true && serverConfirmed === true && plus === false;
}
export function isDiscoveryAdDue(actionCount) {
  return Number.isSafeInteger(actionCount) && actionCount > 0 && actionCount % 10 === 0;
}

// Discovery deck: an ad takes one card's place, never sooner than the 12th
// pass/like of a session, then at least 15 more and 4 minutes apart.
export const DISCOVERY_AD_FIRST = 12;
export const DISCOVERY_AD_EVERY = 15;
export const DISCOVERY_AD_MIN_GAP_MS = 4 * 60 * 1000;
export function discoveryAdDue({ swipes, lastAdSwipe = 0, lastAdAt = 0, now }) {
  if (!Number.isSafeInteger(swipes) || swipes < DISCOVERY_AD_FIRST) return false;
  if (lastAdSwipe > 0 && swipes - lastAdSwipe < DISCOVERY_AD_EVERY) return false;
  if (lastAdAt > 0 && !(now - lastAdAt >= DISCOVERY_AD_MIN_GAP_MS)) return false;
  return true;
}
export function insertActivityAdSlots(items) {
  const result = [];
  items.forEach((item, index) => {
    result.push(item);
    if ((index + 1) % 6 === 0) result.push({ kind: 'native-ad', id: `activity-ad-after-${item.id || index}` });
  });
  return result;
}
