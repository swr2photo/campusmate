export const MIN_VISIBLE_DISTANCE_KM = 0.7;

export function applyDistancePrivacyFloor(distanceKm) {
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm < 0) return null;
  return Math.max(distanceKm, MIN_VISIBLE_DISTANCE_KM);
}

/**
 * Formats distance between students naturally for campus cards and profiles.
 * - Under or equal to 1 km (or privacy-floored): "< 1 กม." (or "อยู่ในบริเวณวิทยาเขตเดียวกัน (< 1 กม.)" in detailed mode)
 * - Out of range / emulator mock / > 100 km: "ในวิทยาเขตเดียวกัน"
 * - Real distance 1 - 100 km: "X.X กม."
 */
export function formatPersonDistance(distanceKm, options = {}) {
  const { detailed = false, fallback = '' } = options;

  if (distanceKm == null || typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return fallback;
  }

  // Handle anomalous distances (e.g. Android Emulator in US / mock coordinates > 100km)
  if (distanceKm > 100) {
    return detailed ? 'อยู่ในบริเวณวิทยาเขตเดียวกัน' : 'ในวิทยาเขตเดียวกัน';
  }

  const km = applyDistancePrivacyFloor(distanceKm);
  if (km == null) return fallback;

  if (km <= 1.0) {
    return detailed ? 'อยู่ในบริเวณวิทยาเขตเดียวกัน (< 1 กม.)' : '< 1 กม.';
  }

  if (km < 10) {
    return `${km.toFixed(1)} กม.`;
  }
  return `${Math.round(km)} กม.`;
}
