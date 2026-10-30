// Activity categories for the Activities tab, shared by iOS and Android.
// 6 primary categories aligned with nationwide student activities, plus all and popular.
export const PLACE_CATEGORIES = [
  {
    id: 'sport',
    label: 'กีฬาและฟิตเนส',
    icon: 'sportscourt.fill',
    color: '#FF7A45',
    description: 'สนามกีฬากลาง, โรงยิม, สนามฟุตบอล/บาส/เทนนิส, สระว่ายน้ำ',
  },
  {
    id: 'club_and_union',
    label: 'ชมรมและกิจกรรม',
    icon: 'person.3.fill',
    color: '#7356F1',
    description: 'อาคารกิจกรรมนักศึกษา, ห้องชมรม, ลานเปิดโลกกิจกรรม',
  },
  {
    id: 'coworking_and_study',
    label: 'อ่านหนังสือ/ทำงานกลุ่ม',
    icon: 'book.closed.fill',
    color: '#2E86DE',
    description: 'หอสมุดกลาง, ศูนย์การเรียนรู้ (Learning Center), Co-working Space คณะ',
  },
  {
    id: 'recreation_and_park',
    label: 'พักผ่อนและสันทนาการ',
    icon: 'leaf.fill',
    color: '#10AC84',
    description: 'อ่างเก็บน้ำ, สวนสาธารณะใน ม., ลานดนตรีในสวน, ลานประติมากรรม',
  },
  {
    id: 'auditorium_and_hall',
    label: 'หอประชุมและพิธีการ',
    icon: 'building.columns.fill',
    color: '#9B59B6',
    description: 'หอประชุมใหญ่, ศูนย์ประชุม, โรงละคร',
  },
  {
    id: 'canteen_and_market',
    label: 'ศูนย์อาหารและตลาดนัด',
    icon: 'cup.and.saucer.fill',
    color: '#F39C12',
    description: 'คอมเพล็กซ์, โรงอาหารกลาง, ลานตลาดนัดยามเย็น',
  },
];

export const LEGACY_CATEGORY_MAP = {
  sports: 'sport',
  gym: 'sport',
  running: 'sport',
  study: 'coworking_and_study',
  chill: 'recreation_and_park',
  cafe: 'canteen_and_market',
};

export function canonicalPlaceCategory(categoryId) {
  if (!categoryId) return 'recreation_and_park';
  return LEGACY_CATEGORY_MAP[categoryId] || categoryId;
}

export const SPOT_CATEGORIES = [
  { id: 'all', label: 'ทั้งหมด', icon: 'square.grid.2x2.fill', color: '#5B5CE2' },
  { id: 'popular', label: 'ยอดนิยม', icon: 'flame.fill', color: '#FF4D67' },
  ...PLACE_CATEGORIES,
];

const BY_ID = Object.fromEntries(
  [
    ...SPOT_CATEGORIES,
    { id: 'sports', label: 'กีฬาและฟิตเนส', icon: 'sportscourt.fill', color: '#FF7A45' },
    { id: 'gym', label: 'ฟิตเนส / ยิม', icon: 'dumbbell.fill', color: '#FF7A45' },
    { id: 'running', label: 'วิ่งออกกำลัง', icon: 'figure.run', color: '#FF7A45' },
    { id: 'study', label: 'อ่านหนังสือ/ทำงานกลุ่ม', icon: 'book.closed.fill', color: '#2E86DE' },
    { id: 'chill', label: 'พักผ่อนและสันทนาการ', icon: 'leaf.fill', color: '#10AC84' },
    { id: 'cafe', label: 'ศูนย์อาหารและตลาดนัด', icon: 'cup.and.saucer.fill', color: '#F39C12' },
  ].map((category) => [category.id, category])
);
const PLACE = { icon: 'mappin.circle.fill', color: '#5B5CE2' };

/** Icon and tint for a spot's category; unknown categories get a map pin. */
export function categoryMeta(id) {
  if (!id || id === 'all') return PLACE;
  const canonical = canonicalPlaceCategory(id);
  return BY_ID[id] || BY_ID[canonical] || PLACE;
}

/** Spots per category id, plus `all` and `popular`. */
export function countByCategory(spots) {
  const counts = { all: spots.length, popular: 0 };
  for (const spot of spots) {
    // Counted under the six categories the chips show, whatever id a spot still carries.
    if (spot?.category) {
      const id = canonicalPlaceCategory(spot.category);
      counts[id] = (counts[id] || 0) + 1;
    }
    if (Number.isSafeInteger(spot?.usageCount30d) && spot.usageCount30d > 0) counts.popular += 1;
  }
  return counts;
}
