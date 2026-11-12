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

/**
 * Splits `text` into plain and matched runs for the words in `query`, using
 * the same Thai-aware lower-casing as `filterActivitySpots`. Overlapping or
 * touching matches merge. Joining every `text` gives back the input unchanged.
 */
export function highlightSegments(text, query = '') {
  const source = String(text ?? '');
  const lower = source.toLocaleLowerCase('th');
  const words = String(query).trim().toLocaleLowerCase('th').split(/\s+/).filter(Boolean);
  // Lower-casing Thai and ASCII keeps length; if it ever does not, offsets
  // would drift, so show the text without a highlight instead.
  if (!source || !words.length || lower.length !== source.length) return source ? [{ text: source, match: false }] : [];
  const marks = new Array(source.length).fill(false);
  for (const word of words) {
    for (let at = lower.indexOf(word); at !== -1; at = lower.indexOf(word, at + 1)) {
      for (let i = at; i < at + word.length; i += 1) marks[i] = true;
    }
  }
  const segments = [];
  for (let i = 0; i < source.length; i += 1) {
    const last = segments[segments.length - 1];
    if (last && last.match === marks[i]) last.text += source[i];
    else segments.push({ text: source[i], match: marks[i] });
  }
  return segments;
}
