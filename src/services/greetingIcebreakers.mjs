import { normalizeGreeting } from './greetingMessage.mjs';

const CARD_OPENERS = {
  eating: (item) => `อยากลอง ${item} บ้าง อร่อยไหม?`,
  watching: (item) => `${item} ดูถึงไหนแล้ว?`,
  movies: (item) => `${item} มีเรื่องแนะนำไหม?`,
  team: (item) => `เชียร์ ${item} เหมือนกันเลย!`,
  games: (item) => `เล่น ${item} ด้วยกันไหม?`,
  artist: (item) => `${item} ชอบเพลงไหนสุด?`,
};

const DEFAULT_OPENER = 'สวัสดี! ทักทายหน่อยนะ 👋';
const MAX_CHIPS = 4;

function itemLabel(item) {
  if (typeof item === 'string') return item.trim();
  return typeof item?.title === 'string' ? item.title.trim() : '';
}

function cardItems(profile, key) {
  const items = profile?.interestCards?.[key];
  return Array.isArray(items) ? items.map(itemLabel).filter(Boolean) : [];
}

function trackName(profile) {
  const track = Array.isArray(profile?.favoriteTracks)
    ? profile.favoriteTracks.find((item) => item && typeof item.name === 'string' && item.name.trim())
    : null;
  return track ? track.name.trim() : '';
}

export function talkingPoint(profile) {
  const faculty = typeof profile?.faculty === 'string' ? profile.faculty.trim() : '';
  const track = trackName(profile);
  const firstCard = Object.keys(CARD_OPENERS).map((key) => ({ key, label: cardItems(profile, key)[0] })).find((entry) => entry.label);
  if (firstCard) return { source: firstCard.key, label: firstCard.label };
  if (track) return { source: 'track', label: track };
  if (faculty) return { source: 'faculty', label: faculty };
  return null;
}

export function buildIcebreakers(profile) {
  const openers = [];
  const faculty = typeof profile?.faculty === 'string' ? profile.faculty.trim() : '';
  if (faculty) openers.push(`เรียน ${faculty} เหนื่อยไหม?`);
  const track = trackName(profile);
  if (track) openers.push(`เพลง "${track}" ฟังแล้วชอบมาก 🎵`);
  Object.keys(CARD_OPENERS).forEach((key) => {
    const [first] = cardItems(profile, key);
    if (first) openers.push(CARD_OPENERS[key](first));
  });
  openers.push(DEFAULT_OPENER);
  const unique = [...new Set(openers.map(normalizeGreeting).filter(Boolean))];
  return unique.slice(0, MAX_CHIPS);
}