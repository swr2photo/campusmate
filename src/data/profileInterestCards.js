// "Interests ของฉัน" cards. Keys must match INTEREST_CARD_KEYS in
// rust-backend/src/profiles.rs, which also enforces the limits below.
export const INTEREST_CARD_MAX_ITEMS = 5;
export const INTEREST_CARD_MAX_LENGTH = 60;

export const INTEREST_CARDS = [
  {
    key: 'eating',
    title: 'ช่วงนี้กำลังอิน',
    hint: 'เมนูหรือของกินที่ติดใจช่วงนี้',
    icon: 'fork.knife',
    color: '#E8774F',
    examples: ['หมูกระทะ', 'ชาบู', 'ชานมไข่มุก', 'ส้มตำ', 'กาแฟดริป', 'ข้าวมันไก่'],
  },
  {
    key: 'watching',
    title: 'กำลังดู',
    hint: 'ซีรีส์ รายการ หรือช่องที่ดูอยู่',
    icon: { ios: 'tv.fill', android: 'tv', web: 'tv' },
    color: '#5B7BE0',
    examples: ['ซีรีส์เกาหลี', 'อนิเมะ', 'ซีรีส์วาย', 'สารคดี', 'Vlog ท่องเที่ยว'],
  },
  {
    key: 'movies',
    title: 'หนังที่ชอบ',
    hint: 'เรื่องที่ดูซ้ำได้ไม่เบื่อ',
    icon: { ios: 'film.fill', android: 'film', web: 'film' },
    color: '#9A63D8',
    examples: ['หนังผี', 'Interstellar', 'Your Name', 'หนังมาร์เวล', 'หนังไทย'],
  },
  {
    key: 'team',
    title: 'เชียร์ทีม',
    hint: 'ทีมกีฬาหรือนักกีฬาที่เชียร์',
    icon: 'sportscourt.fill',
    color: '#2F9C6B',
    examples: ['ทีมชาติไทย', 'ลิเวอร์พูล', 'แมนยู', 'วอลเลย์บอลหญิงไทย', 'อาร์เซนอล'],
  },
  {
    key: 'games',
    title: 'ช่วงนี้เล่น',
    hint: 'เกมหรือบอร์ดเกมที่กำลังติด',
    icon: 'gamecontroller.fill',
    color: '#D2557A',
    examples: ['ROV', 'Valorant', 'Genshin Impact', 'Minecraft', 'บอร์ดเกม'],
  },
  {
    key: 'artist',
    title: 'ศิลปินคนโปรด',
    hint: 'ศิลปินหรือวงที่ฟังบ่อยที่สุด',
    icon: 'mic.fill',
    color: '#C98A1B',
    examples: ['Taylor Swift', 'BLACKPINK', 'Bodyslam', 'Three Man Down', 'Billkin'],
  },
];

export const INTEREST_CARD_KEYS = INTEREST_CARDS.map((card) => card.key);

export function getInterestCard(key) {
  return INTEREST_CARDS.find((card) => card.key === key) || null;
}

function cleanLabel(value) {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, INTEREST_CARD_MAX_LENGTH)
    : '';
}

/** Known cards only, each a few de-duplicated labels; empty cards are dropped. */
export function sanitizeInterestCards(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  for (const key of INTEREST_CARD_KEYS) {
    const items = interestCardItems(value, key);
    if (items.length) out[key] = items;
  }
  return out;
}

export function interestCardItems(cards, key) {
  const list = cards && typeof cards === 'object' && Array.isArray(cards[key]) ? cards[key] : [];
  const seen = new Set();
  const items = [];
  for (const raw of list) {
    const label = cleanLabel(raw);
    const id = label.toLowerCase();
    if (!label || seen.has(id)) continue;
    seen.add(id);
    items.push(label);
    if (items.length === INTEREST_CARD_MAX_ITEMS) break;
  }
  return items;
}

/** Filled cards in display order, for read-only profile views. */
export function filledInterestCards(value) {
  const cards = sanitizeInterestCards(value);
  return INTEREST_CARDS.filter((card) => cards[card.key]).map((card) => ({ ...card, items: cards[card.key] }));
}
