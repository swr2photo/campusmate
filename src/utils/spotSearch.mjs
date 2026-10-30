/** Global usage comes from confirmed appointments and parties on the server. */
export function spotUsageCount(spot) {
  const count = spot?.usageCount30d;
  return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

const LEGACY_MAP = {
  sports: 'sport',
  gym: 'sport',
  running: 'sport',
  study: 'coworking_and_study',
  chill: 'recreation_and_park',
  cafe: 'canteen_and_market',
};

export function filterActivitySpots(spots, { query = '', category = 'all' } = {}) {
  const words = query.trim().toLocaleLowerCase('th').split(/\s+/).filter(Boolean);
  const targetCanonical = LEGACY_MAP[category] || category;
  const filtered = spots.filter(spot => {
    if (category === 'popular') {
      if (!spotUsageCount(spot)) return false;
    } else if (category !== 'all') {
      const spotCanonical = LEGACY_MAP[spot.category] || spot.category;
      if (spot.category !== category && spotCanonical !== category && spotCanonical !== targetCanonical && spot.category !== targetCanonical) {
        return false;
      }
    }
    const text = [spot.name, spot.description, spot.categoryLabel, spot.group, spot.universityName, spot.campusName]
      .filter(Boolean).join(' ').toLocaleLowerCase('th');
    return words.every(word => text.includes(word));
  });
  if (category === 'popular') filtered.sort((a, b) => spotUsageCount(b) - spotUsageCount(a)
    || (Number.isFinite(a.distanceKm) ? a.distanceKm : Infinity) - (Number.isFinite(b.distanceKm) ? b.distanceKm : Infinity)
    || String(a.name || '').localeCompare(String(b.name || ''), 'th'));
  return filtered;
}
