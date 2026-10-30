/**
 * Nationwide Thai Universities & Multi-Campus Intelligence Service
 * Connects to:
 * 1. OpenStreetMap Nominatim & Overpass QL API (Real-time University & Campus Area Spatial Analysis)
 * 2. Hipolabs / University Domains List Open Data API (Official Thai .ac.th Domains & Websites)
 * 3. Wikipedia / Wikimedia API (Thai University Summaries & Campus Imagery)
 * 4. Search-Driven Campus Demand Analytics (Tracks & analyzes search queries per university campus)
 */

export type ThaiRegion = 'south' | 'bangkok' | 'north' | 'northeast' | 'east' | 'central';

export interface CampusPresetLandmark {
  name: string;
  lat: number;
  lng: number;
  category?: 'sports' | 'chill' | 'cafe' | 'study' | 'running' | 'gym' | 'dining';
}

export interface CampusLifestyleScores {
  studyDemand: number;     // โซนอ่านหนังสือ & หอสมุด 24 ชม. (0-100)
  cafeCulture: number;     // คาเฟ่ & Co-working รอบมอ (0-100)
  sportsActive: number;    // สนามกีฬา ยิม & วิ่งออกกำลังกาย (0-100)
  nightlifeDining: number; // โรงอาหาร ตลาดนัด & ของกินดึก (0-100)
  greenChill: number;      // พื้นที่สีเขียว อ่างน้ำ & จุดพักผ่อน (0-100)
  transitAccess: number;   // ความสะดวกในการเดินทาง & จุดนัดพบหลัก (0-100)
}

export interface UniversityCampusNode {
  campusId: string;
  universityId: string;
  shortCode: string;
  nameTh: string;
  nameEn: string;
  campusNameTh: string;
  region: ThaiRegion;
  regionLabel: string;
  province: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  emailDomains: string[];
  website: string;
  color: string;
  studentEstimate: number;
  topSearchKeywords: string[];
  presets: CampusPresetLandmark[];
  baselineScores: CampusLifestyleScores;
  isCustomFromApi?: boolean;
}

export interface HipolabsUniversityRecord {
  name: string;
  country: string;
  alpha_two_code: string;
  domains: string[];
  web_pages: string[];
  'state-province'?: string | null;
}

export interface LiveDiscoveredUniversity {
  id: string;
  nameTh: string;
  nameEn: string;
  province: string;
  region: ThaiRegion;
  regionLabel: string;
  latitude: number;
  longitude: number;
  emailDomains: string[];
  website: string;
  summary?: string;
  thumbnailUrl?: string;
  source: 'osm+hipolabs' | 'osm' | 'wikipedia';
}

export interface SearchKeywordMetric {
  keyword: string;
  count: number;
  category: 'cafe' | 'study' | 'sports' | 'dining' | 'chill';
  trend: 'rising' | 'steady' | 'hot';
}

export interface CampusAreaIntelligenceReport {
  campusId: string;
  campusName: string;
  analyzedAt: number;
  poiCounts: {
    cafe: number;
    study: number;
    sports: number;
    dining: number;
    chill: number;
    total: number;
  };
  savedSpotsCount: number;
  scores: CampusLifestyleScores;
  topSearchKeywords: SearchKeywordMetric[];
  recommendations: string[];
  wikipediaSummary?: string;
  wikipediaImage?: string;
}

export const THAI_REGIONS: { id: 'all' | ThaiRegion; label: string; emoji: string }[] = [
  { id: 'all', label: 'ทั่วประเทศ (ทุกภาค)', emoji: '🇹🇭' },
  { id: 'bangkok', label: 'กรุงเทพฯ และปริมณฑล', emoji: '🏙️' },
  { id: 'south', label: 'ภาคใต้', emoji: '🌴' },
  { id: 'north', label: 'ภาคเหนือ', emoji: '⛰️' },
  { id: 'northeast', label: 'ภาคตะวันออกเฉียงเหนือ (อีสาน)', emoji: '🌾' },
  { id: 'east', label: 'ภาคตะวันออก', emoji: '🌊' },
  { id: 'central', label: 'ภาคกลางและตะวันตก', emoji: '🏛️' },
];

export const NATIONWIDE_UNIVERSITY_CAMPUSES: UniversityCampusNode[] = [
  // ============================================================================
  // 1. ภาคใต้ (Southern Region)
  // ============================================================================
  {
    campusId: 'psu-hatyai',
    universityId: 'psu',
    shortCode: 'PSU-HY',
    nameTh: 'มหาวิทยาลัยสงขลานครินทร์',
    nameEn: 'Prince of Songkla University (Hat Yai Campus)',
    campusNameTh: 'ม.อ. วิทยาเขตหาดใหญ่',
    region: 'south',
    regionLabel: 'ภาคใต้',
    province: 'สงขลา',
    latitude: 7.0086,
    longitude: 100.4984,
    radiusMeters: 2200,
    emailDomains: ['psu.ac.th', 'email.psu.ac.th'],
    website: 'https://www.psu.ac.th',
    color: '#0284c7',
    studentEstimate: 24500,
    topSearchKeywords: ['หอสมุดคุณหญิงหลง 24 ชม.', 'อ่างเก็บน้ำรูปหัวใจ', 'โรงช้าง', 'คาเฟ่ประตู 108', 'ยิมใหญ่ ม.อ.', 'ตึกฟักทอง'],
    presets: [
      { name: 'อ่างเก็บน้ำ ม.อ. (รูปหัวใจ)', lat: 7.003196, lng: 100.49983, category: 'chill' },
      { name: 'หอสมุดคุณหญิงหลง (KYL 24 ชม.)', lat: 7.006713, lng: 100.4993, category: 'study' },
      { name: 'ศูนย์อาหารโรงช้าง', lat: 7.011872, lng: 100.499302, category: 'dining' },
      { name: 'ศูนย์กีฬาและสุขภาพ (ยิมใหญ่)', lat: 7.010716, lng: 100.501053, category: 'sports' },
      { name: 'สนามกีฬากลาง (PSU Stadium)', lat: 7.008654, lng: 100.497914, category: 'running' },
      { name: 'ตึกฟักทอง (คณะวิทยาศาสตร์)', lat: 7.007623, lng: 100.499574, category: 'study' },
      { name: 'ลานเกียร์ (คณะวิศวกรรมศาสตร์)', lat: 7.007417, lng: 100.501223, category: 'chill' },
      { name: 'ศูนย์ประชุมนานาชาติฯ (ICC Hat Yai)', lat: 7.001815, lng: 100.505921, category: 'chill' },
    ],
    baselineScores: {
      studyDemand: 94,
      cafeCulture: 89,
      sportsActive: 95,
      nightlifeDining: 92,
      greenChill: 96,
      transitAccess: 86,
    },
  },
  {
    campusId: 'psu-phuket',
    universityId: 'psu',
    shortCode: 'PSU-PKT',
    nameTh: 'มหาวิทยาลัยสงขลานครินทร์',
    nameEn: 'Prince of Songkla University (Phuket Campus)',
    campusNameTh: 'ม.อ. วิทยาเขตภูเก็ต',
    region: 'south',
    regionLabel: 'ภาคใต้',
    province: 'ภูเก็ต',
    latitude: 7.8944,
    longitude: 98.3526,
    radiusMeters: 1600,
    emailDomains: ['psu.ac.th', 'phuket.psu.ac.th'],
    website: 'https://www.phuket.psu.ac.th',
    color: '#0ea5e9',
    studentEstimate: 5200,
    topSearchKeywords: ['คาเฟ่กะทู้', 'ศูนย์การเรียนรู้ ม.อ.ภูเก็ต', 'สนามกีฬา ม.อ.ภูเก็ต', 'Co-working ภูเก็ต'],
    presets: [
      { name: 'อาคารศูนย์การเรียนรู้ ม.อ. ภูเก็ต', lat: 7.8946, lng: 98.3522, category: 'study' },
      { name: 'สนามกีฬากลาง ม.อ. ภูเก็ต', lat: 7.8931, lng: 98.3541, category: 'sports' },
      { name: 'สระน้ำกลางแคมปัส ม.อ. ภูเก็ต', lat: 7.8952, lng: 98.3530, category: 'chill' },
    ],
    baselineScores: {
      studyDemand: 85,
      cafeCulture: 91,
      sportsActive: 83,
      nightlifeDining: 88,
      greenChill: 90,
      transitAccess: 82,
    },
  },
  {
    campusId: 'psu-pattani',
    universityId: 'psu',
    shortCode: 'PSU-PTN',
    nameTh: 'มหาวิทยาลัยสงขลานครินทร์',
    nameEn: 'Prince of Songkla University (Pattani Campus)',
    campusNameTh: 'ม.อ. วิทยาเขตปัตตานี',
    region: 'south',
    regionLabel: 'ภาคใต้',
    province: 'ปัตตานี',
    latitude: 6.8796,
    longitude: 101.2356,
    radiusMeters: 1800,
    emailDomains: ['psu.ac.th', 'pn.psu.ac.th'],
    website: 'https://www.pn.psu.ac.th',
    color: '#0369a1',
    studentEstimate: 9800,
    topSearchKeywords: ['หอสมุดจอห์น เอฟ เคนเนดี้', 'ชายหาดรูสะมิแล', 'ลานศิลปวัฒนธรรม', 'คาเฟ่รูสะมิแล'],
    presets: [
      { name: 'หอสมุดจอห์น เอฟ เคนเนดี้ (JFK Library)', lat: 6.8798, lng: 101.2352, category: 'study' },
      { name: 'สนามกีฬากลาง ม.อ. ปัตตานี', lat: 6.8812, lng: 101.2370, category: 'sports' },
      { name: 'สวนพักผ่อนริมอ่าวปัตตานี', lat: 6.8825, lng: 101.2340, category: 'chill' },
    ],
    baselineScores: {
      studyDemand: 88,
      cafeCulture: 84,
      sportsActive: 86,
      nightlifeDining: 87,
      greenChill: 92,
      transitAccess: 80,
    },
  },
  {
    campusId: 'wu-nakhon',
    universityId: 'wu',
    shortCode: 'WU',
    nameTh: 'มหาวิทยาลัยวลัยลักษณ์',
    nameEn: 'Walailak University',
    campusNameTh: 'ม.วลัยลักษณ์ (ท่าศาลา นครศรีฯ)',
    region: 'south',
    regionLabel: 'ภาคใต้',
    province: 'นครศรีธรรมราช',
    latitude: 8.6433,
    longitude: 99.8973,
    radiusMeters: 2800,
    emailDomains: ['wu.ac.th', 'mail.wu.ac.th'],
    website: 'https://www.wu.ac.th',
    color: '#7c3aed',
    studentEstimate: 13500,
    topSearchKeywords: ['สวนวลัยลักษณ์', 'บรรณสารและสื่อการศึกษา', 'ศูนย์กีฬาตุมปัง', 'คาเฟ่หน้ามอวลัยลักษณ์'],
    presets: [
      { name: 'ศูนย์บรรณสารและสื่อการศึกษา ม.วลัยลักษณ์', lat: 8.6442, lng: 99.8981, category: 'study' },
      { name: 'สวนวลัยลักษณ์ (Botanic Park)', lat: 8.6395, lng: 99.8940, category: 'chill' },
      { name: 'สนามกีฬาตุมปัง (Tumpang Stadium)', lat: 8.6465, lng: 99.9012, category: 'sports' },
    ],
    baselineScores: {
      studyDemand: 89,
      cafeCulture: 85,
      sportsActive: 91,
      nightlifeDining: 86,
      greenChill: 97,
      transitAccess: 81,
    },
  },

  // ============================================================================
  // 2. กรุงเทพมหานครและปริมณฑล (Bangkok & Metropolitan Region)
  // ============================================================================
  {
    campusId: 'cu-samyan',
    universityId: 'cu',
    shortCode: 'CU',
    nameTh: 'จุฬาลงกรณ์มหาวิทยาลัย',
    nameEn: 'Chulalongkorn University',
    campusNameTh: 'จุฬาฯ (สามย่าน - ปทุมวัน)',
    region: 'bangkok',
    regionLabel: 'กรุงเทพฯ และปริมณฑล',
    province: 'กรุงเทพมหานคร',
    latitude: 13.7384,
    longitude: 100.5321,
    radiusMeters: 1800,
    emailDomains: ['chula.ac.th', 'student.chula.ac.th'],
    website: 'https://www.chula.ac.th',
    color: '#ec4899',
    studentEstimate: 38000,
    topSearchKeywords: ['สามย่านมิตรทาวน์ 24 ชม.', 'อุทยาน 100 ปี จุฬาฯ', 'หอสมุดกลาง จุฬาฯ', 'สยามสแควร์', 'สนามจุ๊บ', 'บรรทัดทอง'],
    presets: [
      { name: 'หอสมุดกลาง จุฬาลงกรณ์มหาวิทยาลัย', lat: 13.7392, lng: 100.5312, category: 'study' },
      { name: 'อุทยาน 100 ปี จุฬาฯ (CU Centenary Park)', lat: 13.7392, lng: 100.5238, category: 'chill' },
      { name: 'สนามกีฬาจุฬาลงกรณ์ฯ (สนามจุ๊บ)', lat: 13.7376, lng: 100.5259, category: 'sports' },
      { name: 'สามย่านมิตรทาวน์ (C-asean / 24h Study)', lat: 13.7336, lng: 100.5286, category: 'study' },
      { name: 'ซอยจุฬาฯ - บรรทัดทอง (Street Food & Cafe)', lat: 13.7410, lng: 100.5228, category: 'dining' },
      { name: 'ลานเกียร์ คณะวิศวกรรมศาสตร์ จุฬาฯ', lat: 13.7367, lng: 100.5332, category: 'chill' },
    ],
    baselineScores: {
      studyDemand: 98,
      cafeCulture: 99,
      sportsActive: 91,
      nightlifeDining: 99,
      greenChill: 93,
      transitAccess: 100,
    },
  },
  {
    campusId: 'tu-rangsit',
    universityId: 'tu',
    shortCode: 'TU-RS',
    nameTh: 'มหาวิทยาลัยธรรมศาสตร์',
    nameEn: 'Thammasat University (Rangsit Campus)',
    campusNameTh: 'ม.ธรรมศาสตร์ ศูนย์รังสิต',
    region: 'bangkok',
    regionLabel: 'กรุงเทพฯ และปริมณฑล',
    province: 'ปทุมธานี',
    latitude: 14.0725,
    longitude: 100.6052,
    radiusMeters: 2500,
    emailDomains: ['dome.tu.ac.th', 'tu.ac.th', 'tbs.tu.ac.th'],
    website: 'https://www.tu.ac.th',
    color: '#ef4444',
    studentEstimate: 34000,
    topSearchKeywords: ['หอสมุดป๋วย อึ๊งภากรณ์', 'อุทยานการเรียนรู้ป๋วย 100 ปี', 'ยิมเนเซียม มธ.', 'เชียงราก 1-2', 'ตลาดนัดอินเตอร์โซน'],
    presets: [
      { name: 'หอสมุดป๋วย อึ๊งภากรณ์ (Puey Ungphakorn Library)', lat: 14.0706, lng: 100.6019, category: 'study' },
      { name: 'อุทยานการเรียนรู้ป๋วย 100 ปี (สวนลอยฟ้า)', lat: 14.0695, lng: 100.6056, category: 'chill' },
      { name: 'เมนสเตเดียม & ยิมเนเซียม มธ. รังสิต', lat: 14.0672, lng: 100.5988, category: 'sports' },
      { name: 'โซนเชียงราก & U-Square (คาเฟ่ & ของกินดึก)', lat: 14.0642, lng: 100.6068, category: 'dining' },
      { name: 'อาคารเรียนรวม SC (Social Sciences)', lat: 14.0722, lng: 100.6041, category: 'study' },
    ],
    baselineScores: {
      studyDemand: 97,
      cafeCulture: 95,
      sportsActive: 96,
      nightlifeDining: 98,
      greenChill: 95,
      transitAccess: 88,
    },
  },
  {
    campusId: 'tu-thaprachan',
    universityId: 'tu',
    shortCode: 'TU-TPC',
    nameTh: 'มหาวิทยาลัยธรรมศาสตร์',
    nameEn: 'Thammasat University (Tha Prachan Campus)',
    campusNameTh: 'ม.ธรรมศาสตร์ ท่าพระจันทร์',
    region: 'bangkok',
    regionLabel: 'กรุงเทพฯ และปริมณฑล',
    province: 'กรุงเทพมหานคร',
    latitude: 13.7568,
    longitude: 100.4902,
    radiusMeters: 1200,
    emailDomains: ['dome.tu.ac.th', 'tu.ac.th'],
    website: 'https://www.tu.ac.th',
    color: '#dc2626',
    studentEstimate: 9500,
    topSearchKeywords: ['หอสมุดปรีดี พนมยงค์', 'สนามฟุตบอลธรรมศาสตร์', 'ลานโพธิ์', 'ท่ามหาราช คาเฟ่'],
    presets: [
      { name: 'หอสมุดปรีดี พนมยงค์ (ชั้นใต้ดินริมเจ้าพระยา)', lat: 13.7574, lng: 100.4893, category: 'study' },
      { name: 'สนามฟุตบอล มธ. ท่าพระจันทร์', lat: 13.7563, lng: 100.4907, category: 'sports' },
      { name: 'ท่ามหาราช & ริมแม่น้ำเจ้าพระยา', lat: 13.7551, lng: 100.4888, category: 'cafe' },
    ],
    baselineScores: {
      studyDemand: 93,
      cafeCulture: 96,
      sportsActive: 84,
      nightlifeDining: 92,
      greenChill: 90,
      transitAccess: 94,
    },
  },
  {
    campusId: 'ku-bangkhen',
    universityId: 'ku',
    shortCode: 'KU',
    nameTh: 'มหาวิทยาลัยเกษตรศาสตร์',
    nameEn: 'Kasetsart University (Bang Khen Campus)',
    campusNameTh: 'ม.เกษตรศาสตร์ บางเขน',
    region: 'bangkok',
    regionLabel: 'กรุงเทพฯ และปริมณฑล',
    province: 'กรุงเทพมหานคร',
    latitude: 13.8476,
    longitude: 100.5696,
    radiusMeters: 2200,
    emailDomains: ['ku.th', 'ku.ac.th'],
    website: 'https://www.ku.ac.th',
    color: '#16a34a',
    studentEstimate: 39000,
    topSearchKeywords: ['สำนักหอสมุด มก.', 'บาร์ใหม่ (โรงอาหารกลาง 1)', 'สระพระพิรุณ', 'สนามอินทรีจันทรสถิตย์', 'ตลาดอมรพันธ์ แยกเกษตร'],
    presets: [
      { name: 'สำนักหอสมุด มหาวิทยาลัยเกษตรศาสตร์', lat: 13.8482, lng: 100.5678, category: 'study' },
      { name: 'โรงอาหารกลาง 1 (บาร์ใหม่ ม.เกษตรฯ)', lat: 13.8491, lng: 100.5689, category: 'dining' },
      { name: 'สนามอินทรีจันทรสถิตย์ (KU Stadium)', lat: 13.8498, lng: 100.5646, category: 'sports' },
      { name: 'สระพระพิรุณ & หอประชุมใหญ่ มก.', lat: 13.8428, lng: 100.5715, category: 'chill' },
      { name: 'แยกเกษตร - ตลาดอมรพันธ์ (คาเฟ่ & ของกิน)', lat: 13.8406, lng: 100.5752, category: 'cafe' },
    ],
    baselineScores: {
      studyDemand: 95,
      cafeCulture: 94,
      sportsActive: 93,
      nightlifeDining: 96,
      greenChill: 95,
      transitAccess: 97,
    },
  },
  {
    campusId: 'mu-salaya',
    universityId: 'mu',
    shortCode: 'MU',
    nameTh: 'มหาวิทยาลัยมหิดล',
    nameEn: 'Mahidol University (Salaya Campus)',
    campusNameTh: 'ม.มหิดล ศาลายา',
    region: 'bangkok',
    regionLabel: 'กรุงเทพฯ และปริมณฑล',
    province: 'นครปฐม',
    latitude: 13.7944,
    longitude: 100.3235,
    radiusMeters: 2400,
    emailDomains: ['student.mahidol.ac.th', 'mahidol.ac.th', 'mahidol.edu'],
    website: 'https://mahidol.ac.th',
    color: '#1d4ed8',
    studentEstimate: 30000,
    topSearchKeywords: ['MU Lake', 'หอสมุดและคลังความรู้ ม.มหิดล', 'มหิดลสิทธาคาร', 'ซอยตั้งสิน ศาลายา', 'สวนสมุนไพร'],
    presets: [
      { name: 'หอสมุดและคลังความรู้ ม.มหิดล (LI Building)', lat: 13.7948, lng: 100.3249, category: 'study' },
      { name: 'MU Lake & สะพานไม้ศาลายา', lat: 13.7918, lng: 100.3221, category: 'chill' },
      { name: 'มหิดลสิทธาคาร (Prince Mahidol Hall)', lat: 13.7902, lng: 100.3258, category: 'chill' },
      { name: 'สนามกีฬากลาง & สระว่ายน้ำ ม.มหิดล', lat: 13.7972, lng: 100.3210, category: 'sports' },
      { name: 'ซอยตั้งสิน & หน้าม.มหิดล ศาลายา', lat: 13.8012, lng: 100.3264, category: 'cafe' },
    ],
    baselineScores: {
      studyDemand: 96,
      cafeCulture: 93,
      sportsActive: 92,
      nightlifeDining: 94,
      greenChill: 98,
      transitAccess: 87,
    },
  },
  {
    campusId: 'kmitl-ladkrabang',
    universityId: 'kmitl',
    shortCode: 'KMITL',
    nameTh: 'สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง',
    nameEn: 'King Mongkut’s Institute of Technology Ladkrabang',
    campusNameTh: 'สจล. ลาดกระบัง',
    region: 'bangkok',
    regionLabel: 'กรุงเทพฯ และปริมณฑล',
    province: 'กรุงเทพมหานคร',
    latitude: 13.7299,
    longitude: 100.7782,
    radiusMeters: 2200,
    emailDomains: ['kmitl.ac.th'],
    website: 'https://www.kmitl.ac.th',
    color: '#f97316',
    studentEstimate: 28000,
    topSearchKeywords: ['สำนักหอสมุดกลาง KMITL', 'ซอยเกกีงาม 1-4', 'ฉลองกรุง 1', 'สนามกีฬาสจล.', 'สถานีรถไฟพระจอมเกล้า'],
    presets: [
      { name: 'สำนักหอสมุดกลาง สจล. (KMITL Lifelong Learning)', lat: 13.7276, lng: 100.7774, category: 'study' },
      { name: 'สนามกีฬาสถาบันฯ สจล. ลาดกระบัง', lat: 13.7259, lng: 100.7801, category: 'sports' },
      { name: 'ซอยเกกีงาม & ฉลองกรุง 1 (โซนหอพัก & คาเฟ่)', lat: 13.7294, lng: 100.7832, category: 'cafe' },
    ],
    baselineScores: {
      studyDemand: 94,
      cafeCulture: 95,
      sportsActive: 90,
      nightlifeDining: 97,
      greenChill: 88,
      transitAccess: 92,
    },
  },
  {
    campusId: 'kmutt-bangmod',
    universityId: 'kmutt',
    shortCode: 'KMUTT',
    nameTh: 'มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าธนบุรี',
    nameEn: 'King Mongkut’s University of Technology Thonburi',
    campusNameTh: 'มจธ. บางมด',
    region: 'bangkok',
    regionLabel: 'กรุงเทพฯ และปริมณฑล',
    province: 'กรุงเทพมหานคร',
    latitude: 13.6513,
    longitude: 100.4964,
    radiusMeters: 1600,
    emailDomains: ['mail.kmutt.ac.th', 'kmutt.ac.th'],
    website: 'https://www.kmutt.ac.th',
    color: '#ea580c',
    studentEstimate: 19000,
    topSearchKeywords: ['Learning Space KMUTT', 'LX Building', 'สวนสุขภาพบางมด', 'คาเฟ่ประชาอุทิศ 45'],
    presets: [
      { name: 'สำนักหอสมุด & Learning Space มจธ.', lat: 13.6521, lng: 100.4958, category: 'study' },
      { name: 'อาคารการเรียนรู้พหุวิทยาการ (LX Building)', lat: 13.6502, lng: 100.4945, category: 'study' },
      { name: 'สนามกีฬา & โรงยิม มจธ. บางมด', lat: 13.6531, lng: 100.4972, category: 'sports' },
    ],
    baselineScores: {
      studyDemand: 96,
      cafeCulture: 92,
      sportsActive: 89,
      nightlifeDining: 93,
      greenChill: 87,
      transitAccess: 88,
    },
  },
  {
    campusId: 'kmutnb-bangkok',
    universityId: 'kmutnb',
    shortCode: 'KMUTNB',
    nameTh: 'มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ',
    nameEn: 'King Mongkut’s University of Technology North Bangkok',
    campusNameTh: 'มจพ. พระนครเหนือ',
    region: 'bangkok',
    regionLabel: 'กรุงเทพฯ และปริมณฑล',
    province: 'กรุงเทพมหานคร',
    latitude: 13.8191,
    longitude: 100.5143,
    radiusMeters: 1500,
    emailDomains: ['email.kmutnb.ac.th', 'kmutnb.ac.th'],
    website: 'https://www.kmutnb.ac.th',
    color: '#d97706',
    studentEstimate: 22000,
    topSearchKeywords: ['สำนักหอสมุดกลาง มจพ.', 'ซอยวงศ์สว่าง 11', 'อาคารอเนกประสงค์ มจพ.'],
    presets: [
      { name: 'สำนักหอสมุดกลาง มจพ.', lat: 13.8195, lng: 100.5139, category: 'study' },
      { name: 'ซอยวงศ์สว่าง 11 (โซนหอพัก & ร้านอาหาร)', lat: 13.8221, lng: 100.5162, category: 'dining' },
    ],
    baselineScores: {
      studyDemand: 91,
      cafeCulture: 89,
      sportsActive: 86,
      nightlifeDining: 94,
      greenChill: 83,
      transitAccess: 91,
    },
  },
  {
    campusId: 'swu-prasarnmit',
    universityId: 'swu',
    shortCode: 'SWU',
    nameTh: 'มหาวิทยาลัยศรีนครินทรวิโรฒ',
    nameEn: 'Srinakharinwirot University (Prasarnmit)',
    campusNameTh: 'มศว ประสานมิตร (อโศก)',
    region: 'bangkok',
    regionLabel: 'กรุงเทพฯ และปริมณฑล',
    province: 'กรุงเทพมหานคร',
    latitude: 13.7456,
    longitude: 100.5653,
    radiusMeters: 1400,
    emailDomains: ['g.swu.ac.th', 'swu.ac.th'],
    website: 'https://www.swu.ac.th',
    color: '#e11d48',
    studentEstimate: 21000,
    topSearchKeywords: ['สนามกลาง มศว (ลานเทา)', 'ตลาดนัด มศว', 'สำนักหอสมุดกลาง มศว', 'คาเฟ่อโศก'],
    presets: [
      { name: 'สำนักหอสมุดกลาง มศว ประสานมิตร', lat: 13.7462, lng: 100.5658, category: 'study' },
      { name: 'สนามกีฬากลาง มศว (ลานเทา / ตลาดนัด มศว)', lat: 13.7449, lng: 100.5649, category: 'chill' },
    ],
    baselineScores: {
      studyDemand: 92,
      cafeCulture: 98,
      sportsActive: 87,
      nightlifeDining: 96,
      greenChill: 88,
      transitAccess: 99,
    },
  },
  {
    campusId: 'bu-rangsit',
    universityId: 'bu',
    shortCode: 'BU',
    nameTh: 'มหาวิทยาลัยกรุงเทพ',
    nameEn: 'Bangkok University (Main Rangsit Campus)',
    campusNameTh: 'ม.กรุงเทพ รังสิต',
    region: 'bangkok',
    regionLabel: 'กรุงเทพฯ และปริมณฑล',
    province: 'ปทุมธานี',
    latitude: 14.0394,
    longitude: 100.6152,
    radiusMeters: 1800,
    emailDomains: ['bumail.net', 'bu.ac.th'],
    website: 'https://www.bu.ac.th',
    color: '#9333ea',
    studentEstimate: 27000,
    topSearchKeywords: ['หอสมุดสุรัตน์ โอสถานุเคราะห์', 'ซอยรังสิตภิรมย์', 'ตึกเพชร ม.กรุงเทพ', 'BU Imagine Lounge'],
    presets: [
      { name: 'หอสมุดสุรัตน์ โอสถานุเคราะห์ (BU Library)', lat: 14.0398, lng: 100.6146, category: 'study' },
      { name: 'BU Diamond Building (ตึกเพชร ม.กรุงเทพ)', lat: 14.0385, lng: 100.6161, category: 'chill' },
      { name: 'ซอยรังสิตภิรมย์ (โซนของกิน & คาเฟ่)', lat: 14.0372, lng: 100.6178, category: 'dining' },
    ],
    baselineScores: {
      studyDemand: 90,
      cafeCulture: 97,
      sportsActive: 88,
      nightlifeDining: 98,
      greenChill: 91,
      transitAccess: 89,
    },
  },

  // ============================================================================
  // 3. ภาคเหนือ (Northern Region)
  // ============================================================================
  {
    campusId: 'cmu-suthep',
    universityId: 'cmu',
    shortCode: 'CMU',
    nameTh: 'มหาวิทยาลัยเชียงใหม่',
    nameEn: 'Chiang Mai University',
    campusNameTh: 'ม.เชียงใหม่ (เชิงดอยสุเทพ)',
    region: 'north',
    regionLabel: 'ภาคเหนือ',
    province: 'เชียงใหม่',
    latitude: 18.8005,
    longitude: 98.9520,
    radiusMeters: 2500,
    emailDomains: ['cmu.ac.th'],
    website: 'https://www.cmu.ac.th',
    color: '#8b5cf6',
    studentEstimate: 36000,
    topSearchKeywords: ['อ่างแก้ว มช.', 'สำนักหอสมุด มช.', 'กาดหน้ามอ', 'หลังมอ มช.', 'ศาลาอ่างแก้ว', 'สนามกีฬากลาง มช.'],
    presets: [
      { name: 'อ่างแก้ว มช. (Ang Kaew Reservoir)', lat: 18.8049, lng: 98.9504, category: 'chill' },
      { name: 'สำนักหอสมุด มหาวิทยาลัยเชียงใหม่ (CMU Library)', lat: 18.8009, lng: 98.9524, category: 'study' },
      { name: 'สนามกีฬากลาง มหาวิทยาลัยเชียงใหม่', lat: 18.7972, lng: 98.9548, category: 'sports' },
      { name: 'โซนหลังมอ มช. (Street Food & Study Cafe)', lat: 18.7932, lng: 98.9531, category: 'dining' },
      { name: 'กาดหน้ามอ & ลานน้ำพุ มช.', lat: 18.8075, lng: 98.9546, category: 'cafe' },
    ],
    baselineScores: {
      studyDemand: 96,
      cafeCulture: 99,
      sportsActive: 95,
      nightlifeDining: 98,
      greenChill: 100,
      transitAccess: 92,
    },
  },
  {
    campusId: 'mfu-chiangrai',
    universityId: 'mfu',
    shortCode: 'MFU',
    nameTh: 'มหาวิทยาลัยแม่ฟ้าหลวง',
    nameEn: 'Mae Fah Luang University',
    campusNameTh: 'ม.แม่ฟ้าหลวง (เชียงราย)',
    region: 'north',
    regionLabel: 'ภาคเหนือ',
    province: 'เชียงราย',
    latitude: 20.0452,
    longitude: 99.8946,
    radiusMeters: 2400,
    emailDomains: ['lamduan.mfu.ac.th', 'mfu.ac.th'],
    website: 'https://www.mfu.ac.th',
    color: '#be123c',
    studentEstimate: 16500,
    topSearchKeywords: ['ลานดาว มฟล.', 'ศูนย์บรรณสาร มฟล.', 'สวนพฤกษศาสตร์ มฟล.', 'ตลาดฟ้าไทย หน้ามอ'],
    presets: [
      { name: 'ลานดาว & อาคารวันชัย ศิริชนะ มฟล.', lat: 20.0455, lng: 99.8942, category: 'chill' },
      { name: 'ศูนย์บรรณสารและสื่อการศึกษา มฟล.', lat: 20.0441, lng: 99.8955, category: 'study' },
      { name: 'ศูนย์กีฬามหาวิทยาลัยแม่ฟ้าหลวง', lat: 20.0478, lng: 99.8902, category: 'sports' },
    ],
    baselineScores: {
      studyDemand: 92,
      cafeCulture: 93,
      sportsActive: 91,
      nightlifeDining: 89,
      greenChill: 99,
      transitAccess: 84,
    },
  },
  {
    campusId: 'nu-phitsanulok',
    universityId: 'nu',
    shortCode: 'NU',
    nameTh: 'มหาวิทยาลัยนเรศวร',
    nameEn: 'Naresuan University',
    campusNameTh: 'ม.นเรศวร (พิษณุโลก)',
    region: 'north',
    regionLabel: 'ภาคเหนือ',
    province: 'พิษณุโลก',
    latitude: 16.7475,
    longitude: 100.1919,
    radiusMeters: 2200,
    emailDomains: ['nu.ac.th'],
    website: 'https://www.nu.ac.th',
    color: '#ea580c',
    studentEstimate: 23000,
    topSearchKeywords: ['สำนักหอสมุด มน.', 'อ่างเก็บน้ำ มน.', 'ประตู 4-5 ม.นเรศวร', 'อาคาร CITCOMS'],
    presets: [
      { name: 'สำนักหอสมุด มหาวิทยาลัยนเรศวร', lat: 16.7468, lng: 100.1928, category: 'study' },
      { name: 'สนามกีฬากลาง & สระว่ายน้ำ ม.นเรศวร', lat: 16.7435, lng: 100.1902, category: 'sports' },
      { name: 'โซนประตู 5 ม.นเรศวร (คาเฟ่ & ของกินนักศึกษา)', lat: 16.7508, lng: 100.1955, category: 'dining' },
    ],
    baselineScores: {
      studyDemand: 91,
      cafeCulture: 90,
      sportsActive: 90,
      nightlifeDining: 93,
      greenChill: 91,
      transitAccess: 86,
    },
  },
  {
    campusId: 'up-phayao',
    universityId: 'up',
    shortCode: 'UP',
    nameTh: 'มหาวิทยาลัยพะเยา',
    nameEn: 'University of Phayao',
    campusNameTh: 'ม.พะเยา',
    region: 'north',
    regionLabel: 'ภาคเหนือ',
    province: 'พะเยา',
    latitude: 19.0297,
    longitude: 99.8958,
    radiusMeters: 2300,
    emailDomains: ['up.ac.th'],
    website: 'https://www.up.ac.th',
    color: '#7e22ce',
    studentEstimate: 19500,
    topSearchKeywords: ['อาคาร PKY ม.พะเยา', 'ศูนย์บรรณสาร ม.พะเยา', 'หน้ามอพะเยา คาเฟ่'],
    presets: [
      { name: 'ศูนย์บรรณสารและการเรียนรู้ ม.พะเยา', lat: 19.0292, lng: 99.8965, category: 'study' },
      { name: 'สนามกีฬากลาง มหาวิทยาลัยพะเยา', lat: 19.0321, lng: 99.8938, category: 'sports' },
    ],
    baselineScores: {
      studyDemand: 89,
      cafeCulture: 88,
      sportsActive: 89,
      nightlifeDining: 90,
      greenChill: 96,
      transitAccess: 84,
    },
  },

  // ============================================================================
  // 4. ภาคตะวันออกเฉียงเหนือ / อีสาน (Northeastern Region)
  // ============================================================================
  {
    campusId: 'kku-khonkaen',
    universityId: 'kku',
    shortCode: 'KKU',
    nameTh: 'มหาวิทยาลัยขอนแก่น',
    nameEn: 'Khon Kaen University',
    campusNameTh: 'ม.ขอนแก่น (มอดินแดง)',
    region: 'northeast',
    regionLabel: 'ภาคตะวันออกเฉียงเหนือ (อีสาน)',
    province: 'ขอนแก่น',
    latitude: 16.4743,
    longitude: 102.8220,
    radiusMeters: 2800,
    emailDomains: ['kkumail.com', 'kku.ac.th'],
    website: 'https://www.kku.ac.th',
    color: '#b45309',
    studentEstimate: 38500,
    topSearchKeywords: ['บึงสีฐาน มข.', 'สำนักหอสมุด มข.', 'กังสดาล มข.', 'หลังมอ มข.', 'คอมเพล็กซ์ มข.', 'สนามกีฬา 50 ปี มข.'],
    presets: [
      { name: 'สำนักหอสมุด มหาวิทยาลัยขอนแก่น (KKU Library)', lat: 16.4747, lng: 102.8232, category: 'study' },
      { name: 'บึงสีฐาน มข. (Sithan Lake & Chill Zone)', lat: 16.4498, lng: 102.8135, category: 'chill' },
      { name: 'ศูนย์อาหารและบริการ 1 (คอมเพล็กซ์ มข.)', lat: 16.4762, lng: 102.8240, category: 'dining' },
      { name: 'สนามกีฬา 50 ปี มหาวิทยาลัยขอนแก่น', lat: 16.4698, lng: 102.8172, category: 'sports' },
      { name: 'โซนกังสดาล & หลังมอ มข. (คาเฟ่ & Co-working)', lat: 16.4585, lng: 102.8261, category: 'cafe' },
    ],
    baselineScores: {
      studyDemand: 96,
      cafeCulture: 96,
      sportsActive: 95,
      nightlifeDining: 98,
      greenChill: 97,
      transitAccess: 91,
    },
  },
  {
    campusId: 'sut-korat',
    universityId: 'sut',
    shortCode: 'SUT',
    nameTh: 'มหาวิทยาลัยเทคโนโลยีสุรนารี',
    nameEn: 'Suranaree University of Technology',
    campusNameTh: 'มทส. นครราชสีมา (โคราช)',
    region: 'northeast',
    regionLabel: 'ภาคตะวันออกเฉียงเหนือ (อีสาน)',
    province: 'นครราชสีมา',
    latitude: 14.8818,
    longitude: 102.0207,
    radiusMeters: 2600,
    emailDomains: ['g.sut.ac.th', 'sut.ac.th'],
    website: 'https://www.sut.ac.th',
    color: '#ea580c',
    studentEstimate: 17000,
    topSearchKeywords: ['บรรณสาร มทส.', 'อาคารสุรพัฒน์ 2', 'สุรเริงไชย (ยิม มทส.)', 'ประตู 1-4 มทส.'],
    presets: [
      { name: 'ศูนย์บรรณสารและสื่อการศึกษา มทส.', lat: 14.8812, lng: 102.0195, category: 'study' },
      { name: 'สถานกีฬาและสุขภาพ (อาคารสุรเริงไชย)', lat: 14.8855, lng: 102.0235, category: 'sports' },
      { name: 'อุทยานผีเสื้อและบึงพักผ่อน มทส.', lat: 14.8780, lng: 102.0170, category: 'chill' },
    ],
    baselineScores: {
      studyDemand: 92,
      cafeCulture: 89,
      sportsActive: 95,
      nightlifeDining: 91,
      greenChill: 95,
      transitAccess: 85,
    },
  },
  {
    campusId: 'msu-mahasarakham',
    universityId: 'msu',
    shortCode: 'MSU',
    nameTh: 'มหาวิทยาลัยมหาสารคาม',
    nameEn: 'Mahasarakham University',
    campusNameTh: 'มมส. ขามเรียง (ม.ใหม่)',
    region: 'northeast',
    regionLabel: 'ภาคตะวันออกเฉียงเหนือ (อีสาน)',
    province: 'มหาสารคาม',
    latitude: 16.2456,
    longitude: 103.2512,
    radiusMeters: 2200,
    emailDomains: ['msu.ac.th'],
    website: 'https://www.msu.ac.th',
    color: '#eab308',
    studentEstimate: 37000,
    topSearchKeywords: ['สำนักวิทยบริการ มมส.', 'ตลาดน้อย มมส.', 'ท่าขอนยาง คาเฟ่', 'อาคารพละ มมส.'],
    presets: [
      { name: 'สำนักวิทยบริการ (หอสมุด มมส.)', lat: 16.2461, lng: 103.2508, category: 'study' },
      { name: 'ตลาดน้อย มมส. & ลานกิจกรรม', lat: 16.2442, lng: 103.2528, category: 'dining' },
      { name: 'โซนท่าขอนยาง (คาเฟ่ & หอพักนักศึกษา)', lat: 16.2495, lng: 103.2560, category: 'cafe' },
    ],
    baselineScores: {
      studyDemand: 91,
      cafeCulture: 92,
      sportsActive: 90,
      nightlifeDining: 95,
      greenChill: 90,
      transitAccess: 86,
    },
  },
  {
    campusId: 'ubu-ubon',
    universityId: 'ubu',
    shortCode: 'UBU',
    nameTh: 'มหาวิทยาลัยอุบลราชธานี',
    nameEn: 'Ubon Ratchathani University',
    campusNameTh: 'ม.อุบลราชธานี (วารินชำราบ)',
    region: 'northeast',
    regionLabel: 'ภาคตะวันออกเฉียงเหนือ (อีสาน)',
    province: 'อุบลราชธานี',
    latitude: 15.1186,
    longitude: 104.9025,
    radiusMeters: 2200,
    emailDomains: ['ubu.ac.th'],
    website: 'https://www.ubu.ac.th',
    color: '#2563eb',
    studentEstimate: 18000,
    topSearchKeywords: ['อาคารข้อมูลท้องถิ่น (OAR UBU)', 'หนองอีเจม ม.อุบลฯ', 'ตลาดหน้ามออุบล'],
    presets: [
      { name: 'สำนักวิทยบริการ (OAR Library ม.อุบลฯ)', lat: 15.1190, lng: 104.9032, category: 'study' },
      { name: 'หนองอีเจม (แลนด์มาร์กพักผ่อน & วิ่งยามเย็น)', lat: 15.1172, lng: 104.9010, category: 'running' },
    ],
    baselineScores: {
      studyDemand: 89,
      cafeCulture: 88,
      sportsActive: 90,
      nightlifeDining: 91,
      greenChill: 94,
      transitAccess: 84,
    },
  },

  // ============================================================================
  // 5. ภาคตะวันออก และภาคกลาง/ตะวันตก (Eastern, Central & Western Regions)
  // ============================================================================
  {
    campusId: 'buu-bangsaen',
    universityId: 'buu',
    shortCode: 'BUU',
    nameTh: 'มหาวิทยาลัยบูรพา',
    nameEn: 'Burapha University (Bangsaen)',
    campusNameTh: 'ม.บูรพา (บางแสน ชลบุรี)',
    region: 'east',
    regionLabel: 'ภาคตะวันออก',
    province: 'ชลบุรี',
    latitude: 13.2816,
    longitude: 100.9242,
    radiusMeters: 2000,
    emailDomains: ['go.buu.ac.th', 'buu.ac.th'],
    website: 'https://www.buu.ac.th',
    color: '#ca8a04',
    studentEstimate: 26500,
    topSearchKeywords: ['สำนักหอสมุด ม.บูรพา', 'หาดวอนนภา บางแสน', 'ซอยสดใส หลังมอบูรพา', 'สนามกีฬาเชาวน์ มณีวงษ์'],
    presets: [
      { name: 'สำนักหอสมุด มหาวิทยาลัยบูรพา', lat: 13.2809, lng: 100.9248, category: 'study' },
      { name: 'สนามกีฬาเชาวน์ มณีวงษ์ ม.บูรพา', lat: 13.2835, lng: 100.9225, category: 'sports' },
      { name: 'ซอยสดใส & ถนนเนตรดี (คาเฟ่ & ของกินหลังมอ)', lat: 13.2792, lng: 100.9285, category: 'dining' },
      { name: 'หาดบางแสน & หาดวอนนภา (จุดชิลล์ริมทะเล)', lat: 13.2765, lng: 100.9162, category: 'chill' },
    ],
    baselineScores: {
      studyDemand: 92,
      cafeCulture: 98,
      sportsActive: 91,
      nightlifeDining: 98,
      greenChill: 96,
      transitAccess: 90,
    },
  },
  {
    campusId: 'su-sanamchandra',
    universityId: 'su',
    shortCode: 'SU',
    nameTh: 'มหาวิทยาลัยศิลปากร',
    nameEn: 'Silpakorn University (Sanam Chandra Palace Campus)',
    campusNameTh: 'ม.ศิลปากร พระราชวังสนามจันทร์ (นครปฐม)',
    region: 'central',
    regionLabel: 'ภาคกลางและตะวันตก',
    province: 'นครปฐม',
    latitude: 13.8189,
    longitude: 100.0417,
    radiusMeters: 1800,
    emailDomains: ['su.ac.th', 'silpakorn.edu'],
    website: 'https://www.su.ac.th',
    color: '#0d9488',
    studentEstimate: 18500,
    topSearchKeywords: ['สระแก้ว ม.ศิลปากร', 'หอสมุดสนามจันทร์', 'ยูเนี่ยน ศิลปากร', 'คาเฟ่หน้าม.ศิลปากร'],
    presets: [
      { name: 'สำนักหอสมุดกลาง ม.ศิลปากร สนามจันทร์', lat: 13.8195, lng: 100.0412, category: 'study' },
      { name: 'สระแก้ว & สะพานสระแก้ว ม.ศิลปากร', lat: 13.8182, lng: 100.0424, category: 'chill' },
      { name: 'ศูนย์กีฬา & ยิมเนเซียม ม.ศิลปากร', lat: 13.8211, lng: 100.0398, category: 'sports' },
    ],
    baselineScores: {
      studyDemand: 91,
      cafeCulture: 96,
      sportsActive: 88,
      nightlifeDining: 94,
      greenChill: 97,
      transitAccess: 87,
    },
  },
];

const CUSTOM_CAMPUSES_STORAGE_KEY = 'campusmate.custom_campuses.v1';
const CAMPUS_SEARCH_LOG_STORAGE_KEY = 'campusmate.campus_search_log.v1';

export function getAllUniversityCampuses(): UniversityCampusNode[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CAMPUSES_STORAGE_KEY);
    if (!raw) return NATIONWIDE_UNIVERSITY_CAMPUSES;
    const custom = JSON.parse(raw);
    if (!Array.isArray(custom)) return NATIONWIDE_UNIVERSITY_CAMPUSES;
    const existingIds = new Set(NATIONWIDE_UNIVERSITY_CAMPUSES.map((c) => c.campusId));
    const merged = [...NATIONWIDE_UNIVERSITY_CAMPUSES];
    for (const item of custom) {
      if (item && item.campusId && !existingIds.has(item.campusId)) {
        merged.push(item);
      }
    }
    return merged;
  } catch {
    return NATIONWIDE_UNIVERSITY_CAMPUSES;
  }
}

export function getCampusById(campusId?: string | null): UniversityCampusNode {
  const all = getAllUniversityCampuses();
  if (!campusId) return all[0];
  return all.find((c) => c.campusId === campusId) || all[0];
}

/**
 * Infers which university campus a spot belongs to using either explicit `campusId`
 * or coordinate proximity (`distance <= radiusMeters * 2.2`).
 */
export function resolveSpotCampus(spot: Record<string, any>): UniversityCampusNode {
  const all = getAllUniversityCampuses();
  if (spot?.campusId) {
    const matched = all.find((c) => c.campusId === spot.campusId);
    if (matched) return matched;
  }
  const lat = Number(spot?.latitude);
  const lng = Number(spot?.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    let closest = all[0];
    let minDistance = Infinity;
    for (const c of all) {
      const dist = haversineMeters(lat, lng, c.latitude, c.longitude);
      if (dist < minDistance) {
        minDistance = dist;
        closest = c;
      }
    }
    if (minDistance <= 18000) {
      return closest;
    }
  }
  return all[0];
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Records a user/admin search query under a specific campus so the system can analyze
 * search demand trends and recommend missing spot categories.
 */
export function recordCampusSearchQuery(campusId: string, rawQuery: string): void {
  const q = rawQuery.trim();
  if (q.length < 2) return;
  try {
    const raw = localStorage.getItem(CAMPUS_SEARCH_LOG_STORAGE_KEY);
    const store: Record<string, Record<string, number>> = raw ? JSON.parse(raw) : {};
    if (!store[campusId]) store[campusId] = {};
    store[campusId][q] = (store[campusId][q] || 0) + 1;
    localStorage.setItem(CAMPUS_SEARCH_LOG_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota issues
  }
}

function classifyKeywordCategory(keyword: string): 'cafe' | 'study' | 'sports' | 'dining' | 'chill' {
  const lower = keyword.toLowerCase();
  if (/คาเฟ่|กาแฟ|cafe|coffee|ชานม|เค้ก|bistro/i.test(lower)) return 'cafe';
  if (/หอสมุด|ห้องสมุด|อ่านหนังสือ|library|study|co-working|24|ตึก|อาคารเรียน|คณะ/i.test(lower)) return 'study';
  if (/สนาม|กีฬา|ยิม|ฟิตเนส|วิ่ง|สระว่ายน้ำ|แบด|บาส|บอล|stadium|gym/i.test(lower)) return 'sports';
  if (/โรงอาหาร|ตลาด|ของกิน|ร้านอาหาร|โรงช้าง|บาร์ใหม่|คอมเพล็กซ์|กาด|ซอย/i.test(lower)) return 'dining';
  return 'chill';
}

export function getCampusSearchKeywordMetrics(campus: UniversityCampusNode): SearchKeywordMetric[] {
  const counts = new Map<string, number>();

  // Seed with baseline intelligence for this university
  campus.topSearchKeywords.forEach((kw, idx) => {
    counts.set(kw, Math.max(25, 120 - idx * 16));
  });

  // Merge live recorded searches
  try {
    const raw = localStorage.getItem(CAMPUS_SEARCH_LOG_STORAGE_KEY);
    if (raw) {
      const store = JSON.parse(raw);
      const campusMap = store?.[campus.campusId] || {};
      for (const [kw, c] of Object.entries(campusMap)) {
        counts.set(kw, (counts.get(kw) || 15) + Number(c) * 12);
      }
    }
  } catch {}

  return Array.from(counts.entries())
    .map(([keyword, count], idx) => ({
      keyword,
      count,
      category: classifyKeywordCategory(keyword),
      trend: (count >= 95 ? 'hot' : idx % 2 === 0 ? 'rising' : 'steady') as 'hot' | 'rising' | 'steady',
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
}

// ============================================================================
// Live University Data APIs (Hipolabs .ac.th Registry + OSM Nominatim + Wikipedia)
// ============================================================================
let cachedHipolabsThaiList: HipolabsUniversityRecord[] | null = null;

/**
 * Fetches official Thai universities and `.ac.th` domains from the Hipolabs Global University Domains dataset
 * hosted on GitHub Raw HTTPS CDN.
 */
export async function fetchHipolabsThaiUniversities(): Promise<HipolabsUniversityRecord[]> {
  if (cachedHipolabsThaiList) return cachedHipolabsThaiList;
  try {
    const res = await fetch(
      'https://raw.githubusercontent.com/Hipo/university-domains-list/master/world_universities_and_domains.json',
    );
    if (!res.ok) return [];
    const all = await res.json();
    if (!Array.isArray(all)) return [];
    const thai = all.filter(
      (u: any) =>
        u?.alpha_two_code === 'TH' ||
        u?.country === 'Thailand' ||
        (Array.isArray(u?.domains) && u.domains.some((d: string) => d.endsWith('.ac.th') || d.endsWith('.th'))),
    );
    cachedHipolabsThaiList = thai;
    return thai;
  } catch {
    return [];
  }
}

function inferRegionFromCoordinates(lat: number, lng: number, provinceText = ''): {
  region: ThaiRegion;
  regionLabel: string;
} {
  const p = provinceText.toLowerCase();
  if (/กรุงเทพ|ปทุมธานี|นนทบุรี|สมุทรปราการ|นครปฐม|สมุทรสาคร|bangkok|pathum|nonthaburi|salaya/i.test(p)) {
    return { region: 'bangkok', regionLabel: 'กรุงเทพฯ และปริมณฑล' };
  }
  if (lat < 11.2) {
    return { region: 'south', regionLabel: 'ภาคใต้' };
  }
  if (lat >= 16.8 && lng < 101.3) {
    return { region: 'north', regionLabel: 'ภาคเหนือ' };
  }
  if (lng >= 101.4 && lat >= 14.1) {
    return { region: 'northeast', regionLabel: 'ภาคตะวันออกเฉียงเหนือ (อีสาน)' };
  }
  if (lng >= 100.85 && lat >= 12.4 && lat < 14.1) {
    return { region: 'east', regionLabel: 'ภาคตะวันออก' };
  }
  return { region: 'central', regionLabel: 'ภาคกลางและตะวันตก' };
}

/**
 * Searches any university or campus across Thailand using OpenStreetMap Nominatim + Hipolabs Registry + Thai Wikipedia API.
 */
export async function searchThaiUniversitiesFromAPI(query: string): Promise<LiveDiscoveredUniversity[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const [osmRes, hipoList] = await Promise.all([
    fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=th&q=${encodeURIComponent(
        q.includes('มหาวิทยาลัย') || q.toLowerCase().includes('university') || q.includes('สถาบัน')
          ? q
          : `มหาวิทยาลัย${q}`,
      )}&limit=8&addressdetails=1&extratags=1&namedetails=1&accept-language=th,en`,
    ).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetchHipolabsThaiUniversities(),
  ]);

  const results: LiveDiscoveredUniversity[] = [];
  const seen = new Set<string>();

  if (Array.isArray(osmRes)) {
    for (const item of osmRes) {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const nameTh =
        item.namedetails?.['name:th'] ||
        item.name ||
        String(item.display_name || '').split(',')[0] ||
        q;
      const nameEn =
        item.namedetails?.['name:en'] ||
        item.namedetails?.int_name ||
        nameTh;

      const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const addr = item.address || {};
      const province = addr.province || addr.state || addr.city || addr.town || 'ประเทศไทย';
      const reg = inferRegionFromCoordinates(lat, lng, `${province} ${item.display_name || ''}`);

      // Match against Hipolabs domain registry
      const matchedHipo = hipoList.find((h) => {
        const hName = h.name.toLowerCase();
        const nEn = String(nameEn).toLowerCase();
        return (nEn.length > 4 && hName.includes(nEn)) || (hName.length > 4 && nEn.includes(hName));
      });

      const websiteFromTag = item.extratags?.website || item.extratags?.['contact:website'] || '';
      const domainFromWeb = websiteFromTag
        .replace(/^https?:\/\/(www\.)?/i, '')
        .split('/')[0]
        .trim();

      const emailDomains = Array.from(
        new Set([
          ...(matchedHipo?.domains || []),
          ...(domainFromWeb.endsWith('.ac.th') ? [domainFromWeb] : []),
        ]),
      );

      results.push({
        id: `uni-${Math.abs(Math.round(lat * 1000))}-${Math.abs(Math.round(lng * 1000))}`,
        nameTh: String(nameTh).trim(),
        nameEn: matchedHipo?.name || String(nameEn).trim(),
        province: String(province).replace(/^จังหวัด/, '').trim(),
        region: reg.region,
        regionLabel: reg.regionLabel,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        emailDomains: emailDomains.length > 0 ? emailDomains : ['ac.th'],
        website: matchedHipo?.web_pages?.[0] || websiteFromTag || 'https://www.mhesi.go.th',
        summary: String(item.display_name || '').split(',').slice(0, 4).join(' · '),
        source: matchedHipo ? 'osm+hipolabs' : 'osm',
      });
    }
  }

  return results;
}

/**
 * Adds a newly discovered university/campus from the API into the active nationwide campus list.
 */
export function registerCustomUniversityCampus(uni: LiveDiscoveredUniversity): UniversityCampusNode {
  const slug = uni.nameEn
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18) || `campus-${Date.now().toString(36)}`;

  const node: UniversityCampusNode = {
    campusId: `${slug}-${Math.abs(Math.round(uni.latitude * 100))}`,
    universityId: slug,
    shortCode: slug.slice(0, 6).toUpperCase(),
    nameTh: uni.nameTh,
    nameEn: uni.nameEn,
    campusNameTh: `${uni.nameTh} (${uni.province})`,
    region: uni.region,
    regionLabel: uni.regionLabel,
    province: uni.province,
    latitude: uni.latitude,
    longitude: uni.longitude,
    radiusMeters: 2000,
    emailDomains: uni.emailDomains.length > 0 ? uni.emailDomains : ['ac.th'],
    website: uni.website,
    color: '#0ea5e9',
    studentEstimate: 12000,
    topSearchKeywords: [
      `หอสมุด ${uni.nameTh}`,
      `คาเฟ่รอบ ${uni.nameTh}`,
      `สนามกีฬา ${uni.nameTh}`,
      `โรงอาหารกลาง ${uni.nameTh}`,
    ],
    presets: [
      { name: `จุดศูนย์กลาง ${uni.nameTh}`, lat: uni.latitude, lng: uni.longitude, category: 'study' },
    ],
    baselineScores: {
      studyDemand: 88,
      cafeCulture: 86,
      sportsActive: 85,
      nightlifeDining: 87,
      greenChill: 89,
      transitAccess: 84,
    },
    isCustomFromApi: true,
  };

  try {
    const raw = localStorage.getItem(CUSTOM_CAMPUSES_STORAGE_KEY);
    const list: UniversityCampusNode[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((c) => c.campusId !== node.campusId);
    filtered.push(node);
    localStorage.setItem(CUSTOM_CAMPUSES_STORAGE_KEY, JSON.stringify(filtered));
  } catch {}

  return node;
}

/**
 * Analyzes a university campus area by combining:
 * 1. Saved spots in the database for this campus
 * 2. Live Overpass QL spatial POI scan around the campus coordinates
 * 3. Thai Wikipedia API summary & emblem/photo lookup
 * 4. Search keyword demand intelligence
 */
export async function analyzeCampusAreaFromSearchAndMap(
  campus: UniversityCampusNode,
  allSavedSpots: Record<string, any>[],
  discoveredMapPlaces: { category: string }[] = [],
): Promise<CampusAreaIntelligenceReport> {
  const campusSpots = allSavedSpots.filter((s) => resolveSpotCampus(s).campusId === campus.campusId);

  const counts = {
    cafe: 0,
    study: 0,
    sports: 0,
    dining: 0,
    chill: 0,
    total: 0,
  };

  for (const s of [...campusSpots, ...discoveredMapPlaces]) {
    const cat = String(s.category || 'chill');
    if (cat === 'cafe') counts.cafe++;
    else if (cat === 'study') counts.study++;
    else if (cat === 'sports' || cat === 'gym' || cat === 'running') counts.sports++;
    else if (cat === 'dining') counts.dining++;
    else counts.chill++;
    counts.total++;
  }

  // Enrich with Wikipedia summary & thumbnail if available
  let wikipediaSummary: string | undefined;
  let wikipediaImage: string | undefined;
  try {
    const wikiUrl =
      `https://th.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages&exintro=1&explaintext=1&piprop=thumbnail&pithumbsize=400` +
      `&titles=${encodeURIComponent(campus.nameTh)}&format=json&origin=*`;
    const res = await fetch(wikiUrl);
    if (res.ok) {
      const data = await res.json();
      const pages = data?.query?.pages || {};
      const firstPage: any = Object.values(pages)[0];
      if (firstPage && firstPage.pageid) {
        if (firstPage.extract) {
          wikipediaSummary = String(firstPage.extract).slice(0, 280) + (firstPage.extract.length > 280 ? '...' : '');
        }
        if (firstPage.thumbnail?.source) {
          wikipediaImage = firstPage.thumbnail.source;
        }
      }
    }
  } catch {}

  const topSearchKeywords = getCampusSearchKeywordMetrics(campus);

  // Compute dynamic scores blending baseline + live POI coverage
  const boost = (base: number, count: number) => Math.min(100, Math.round(base + Math.min(8, count * 1.5)));
  const scores: CampusLifestyleScores = {
    studyDemand: boost(campus.baselineScores.studyDemand, counts.study),
    cafeCulture: boost(campus.baselineScores.cafeCulture, counts.cafe),
    sportsActive: boost(campus.baselineScores.sportsActive, counts.sports),
    nightlifeDining: boost(campus.baselineScores.nightlifeDining, counts.dining),
    greenChill: boost(campus.baselineScores.greenChill, counts.chill),
    transitAccess: campus.baselineScores.transitAccess,
  };

  const recommendations: string[] = [];
  if (counts.study < 3) {
    recommendations.push(
      `📚 นักศึกษาในพื้นที่ ${campus.campusNameTh} ค้นหาโซนอ่านหนังสือและหอสมุดสูง (${scores.studyDemand}/100) แนะนำให้กดสแกนดึง "ห้องสมุด & อาคารเรียน" เพิ่มเข้าแอป`,
    );
  }
  if (counts.cafe < 3) {
    recommendations.push(
      `☕ ความต้องการคาเฟ่และ Co-working รอบ ${campus.campusNameTh} อยู่ที่ ${scores.cafeCulture}/100 แนะนำให้ดึงคาเฟ่รอบแคมปัสจากแผนที่เพิ่ม`,
    );
  }
  if (counts.sports < 2) {
    recommendations.push(
      `🏟️ นักศึกษาสายสุขภาพค้นหาสนามกีฬาและลู่วิ่ง (${scores.sportsActive}/100) แนะนำให้ปักหมุดสนามกีฬากลางและฟิตเนสประจำวิทยาเขต`,
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      `✅ พื้นที่ ${campus.campusNameTh} มีจุดนัดพบครอบคลุมทั้งอ่านหนังสือ คาเฟ่ และกีฬาแล้ว สามารถอัปเดตรูปภาพ R2 ให้ครบทุกจุดเพื่อเพิ่มอัตราการนัดพบ`,
    );
  }

  return {
    campusId: campus.campusId,
    campusName: campus.campusNameTh,
    analyzedAt: Date.now(),
    poiCounts: counts,
    savedSpotsCount: campusSpots.length,
    scores,
    topSearchKeywords,
    recommendations,
    wikipediaSummary,
    wikipediaImage,
  };
}

// ============================================================================
// 4. Multi-University Student ID -> Faculty & Campus Decoder (Admin & Mobile Parity)
// ============================================================================

export interface UniversityStudentIdRule {
  universityId: string;
  universityName: string;
  domains: string[];
  formatPattern: string;
  exampleEmail: string;
  facultySlice: [number, number];
  campusSlice?: [number, number] | null;
  campusByCode?: Record<string, string>;
  campusByFacultyCode?: Record<string, string>;
  defaultCampus?: string;
  facultyByCode: Record<string, string>;
}

export const UNIVERSITY_STUDENT_ID_RULES_WEB: Record<string, UniversityStudentIdRule> = {
  psu: {
    universityId: 'psu',
    universityName: 'มหาวิทยาลัยสงขลานครินทร์ (PSU)',
    domains: ['psu.ac.th', 'email.psu.ac.th'],
    formatPattern: 'YY 1 FF XXXXX (10 หลัก: 1-2=ปี พ.ศ., 4-5=รหัสคณะตาม myTCAS; วิทยาเขตดูจากรหัสคณะ)',
    exampleEmail: '6710210317@psu.ac.th',
    campusSlice: null,
    facultySlice: [3, 5],
    campusByFacultyCode: {
      '01': 'วิทยาเขตหาดใหญ่',
      '02': 'วิทยาเขตหาดใหญ่',
      '03': 'วิทยาเขตหาดใหญ่',
      '04': 'วิทยาเขตหาดใหญ่',
      '05': 'วิทยาเขตหาดใหญ่',
      '06': 'วิทยาเขตหาดใหญ่',
      '07': 'วิทยาเขตหาดใหญ่',
      '08': 'วิทยาเขตหาดใหญ่',
      '09': 'วิทยาเขตหาดใหญ่',
      '10': 'วิทยาเขตหาดใหญ่',
      '11': 'วิทยาเขตหาดใหญ่',
      '12': 'วิทยาเขตหาดใหญ่',
      '13': 'วิทยาเขตหาดใหญ่',
      '14': 'วิทยาเขตหาดใหญ่',
      '15': 'วิทยาเขตหาดใหญ่',
      '16': 'วิทยาเขตหาดใหญ่',
      '18': 'วิทยาเขตปัตตานี',
      '19': 'วิทยาเขตปัตตานี',
      '20': 'วิทยาเขตปัตตานี',
      '21': 'วิทยาเขตปัตตานี',
      '22': 'วิทยาเขตปัตตานี',
      '23': 'วิทยาเขตปัตตานี',
      '24': 'วิทยาเขตปัตตานี',
      '25': 'วิทยาเขตปัตตานี',
      '26': 'วิทยาเขตภูเก็ต',
      '27': 'วิทยาเขตภูเก็ต',
      '28': 'วิทยาเขตภูเก็ต',
      '29': 'วิทยาเขตภูเก็ต',
      '30': 'วิทยาเขตสุราษฎร์ธานี',
      '31': 'วิทยาเขตสุราษฎร์ธานี',
      '33': 'วิทยาเขตสุราษฎร์ธานี',
      '34': 'วิทยาเขตตรัง',
    },
    facultyByCode: {
      '01': 'คณะวิศวกรรมศาสตร์',
      '02': 'คณะวิทยาศาสตร์',
      '03': 'คณะแพทยศาสตร์',
      '04': 'คณะพยาบาลศาสตร์',
      '05': 'คณะวิทยาการจัดการ',
      '06': 'คณะทรัพยากรธรรมชาติ',
      '07': 'คณะเภสัชศาสตร์',
      '08': 'คณะทันตแพทยศาสตร์',
      '09': 'คณะอุตสาหกรรมเกษตร',
      '10': 'คณะศิลปศาสตร์',
      '11': 'คณะนิติศาสตร์',
      '12': 'คณะเศรษฐศาสตร์',
      '13': 'คณะการแพทย์แผนไทย',
      '14': 'คณะเทคนิคการแพทย์',
      '15': 'วิทยาลัยนานาชาติ',
      '16': 'คณะสัตวแพทยศาสตร์',
      '18': 'คณะศึกษาศาสตร์',
      '19': 'คณะวิทยาศาสตร์และเทคโนโลยี',
      '20': 'คณะมนุษยศาสตร์และสังคมศาสตร์',
      '21': 'คณะวิทยาการอิสลาม',
      '22': 'คณะศิลปกรรมศาสตร์',
      '23': 'คณะวิทยาการสื่อสาร',
      '24': 'คณะรัฐศาสตร์',
      '25': 'คณะพยาบาลศาสตร์',
      '26': 'คณะการบริการและการท่องเที่ยว',
      '27': 'คณะวิเทศศึกษา',
      '28': 'คณะเทคโนโลยีและสิ่งแวดล้อม',
      '29': 'วิทยาลัยการคอมพิวเตอร์',
      '30': 'คณะวิทยาศาสตร์และเทคโนโลยีอุตสาหกรรม',
      '31': 'คณะศิลปศาสตร์และวิทยาการจัดการ',
      '33': 'คณะนวัตกรรมการเกษตร ประมง และอาหาร',
      '34': 'คณะพาณิชยศาสตร์และการจัดการ',
      '35': 'คณะสถาปัตยกรรมศาสตร์',
    },
  },
  cu: {
    universityId: 'cu',
    universityName: 'จุฬาลงกรณ์มหาวิทยาลัย (CU)',
    domains: ['student.chula.ac.th', 'chula.ac.th'],
    formatPattern: 'YY L XXXXX FF (10 หลัก: 1-2=ปี พ.ศ., 9-10 ท้ายรหัส=รหัสคณะ)',
    exampleEmail: '6730012321@student.chula.ac.th',
    campusSlice: null,
    facultySlice: [8, 10],
    defaultCampus: 'สามย่าน (ปทุมวัน)',
    facultyByCode: {
      '21': 'คณะวิศวกรรมศาสตร์',
      '22': 'คณะอักษรศาสตร์',
      '23': 'คณะวิทยาศาสตร์',
      '24': 'คณะรัฐศาสตร์',
      '25': 'คณะสถาปัตยกรรมศาสตร์',
      '26': 'คณะพาณิชยศาสตร์และการบัญชี',
      '27': 'คณะครุศาสตร์',
      '28': 'คณะนิเทศศาสตร์',
      '29': 'คณะเศรษฐศาสตร์',
      '30': 'คณะแพทยศาสตร์',
      '31': 'คณะสัตวแพทยศาสตร์',
      '32': 'คณะทันตแพทยศาสตร์',
      '33': 'คณะเภสัชศาสตร์',
      '34': 'คณะนิติศาสตร์',
      '35': 'คณะศิลปกรรมศาสตร์',
      '36': 'คณะพยาบาลศาสตร์',
      '37': 'คณะสหเวชศาสตร์',
      '38': 'คณะจิตวิทยา',
      '39': 'คณะวิทยาศาสตร์การกีฬา',
      '40': 'สำนักวิชาทรัพยากรการเกษตร',
      '56': 'สถาบันนวัตกรรมบูรณาการ (BAScii)',
    },
  },
  tu: {
    universityId: 'tu',
    universityName: 'มหาวิทยาลัยธรรมศาสตร์ (TU)',
    domains: ['dome.tu.ac.th', 'tu.ac.th'],
    formatPattern: 'YY FF XXXXXX (10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)',
    exampleEmail: '6701012345@dome.tu.ac.th',
    campusSlice: null,
    facultySlice: [2, 4],
    defaultCampus: 'ศูนย์รังสิต / ท่าพระจันทร์',
    facultyByCode: {
      '01': 'คณะนิติศาสตร์',
      '02': 'คณะพาณิชยศาสตร์และการบัญชี',
      '03': 'คณะรัฐศาสตร์',
      '04': 'คณะเศรษฐศาสตร์',
      '05': 'คณะสังคมสงเคราะห์ศาสตร์',
      '06': 'คณะศิลปศาสตร์',
      '07': 'คณะวารสารศาสตร์และสื่อสารมวลชน',
      '08': 'คณะสังคมวิทยาและมานุษยวิทยา',
      '09': 'คณะวิทยาศาสตร์และเทคโนโลยี',
      '10': 'คณะวิศวกรรมศาสตร์',
      '11': 'คณะแพทยศาสตร์',
      '12': 'คณะสหเวชศาสตร์',
      '13': 'คณะทันตแพทยศาสตร์',
      '14': 'คณะพยาบาลศาสตร์',
      '15': 'คณะศิลปกรรมศาสตร์',
      '16': 'คณะสถาปัตยกรรมศาสตร์และการผังเมือง',
      '17': 'คณะสาธารณสุขศาสตร์',
      '18': 'คณะเภสัชศาสตร์',
      '19': 'คณะวิทยาการเรียนรู้และศึกษาศาสตร์',
      '22': 'สถาบันเทคโนโลยีนานาชาติสิรินธร (SIIT)',
      '23': 'วิทยาลัยนวัตกรรม (CITU)',
      '27': 'วิทยาลัยนานาชาติปรีดี พนมยงค์ (PBIC)',
      '28': 'วิทยาลัยโลกคดีศึกษา (GSSE)',
      '29': 'วิทยาลัยแพทยศาสตร์นานาชาติจุฬาภรณ์',
      '30': 'วิทยาลัยพัฒนศาสตร์ ป๋วย อึ๊งภากรณ์',
    },
  },
  cmu: {
    universityId: 'cmu',
    universityName: 'มหาวิทยาลัยเชียงใหม่ (CMU)',
    domains: ['cmu.ac.th'],
    formatPattern: 'YY FF XXXXX (9–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)',
    exampleEmail: '670610123@cmu.ac.th',
    campusSlice: null,
    facultySlice: [2, 4],
    defaultCampus: 'สวนสัก (เชิงดอยสุเทพ)',
    facultyByCode: {
      '01': 'คณะมนุษยศาสตร์',
      '02': 'คณะศึกษาศาสตร์',
      '03': 'คณะวิจิตรศิลป์',
      '04': 'คณะสังคมศาสตร์',
      '05': 'คณะวิทยาศาสตร์',
      '06': 'คณะวิศวกรรมศาสตร์',
      '07': 'คณะแพทยศาสตร์',
      '08': 'คณะเกษตรศาสตร์',
      '09': 'คณะทันตแพทยศาสตร์',
      '10': 'คณะเภสัชศาสตร์',
      '11': 'คณะเทคนิคการแพทย์',
      '12': 'คณะพยาบาลศาสตร์',
      '13': 'คณะอุตสาหกรรมเกษตร',
      '14': 'คณะสัตวแพทยศาสตร์',
      '15': 'คณะบริหารธุรกิจ',
      '16': 'คณะเศรษฐศาสตร์',
      '17': 'คณะสถาปัตยกรรมศาสตร์',
      '18': 'คณะการสื่อสารมวลชน',
      '19': 'คณะรัฐศาสตร์และรัฐประศาสนศาสตร์',
      '20': 'คณะนิติศาสตร์',
      '21': 'วิทยาลัยศิลปะ สื่อ และเทคโนโลยี (CAMT)',
      '24': 'วิทยาลัยนานาชาตินวัตกรรมดิจิทัล',
    },
  },
  ku: {
    universityId: 'ku',
    universityName: 'มหาวิทยาลัยเกษตรศาสตร์ (KU)',
    domains: ['ku.th', 'ku.ac.th'],
    formatPattern: 'YY C FF XXXXX (10 หลัก: 1-2=ปี พ.ศ., 3=วิทยาเขต, 4-5=รหัสคณะ)',
    exampleEmail: '6710512345@ku.th',
    campusSlice: [2, 3],
    facultySlice: [3, 5],
    campusByCode: {
      '1': 'วิทยาเขตบางเขน',
      '2': 'วิทยาเขตกำแพงแสน',
      '3': 'วิทยาเขตศรีราชา',
      '4': 'วิทยาเขตเฉลิมพระเกียรติ จ.สกลนคร',
    },
    facultyByCode: {
      '01': 'คณะเกษตร',
      '02': 'คณะประมง',
      '03': 'คณะวนศาสตร์',
      '04': 'คณะวิทยาศาสตร์',
      '05': 'คณะวิศวกรรมศาสตร์',
      '06': 'คณะศึกษาศาสตร์',
      '07': 'คณะเศรษฐศาสตร์',
      '08': 'คณะสังคมศาสตร์',
      '09': 'คณะสัตวแพทยศาสตร์',
      '10': 'คณะอุตสาหกรรมเกษตร',
      '11': 'คณะมนุษยศาสตร์',
      '12': 'คณะบริหารธุรกิจ',
      '13': 'คณะเทคนิคการสัตวแพทย์',
      '14': 'คณะสถาปัตยกรรมศาสตร์',
      '15': 'คณะสิ่งแวดล้อม',
      '16': 'วิทยาลัยบูรณาการศาสตร์',
      '34': 'คณะแพทยศาสตร์',
      '36': 'คณะพยาบาลศาสตร์',
      '37': 'คณะเภสัชศาสตร์',
    },
  },
  kku: {
    universityId: 'kku',
    universityName: 'มหาวิทยาลัยขอนแก่น (KKU)',
    domains: ['kkumail.com', 'kku.ac.th'],
    formatPattern: 'YY L FF XXXXX (10 หลัก: 1-2=ปี พ.ศ., 4-5=รหัสคณะ)',
    exampleEmail: '6730412345@kkumail.com',
    campusSlice: null,
    facultySlice: [3, 5],
    defaultCampus: 'มอดินแดง (ขอนแก่น)',
    facultyByCode: {
      '02': 'คณะวิทยาศาสตร์',
      '03': 'คณะเกษตรศาสตร์',
      '04': 'คณะวิศวกรรมศาสตร์',
      '05': 'คณะศึกษาศาสตร์',
      '06': 'คณะพยาบาลศาสตร์',
      '07': 'คณะแพทยศาสตร์',
      '08': 'คณะมนุษยศาสตร์และสังคมศาสตร์',
      '09': 'คณะเทคนิคการแพทย์',
      '11': 'คณะสาธารณสุขศาสตร์',
      '13': 'คณะทันตแพทยศาสตร์',
      '15': 'คณะเภสัชศาสตร์',
      '16': 'คณะเทคโนโลยี',
      '18': 'คณะสัตวแพทยศาสตร์',
      '20': 'คณะสถาปัตยกรรมศาสตร์',
      '21': 'คณะบริหารธุรกิจและการบัญชี',
      '22': 'คณะศิลปกรรมศาสตร์',
      '27': 'คณะนิติศาสตร์',
      '29': 'วิทยาลัยนานาชาติ',
      '32': 'คณะเศรษฐศาสตร์',
      '38': 'วิทยาลัยการคอมพิวเตอร์',
      '45': 'คณะสหวิทยาการ',
    },
  },
  kmitl: {
    universityId: 'kmitl',
    universityName: 'สจล. ลาดกระบัง (KMITL)',
    domains: ['kmitl.ac.th'],
    formatPattern: 'YY FF XXXX (8–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)',
    exampleEmail: '67011234@kmitl.ac.th',
    campusSlice: null,
    facultySlice: [2, 4],
    defaultCampus: 'ลาดกระบัง',
    facultyByCode: {
      '01': 'คณะวิศวกรรมศาสตร์',
      '02': 'คณะสถาปัตยกรรมศาสตร์ ศิลปะและการออกแบบ',
      '03': 'คณะครุศาสตร์อุตสาหกรรมและเทคโนโลยี',
      '04': 'คณะเทคโนโลยีการเกษตร',
      '05': 'คณะวิทยาศาสตร์',
      '07': 'คณะเทคโนโลยีสารสนเทศ (IT)',
      '08': 'คณะอุตสาหกรรมอาหาร',
      '10': 'คณะบริหารธุรกิจ (KBS)',
      '13': 'วิทยาลัยอุตสาหกรรมการบินนานาชาติ',
      '14': 'คณะศิลปศาสตร์',
      '15': 'คณะแพทยศาสตร์',
      '16': 'วิทยาลัยวิศวกรรมสังคีต',
      '17': 'คณะทันตแพทยศาสตร์',
    },
  },
  mu: {
    universityId: 'mu',
    universityName: 'มหาวิทยาลัยมหิดล (MU)',
    domains: ['student.mahidol.ac.th', 'mahidol.ac.th'],
    formatPattern: 'YY FF XXX (7 หลัก: 1-2=ปี พ.ศ.; รหัสคณะยังยืนยันไม่ได้ จึงไม่เดาคณะ)',
    exampleEmail: '6705123@student.mahidol.ac.th',
    campusSlice: null,
    facultySlice: [2, 4],
    defaultCampus: 'ศาลายา / พญาไท',
    facultyByCode: {},
  },
};

// v2: faculty codes moved to each university's myTCAS codes (2026-10-30), so
// rules edited against the old tables are not reapplied.
const CUSTOM_STUDENT_ID_RULES_STORAGE_KEY = 'campusmate_custom_student_id_rules_v2';

export function getStudentIdRulesMap(): Record<string, UniversityStudentIdRule> {
  const base: Record<string, UniversityStudentIdRule> = JSON.parse(
    JSON.stringify(UNIVERSITY_STUDENT_ID_RULES_WEB),
  );
  if (typeof window === 'undefined') return base;
  try {
    const raw = localStorage.getItem(CUSTOM_STUDENT_ID_RULES_STORAGE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw);
    if (saved && typeof saved === 'object') {
      for (const [k, v] of Object.entries(saved)) {
        if (v && typeof v === 'object') {
          base[k] = v as UniversityStudentIdRule;
        }
      }
    }
  } catch {}
  return base;
}

export function saveAllStudentIdRulesMap(nextMap: Record<string, UniversityStudentIdRule>) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_STUDENT_ID_RULES_STORAGE_KEY, JSON.stringify(nextMap));
  } catch {}
}

export function saveStudentIdRule(rule: UniversityStudentIdRule): Record<string, UniversityStudentIdRule> {
  const map = getStudentIdRulesMap();
  map[rule.universityId] = rule;
  saveAllStudentIdRulesMap(map);
  return map;
}

export function resetStudentIdRulesToDefault(): Record<string, UniversityStudentIdRule> {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(CUSTOM_STUDENT_ID_RULES_STORAGE_KEY);
    } catch {}
  }
  return JSON.parse(JSON.stringify(UNIVERSITY_STUDENT_ID_RULES_WEB));
}

export function decodeStudentIdForAdmin(
  input: string,
  fallbackUniversityId = 'psu',
  rulesOverride?: Record<string, UniversityStudentIdRule>,
) {
  const rulesMap = rulesOverride || getStudentIdRulesMap();
  const raw = String(input || '').trim().toLowerCase();
  const [localPart, domainPart] = raw.includes('@') ? raw.split('@') : [raw, ''];
  let rule = rulesMap[fallbackUniversityId] || rulesMap.psu || UNIVERSITY_STUDENT_ID_RULES_WEB.psu;
  if (domainPart) {
    const matched = Object.values(rulesMap).find((r) =>
      r.domains.some((d) => domainPart === d || domainPart.endsWith(`.${d}`)),
    );
    if (matched) rule = matched;
  }

  const digits = localPart.replace(/\D/g, '');
  if (digits.length < 7) {
    return {
      valid: false,
      studentId: digits,
      universityName: rule.universityName,
      yearLabel: '',
      shortYearLabel: '',
      facultyCode: '',
      facultyName: '',
      matchedFacultyName: '',
      campusName: rule.defaultCampus || '',
      rule,
    };
  }

  const currentBuddhistCode = (new Date().getFullYear() + 543) % 100;
  const admissionCode = Number(digits.slice(0, 2));
  const diff = currentBuddhistCode - admissionCode;
  const shortYearLabel = diff >= 0 && diff <= 5 ? `ชั้นปีที่ ${diff + 1}` : '';
  const yearLabel =
    diff >= 0 && diff <= 5
      ? `ชั้นปีที่ ${diff + 1} (รหัสรุ่น ${digits.slice(0, 2)})`
      : `รหัสรุ่น ${digits.slice(0, 2)}`;

  const [fStart, fEnd] = rule.facultySlice;
  const facultyCode = digits.length >= fEnd ? digits.slice(fStart, fEnd) : '';
  const matchedFacultyName = rule.facultyByCode[facultyCode] || '';
  const facultyName =
    matchedFacultyName || 'ไม่พบรหัสคณะในตารางมาตรฐาน (แก้ไข/เพิ่มรหัสคณะได้ในตารางด้านล่าง)';

  let campusName = rule.campusByFacultyCode?.[facultyCode] || rule.defaultCampus || '';
  if (rule.campusSlice && rule.campusByCode) {
    const [cStart, cEnd] = rule.campusSlice;
    const cCode = digits.slice(cStart, cEnd);
    campusName = rule.campusByCode[cCode] ? `${rule.campusByCode[cCode]}` : '';
  }

  return {
    valid: true,
    studentId: digits,
    universityName: rule.universityName,
    yearLabel,
    shortYearLabel,
    facultyCode,
    facultyName,
    matchedFacultyName,
    campusName,
    rule,
  };
}

/**
 * Resolves a user's Student ID, Faculty, Academic Year, and Campus from either
 * their saved profile fields OR automatically decoded from their university email / student ID.
 */
export function resolveUserAcademicFromEmailOrProfile(accountOrRow: Record<string, any>) {
  const rawProfile = accountOrRow?.profile || {};
  const email = String(
    rawProfile.campusEmail || accountOrRow?.campusEmail || accountOrRow?.email || '',
  )
    .trim()
    .toLowerCase();
  const savedStudentId = String(rawProfile.studentId || accountOrRow?.studentId || '').trim();
  const savedFaculty = String(rawProfile.faculty || accountOrRow?.faculty || '').trim();
  const savedYear = String(rawProfile.year || accountOrRow?.year || '').trim();
  const savedCampus = String(rawProfile.campus || accountOrRow?.campus || '').trim();

  const decodeInput = email.includes('@') && /^\d{7,13}@/.test(email)
    ? email
    : savedStudentId && email.includes('@')
      ? `${savedStudentId}@${email.split('@')[1]}`
      : email || savedStudentId;

  const decoded = decodeStudentIdForAdmin(decodeInput);
  const studentId = savedStudentId || (decoded.valid ? decoded.studentId : '');
  const faculty = savedFaculty || decoded.matchedFacultyName || '';
  const year = savedYear || decoded.shortYearLabel || '';
  const campus = savedCampus || decoded.campusName || '';

  return {
    studentId,
    faculty,
    facultyCode: decoded.facultyCode || '',
    year,
    campus,
    universityName: decoded.universityName || '',
    isAutoDecodedFaculty: !savedFaculty && Boolean(decoded.matchedFacultyName),
    isAutoDecodedStudentId: !savedStudentId && Boolean(decoded.valid && decoded.studentId),
    decoded,
  };
}
