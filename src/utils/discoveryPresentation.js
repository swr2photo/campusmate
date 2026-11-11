import { sameProfilePhoto } from './profilePhoto.js';
import { getCampusById, findSupportedInstitution, detectUniversityFromEmail } from '../data/thaiUniversities.js';
import { getCampusFromStudentId } from '../data/faculties.js';
import { formatDistance, genderLabel, getActivityLabel } from './formatters.js';
import { filledInterestCards } from '../data/profileInterestCards.js';

export function formatDiscoveryWait(deadline, now = Date.now()) {
  const seconds = Math.max(0, Math.ceil((Number(deadline) - now) / 1000) || 0);
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

export function getDiscoverySummary(candidate) {
  const raw = candidate?.compatibility;
  const score = typeof raw === 'number' || (typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN;
  const reasons = Array.isArray(candidate?.matchReasons)
    ? candidate.matchReasons.filter(reason => typeof reason === 'string' && reason.trim()).map(reason => reason.trim())
    : [];
  return {
    score: Number.isFinite(score) && score >= 0 && score <= 100 ? Math.round(score) : null,
    reason: reasons.slice(0, 2).join(' · ') || 'แตะเพื่อดูโปรไฟล์และสิ่งที่สนใจ',
  };
}

export function getUniqueProfileTracks(tracks) {
  const seen = new Set();
  return (Array.isArray(tracks) ? tracks : []).filter(track => {
    if (!track?.id || !track?.name || seen.has(track.id)) return false;
    seen.add(track.id);
    return true;
  });
}

export function getProfileInterestLabels(candidate) {
  const activityIds = new Set([...(candidate?.activities || []), ...[].concat(candidate?.activity || [])]);
  return Array.from(new Set([...(candidate?.tags || []), ...(candidate?.interests || [])]))
    .filter(tag => typeof tag === 'string' && tag.trim() && !activityIds.has(tag))
    .map(tag => getActivityLabel(tag));
}

// Each slot is one info group shown under the name while a given photo is open.
export function getDiscoveryInfoSlots(candidate, universityLabel = '') {
  const bio = typeof candidate?.bio === 'string' ? candidate.bio.trim() : '';
  const track = getUniqueProfileTracks(candidate?.favoriteTracks)[0] || null;
  const interests = getProfileInterestLabels(candidate).slice(0, 6);
  const interestCards = filledInterestCards(candidate?.interestCards).map(card => {
    const covers = card.entries.filter(entry => typeof entry === 'object' && entry.imageUrl).slice(0, 5)
      .map(entry => ({ id: entry.id, title: entry.title, imageUrl: entry.imageUrl }));
    return {
      key: `interest-card-${card.key}`,
      title: card.title,
      chips: card.items.map(text => ({ tone: 'interest', text })),
      covers,
    };
  });
  const study = [
    candidate?.faculty && { tone: 'faculty', text: 'คณะ' + candidate.faculty.replace(/^คณะ/, '') },
    universityLabel && { tone: 'university', text: universityLabel },
    Number.isFinite(candidate?.distance) && { tone: 'distance', text: formatDistance(candidate.distance) },
    candidate?.year && { tone: 'year', text: candidate.year },
  ].filter(Boolean);
  const activityIds = [candidate?.interests, candidate?.activities].find((value) => Array.isArray(value) && value.length) || [];
  const activityChips = pickStableSubset(activityIds.map(id => ({ tone: 'activity', text: getActivityLabel(id) })).filter(chip => chip.text), candidate?.id, DISCOVERY_ACTIVITY_CHIP_LIMIT);
  const chipSlides = (key, chips) => chunkChips(chips).map((part, index) => ({ key: index === 0 ? key : key + '-' + index, chips: part }));
  return [
    bio && { key: 'about', text: bio },
    ...chipSlides('study', study),
    ...interestCards,
    ...chipSlides('activities', activityChips),
    ...chipSlides('interests', interests.map(text => ({ tone: 'interest', text }))),
    track && { key: 'music', track },
  ].filter(Boolean);
}

const DISCOVERY_ACTIVITY_CHIP_LIMIT = 3;
function hashText(text) {
  let hash = 2166136261;
  for (const char of text) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
// Picks a random-looking but stable subset per candidate, so cards don't reshuffle on every render.
function pickStableSubset(items, seed, limit) {
  return items
    .map(item => ({ item, rank: hashText((seed || "") + "|" + item.text) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map(entry => entry.item);
}

const DISCOVERY_CHIPS_PER_SLIDE = 3;
function chunkChips(chips) {
  const parts = [];
  for (let index = 0; index < chips.length; index += DISCOVERY_CHIPS_PER_SLIDE) {
    parts.push(chips.slice(index, index + DISCOVERY_CHIPS_PER_SLIDE));
  }
  return parts;
}

// Photos page through the slots; with fewer photos than slots, slots are grouped together.
export function getDiscoveryInfoForPhoto(slots, photoIndex, photoCount) {
  const groupCount = Math.max(1, Math.min(photoCount, slots.length));
  const group = Math.max(0, photoIndex) % groupCount;
  return { group, slots: slots.filter((_, slotIndex) => slotIndex % groupCount === group) };
}

export function getDiscoveryInfoSections(candidate) {
  const bio = typeof candidate?.bio === 'string' ? candidate.bio.trim() : '';
  const reasons = (Array.isArray(candidate?.matchReasons) ? candidate.matchReasons : [])
    .filter(reason => typeof reason === 'string' && reason.trim())
    .map(reason => reason.trim())
    .slice(0, 3);
  const topArtists = (Array.isArray(candidate?.spotifyTopArtists) ? candidate.spotifyTopArtists : [])
    .map(artist => (typeof artist === 'string' ? artist : artist?.name))
    .filter(name => typeof name === 'string' && name.trim())
    .slice(0, 3);
  const tracks = getUniqueProfileTracks(candidate?.favoriteTracks).slice(0, 3);
  const preferences = getActivityLabel(candidate?.activity, candidate?.activityLabel, candidate?.activities)
    .split(',').map(label => label.trim()).filter(Boolean);
  const interests = getProfileInterestLabels(candidate);
  const sections = [
    {
      key: 'personal',
      title: 'ข้อมูลส่วนตัว',
      rows: [
        candidate?.gender && { label: 'เพศ', value: genderLabel(candidate.gender) },
      ],
    },
    {
      key: 'preferences',
      title: 'ความชอบ',
      rows: [preferences.length > 0 && { label: 'กิจกรรม', value: preferences.join(' · ') }],
    },
    {
      key: 'interests',
      title: 'ความสนใจ',
      rows: [interests.length > 0 && { label: 'สนใจ', value: interests.join(' · ') }],
    },
    {
      key: 'music',
      title: 'เพลง',
      rows: [
        ...tracks.map(track => ({ label: track.name, value: track.artists || 'ไม่ระบุศิลปิน' })),
        topArtists.length > 0 && { label: 'ศิลปินที่ฟังบ่อย', value: topArtists.join(' · ') },
      ],
    },
    {
      key: 'other',
      title: 'อื่น ๆ',
      rows: [
        bio && { label: 'แนะนำตัว', value: bio },
        reasons.length > 0 && { label: 'จุดที่เข้ากัน', value: reasons.join(' · ') },
      ],
    },
  ];
  return sections
    .map(section => ({ ...section, rows: section.rows.filter(Boolean) }))
    .filter(section => section.rows.length > 0);
}

// A later discovery payload can omit a photo the device already showed.
// Keep the last real image instead of flashing an empty card.
export function mergeDiscoveryPhoto(previous, next) {
  if (!next || typeof next !== 'object') return previous || null;
  if (!previous || typeof previous !== 'object') return next;
  const gallery = Array.isArray(next.gallery) && next.gallery.length
    ? next.gallery
    : (Array.isArray(previous.gallery) ? previous.gallery : next.gallery);
  return {
    ...next,
    avatarUri: next.avatarUri || previous.avatarUri || null,
    gallery,
    avatarRevision: next.avatarRevision ?? previous.avatarRevision,
  };
}

// Consume only photos already exposed by the public profile/privacy policy.
export function getProfilePhotos(profile, requestUri = (uri) => uri) {
  const avatar = profile?.avatarUri
    || profile?.photoURL
    || profile?.photoUrl
    || profile?.avatarUrl
    || (Array.isArray(profile?.photos) ? profile.photos[0] : undefined);
  const gallery = [
    ...(Array.isArray(profile?.gallery) ? profile.gallery : []),
    ...(Array.isArray(profile?.photos) ? profile.photos : []),
  ];
  const seen = [];
  return [avatar, ...gallery]
    .filter((uri) => typeof uri === 'string' && uri.trim())
    .filter((uri) => {
      if (seen.some((previous) => sameProfilePhoto(previous, uri))) return false;
      seen.push(uri);
      return true;
    })
    .map((uri) => {
      const resolved = requestUri(uri, uri === avatar ? profile?.avatarRevision : undefined);
      return resolved || (typeof uri === 'string' && /^https?:\/\//i.test(uri.trim()) ? uri.trim() : null);
    })
    .filter(Boolean);
}

/**
 * Resolves the university or campus label for a student profile card
 * (e.g. "ม.อ. หาดใหญ่", "ม.อ. ปัตตานี", "จุฬาฯ CU", "มธ. TU").
 */
export function getProfileUniversityLabel(profile, fallbackCampus) {
  if (!profile || typeof profile !== 'object') return '';

  // 1. Direct campusId (e.g. "psu-hatyai", "psu-pattani", "cu-patumwan")
  const campusId = profile.campusId || fallbackCampus?.campusId || fallbackCampus?.id;
  if (campusId) {
    const campus = getCampusById(campusId);
    if (campus?.campusNameTh) {
      return campus.campusNameTh.replace(/\s*\([^)]*\)$/, '');
    }
    if (campus?.nameTh) return campus.nameTh;
  }

  // 2. Direct campusName / university / universityName
  if (profile.campusName) return profile.campusName;
  if (profile.university) return profile.university;
  if (profile.universityName) return profile.universityName;

  // 3. universityId (e.g. "psu", "cu", "ku", "tu", "cmu")
  const universityId = profile.universityId || fallbackCampus?.universityId;
  if (universityId) {
    const inst = findSupportedInstitution(universityId);
    if (inst?.shortName) return inst.shortName;
    if (inst?.nameTh) return inst.nameTh;
  }

  // 4. From studentId (e.g. 6910210156 -> หาดใหญ่)
  if (profile.studentId) {
    const campusName = getCampusFromStudentId(profile.studentId);
    if (campusName) {
      const clean = campusName.replace(/^วิทยาเขต/, '');
      return `ม.อ. ${clean}`;
    }
  }

  // 5. From email if available
  const email = profile.email || profile.institutionEmail;
  if (email) {
    const inst = detectUniversityFromEmail(email);
    if (inst?.campusNameTh) return inst.campusNameTh.replace(/\s*\([^)]*\)$/, '');
    if (inst?.nameTh) return inst.nameTh;
  }

  // 6. Fallback to current user's campus or default
  if (fallbackCampus?.campusNameTh) return fallbackCampus.campusNameTh.replace(/\s*\([^)]*\)$/, '');
  if (fallbackCampus?.name) return fallbackCampus.name;
  if (fallbackCampus?.nameTh) return fallbackCampus.nameTh;

  return 'ม.อ. หาดใหญ่';
}
