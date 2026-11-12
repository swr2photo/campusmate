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
  {
    "campusId": "psu-hatyai",
    "universityId": "psu",
    "shortCode": "PSU",
    "nameTh": "มหาวิทยาลัยสงขลานครินทร์",
    "nameEn": "Prince of Songkla University (Hat Yai Campus)",
    "campusNameTh": "ม.อ. หาดใหญ่ (สงขลา)",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "สงขลา",
    "latitude": 7.008453,
    "longitude": 100.497914,
    "radiusMeters": 3000,
    "emailDomains": [
      "psu.ac.th",
      "email.psu.ac.th"
    ],
    "website": "https://www.email.psu.ac.th",
    "color": "#0284c7",
    "studentEstimate": 24500,
    "topSearchKeywords": [
      "อ่างเก็บน้ำ ม.อ.",
      "หอสมุดคุณหญิงหลง",
      "โรงช้าง ม.อ.",
      "สนามกีฬากลาง (ตึกฟักทอง)",
      "ศูนย์กีฬาและสุขภาพ ม.อ."
    ],
    "presets": [
      {
        "name": "อาคารกีฬาและนันทนาการ (ยิมใหญ่ ม.อ.)",
        "lat": 7.010716,
        "lng": 100.501053,
        "category": "sports"
      },
      {
        "name": "อาคารกีฬาในร่ม ม.อ.",
        "lat": 7.010716,
        "lng": 100.501053,
        "category": "sports"
      },
      {
        "name": "สนามเทนนิส ม.อ.",
        "lat": 7.009461,
        "lng": 100.501364,
        "category": "sports"
      },
      {
        "name": "อาคารสระว่ายน้ำ ม.อ.",
        "lat": 7.009111,
        "lng": 100.500878,
        "category": "sports"
      },
      {
        "name": "อาคารศูนย์บริหารร่างกาย (ฟิตเนส ม.อ.)",
        "lat": 7.009948,
        "lng": 100.50093,
        "category": "sports"
      },
      {
        "name": "สนามกีฬากลางแจ้งหลัก (PSU Stadium)",
        "lat": 7.012375,
        "lng": 100.495628,
        "category": "sports"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "psu-pattani",
    "universityId": "psu",
    "shortCode": "PSU-PN",
    "nameTh": "มหาวิทยาลัยสงขลานครินทร์ วิทยาเขตปัตตานี",
    "nameEn": "Prince of Songkla University (Pattani Campus)",
    "campusNameTh": "ม.อ. ปัตตานี",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "ปัตตานี",
    "latitude": 6.881106,
    "longitude": 101.235972,
    "radiusMeters": 1800,
    "emailDomains": [
      "pn.psu.ac.th",
      "psu.ac.th"
    ],
    "website": "https://www.psu.ac.th",
    "color": "#0369a1",
    "studentEstimate": 9500,
    "topSearchKeywords": [
      "หอสมุดจอห์น เอฟ เคนเนดี้",
      "ลานอิฐ ม.อ.ปัตตานี",
      "โรงอาหารรูสะมิแล",
      "สนามกีฬากลาง ม.อ.ปัตตานี"
    ],
    "presets": [
      {
        "name": "หอสมุดจอห์น เอฟ เคนเนดี้ (JFK Library ม.อ.ปัตตานี)",
        "lat": 6.882506,
        "lng": 101.234772,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & โรงยิมเนเซียม ม.อ.ปัตตานี",
        "lat": 6.879306,
        "lng": 101.237472,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลางรูสะมิแล & โซนคาเฟ่หน้ามอปัตตานี",
        "lat": 6.882006,
        "lng": 101.237772,
        "category": "dining"
      },
      {
        "name": "ลานอิฐ & สวนริมแม่น้ำปัตตานี ม.อ.ปัตตานี",
        "lat": 6.879906,
        "lng": 101.234372,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การบริหาร อบ.ม.อ.ปัตตานี",
        "lat": 6.883206,
        "lng": 101.236672,
        "category": "chill"
      },
      {
        "name": "หอประชุมสำนักงานอธิการบดี ม.อ.ปัตตานี",
        "lat": 6.878906,
        "lng": 101.235372,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "psu-phuket",
    "universityId": "psu",
    "shortCode": "PSU-PKT",
    "nameTh": "มหาวิทยาลัยสงขลานครินทร์ วิทยาเขตภูเก็ต",
    "nameEn": "Prince of Songkla University (Phuket Campus)",
    "campusNameTh": "ม.อ. ภูเก็ต",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "ภูเก็ต",
    "latitude": 7.894153,
    "longitude": 98.352946,
    "radiusMeters": 1500,
    "emailDomains": [
      "phuket.psu.ac.th",
      "psu.ac.th"
    ],
    "website": "https://www.psu.ac.th",
    "color": "#0ea5e9",
    "studentEstimate": 5200,
    "topSearchKeywords": [
      "ศูนย์การเรียนรู้ ม.อ.ภูเก็ต",
      "ศูนย์กีฬา ม.อ.ภูเก็ต",
      "โรงอาหารกลาง ม.อ.ภูเก็ต",
      "สระน้ำกลาง ม.อ.ภูเก็ต"
    ],
    "presets": [
      {
        "name": "ศูนย์การเรียนรู้ (Learning Centre) ม.อ.ภูเก็ต",
        "lat": 7.895553,
        "lng": 98.351746,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬามหาวิทยาลัยสงขลานครินทร์ วิทยาเขตภูเก็ต",
        "lat": 7.892353,
        "lng": 98.354446,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลาง & คาเฟ่นานาชาติ ม.อ.ภูเก็ต",
        "lat": 7.895053,
        "lng": 98.354746,
        "category": "dining"
      },
      {
        "name": "ลานริมน้ำ & สวนสุขภาพ ม.อ.ภูเก็ต (กะทู้)",
        "lat": 7.892953,
        "lng": 98.351346,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & ชมรมนานาชาติ ม.อ.ภูเก็ต",
        "lat": 7.896253,
        "lng": 98.353646,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่ อาคาร 7 ม.อ.ภูเก็ต",
        "lat": 7.891953,
        "lng": 98.352346,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "psu-trang",
    "universityId": "psu",
    "shortCode": "PSU-TRG",
    "nameTh": "มหาวิทยาลัยสงขลานครินทร์ วิทยาเขตตรัง",
    "nameEn": "Prince of Songkla University (Trang Campus)",
    "campusNameTh": "ม.อ. ตรัง",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "ตรัง",
    "latitude": 7.51995,
    "longitude": 99.578992,
    "radiusMeters": 1500,
    "emailDomains": [
      "psu.ac.th"
    ],
    "website": "https://www.psu.ac.th",
    "color": "#38bdf8",
    "studentEstimate": 3200,
    "topSearchKeywords": [
      "อาคารวิทยบริการ ม.อ.ตรัง",
      "สนามกีฬา ม.อ.ตรัง",
      "โรงอาหาร ม.อ.ตรัง"
    ],
    "presets": [
      {
        "name": "ศูนย์บรรณสารและอาคารวิทยบริการ ม.อ.ตรัง",
        "lat": 7.52135,
        "lng": 99.577792,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & อาคารพลศึกษา ม.อ.ตรัง",
        "lat": 7.51815,
        "lng": 99.580492,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & คาเฟ่ ม.อ.ตรัง (ควนปริง)",
        "lat": 7.52085,
        "lng": 99.580792,
        "category": "dining"
      },
      {
        "name": "สวนพักผ่อน & สระน้ำกลาง ม.อ.ตรัง",
        "lat": 7.51875,
        "lng": 99.577392,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & สโมสรนักศึกษา ม.อ.ตรัง",
        "lat": 7.52205,
        "lng": 99.579692,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่มหาวิทยาลัยสงขลานครินทร์ วิทยาเขตตรัง",
        "lat": 7.51775,
        "lng": 99.578392,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "psu-surat",
    "universityId": "psu",
    "shortCode": "PSU-SRT",
    "nameTh": "มหาวิทยาลัยสงขลานครินทร์ วิทยาเขตสุราษฎร์ธานี",
    "nameEn": "Prince of Songkla University (Surat Thani Campus)",
    "campusNameTh": "ม.อ. สุราษฎร์ธานี",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "สุราษฎร์ธานี",
    "latitude": 9.0928,
    "longitude": 99.3567,
    "radiusMeters": 1900,
    "emailDomains": [
      "psu.ac.th"
    ],
    "website": "https://www.psu.ac.th",
    "color": "#0284c7",
    "studentEstimate": 4800,
    "topSearchKeywords": [
      "หอสมุด ม.อ.สุราษฎร์ธานี",
      "อาคารศูนย์กีฬา ม.อ.สุราษฎร์",
      "โรงอาหารกลาง ม.อ.สุราษฎร์"
    ],
    "presets": [
      {
        "name": "ศูนย์บรรณสารและสื่อการศึกษา ม.อ.สุราษฎร์ธานี",
        "lat": 9.0942,
        "lng": 99.3555,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬาและสนามกีฬากลาง ม.อ.สุราษฎร์ธานี",
        "lat": 9.091,
        "lng": 99.3582,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลาง & ตลาดนัดหน้า ม.อ.สุราษฎร์ธานี",
        "lat": 9.0937,
        "lng": 99.3585,
        "category": "dining"
      },
      {
        "name": "สวนปาล์ม & อ่างเก็บน้ำ ม.อ.สุราษฎร์ธานี",
        "lat": 9.0916,
        "lng": 99.3551,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & ชมรม ม.อ.สุราษฎร์ธานี",
        "lat": 9.0949,
        "lng": 99.3574,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่วิทยาเขตสุราษฎร์ธานี (อาคารศูนย์การเรียนรู้)",
        "lat": 9.0906,
        "lng": 99.3561,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "wu-nakhon",
    "universityId": "wu",
    "shortCode": "WU",
    "nameTh": "มหาวิทยาลัยวลัยลักษณ์",
    "nameEn": "Walailak University",
    "campusNameTh": "ม.วลัยลักษณ์ (นครศรีธรรมราช)",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "นครศรีธรรมราช",
    "latitude": 8.640517,
    "longitude": 99.894978,
    "radiusMeters": 3000,
    "emailDomains": [
      "wu.ac.th",
      "mail.wu.ac.th"
    ],
    "website": "https://www.mail.wu.ac.th",
    "color": "#ea580c",
    "studentEstimate": 13500,
    "topSearchKeywords": [
      "ศูนย์บรรณสาร ม.วลัยลักษณ์",
      "สวนวลัยลักษณ์",
      "อาคารไทยบุรี",
      "ศูนย์กีฬาตุมปัง"
    ],
    "presets": [
      {
        "name": "ศูนย์บรรณสารและสื่อการศึกษา ม.วลัยลักษณ์",
        "lat": 8.641917,
        "lng": 99.893778,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬาและสุขภาพตุมปัง ม.วลัยลักษณ์",
        "lat": 8.638717,
        "lng": 99.896478,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารช่อประดู่ & ตลาดนัดหน้า ม.วลัยลักษณ์",
        "lat": 8.641417,
        "lng": 99.896778,
        "category": "dining"
      },
      {
        "name": "อุทยานพฤกษศาสตร์ & สวนวลัยลักษณ์",
        "lat": 8.639317,
        "lng": 99.893378,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การบริหาร อบว. ม.วลัยลักษณ์",
        "lat": 8.642617,
        "lng": 99.895678,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่ อาคารไทยบุรี ม.วลัยลักษณ์",
        "lat": 8.638317,
        "lng": 99.894378,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "skru-songkhla",
    "universityId": "skru",
    "shortCode": "SKRU",
    "nameTh": "มหาวิทยาลัยราชภัฏสงขลา",
    "nameEn": "Songkhla Rajabhat University",
    "campusNameTh": "มรภ.สงขลา (เขารูปช้าง)",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "สงขลา",
    "latitude": 7.169709,
    "longitude": 100.612337,
    "radiusMeters": 3000,
    "emailDomains": [
      "skru.ac.th"
    ],
    "website": "https://www.skru.ac.th",
    "color": "#dc2626",
    "studentEstimate": 11000,
    "topSearchKeywords": [
      "สำนักวิทยบริการ มรภ.สงขลา",
      "สนามกีฬากลาง มรภ.สงขลา",
      "หอประชุมเฉลิมพระเกียรติ มรภ.สงขลา"
    ],
    "presets": [
      {
        "name": "สำนักวิทยบริการและเทคโนโลยีสารสนเทศ มรภ.สงขลา",
        "lat": 7.171109,
        "lng": 100.611137,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & ยิมเนเซียม มรภ.สงขลา (เขารูปช้าง)",
        "lat": 7.167909,
        "lng": 100.613837,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & ตลาดนัดหน้า มรภ.สงขลา",
        "lat": 7.170609,
        "lng": 100.614137,
        "category": "dining"
      },
      {
        "name": "ลานกิจกรรมริมสระน้ำ & สวนสุขภาพ มรภ.สงขลา",
        "lat": 7.168509,
        "lng": 100.610737,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา มรภ.สงขลา",
        "lat": 7.171809,
        "lng": 100.613037,
        "category": "chill"
      },
      {
        "name": "หอประชุมเฉลิมพระเกียรติ 80 พรรษาฯ มรภ.สงขลา",
        "lat": 7.167509,
        "lng": 100.611737,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "skru-satun",
    "universityId": "skru",
    "shortCode": "SKRU-STN",
    "nameTh": "มหาวิทยาลัยราชภัฏสงขลา วิทยาเขตสตูล",
    "nameEn": "Songkhla Rajabhat University (Satun Campus)",
    "campusNameTh": "มรภ.สงขลา (วิทยาเขตสตูล)",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "สตูล",
    "latitude": 6.862481,
    "longitude": 99.809787,
    "radiusMeters": 3000,
    "emailDomains": [
      "skru.ac.th"
    ],
    "website": "https://www.skru.ac.th",
    "color": "#ef4444",
    "studentEstimate": 2500,
    "topSearchKeywords": [
      "อาคารศูนย์การเรียนรู้ มรภ.สงขลา สตูล",
      "ลานกิจกรรมวิทยาเขตสตูล"
    ],
    "presets": [
      {
        "name": "ศูนย์วิทยบริการและห้องสมุด มรภ.สงขลา วิทยาเขตสตูล",
        "lat": 6.863881,
        "lng": 99.808587,
        "category": "study"
      },
      {
        "name": "สนามกีฬาและลานออกกำลังกาย มรภ.สงขลา วิทยาเขตสตูล",
        "lat": 6.860681,
        "lng": 99.811287,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลาง & คาเฟ่วิทยาเขตสตูล",
        "lat": 6.863381,
        "lng": 99.811587,
        "category": "dining"
      },
      {
        "name": "สวนเกษตรธรรมชาติ & ลานพักผ่อน มรภ.สงขลา สตูล",
        "lat": 6.861281,
        "lng": 99.808187,
        "category": "chill"
      },
      {
        "name": "ลานกิจกรรมนักศึกษา & ชมรมวิทยาเขตสตูล",
        "lat": 6.864581,
        "lng": 99.810487,
        "category": "chill"
      },
      {
        "name": "ห้องประชุมใหญ่ อาคารเฉลิมพระเกียรติ มรภ.สงขลา สตูล",
        "lat": 6.860281,
        "lng": 99.809187,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "tsu-songkhla",
    "universityId": "tsu",
    "shortCode": "TSU",
    "nameTh": "มหาวิทยาลัยทักษิณ วิทยาเขตสงขลา",
    "nameEn": "Thaksin University (Songkhla Campus)",
    "campusNameTh": "ม.ทักษิณ (สงขลา)",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "สงขลา",
    "latitude": 7.1628,
    "longitude": 100.6085,
    "radiusMeters": 1600,
    "emailDomains": [
      "tsu.ac.th",
      "std.tsu.ac.th"
    ],
    "website": "https://www.std.tsu.ac.th",
    "color": "#2563eb",
    "studentEstimate": 8500,
    "topSearchKeywords": [
      "สำนักหอสมุด ม.ทักษิณ สงขลา",
      "หอเปรมดนตรี",
      "โรงอาหารกลาง ม.ทักษิณ สงขลา"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยทักษิณ วิทยาเขตสงขลา",
        "lat": 7.1642,
        "lng": 100.6073,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & อาคารพลศึกษา ม.ทักษิณ สงขลา",
        "lat": 7.161,
        "lng": 100.61,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & คาเฟ่หน้า ม.ทักษิณ สงขลา",
        "lat": 7.1637,
        "lng": 100.6103,
        "category": "dining"
      },
      {
        "name": "ลานปาล์ม & สวนพักผ่อน ม.ทักษิณ สงขลา",
        "lat": 7.1616,
        "lng": 100.6069,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต & องค์การนิสิต ม.ทักษิณ สงขลา",
        "lat": 7.1649,
        "lng": 100.6092,
        "category": "chill"
      },
      {
        "name": "หอเปรมดนตรี & หอประชุมใหญ่ ม.ทักษิณ สงขลา",
        "lat": 7.1606,
        "lng": 100.6079,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "tsu-phatthalung",
    "universityId": "tsu",
    "shortCode": "TSU-PTL",
    "nameTh": "มหาวิทยาลัยทักษิณ วิทยาเขตพัทลุง",
    "nameEn": "Thaksin University (Phatthalung Campus)",
    "campusNameTh": "ม.ทักษิณ (พัทลุง)",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "พัทลุง",
    "latitude": 7.8047,
    "longitude": 100.0956,
    "radiusMeters": 2200,
    "emailDomains": [
      "tsu.ac.th",
      "std.tsu.ac.th"
    ],
    "website": "https://www.std.tsu.ac.th",
    "color": "#1d4ed8",
    "studentEstimate": 7200,
    "topSearchKeywords": [
      "สำนักหอสมุด ม.ทักษิณ พัทลุง",
      "หอประชุมเฉลิมพระเกียรติ ม.ทักษิณ",
      "สระน้ำกลาง ม.ทักษิณ พัทลุง"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยทักษิณ วิทยาเขตพัทลุง (ป่าพะยอม)",
        "lat": 7.8061,
        "lng": 100.0944,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & ศูนย์สุขภาพ ม.ทักษิณ พัทลุง",
        "lat": 7.8029,
        "lng": 100.0971,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & ตลาดนัดหน้า ม.ทักษิณ พัทลุง",
        "lat": 7.8056,
        "lng": 100.0974,
        "category": "dining"
      },
      {
        "name": "สระน้ำกลาง & สวนพฤกษศาสตร์ ม.ทักษิณ พัทลุง",
        "lat": 7.8035,
        "lng": 100.094,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต & สโมสรนิสิต ม.ทักษิณ พัทลุง",
        "lat": 7.8068,
        "lng": 100.0963,
        "category": "chill"
      },
      {
        "name": "หอประชุมเฉลิมพระเกียรติ มหาวิทยาลัยทักษิณ พัทลุง",
        "lat": 7.8025,
        "lng": 100.095,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "pkru-phuket",
    "universityId": "pkru",
    "shortCode": "PKRU",
    "nameTh": "มหาวิทยาลัยราชภัฏภูเก็ต",
    "nameEn": "Phuket Rajabhat University",
    "campusNameTh": "มรภ.ภูเก็ต",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "ภูเก็ต",
    "latitude": 7.9114,
    "longitude": 98.3881,
    "radiusMeters": 1600,
    "emailDomains": [
      "pkru.ac.th"
    ],
    "website": "https://www.pkru.ac.th",
    "color": "#0891b2",
    "studentEstimate": 8200,
    "topSearchKeywords": [
      "สำนักวิทยบริการ มรภ.ภูเก็ต",
      "ศูนย์กีฬา มรภ.ภูเก็ต",
      "หอประชุมขุนเลิศโภคารักษ์"
    ],
    "presets": [
      {
        "name": "สำนักวิทยบริการและเทคโนโลยีสารสนเทศ มรภ.ภูเก็ต",
        "lat": 7.9128,
        "lng": 98.3869,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & ศูนย์ฟิตเนส มรภ.ภูเก็ต",
        "lat": 7.9096,
        "lng": 98.3896,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & โซนคาเฟ่หน้า มรภ.ภูเก็ต (รัษฎา)",
        "lat": 7.9123,
        "lng": 98.3899,
        "category": "dining"
      },
      {
        "name": "ลานมังกร & สวนพักผ่อนริมน้ำ มรภ.ภูเก็ต",
        "lat": 7.9102,
        "lng": 98.3865,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา มรภ.ภูเก็ต",
        "lat": 7.9135,
        "lng": 98.3888,
        "category": "chill"
      },
      {
        "name": "หอประชุมขุนเลิศโภคารักษ์ มรภ.ภูเก็ต",
        "lat": 7.9092,
        "lng": 98.3875,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "ruts-songkhla",
    "universityId": "ruts",
    "shortCode": "RUTS",
    "nameTh": "มหาวิทยาลัยเทคโนโลยีราชมงคลศรีวิชัย",
    "nameEn": "Rajamangala University of Technology Srivijaya (Songkhla)",
    "campusNameTh": "มทร.ศรีวิชัย (สงขลา)",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "สงขลา",
    "latitude": 7.2014,
    "longitude": 100.5958,
    "radiusMeters": 1600,
    "emailDomains": [
      "rmutsv.ac.th"
    ],
    "website": "https://www.rmutsv.ac.th",
    "color": "#ca8a04",
    "studentEstimate": 9000,
    "topSearchKeywords": [
      "สำนักวิทยบริการ มทร.ศรีวิชัย",
      "สนามกีฬา มทร.ศรีวิชัย สงขลา",
      "ลานกิจกรรมใกล้หาดสมิหลา"
    ],
    "presets": [
      {
        "name": "สำนักวิทยบริการและเทคโนโลยีสารสนเทศ มทร.ศรีวิชัย สงขลา",
        "lat": 7.2028,
        "lng": 100.5946,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & โรงยิมเนเซียม มทร.ศรีวิชัย สงขลา",
        "lat": 7.1996,
        "lng": 100.5973,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลาง & คาเฟ่ มทร.ศรีวิชัย สงขลา",
        "lat": 7.2023,
        "lng": 100.5976,
        "category": "dining"
      },
      {
        "name": "ลานพักผ่อนรับลมทะเล & สวนสมิหลา มทร.ศรีวิชัย",
        "lat": 7.2002,
        "lng": 100.5942,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & สโมสรนักศึกษา มทร.ศรีวิชัย",
        "lat": 7.2035,
        "lng": 100.5965,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่ มหาวิทยาลัยเทคโนโลยีราชมงคลศรีวิชัย สงขลา",
        "lat": 7.1992,
        "lng": 100.5952,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "sru-surat",
    "universityId": "sru",
    "shortCode": "SRU",
    "nameTh": "มหาวิทยาลัยราชภัฏสุราษฎร์ธานี",
    "nameEn": "Suratthani Rajabhat University",
    "campusNameTh": "มรภ.สุราษฎร์ธานี",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "สุราษฎร์ธานี",
    "latitude": 9.0825,
    "longitude": 99.3582,
    "radiusMeters": 1800,
    "emailDomains": [
      "sru.ac.th"
    ],
    "website": "https://www.sru.ac.th",
    "color": "#d97706",
    "studentEstimate": 12000,
    "topSearchKeywords": [
      "หอสมุดกลาง มรภ.สุราษฎร์ธานี",
      "หอประชุมวชิราลงกรณ มรภ.สุราษฎร์",
      "สนามกีฬากลาง มรภ.สุราษฎร์"
    ],
    "presets": [
      {
        "name": "สำนักวิทยบริการและเทคโนโลยีสารสนเทศ (หอสมุดกลาง มรภ.สุราษฎร์ธานี)",
        "lat": 9.0839,
        "lng": 99.357,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & ศูนย์กีฬา มรภ.สุราษฎร์ธานี",
        "lat": 9.0807,
        "lng": 99.3597,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & ตลาดนัดหน้า มรภ.สุราษฎร์ธานี (ขุนทะเล)",
        "lat": 9.0834,
        "lng": 99.36,
        "category": "dining"
      },
      {
        "name": "สวนสุขภาพ & สระน้ำกลาง มรภ.สุราษฎร์ธานี",
        "lat": 9.0813,
        "lng": 99.3566,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา มรภ.สุราษฎร์ธานี",
        "lat": 9.0846,
        "lng": 99.3589,
        "category": "chill"
      },
      {
        "name": "หอประชุมวชิราลงกรณ มหาวิทยาลัยราชภัฏสุราษฎร์ธานี",
        "lat": 9.0803,
        "lng": 99.3576,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "nstru-nakhon",
    "universityId": "nstru",
    "shortCode": "NSTRU",
    "nameTh": "มหาวิทยาลัยราชภัฏนครศรีธรรมราช",
    "nameEn": "Nakhon Si Thammarat Rajabhat University",
    "campusNameTh": "มรภ.นครศรีธรรมราช",
    "region": "south",
    "regionLabel": "ภาคใต้",
    "province": "นครศรีธรรมราช",
    "latitude": 8.4686,
    "longitude": 99.8608,
    "radiusMeters": 1800,
    "emailDomains": [
      "nstru.ac.th"
    ],
    "website": "https://www.nstru.ac.th",
    "color": "#16a34a",
    "studentEstimate": 10500,
    "topSearchKeywords": [
      "สำนักวิทยบริการ มรภ.นครศรีฯ",
      "โรงละครภักดีดำรงฤทธิ์",
      "สนามกีฬา มรภ.นครศรีฯ"
    ],
    "presets": [
      {
        "name": "สำนักวิทยบริการและเทคโนโลยีสารสนเทศ มรภ.นครศรีธรรมราช",
        "lat": 8.47,
        "lng": 99.8596,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & โรงยิมเนเซียม มรภ.นครศรีธรรมราช",
        "lat": 8.4668,
        "lng": 99.8623,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & ตลาดนัดหน้า มรภ.นครศรีธรรมราช (ท่างิ้ว)",
        "lat": 8.4695,
        "lng": 99.8626,
        "category": "dining"
      },
      {
        "name": "สวนพฤกษศาสตร์เขามหาชัย & ลานพักผ่อน มรภ.นครศรีฯ",
        "lat": 8.4674,
        "lng": 99.8592,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & สโมสรนักศึกษา มรภ.นครศรีธรรมราช",
        "lat": 8.4707,
        "lng": 99.8615,
        "category": "chill"
      },
      {
        "name": "โรงละครภักดีดำรงฤทธิ์ & หอประชุมใหญ่ มรภ.นครศรีธรรมราช",
        "lat": 8.4664,
        "lng": 99.8602,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "cu-samyan",
    "universityId": "cu",
    "shortCode": "CU",
    "nameTh": "จุฬาลงกรณ์มหาวิทยาลัย",
    "nameEn": "Chulalongkorn University",
    "campusNameTh": "จุฬาฯ (สามย่าน)",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.743089,
    "longitude": 100.532872,
    "radiusMeters": 2000,
    "emailDomains": [
      "chula.ac.th",
      "student.chula.ac.th"
    ],
    "website": "https://www.student.chula.ac.th",
    "color": "#ec4899",
    "studentEstimate": 38000,
    "topSearchKeywords": [
      "สามย่านมิตรทาวน์",
      "หอสมุดกลาง จุฬาฯ",
      "อุทยาน 100 ปี จุฬาฯ",
      "บรรทัดทอง",
      "สยามสแควร์",
      "สนามจุ๊บ"
    ],
    "presets": [
      {
        "name": "อุทยาน 100 ปี จุฬาฯ (CU Centenary Park)",
        "lat": 13.7392,
        "lng": 100.5238,
        "category": "chill"
      },
      {
        "name": "สำนักงานวิทยทรัพยากร (หอสมุดกลาง จุฬาฯ)",
        "lat": 13.7392,
        "lng": 100.5312,
        "category": "study"
      },
      {
        "name": "สามย่านมิตรทาวน์ (Samyan CO-OP 24 ชม.)",
        "lat": 13.7336,
        "lng": 100.5286,
        "category": "study"
      },
      {
        "name": "สนามกีฬาจุฬาลงกรณ์มหาวิทยาลัย (สนามจุ๊บ)",
        "lat": 13.7376,
        "lng": 100.5259,
        "category": "sports"
      },
      {
        "name": "ศาลาพระเกี้ยว & อาคารจามจุรี 9 (ศูนย์กิจกรรมนิสิตจุฬาฯ)",
        "lat": 13.7368,
        "lng": 100.5318,
        "category": "chill"
      },
      {
        "name": "หอประชุมจุฬาลงกรณ์มหาวิทยาลัย",
        "lat": 13.7376,
        "lng": 100.5327,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "tu-rangsit",
    "universityId": "tu",
    "shortCode": "TU-RS",
    "nameTh": "มหาวิทยาลัยธรรมศาสตร์ ศูนย์รังสิต",
    "nameEn": "Thammasat University (Rangsit Campus)",
    "campusNameTh": "ม.ธรรมศาสตร์ รังสิต",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "ปทุมธานี",
    "latitude": 14.072775,
    "longitude": 100.60691,
    "radiusMeters": 2200,
    "emailDomains": [
      "dome.tu.ac.th",
      "tu.ac.th",
      "tbs.tu.ac.th"
    ],
    "website": "https://www.tbs.tu.ac.th",
    "color": "#ef4444",
    "studentEstimate": 32000,
    "topSearchKeywords": [
      "หอสมุดป๋วย อึ๊งภากรณ์",
      "อุทยานเรียนรู้ป๋วย 100 ปี",
      "ตลาดนัดเชียงราก",
      "ยิมเนเซียม 4 มธ."
    ],
    "presets": [
      {
        "name": "หอสมุดป๋วย อึ๊งภากรณ์ มธ. รังสิต",
        "lat": 14.0706,
        "lng": 100.6019,
        "category": "study"
      },
      {
        "name": "อุทยานการเรียนรู้ป๋วย 100 ปี (สวนลอยฟ้า มธ.)",
        "lat": 14.0695,
        "lng": 100.6056,
        "category": "chill"
      },
      {
        "name": "โซนเชียงราก & U-Square มธ. รังสิต",
        "lat": 14.0642,
        "lng": 100.6068,
        "category": "dining"
      },
      {
        "name": "ยิมเนเซียม 4 & สนามกีฬาเมนสเตเดียม มธ.รังสิต",
        "lat": 14.0685,
        "lng": 100.6012,
        "category": "sports"
      },
      {
        "name": "ตลาดนัดเชียงราก & โรงอาหารกลาง SC มธ.รังสิต",
        "lat": 14.0652,
        "lng": 100.6062,
        "category": "dining"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & ลานพญานาค มธ.รังสิต",
        "lat": 14.0721,
        "lng": 100.6024,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "tu-thaprachan",
    "universityId": "tu",
    "shortCode": "TU-TPC",
    "nameTh": "มหาวิทยาลัยธรรมศาสตร์ ท่าพระจันทร์",
    "nameEn": "Thammasat University (Tha Prachan Campus)",
    "campusNameTh": "ม.ธรรมศาสตร์ ท่าพระจันทร์",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.757618,
    "longitude": 100.49058,
    "radiusMeters": 1500,
    "emailDomains": [
      "dome.tu.ac.th",
      "tu.ac.th"
    ],
    "website": "https://www.tu.ac.th",
    "color": "#dc2626",
    "studentEstimate": 8500,
    "topSearchKeywords": [
      "หอสมุดปรีดี พนมยงค์",
      "สนามฟุตบอลธรรมศาสตร์ ท่าพระจันทร์",
      "ท่ามหาราช & ท่าพระจันทร์"
    ],
    "presets": [
      {
        "name": "หอสมุดปรีดี พนมยงค์ ม.ธรรมศาสตร์ ท่าพระจันทร์",
        "lat": 13.759018,
        "lng": 100.48938,
        "category": "study"
      },
      {
        "name": "สนามฟุตบอลธรรมศาสตร์ ท่าพระจันทร์ & ยิมเนเซียม",
        "lat": 13.755818,
        "lng": 100.49208,
        "category": "sports"
      },
      {
        "name": "โรงอาหารริมน้ำ มธ.ท่าพระจันทร์ & ท่ามหาราช",
        "lat": 13.758518,
        "lng": 100.49238,
        "category": "dining"
      },
      {
        "name": "ลานโพธิ์ & สวนริมแม่น้ำเจ้าพระยา มธ.ท่าพระจันทร์",
        "lat": 13.756418,
        "lng": 100.48898,
        "category": "chill"
      },
      {
        "name": "ตึกกิจกรรมนักศึกษา (อมธ.) & ลานชุมนุม ท่าพระจันทร์",
        "lat": 13.759718,
        "lng": 100.49128,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่ & หอประชุมศรีบูรพา ม.ธรรมศาสตร์ ท่าพระจันทร์",
        "lat": 13.755418,
        "lng": 100.48998,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "ku-bangkhen",
    "universityId": "ku",
    "shortCode": "KU",
    "nameTh": "มหาวิทยาลัยเกษตรศาสตร์ บางเขน",
    "nameEn": "Kasetsart University (Bang Khen Campus)",
    "campusNameTh": "ม.เกษตรศาสตร์ บางเขน",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.848259,
    "longitude": 100.567543,
    "radiusMeters": 1800,
    "emailDomains": [
      "ku.th",
      "ku.ac.th"
    ],
    "website": "https://www.ku.ac.th",
    "color": "#16a34a",
    "studentEstimate": 39000,
    "topSearchKeywords": [
      "สำนักหอสมุด มก.",
      "บาร์ใหม่ (โรงอาหารกลาง 1)",
      "สระพระพิรุณ",
      "สนามอินทรีจันทรสถิตย์"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยเกษตรศาสตร์ บางเขน",
        "lat": 13.8482,
        "lng": 100.5678,
        "category": "study"
      },
      {
        "name": "โรงอาหารกลาง 1 (บาร์ใหม่ ม.เกษตรฯ)",
        "lat": 13.8491,
        "lng": 100.5689,
        "category": "dining"
      },
      {
        "name": "สนามอินทรีจันทรสถิตย์ & ศูนย์กีฬา มก.บางเขน",
        "lat": 13.8508,
        "lng": 100.5681,
        "category": "sports"
      },
      {
        "name": "สระพระพิรุณ & สวนนนทรี มก.บางเขน",
        "lat": 13.8439,
        "lng": 100.5712,
        "category": "chill"
      },
      {
        "name": "อาคารเทพศาสตร์สถิตย์ (องค์การบริหาร อบ.มก. และชมรมนิสิต)",
        "lat": 13.8492,
        "lng": 100.5675,
        "category": "chill"
      },
      {
        "name": "อาคารจักรพันธ์เพ็ญศิริ & หอประชุมใหญ่ มก.บางเขน",
        "lat": 13.8498,
        "lng": 100.5724,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "mu-salaya",
    "universityId": "mu",
    "shortCode": "MU",
    "nameTh": "มหาวิทยาลัยมหิดล ศาลายา",
    "nameEn": "Mahidol University (Salaya Campus)",
    "campusNameTh": "ม.มหิดล ศาลายา",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "นครปฐม",
    "latitude": 13.794652,
    "longitude": 100.321858,
    "radiusMeters": 1500,
    "emailDomains": [
      "student.mahidol.ac.th",
      "mahidol.ac.th",
      "mahidol.edu"
    ],
    "website": "https://www.mahidol.edu",
    "color": "#1d4ed8",
    "studentEstimate": 26000,
    "topSearchKeywords": [
      "อาคารศูนย์การเรียนรู้มหิดล (MLC)",
      "มหิดลสิทธาคาร",
      "สวนเจ้าฟ้า ศาลายา"
    ],
    "presets": [
      {
        "name": "MU Lake & สวนพักผ่อน ม.มหิดล ศาลายา",
        "lat": 13.7918,
        "lng": 100.3221,
        "category": "chill"
      },
      {
        "name": "หอสมุดและคลังความรู้ มหาวิทยาลัยมหิดล",
        "lat": 13.7948,
        "lng": 100.3249,
        "category": "study"
      },
      {
        "name": "มหิดลสิทธาคาร (Prince Mahidol Hall)",
        "lat": 13.7918,
        "lng": 100.3232,
        "category": "chill"
      },
      {
        "name": "สนามกีฬากลาง & สระว่ายน้ำสิริวัณณวรี ม.มหิดล ศาลายา",
        "lat": 13.7972,
        "lng": 100.3195,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหาร MLC & ตลาดนัดศาลายา หน้าม.มหิดล",
        "lat": 13.7961,
        "lng": 100.3264,
        "category": "dining"
      },
      {
        "name": "ลานกิจกรรมนักศึกษา & ชมรม ม.มหิดล ศาลายา",
        "lat": 13.7955,
        "lng": 100.3248,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "mu-phayathai",
    "universityId": "mu",
    "shortCode": "MU-PYT",
    "nameTh": "มหาวิทยาลัยมหิดล พญาไท",
    "nameEn": "Mahidol University (Phaya Thai Campus)",
    "campusNameTh": "ม.มหิดล พญาไท",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.7654,
    "longitude": 100.5262,
    "radiusMeters": 1500,
    "emailDomains": [
      "student.mahidol.ac.th",
      "mahidol.ac.th"
    ],
    "website": "https://www.mahidol.ac.th",
    "color": "#2563eb",
    "studentEstimate": 9500,
    "topSearchKeywords": [
      "คณะวิทยาศาสตร์ มหิดล พญาไท (ตึกกลม)",
      "หอสมุดสตางค์ มงคลสุข",
      "ซอยรางน้ำ & อนุสาวรีย์ชัยฯ"
    ],
    "presets": [
      {
        "name": "หอสมุดสตางค์ มงคลสุข & Co-working Space ม.มหิดล พญาไท",
        "lat": 13.7668,
        "lng": 100.525,
        "category": "study"
      },
      {
        "name": "สนามกีฬา & ศูนย์ฟิตเนส คณะวิทยาศาสตร์ ม.มหิดล พญาไท",
        "lat": 13.7636,
        "lng": 100.5277,
        "category": "sports"
      },
      {
        "name": "โรงอาหารคณะวิทยาศาสตร์ (ตึกกลม) & คาเฟ่พญาไท",
        "lat": 13.7663,
        "lng": 100.528,
        "category": "dining"
      },
      {
        "name": "สวนร่มเกล้า & ลานตึกกลม ม.มหิดล พญาไท",
        "lat": 13.7642,
        "lng": 100.5246,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & สโมสรนักศึกษา ม.มหิดล พญาไท",
        "lat": 13.7675,
        "lng": 100.5269,
        "category": "chill"
      },
      {
        "name": "หอประชุมอาคารสตางค์ มงคลสุข & ห้องประชุมตึกกลม",
        "lat": 13.7632,
        "lng": 100.5256,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "kmitl-ladkrabang",
    "universityId": "kmitl",
    "shortCode": "KMITL",
    "nameTh": "สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง",
    "nameEn": "King Mongkut’s Institute of Technology Ladkrabang",
    "campusNameTh": "สจล. ลาดกระบัง",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.729907,
    "longitude": 100.782983,
    "radiusMeters": 2000,
    "emailDomains": [
      "kmitl.ac.th"
    ],
    "website": "https://www.kmitl.ac.th",
    "color": "#f97316",
    "studentEstimate": 28000,
    "topSearchKeywords": [
      "สำนักหอสมุดกลาง สจล.",
      "ซอยเกกีงาม 1-4",
      "สนามกีฬา สจล.",
      "หอประชุมเจ้าพระยาสุรวงษ์ไวยวัฒน์"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุดกลาง สจล. ลาดกระบัง (KMITL Library)",
        "lat": 13.7276,
        "lng": 100.7774,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & ศูนย์กีฬา สจล. ลาดกระบัง",
        "lat": 13.7265,
        "lng": 100.7795,
        "category": "sports"
      },
      {
        "name": "ซอยเกกีงาม 1–4 & โรงอาหารพระเทพฯ สจล.",
        "lat": 13.7282,
        "lng": 100.7815,
        "category": "dining"
      },
      {
        "name": "สวนพระนคร & ลานริมทางรถไฟ สจล. ลาดกระบัง",
        "lat": 13.7252,
        "lng": 100.7768,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & ชมรม สจล. ลาดกระบัง",
        "lat": 13.7288,
        "lng": 100.7772,
        "category": "chill"
      },
      {
        "name": "หอประชุมเจ้าพระยาสุรวงษ์ไวยวัฒน์ (วร บุนนาค) สจล.",
        "lat": 13.7248,
        "lng": 100.7788,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "kmutt-bangmod",
    "universityId": "kmutt",
    "shortCode": "KMUTT",
    "nameTh": "มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าธนบุรี",
    "nameEn": "King Mongkut’s University of Technology Thonburi (Bang Mod)",
    "campusNameTh": "มจธ. บางมด",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.651772,
    "longitude": 100.494409,
    "radiusMeters": 1500,
    "emailDomains": [
      "mail.kmutt.ac.th",
      "kmutt.ac.th"
    ],
    "website": "https://www.kmutt.ac.th",
    "color": "#ea580c",
    "studentEstimate": 19000,
    "topSearchKeywords": [
      "อาคารการเรียนรู้พหุวิทยาการ (LX)",
      "สำนักหอสมุด มจธ.",
      "สวนสุขภาพ มจธ."
    ],
    "presets": [
      {
        "name": "สำนักหอสมุด & อาคารการเรียนรู้พหุวิทยาการ (LX) มจธ.บางมด",
        "lat": 13.653172,
        "lng": 100.493209,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & อาคารพระจอมเกล้าราชานุสรณ์ 190 ปี (โรงยิม มจธ.)",
        "lat": 13.649972,
        "lng": 100.495909,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลางพระจอมเกล้าฯ (KFC/Canteen) & ตลาดหน้ามจธ. ประชาอุทิศ",
        "lat": 13.652672,
        "lng": 100.496209,
        "category": "dining"
      },
      {
        "name": "สวนสุขภาพ & ลานริมบึง มจธ.บางมด",
        "lat": 13.650572,
        "lng": 100.492809,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา มจธ.บางมด",
        "lat": 13.653872,
        "lng": 100.495109,
        "category": "chill"
      },
      {
        "name": "หอประชุมประภา ประจักษ์ศุภนิติ มจธ.บางมด",
        "lat": 13.649572,
        "lng": 100.493809,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "kmutnb-bangkok",
    "universityId": "kmutnb",
    "shortCode": "KMUTNB",
    "nameTh": "มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ",
    "nameEn": "King Mongkut’s University of Technology North Bangkok",
    "campusNameTh": "มจพ. พระนครเหนือ",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.821559,
    "longitude": 100.514229,
    "radiusMeters": 1500,
    "emailDomains": [
      "email.kmutnb.ac.th",
      "kmutnb.ac.th"
    ],
    "website": "https://www.kmutnb.ac.th",
    "color": "#b91c1c",
    "studentEstimate": 21000,
    "topSearchKeywords": [
      "สำนักหอสมุดกลาง มจพ.",
      "อาคารนวมินทรราชินี",
      "สนามกีฬา มจพ."
    ],
    "presets": [
      {
        "name": "สำนักหอสมุดกลาง มจพ. พระนครเหนือ",
        "lat": 13.822959,
        "lng": 100.513029,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & สระว่ายน้ำ มจพ. พระนครเหนือ",
        "lat": 13.819759,
        "lng": 100.515729,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลางอาคารนวมินทรราชินี & ซอยวงศ์สว่าง 11 (หลังมจพ.)",
        "lat": 13.822459,
        "lng": 100.516029,
        "category": "dining"
      },
      {
        "name": "ลานพระบรมราชานุสาวรีย์ ร.4 & สวนพักผ่อน มจพ.",
        "lat": 13.820359,
        "lng": 100.512629,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & สโมสรนักศึกษา มจพ.",
        "lat": 13.823659,
        "lng": 100.514929,
        "category": "chill"
      },
      {
        "name": "หอประชุมเบญจรัตน์ อาคารนวมินทรราชินี มจพ.",
        "lat": 13.819359,
        "lng": 100.513629,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "swu-prasarnmit",
    "universityId": "swu",
    "shortCode": "SWU",
    "nameTh": "มหาวิทยาลัยศรีนครินทรวิโรฒ ประสานมิตร",
    "nameEn": "Srinakharinwirot University (Prasarnmit)",
    "campusNameTh": "มศว ประสานมิตร (อโศก)",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.744862,
    "longitude": 100.564752,
    "radiusMeters": 1500,
    "emailDomains": [
      "g.swu.ac.th",
      "swu.ac.th"
    ],
    "website": "https://www.swu.ac.th",
    "color": "#64748b",
    "studentEstimate": 18500,
    "topSearchKeywords": [
      "สนามกลาง มศว (ลานเล่นล้อ)",
      "ตลาดนัด มศว ประสานมิตร",
      "สำนักหอสมุดกลาง มศว"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุดกลาง มศว ประสานมิตร",
        "lat": 13.746262,
        "lng": 100.563552,
        "category": "study"
      },
      {
        "name": "สนามกลาง มศว (ลานเล่นล้อ) & อาคารกีฬา มศว ประสานมิตร",
        "lat": 13.743062,
        "lng": 100.566252,
        "category": "sports"
      },
      {
        "name": "ตลาดนัด มศว ประสานมิตร & โรงอาหารกลาง",
        "lat": 13.745762,
        "lng": 100.566552,
        "category": "dining"
      },
      {
        "name": "ลานสนามหญ้ากลาง & สวนริมคลองแสนแสบ มศว ประสานมิตร",
        "lat": 13.743662,
        "lng": 100.563152,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต & องค์การนิสิต มศว ประสานมิตร",
        "lat": 13.746962,
        "lng": 100.565452,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่ มหาวิทยาลัยศรีนครินทรวิโรฒ ประสานมิตร",
        "lat": 13.742662,
        "lng": 100.564152,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "su-thaphra",
    "universityId": "su",
    "shortCode": "SU-TP",
    "nameTh": "มหาวิทยาลัยศิลปากร วังท่าพระ",
    "nameEn": "Silpakorn University (Wang Tha Phra Campus)",
    "campusNameTh": "ม.ศิลปากร วังท่าพระ",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.753184,
    "longitude": 100.490319,
    "radiusMeters": 1500,
    "emailDomains": [
      "su.ac.th",
      "silpakorn.edu"
    ],
    "website": "https://www.silpakorn.edu",
    "color": "#0f766e",
    "studentEstimate": 5500,
    "topSearchKeywords": [
      "หอศิลป์ ม.ศิลปากร วังท่าพระ",
      "ลานอาจารย์ศิลป์ พีระศรี",
      "หอสมุดวังท่าพระ"
    ],
    "presets": [
      {
        "name": "หอสมุดวังท่าพระ มหาวิทยาลัยศิลปากร",
        "lat": 13.754584,
        "lng": 100.489119,
        "category": "study"
      },
      {
        "name": "ลานกีฬา & ศูนย์สุขภาพ ม.ศิลปากร วังท่าพระ",
        "lat": 13.751384,
        "lng": 100.491819,
        "category": "sports"
      },
      {
        "name": "โรงอาหารวังท่าพระ & คาเฟ่ถนนหน้าพระลาน–ท่าช้าง",
        "lat": 13.754084,
        "lng": 100.492119,
        "category": "dining"
      },
      {
        "name": "ลานอนุสาวรีย์ศาสตราจารย์ศิลป์ พีระศรี & สวนแก้ว วังท่าพระ",
        "lat": 13.751984,
        "lng": 100.488719,
        "category": "chill"
      },
      {
        "name": "พื้นที่กิจกรรมนักศึกษา & ชมรมศิลปะ วังท่าพระ",
        "lat": 13.755284,
        "lng": 100.491019,
        "category": "chill"
      },
      {
        "name": "หอศิลป์มหาวิทยาลัยศิลปากร & ท้องพระโรงวังท่าพระ",
        "lat": 13.750984,
        "lng": 100.489719,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "bu-rangsit",
    "universityId": "bu",
    "shortCode": "BU",
    "nameTh": "มหาวิทยาลัยกรุงเทพ รังสิต",
    "nameEn": "Bangkok University (Rangsit Campus)",
    "campusNameTh": "ม.กรุงเทพ รังสิต",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "ปทุมธานี",
    "latitude": 14.039185,
    "longitude": 100.605819,
    "radiusMeters": 1700,
    "emailDomains": [
      "bumail.net",
      "bu.ac.th"
    ],
    "website": "https://www.bu.ac.th",
    "color": "#7c3aed",
    "studentEstimate": 27000,
    "topSearchKeywords": [
      "ตึกเพชร ม.กรุงเทพ",
      "หอสมุดสุรัตน์ โอสถานุเคราะห์",
      "ซอยรังสิตภิรมย์"
    ],
    "presets": [
      {
        "name": "หอสมุดสุรัตน์ โอสถานุเคราะห์ (Surat Osathanugrah Library) ม.กรุงเทพ",
        "lat": 14.040585,
        "lng": 100.604619,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & ศูนย์ฟิตเนส ม.กรุงเทพ รังสิต",
        "lat": 14.037385,
        "lng": 100.607319,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลาง & ซอยรังสิตภิรมย์ ข้าง ม.กรุงเทพ",
        "lat": 14.040085,
        "lng": 100.607619,
        "category": "dining"
      },
      {
        "name": "ลานตึกเพชร (Landmark) & สระน้ำกลาง ม.กรุงเทพ รังสิต",
        "lat": 14.037985,
        "lng": 100.604219,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & BU Creative Clubs",
        "lat": 14.041285,
        "lng": 100.606519,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่ 다이มอนด์ฮอลล์ (Diamond Hall) ม.กรุงเทพ",
        "lat": 14.036985,
        "lng": 100.605219,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "ru-huamark",
    "universityId": "ru",
    "shortCode": "RU",
    "nameTh": "มหาวิทยาลัยรามคำแหง หัวหมาก",
    "nameEn": "Ramkhamhaeng University (Hua Mak Campus)",
    "campusNameTh": "ม.รามคำแหง หัวหมาก",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.7547,
    "longitude": 100.6175,
    "radiusMeters": 1800,
    "emailDomains": [
      "ru.ac.th",
      "rumail.ru.ac.th"
    ],
    "website": "https://www.rumail.ru.ac.th",
    "color": "#1e40af",
    "studentEstimate": 45000,
    "topSearchKeywords": [
      "สำนักหอสมุดกลาง ม.รามคำแหง",
      "ลานพ่อขุนรามคำแหง",
      "อาคารหอประชุมพ่อขุนรามคำแหงมหาราช",
      "ตลาดกกท. หน้าราม"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุดกลาง มหาวิทยาลัยรามคำแหง หัวหมาก",
        "lat": 13.7561,
        "lng": 100.6163,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง ม.รามคำแหง & ศูนย์กีฬาหัวหมาก",
        "lat": 13.7529,
        "lng": 100.619,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลาง ม.รามคำแหง & ตลาดนัดกกท. หน้าราม",
        "lat": 13.7556,
        "lng": 100.6193,
        "category": "dining"
      },
      {
        "name": "ลานพ่อขุนรามคำแหงมหาราช & สระน้ำหน้าหอประชุม",
        "lat": 13.7535,
        "lng": 100.6159,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & ซุ้มชมรม/ซุ้มคณะ ม.รามคำแหง",
        "lat": 13.7568,
        "lng": 100.6182,
        "category": "chill"
      },
      {
        "name": "อาคารหอประชุมพ่อขุนรามคำแหงมหาราช",
        "lat": 13.7525,
        "lng": 100.6169,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "rmutt-thanyaburi",
    "universityId": "rmutt",
    "shortCode": "RMUTT",
    "nameTh": "มหาวิทยาลัยเทคโนโลยีราชมงคลธัญบุรี",
    "nameEn": "Rajamangala University of Technology Thanyaburi",
    "campusNameTh": "มทร.ธัญบุรี (คลองหก)",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "ปทุมธานี",
    "latitude": 14.0369,
    "longitude": 100.7253,
    "radiusMeters": 2000,
    "emailDomains": [
      "rmutt.ac.th",
      "mail.rmutt.ac.th"
    ],
    "website": "https://www.mail.rmutt.ac.th",
    "color": "#1e3a8a",
    "studentEstimate": 25000,
    "topSearchKeywords": [
      "สำนักวิทยบริการ มทร.ธัญบุรี",
      "หอประชุม มทร.ธัญบุรี",
      "ซอยพรธิสาร คลองหก"
    ],
    "presets": [
      {
        "name": "สำนักวิทยบริการและเทคโนโลยีสารสนเทศ มทร.ธัญบุรี (คลองหก)",
        "lat": 14.0383,
        "lng": 100.7241,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & ศูนย์สุขภาพ มทร.ธัญบุรี",
        "lat": 14.0351,
        "lng": 100.7268,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & ซอยพรธิสาร (หลัง มทร.ธัญบุรี คลองหก)",
        "lat": 14.0378,
        "lng": 100.7271,
        "category": "dining"
      },
      {
        "name": "สระบัวหลวง & สวนเฉลิมพระเกียรติ มทร.ธัญบุรี",
        "lat": 14.0357,
        "lng": 100.7237,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา มทร.ธัญบุรี",
        "lat": 14.039,
        "lng": 100.726,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่ มหาวิทยาลัยเทคโนโลยีราชมงคลธัญบุรี",
        "lat": 14.0347,
        "lng": 100.7247,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "spu-bangkhen",
    "universityId": "spu",
    "shortCode": "SPU",
    "nameTh": "มหาวิทยาลัยศรีปทุม บางเขน",
    "nameEn": "Sripatum University (Bang Khen)",
    "campusNameTh": "ม.ศรีปทุม บางเขน",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.8547,
    "longitude": 100.5847,
    "radiusMeters": 1500,
    "emailDomains": [
      "spu.ac.th",
      "spumail.net"
    ],
    "website": "https://www.spumail.net",
    "color": "#db2777",
    "studentEstimate": 22000,
    "topSearchKeywords": [
      "SPU Library",
      "อาคาร 11 ม.ศรีปทุม",
      "ลานกิจกรรม SPU"
    ],
    "presets": [
      {
        "name": "ห้องสมุดมหาวิทยาลัยศรีปทุม (SPU Library & Dynamic Learning Space)",
        "lat": 13.8561,
        "lng": 100.5835,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬา & ฟิตเนส ม.ศรีปทุม บางเขน",
        "lat": 13.8529,
        "lng": 100.5862,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหาร อาคาร 9 & คาเฟ่หน้า ม.ศรีปทุม (BTS บางบัว)",
        "lat": 13.8556,
        "lng": 100.5865,
        "category": "dining"
      },
      {
        "name": "ลานกิจกรรมกลางแจ้ง & สวนพักผ่อน อาคาร 11 SPU",
        "lat": 13.8535,
        "lng": 100.5831,
        "category": "chill"
      },
      {
        "name": "ศูนย์กิจกรรมนักศึกษา & SPU Club Space",
        "lat": 13.8568,
        "lng": 100.5854,
        "category": "chill"
      },
      {
        "name": "บัวหลวงแกรนด์รูม & หอประชุม อาคาร 11 ม.ศรีปทุม",
        "lat": 13.8525,
        "lng": 100.5841,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "rsu-muangake",
    "universityId": "rsu",
    "shortCode": "RSU",
    "nameTh": "มหาวิทยาลัยรังสิต",
    "nameEn": "Rangsit University",
    "campusNameTh": "ม.รังสิต (เมืองเอก)",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "ปทุมธานี",
    "latitude": 13.9647,
    "longitude": 100.5867,
    "radiusMeters": 1800,
    "emailDomains": [
      "rsu.ac.th"
    ],
    "website": "https://www.rsu.ac.th",
    "color": "#0284c7",
    "studentEstimate": 26000,
    "topSearchKeywords": [
      "อาคารอาทิตย์ อุไรรัตน์",
      "หอสมุด ม.รังสิต",
      "ตลาดสัมมากร เมืองเอก"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยรังสิต (RSU Library)",
        "lat": 13.9661,
        "lng": 100.5855,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & อาคารนันทนาการ ม.รังสิต",
        "lat": 13.9629,
        "lng": 100.5882,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารตึกพระพิฆเนศ (ตึก 6) & ตลาดเมืองเอก ม.รังสิต",
        "lat": 13.9656,
        "lng": 100.5885,
        "category": "dining"
      },
      {
        "name": "ลานน้ำพุ อาคารอาทิตย์ อุไรรัตน์ (ตึก 1) & สวนริมน้ำ RSU",
        "lat": 13.9635,
        "lng": 100.5851,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & RSU Student Union",
        "lat": 13.9668,
        "lng": 100.5874,
        "category": "chill"
      },
      {
        "name": "ศาลาดนตรีสุริยเทพ & หอประชุมใหญ่ ม.รังสิต",
        "lat": 13.9625,
        "lng": 100.5861,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "dpu-laksi",
    "universityId": "dpu",
    "shortCode": "DPU",
    "nameTh": "มหาวิทยาลัยธุรกิจบัณฑิตย์",
    "nameEn": "Dhurakij Pundit University",
    "campusNameTh": "ม.ธุรกิจบัณฑิตย์ (ประชาชื่น)",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.8697,
    "longitude": 100.5494,
    "radiusMeters": 1600,
    "emailDomains": [
      "dpu.ac.th"
    ],
    "website": "https://www.dpu.ac.th",
    "color": "#6d28d9",
    "studentEstimate": 18000,
    "topSearchKeywords": [
      "DPU Library & Makerspace",
      "สวนสัจจาภิรมย์ DPU",
      "ศูนย์กีฬา ม.ธุรกิจบัณฑิตย์"
    ],
    "presets": [
      {
        "name": "DPU Library & Makerspace ม.ธุรกิจบัณฑิตย์",
        "lat": 13.8711,
        "lng": 100.5482,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬาและสระว่ายน้ำ ม.ธุรกิจบัณฑิตย์",
        "lat": 13.8679,
        "lng": 100.5509,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง DPU & ตลาดนัดหน้า ม.ธุรกิจบัณฑิตย์ (ประชาชื่น)",
        "lat": 13.8706,
        "lng": 100.5512,
        "category": "dining"
      },
      {
        "name": "สวนสัจจาภิรมย์ & ลานโพธิ์ ม.ธุรกิจบัณฑิตย์",
        "lat": 13.8685,
        "lng": 100.5478,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & DPU X Club Space",
        "lat": 13.8718,
        "lng": 100.5501,
        "category": "chill"
      },
      {
        "name": "หอประชุมปรีดี พนมยงค์ & ห้องประชุมสัจจา อาคารอธิการบดี DPU",
        "lat": 13.8675,
        "lng": 100.5488,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "utcc-dindaeng",
    "universityId": "utcc",
    "shortCode": "UTCC",
    "nameTh": "มหาวิทยาลัยหอการค้าไทย",
    "nameEn": "University of the Thai Chamber of Commerce",
    "campusNameTh": "ม.หอการค้าไทย (ดินแดง)",
    "region": "bangkok",
    "regionLabel": "กรุงเทพฯ และปริมณฑล",
    "province": "กรุงเทพมหานคร",
    "latitude": 13.7794,
    "longitude": 100.5608,
    "radiusMeters": 1500,
    "emailDomains": [
      "utcc.ac.th",
      "live4.utcc.ac.th"
    ],
    "website": "https://www.live4.utcc.ac.th",
    "color": "#1d4ed8",
    "studentEstimate": 17500,
    "topSearchKeywords": [
      "อาคารใบเรือ (ตึก 24) UTCC",
      "หอสมุดกลาง ม.หอการค้าไทย",
      "ซอยหอการค้า"
    ],
    "presets": [
      {
        "name": "หอสมุดกลาง มหาวิทยาลัยหอการค้าไทย (UTCC Library)",
        "lat": 13.7808,
        "lng": 100.5596,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬาและฟิตเนส ม.หอการค้าไทย",
        "lat": 13.7776,
        "lng": 100.5623,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & ซอยวิภาวดีรังสิต 2 (ซอยหอการค้า)",
        "lat": 13.7803,
        "lng": 100.5626,
        "category": "dining"
      },
      {
        "name": "ลานใบเรือ (อาคาร 24) & ลานน้ำพุ UTCC",
        "lat": 13.7782,
        "lng": 100.5592,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & สโมสรนักศึกษา ม.หอการค้าไทย",
        "lat": 13.7815,
        "lng": 100.5615,
        "category": "chill"
      },
      {
        "name": "หอประชุมมหาวิทยาลัยหอการค้าไทย",
        "lat": 13.7772,
        "lng": 100.5602,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "cmu-suthep",
    "universityId": "cmu",
    "shortCode": "CMU",
    "nameTh": "มหาวิทยาลัยเชียงใหม่",
    "nameEn": "Chiang Mai University",
    "campusNameTh": "ม.เชียงใหม่ (สวนสัก/สุเทพ)",
    "region": "north",
    "regionLabel": "ภาคเหนือ",
    "province": "เชียงใหม่",
    "latitude": 18.800926,
    "longitude": 98.952155,
    "radiusMeters": 2000,
    "emailDomains": [
      "cmu.ac.th"
    ],
    "website": "https://www.cmu.ac.th",
    "color": "#9333ea",
    "studentEstimate": 36000,
    "topSearchKeywords": [
      "อ่างแก้ว มช.",
      "สำนักหอสมุด มช.",
      "กาดหน้ามอ",
      "หลังมอ มช.",
      "ศาลาธรรม มช."
    ],
    "presets": [
      {
        "name": "อ่างแก้ว มช. (Ang Kaew Reservoir)",
        "lat": 18.8049,
        "lng": 98.9504,
        "category": "chill"
      },
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยเชียงใหม่",
        "lat": 18.8009,
        "lng": 98.9524,
        "category": "study"
      },
      {
        "name": "โซนหลังมอ มช. (Street Food & Study Cafe)",
        "lat": 18.7932,
        "lng": 98.9531,
        "category": "dining"
      },
      {
        "name": "สนามกีฬากลาง & ศูนย์สุขภาพ มหาวิทยาลัยเชียงใหม่",
        "lat": 18.7972,
        "lng": 98.9548,
        "category": "sports"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา (อมช.) & ลานสัก มช.",
        "lat": 18.7988,
        "lng": 98.9518,
        "category": "chill"
      },
      {
        "name": "หอประชุมมหาวิทยาลัยเชียงใหม่ & ศาลาธรรม",
        "lat": 18.8021,
        "lng": 98.9542,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "mfu-chiangrai",
    "universityId": "mfu",
    "shortCode": "MFU",
    "nameTh": "มหาวิทยาลัยแม่ฟ้าหลวง",
    "nameEn": "Mae Fah Luang University",
    "campusNameTh": "ม.แม่ฟ้าหลวง (เชียงราย)",
    "region": "north",
    "regionLabel": "ภาคเหนือ",
    "province": "เชียงราย",
    "latitude": 20.050333,
    "longitude": 99.895149,
    "radiusMeters": 1900,
    "emailDomains": [
      "lamduan.mfu.ac.th",
      "mfu.ac.th"
    ],
    "website": "https://www.mfu.ac.th",
    "color": "#be123c",
    "studentEstimate": 16500,
    "topSearchKeywords": [
      "ลานดาว มฟล.",
      "ศูนย์บรรณสาร มฟล.",
      "สวนพฤกษศาสตร์ มฟล.",
      "ตลาดฟ้าไทย หน้ามอ"
    ],
    "presets": [
      {
        "name": "ศูนย์บรรณสารและสื่อการศึกษา ม.แม่ฟ้าหลวง (MFU Library)",
        "lat": 20.051733,
        "lng": 99.893949,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬามหาวิทยาลัยแม่ฟ้าหลวง & สนามกีฬากลาง",
        "lat": 20.048533,
        "lng": 99.896649,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหาร D1 & ตลาดฟ้าไทย หน้า ม.แม่ฟ้าหลวง",
        "lat": 20.051233,
        "lng": 99.896949,
        "category": "dining"
      },
      {
        "name": "ลานดาว & สวนพฤกษศาสตร์ ม.แม่ฟ้าหลวง",
        "lat": 20.049133,
        "lng": 99.893549,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & ชมรมนานาชาติ ม.แม่ฟ้าหลวง",
        "lat": 20.052433,
        "lng": 99.895849,
        "category": "chill"
      },
      {
        "name": "หอประชุมสมเด็จย่า (C4) มหาวิทยาลัยแม่ฟ้าหลวง",
        "lat": 20.048133,
        "lng": 99.894549,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "nu-phitsanulok",
    "universityId": "nu",
    "shortCode": "NU",
    "nameTh": "มหาวิทยาลัยนเรศวร",
    "nameEn": "Naresuan University",
    "campusNameTh": "ม.นเรศวร (พิษณุโลก)",
    "region": "north",
    "regionLabel": "ภาคเหนือ",
    "province": "พิษณุโลก",
    "latitude": 16.742714,
    "longitude": 100.194893,
    "radiusMeters": 2100,
    "emailDomains": [
      "nu.ac.th"
    ],
    "website": "https://www.nu.ac.th",
    "color": "#ea580c",
    "studentEstimate": 23000,
    "topSearchKeywords": [
      "สำนักหอสมุด มน.",
      "อ่างเก็บน้ำ มน.",
      "ประตู 4-5 ม.นเรศวร",
      "อาคาร CITCOMS"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยนเรศวร (NU Library)",
        "lat": 16.744114,
        "lng": 100.193693,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & สระว่ายน้ำสุพรรณกัลยา ม.นเรศวร",
        "lat": 16.740914,
        "lng": 100.196393,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง (จตุรัส มน.) & โซนประตู 4–5 ม.นเรศวร",
        "lat": 16.743614,
        "lng": 100.196693,
        "category": "dining"
      },
      {
        "name": "อ่างเก็บน้ำ & ลานสมเด็จพระนเรศวรมหาราช ม.นเรศวร",
        "lat": 16.741514,
        "lng": 100.193293,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต (ขวัญเมือง) & องค์การนิสิต ม.นเรศวร",
        "lat": 16.744814,
        "lng": 100.195593,
        "category": "chill"
      },
      {
        "name": "ศูนย์แสดงนิทรรศการและการจัดประชุมสมเด็จพระนเรศวรมหาราช (KNECC)",
        "lat": 16.740514,
        "lng": 100.194293,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "up-phayao",
    "universityId": "up",
    "shortCode": "UP",
    "nameTh": "มหาวิทยาลัยพะเยา",
    "nameEn": "University of Phayao",
    "campusNameTh": "ม.พะเยา",
    "region": "north",
    "regionLabel": "ภาคเหนือ",
    "province": "พะเยา",
    "latitude": 19.029965,
    "longitude": 99.893529,
    "radiusMeters": 2200,
    "emailDomains": [
      "up.ac.th"
    ],
    "website": "https://www.up.ac.th",
    "color": "#7e22ce",
    "studentEstimate": 19500,
    "topSearchKeywords": [
      "อาคาร PKY ม.พะเยา",
      "ศูนย์บรรณสาร ม.พะเยา",
      "หน้ามอพะเยา คาเฟ่"
    ],
    "presets": [
      {
        "name": "ศูนย์บรรณสารและการเรียนรู้ ม.พะเยา (UP Learning Space)",
        "lat": 19.031365,
        "lng": 99.892329,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & อาคารพลศึกษา มหาวิทยาลัยพะเยา",
        "lat": 19.028165,
        "lng": 99.895029,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลางอาคารสงวนเสริมศรี & โซนคาเฟ่หน้า ม.พะเยา",
        "lat": 19.030865,
        "lng": 99.895329,
        "category": "dining"
      },
      {
        "name": "ลานพระพุทธภุชคารักษ์ & อ่างเก็บน้ำ ม.พะเยา",
        "lat": 19.028765,
        "lng": 99.891929,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต & องค์การนิสิต ม.พะเยา",
        "lat": 19.032065,
        "lng": 99.894229,
        "category": "chill"
      },
      {
        "name": "หอประชุมพญางำเมือง มหาวิทยาลัยพะเยา",
        "lat": 19.027765,
        "lng": 99.892929,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "mju-sansai",
    "universityId": "mju",
    "shortCode": "MJU",
    "nameTh": "มหาวิทยาลัยแม่โจ้",
    "nameEn": "Maejo University",
    "campusNameTh": "ม.แม่โจ้ (สันทราย เชียงใหม่)",
    "region": "north",
    "regionLabel": "ภาคเหนือ",
    "province": "เชียงใหม่",
    "latitude": 18.8981,
    "longitude": 99.0131,
    "radiusMeters": 2200,
    "emailDomains": [
      "mju.ac.th"
    ],
    "website": "https://www.mju.ac.th",
    "color": "#15803d",
    "studentEstimate": 18000,
    "topSearchKeywords": [
      "สำนักหอสมุด ม.แม่โจ้",
      "ศูนย์กีฬากาญจนาภิเษก ม.แม่โจ้",
      "ตลาดหน้ามอแม่โจ้"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยแม่โจ้ (MJU Library)",
        "lat": 18.8995,
        "lng": 99.0119,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬากาญจนาภิเษก รัชกาลที่ 9 ม.แม่โจ้",
        "lat": 18.8963,
        "lng": 99.0146,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารคาวบอย & ตลาดนัดหน้า ม.แม่โจ้ (สันทราย)",
        "lat": 18.899,
        "lng": 99.0149,
        "category": "dining"
      },
      {
        "name": "อุทยานเกษตรธรรมชาติ & อ่างเก็บน้ำ ม.แม่โจ้",
        "lat": 18.8969,
        "lng": 99.0115,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา ม.แม่โจ้",
        "lat": 18.9002,
        "lng": 99.0138,
        "category": "chill"
      },
      {
        "name": "ศูนย์ศิลปวัฒนธรรมเฉลิมพระเกียรติ 6 รอบพระชนมพรรษา ม.แม่โจ้",
        "lat": 18.8959,
        "lng": 99.0125,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "cmru-chiangmai",
    "universityId": "cmru",
    "shortCode": "CMRU",
    "nameTh": "มหาวิทยาลัยราชภัฏเชียงใหม่",
    "nameEn": "Chiang Mai Rajabhat University",
    "campusNameTh": "มรภ.เชียงใหม่ (เวียงบัว)",
    "region": "north",
    "regionLabel": "ภาคเหนือ",
    "province": "เชียงใหม่",
    "latitude": 18.8058,
    "longitude": 98.9869,
    "radiusMeters": 1600,
    "emailDomains": [
      "cmru.ac.th",
      "g.cmru.ac.th"
    ],
    "website": "https://www.g.cmru.ac.th",
    "color": "#b45309",
    "studentEstimate": 15000,
    "topSearchKeywords": [
      "สำนักหอสมุด มรภ.เชียงใหม่",
      "หอประชุมทีปังกรรัศมีโชติ",
      "ย่านช้างเผือก-เวียงบัว"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยราชภัฏเชียงใหม่ (เวียงบัว)",
        "lat": 18.8072,
        "lng": 98.9857,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & โรงยิมเนเซียม มรภ.เชียงใหม่",
        "lat": 18.804,
        "lng": 98.9884,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & ย่านของกินช้างเผือก–เวียงบัว หน้า มรภ.เชียงใหม่",
        "lat": 18.8067,
        "lng": 98.9887,
        "category": "dining"
      },
      {
        "name": "ลานกิจกรรมร่มสัก & สวนพักผ่อน มรภ.เชียงใหม่",
        "lat": 18.8046,
        "lng": 98.9853,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา มรภ.เชียงใหม่",
        "lat": 18.8079,
        "lng": 98.9876,
        "category": "chill"
      },
      {
        "name": "หอประชุมทีปังกรรัศมีโชติ มรภ.เชียงใหม่",
        "lat": 18.8036,
        "lng": 98.9863,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "kku-khonkaen",
    "universityId": "kku",
    "shortCode": "KKU",
    "nameTh": "มหาวิทยาลัยขอนแก่น",
    "nameEn": "Khon Kaen University",
    "campusNameTh": "ม.ขอนแก่น (มอดินแดง)",
    "region": "northeast",
    "regionLabel": "ภาคตะวันออกเฉียงเหนือ (อีสาน)",
    "province": "ขอนแก่น",
    "latitude": 16.458999,
    "longitude": 102.811967,
    "radiusMeters": 3000,
    "emailDomains": [
      "kkumail.com",
      "kku.ac.th"
    ],
    "website": "https://www.kku.ac.th",
    "color": "#b45309",
    "studentEstimate": 38500,
    "topSearchKeywords": [
      "บึงสีฐาน มข.",
      "สำนักหอสมุด มข.",
      "กังสดาล มข.",
      "หลังมอ มข.",
      "คอมเพล็กซ์ มข."
    ],
    "presets": [
      {
        "name": "บึงสีฐาน มข. (Sithan Lake)",
        "lat": 16.4498,
        "lng": 102.8135,
        "category": "chill"
      },
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยขอนแก่น",
        "lat": 16.4747,
        "lng": 102.8232,
        "category": "study"
      },
      {
        "name": "ศูนย์อาหารและบริการ 1 (คอมเพล็กซ์ มข.) & ตลาดมอดินแดง",
        "lat": 16.4762,
        "lng": 102.824,
        "category": "dining"
      },
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยขอนแก่น (KKU Library)",
        "lat": 16.4747,
        "lng": 102.8232,
        "category": "study"
      },
      {
        "name": "สนามกีฬา 50 ปี มหาวิทยาลัยขอนแก่น",
        "lat": 16.4698,
        "lng": 102.8172,
        "category": "sports"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา มข.",
        "lat": 16.4755,
        "lng": 102.8245,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "sut-korat",
    "universityId": "sut",
    "shortCode": "SUT",
    "nameTh": "มหาวิทยาลัยเทคโนโลยีสุรนารี",
    "nameEn": "Suranaree University of Technology",
    "campusNameTh": "มทส. นครราชสีมา (โคราช)",
    "region": "northeast",
    "regionLabel": "ภาคตะวันออกเฉียงเหนือ (อีสาน)",
    "province": "นครราชสีมา",
    "latitude": 14.881218,
    "longitude": 102.012175,
    "radiusMeters": 3000,
    "emailDomains": [
      "g.sut.ac.th",
      "sut.ac.th"
    ],
    "website": "https://www.sut.ac.th",
    "color": "#ea580c",
    "studentEstimate": 17000,
    "topSearchKeywords": [
      "บรรณสาร มทส.",
      "อาคารสุรพัฒน์ 2",
      "สุรเริงไชย (ยิม มทส.)",
      "ประตู 1-4 มทส."
    ],
    "presets": [
      {
        "name": "ศูนย์บรรณสารและสื่อการศึกษา มทส. (SUT Library)",
        "lat": 14.882618,
        "lng": 102.010975,
        "category": "study"
      },
      {
        "name": "สถานกีฬาและสุขภาพ (อาคารสุรเริงไชย) มทส.",
        "lat": 14.879418,
        "lng": 102.013675,
        "category": "sports"
      },
      {
        "name": "ตลาดนัดสุรนครเมืองใหม่ (ประตู 1) & โรงอาหารสุรพัฒน์ มทส.",
        "lat": 14.882118,
        "lng": 102.013975,
        "category": "dining"
      },
      {
        "name": "อุทยานผีเสื้อ & อ่างเก็บน้ำลำสำลาย มทส.",
        "lat": 14.880018,
        "lng": 102.010575,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา มทส.",
        "lat": 14.883318,
        "lng": 102.012875,
        "category": "chill"
      },
      {
        "name": "อาคารสุรพัฒน์ 2 (หอประชุมใหญ่ มหาวิทยาลัยเทคโนโลยีสุรนารี)",
        "lat": 14.879018,
        "lng": 102.011575,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "msu-mahasarakham",
    "universityId": "msu",
    "shortCode": "MSU",
    "nameTh": "มหาวิทยาลัยมหาสารคาม",
    "nameEn": "Mahasarakham University",
    "campusNameTh": "มมส. ขามเรียง (ม.ใหม่)",
    "region": "northeast",
    "regionLabel": "ภาคตะวันออกเฉียงเหนือ (อีสาน)",
    "province": "มหาสารคาม",
    "latitude": 16.24703,
    "longitude": 103.250562,
    "radiusMeters": 1600,
    "emailDomains": [
      "msu.ac.th"
    ],
    "website": "https://www.msu.ac.th",
    "color": "#eab308",
    "studentEstimate": 37000,
    "topSearchKeywords": [
      "สำนักวิทยบริการ มมส.",
      "ตลาดน้อย มมส.",
      "ท่าขอนยาง คาเฟ่",
      "อาคารพละ มมส."
    ],
    "presets": [
      {
        "name": "สำนักวิทยบริการ (หอสมุดกลาง มมส. ขามเรียง)",
        "lat": 16.24843,
        "lng": 103.249362,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & อาคารพลศึกษา มหาวิทยาลัยมหาสารคาม",
        "lat": 16.24523,
        "lng": 103.252062,
        "category": "sports"
      },
      {
        "name": "ตลาดน้อย มมส. & โซนคาเฟ่ท่าขอนยาง",
        "lat": 16.24793,
        "lng": 103.252362,
        "category": "dining"
      },
      {
        "name": "สระน้ำข้างตลาดน้อย & สวนสุขภาพ มมส. ขามเรียง",
        "lat": 16.24583,
        "lng": 103.248962,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต & องค์การนิสิต ม.มหาสารคาม",
        "lat": 16.24913,
        "lng": 103.251262,
        "category": "chill"
      },
      {
        "name": "อาคารเฉลิมพระเกียรติในโอกาสฉลองพระชนมายุ 5 รอบ 2 เมษายน 2558 (หอประชุม มมส.)",
        "lat": 16.24483,
        "lng": 103.249962,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "ubu-ubon",
    "universityId": "ubu",
    "shortCode": "UBU",
    "nameTh": "มหาวิทยาลัยอุบลราชธานี",
    "nameEn": "Ubon Ratchathani University",
    "campusNameTh": "ม.อุบลราชธานี (วารินชำราบ)",
    "region": "northeast",
    "regionLabel": "ภาคตะวันออกเฉียงเหนือ (อีสาน)",
    "province": "อุบลราชธานี",
    "latitude": 15.127292,
    "longitude": 104.919465,
    "radiusMeters": 3000,
    "emailDomains": [
      "ubu.ac.th"
    ],
    "website": "https://www.ubu.ac.th",
    "color": "#2563eb",
    "studentEstimate": 18000,
    "topSearchKeywords": [
      "สำนักวิทยบริการ OAR UBU",
      "หนองอีเจม ม.อุบลฯ",
      "ตลาดหน้ามออุบล"
    ],
    "presets": [
      {
        "name": "สำนักวิทยบริการ (OAR Library) ม.อุบลราชธานี",
        "lat": 15.128692,
        "lng": 104.918265,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & ศูนย์กีฬา ม.อุบลราชธานี",
        "lat": 15.125492,
        "lng": 104.920965,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลาง & ตลาดนัดหน้า ม.อุบลราชธานี (วารินชำราบ)",
        "lat": 15.128192,
        "lng": 104.921265,
        "category": "dining"
      },
      {
        "name": "หนองอีเจม (แลนด์มาร์กริมน้ำ ม.อุบลราชธานี)",
        "lat": 15.126092,
        "lng": 104.917865,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา ม.อุบลราชธานี",
        "lat": 15.129392,
        "lng": 104.920165,
        "category": "chill"
      },
      {
        "name": "อาคารเฉลิมพระเกียรติ 7 รอบ พระชนมพรรษา (หอประชุมใหญ่ ม.อุบลฯ)",
        "lat": 15.125092,
        "lng": 104.918865,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "ku-sakonnakhon",
    "universityId": "ku",
    "shortCode": "KU-CSC",
    "nameTh": "มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตเฉลิมพระเกียรติ จังหวัดสกลนคร",
    "nameEn": "Kasetsart University (Chalermphrakiat Sakon Nakhon Campus)",
    "campusNameTh": "ม.เกษตรศาสตร์ สกลนคร",
    "region": "northeast",
    "regionLabel": "ภาคตะวันออกเฉียงเหนือ (อีสาน)",
    "province": "สกลนคร",
    "latitude": 17.2894,
    "longitude": 104.1086,
    "radiusMeters": 2200,
    "emailDomains": [
      "ku.th",
      "ku.ac.th"
    ],
    "website": "https://www.ku.ac.th",
    "color": "#15803d",
    "studentEstimate": 9500,
    "topSearchKeywords": [
      "หอสมุด มก.สกลนคร",
      "อ่างเก็บน้ำห้วยทราย มก.ฉกส.",
      "ตลาดเชียงเครือ หน้ามอ"
    ],
    "presets": [
      {
        "name": "หอสมุดกลาง มก. วิทยาเขตเฉลิมพระเกียรติ จ.สกลนคร",
        "lat": 17.2908,
        "lng": 104.1074,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & อาคารพลศึกษา มก.สกลนคร",
        "lat": 17.2876,
        "lng": 104.1101,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & ตลาดนัดเชียงเครือ หน้า มก.สกลนคร",
        "lat": 17.2903,
        "lng": 104.1104,
        "category": "dining"
      },
      {
        "name": "อ่างเก็บน้ำห้วยทราย & อุทยานหนองหารเฉลิมพระเกียรติ มก.สกลนคร",
        "lat": 17.2882,
        "lng": 104.107,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต & องค์การบริหาร อบ.มก.สกลนคร",
        "lat": 17.2915,
        "lng": 104.1093,
        "category": "chill"
      },
      {
        "name": "หอประชุมวิโรจอิ่มพิทักษ์ มก. วิทยาเขตเฉลิมพระเกียรติ จ.สกลนคร",
        "lat": 17.2872,
        "lng": 104.108,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "udru-udon",
    "universityId": "udru",
    "shortCode": "UDRU",
    "nameTh": "มหาวิทยาลัยราชภัฏอุดรธานี",
    "nameEn": "Udon Thani Rajabhat University",
    "campusNameTh": "มรภ.อุดรธานี",
    "region": "northeast",
    "regionLabel": "ภาคตะวันออกเฉียงเหนือ (อีสาน)",
    "province": "อุดรธานี",
    "latitude": 17.3975,
    "longitude": 102.7942,
    "radiusMeters": 1600,
    "emailDomains": [
      "udru.ac.th"
    ],
    "website": "https://www.udru.ac.th",
    "color": "#0d9488",
    "studentEstimate": 14500,
    "topSearchKeywords": [
      "สำนักวิทยบริการ มรภ.อุดรธานี",
      "สนามกีฬากลาง มรภ.อุดรธานี",
      "หอประชุม มรภ.อุดรธานี"
    ],
    "presets": [
      {
        "name": "สำนักวิทยบริการและเทคโนโลยีสารสนเทศ มรภ.อุดรธานี",
        "lat": 17.3989,
        "lng": 102.793,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & โรงยิมเนเซียม มรภ.อุดรธานี",
        "lat": 17.3957,
        "lng": 102.7957,
        "category": "sports"
      },
      {
        "name": "ศูนย์อาหารกลาง & โซนคาเฟ่หน้า มรภ.อุดรธานี (หมากแข้ง)",
        "lat": 17.3984,
        "lng": 102.796,
        "category": "dining"
      },
      {
        "name": "ลานกิจกรรมร่มโพธิ์ & สวนพักผ่อน มรภ.อุดรธานี",
        "lat": 17.3963,
        "lng": 102.7926,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา มรภ.อุดรธานี",
        "lat": 17.3996,
        "lng": 102.7949,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่มหาวิทยาลัยราชภัฏอุดรธานี",
        "lat": 17.3953,
        "lng": 102.7936,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "rmuti-korat",
    "universityId": "rmuti",
    "shortCode": "RMUTI",
    "nameTh": "มหาวิทยาลัยเทคโนโลยีราชมงคลอีสาน นครราชสีมา",
    "nameEn": "Rajamangala University of Technology Isan (Nakhon Ratchasima)",
    "campusNameTh": "มทร.อีสาน (นครราชสีมา)",
    "region": "northeast",
    "regionLabel": "ภาคตะวันออกเฉียงเหนือ (อีสาน)",
    "province": "นครราชสีมา",
    "latitude": 14.9878,
    "longitude": 102.1178,
    "radiusMeters": 1800,
    "emailDomains": [
      "rmuti.ac.th"
    ],
    "website": "https://www.rmuti.ac.th",
    "color": "#c2410c",
    "studentEstimate": 16000,
    "topSearchKeywords": [
      "สำนักวิทยบริการ มทร.อีสาน",
      "หอประชุมวทัญญู ณ ถลาง",
      "ซอยสุรนารายณ์ หน้ามทร.อีสาน"
    ],
    "presets": [
      {
        "name": "สำนักวิทยบริการและเทคโนโลยีสารสนเทศ มทร.อีสาน นครราชสีมา",
        "lat": 14.9892,
        "lng": 102.1166,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & โรงยิมเนเซียม มทร.อีสาน นครราชสีมา",
        "lat": 14.986,
        "lng": 102.1193,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลาง & ย่านของกินถนนสุรนารายณ์ หน้า มทร.อีสาน",
        "lat": 14.9887,
        "lng": 102.1196,
        "category": "dining"
      },
      {
        "name": "สวนสุขภาพ & ลานพักผ่อน มทร.อีสาน นครราชสีมา",
        "lat": 14.9866,
        "lng": 102.1162,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & องค์การนักศึกษา มทร.อีสาน",
        "lat": 14.9899,
        "lng": 102.1185,
        "category": "chill"
      },
      {
        "name": "หอประชุมวทัญญู ณ ถลาง มทร.อีสาน นครราชสีมา",
        "lat": 14.9856,
        "lng": 102.1172,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "buu-bangsaen",
    "universityId": "buu",
    "shortCode": "BUU",
    "nameTh": "มหาวิทยาลัยบูรพา",
    "nameEn": "Burapha University (Bangsaen)",
    "campusNameTh": "ม.บูรพา (บางแสน ชลบุรี)",
    "region": "east",
    "regionLabel": "ภาคตะวันออก",
    "province": "ชลบุรี",
    "latitude": 13.276589,
    "longitude": 100.92562,
    "radiusMeters": 1700,
    "emailDomains": [
      "go.buu.ac.th",
      "buu.ac.th"
    ],
    "website": "https://www.buu.ac.th",
    "color": "#ca8a04",
    "studentEstimate": 26500,
    "topSearchKeywords": [
      "สำนักหอสมุด ม.บูรพา",
      "ซอยสดใส หลังมอบูรพา",
      "สนามกีฬาเชาวน์ มณีวงษ์",
      "หอศิลปะและวัฒนธรรมภาคตะวันออก"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุด มหาวิทยาลัยบูรพา บางแสน",
        "lat": 13.2809,
        "lng": 100.9248,
        "category": "study"
      },
      {
        "name": "สนามกีฬาเชาวน์ มณีวงษ์ & ศูนย์สุขภาพ ม.บูรพา",
        "lat": 13.2835,
        "lng": 100.9225,
        "category": "sports"
      },
      {
        "name": "ซอยสดใส & ศูนย์อาหารกลาง ม.บูรพา บางแสน",
        "lat": 13.2792,
        "lng": 100.9285,
        "category": "dining"
      },
      {
        "name": "สวนนันทนาการ & ลานปลาโลมา ม.บูรพา (ใกล้หาดบางแสน)",
        "lat": 13.2785,
        "lng": 100.9218,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต & องค์การนิสิต ม.บูรพา",
        "lat": 13.2818,
        "lng": 100.9258,
        "category": "chill"
      },
      {
        "name": "หอประชุมธำรง บัวศรี & หอศิลปะภาคตะวันออก ม.บูรพา",
        "lat": 13.2824,
        "lng": 100.9234,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "ku-sriracha",
    "universityId": "ku",
    "shortCode": "KU-SRC",
    "nameTh": "มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตศรีราชา",
    "nameEn": "Kasetsart University (Sriracha Campus)",
    "campusNameTh": "ม.เกษตรศาสตร์ ศรีราชา",
    "region": "east",
    "regionLabel": "ภาคตะวันออก",
    "province": "ชลบุรี",
    "latitude": 13.1208,
    "longitude": 100.9197,
    "radiusMeters": 1800,
    "emailDomains": [
      "ku.th",
      "ku.ac.th"
    ],
    "website": "https://www.ku.ac.th",
    "color": "#16a34a",
    "studentEstimate": 13500,
    "topSearchKeywords": [
      "หอสมุดอนุสรณ์ 10 ปี มก.ศรีราชา",
      "ศูนย์กีฬา มก.ศรีราชา",
      "ซอยประตู 3 มก.ศรีราชา"
    ],
    "presets": [
      {
        "name": "หอสมุดอนุสรณ์ 10 ปี ม.เกษตรศาสตร์ ศรีราชา",
        "lat": 13.1222,
        "lng": 100.9185,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬาและสนามกีฬากลาง มก.ศรีราชา",
        "lat": 13.119,
        "lng": 100.9212,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลาง & ซอยประตู 3 (อ่าวอุดม) มก.ศรีราชา",
        "lat": 13.1217,
        "lng": 100.9215,
        "category": "dining"
      },
      {
        "name": "สวนพักผ่อนเชิงเขา & ลานกิจกรรมกลาง มก.ศรีราชา",
        "lat": 13.1196,
        "lng": 100.9181,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต & องค์การบริหาร อบ.มก.ศรีราชา",
        "lat": 13.1229,
        "lng": 100.9204,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่ อาคารบริการวิทยาการ มก.ศรีราชา",
        "lat": 13.1186,
        "lng": 100.9191,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "ku-kamphaengsaen",
    "universityId": "ku",
    "shortCode": "KU-KPS",
    "nameTh": "มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตกำแพงแสน",
    "nameEn": "Kasetsart University (Kamphaeng Saen Campus)",
    "campusNameTh": "ม.เกษตรศาสตร์ กำแพงแสน",
    "region": "central",
    "regionLabel": "ภาคกลางและตะวันตก",
    "province": "นครปฐม",
    "latitude": 14.022999,
    "longitude": 99.973866,
    "radiusMeters": 3000,
    "emailDomains": [
      "ku.th",
      "ku.ac.th"
    ],
    "website": "https://www.ku.ac.th",
    "color": "#15803d",
    "studentEstimate": 18500,
    "topSearchKeywords": [
      "สำนักหอสมุด มก.กำแพงแสน",
      "สระพระพิรุณ กำแพงแสน",
      "ถนนชมพูพันธุ์ทิพย์",
      "ตลาดนัดต้นสัก"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุด ม.เกษตรศาสตร์ กำแพงแสน",
        "lat": 14.024399,
        "lng": 99.972666,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & ศูนย์กีฬา มก.กำแพงแสน",
        "lat": 14.021199,
        "lng": 99.975366,
        "category": "sports"
      },
      {
        "name": "ตลาดนัดต้นสัก & โรงอาหารกลาง มก.กำแพงแสน",
        "lat": 14.023899,
        "lng": 99.975666,
        "category": "dining"
      },
      {
        "name": "สระพระพิรุณ & ถนนชมพูพันธุ์ทิพย์ มก.กำแพงแสน",
        "lat": 14.021799,
        "lng": 99.972266,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต & สโมสรนิสิต มก.กำแพงแสน",
        "lat": 14.025099,
        "lng": 99.974566,
        "category": "chill"
      },
      {
        "name": "อาคารศูนย์มหาวิทยาลัย (หอประชุมใหญ่ มก.กำแพงแสน)",
        "lat": 14.020799,
        "lng": 99.973266,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "su-sanamchandra",
    "universityId": "su",
    "shortCode": "SU",
    "nameTh": "มหาวิทยาลัยศิลปากร พระราชวังสนามจันทร์",
    "nameEn": "Silpakorn University (Sanam Chandra Palace Campus)",
    "campusNameTh": "ม.ศิลปากร สนามจันทร์ (นครปฐม)",
    "region": "central",
    "regionLabel": "ภาคกลางและตะวันตก",
    "province": "นครปฐม",
    "latitude": 13.819001,
    "longitude": 100.040104,
    "radiusMeters": 1500,
    "emailDomains": [
      "su.ac.th",
      "silpakorn.edu"
    ],
    "website": "https://www.silpakorn.edu",
    "color": "#0d9488",
    "studentEstimate": 18500,
    "topSearchKeywords": [
      "สระแก้ว ม.ศิลปากร",
      "หอสมุดสนามจันทร์",
      "ยูเนี่ยน ศิลปากร",
      "ซอยชยาทิพ หน้าม.ศิลปากร"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุดกลาง ม.ศิลปากร พระราชวังสนามจันทร์",
        "lat": 13.820401,
        "lng": 100.038904,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬา & ยิมเนเซียม ม.ศิลปากร สนามจันทร์",
        "lat": 13.817201,
        "lng": 100.041604,
        "category": "sports"
      },
      {
        "name": "โรงอาหารยูเนี่ยน & ซอยชยาทิพ หน้า ม.ศิลปากร สนามจันทร์",
        "lat": 13.819901,
        "lng": 100.041904,
        "category": "dining"
      },
      {
        "name": "สระแก้ว & สะพานสระแก้ว ม.ศิลปากร สนามจันทร์",
        "lat": 13.817801,
        "lng": 100.038504,
        "category": "chill"
      },
      {
        "name": "อาคารเพชรรัตน–สุวัทนา (ยูเนี่ยน) & ชมรมนักศึกษา ม.ศิลปากร",
        "lat": 13.821101,
        "lng": 100.040804,
        "category": "chill"
      },
      {
        "name": "ศูนย์ศิลปวัฒนธรรมเฉลิมพระเกียรติ 6 รอบพระชนมพรรษา ม.ศิลปากร",
        "lat": 13.816801,
        "lng": 100.039504,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "swu-ongkharak",
    "universityId": "swu",
    "shortCode": "SWU-OKR",
    "nameTh": "มหาวิทยาลัยศรีนครินทรวิโรฒ องครักษ์",
    "nameEn": "Srinakharinwirot University (Ongkharak Campus)",
    "campusNameTh": "มศว องครักษ์ (นครนายก)",
    "region": "central",
    "regionLabel": "ภาคกลางและตะวันตก",
    "province": "นครนายก",
    "latitude": 14.1069,
    "longitude": 100.9825,
    "radiusMeters": 2400,
    "emailDomains": [
      "g.swu.ac.th",
      "swu.ac.th"
    ],
    "website": "https://www.swu.ac.th",
    "color": "#475569",
    "studentEstimate": 9500,
    "topSearchKeywords": [
      "สำนักหอสมุดกลาง มศว องครักษ์",
      "ศูนย์กีฬาสิรินธร มศว องครักษ์",
      "สระบัว มศว องครักษ์"
    ],
    "presets": [
      {
        "name": "สำนักหอสมุดกลาง มศว องครักษ์",
        "lat": 14.1083,
        "lng": 100.9813,
        "category": "study"
      },
      {
        "name": "ศูนย์กีฬาสิรินธร & สระว่ายน้ำ มศว องครักษ์",
        "lat": 14.1051,
        "lng": 100.984,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลางหอพักนิสิต & ตลาดนัด มศว องครักษ์",
        "lat": 14.1078,
        "lng": 100.9843,
        "category": "dining"
      },
      {
        "name": "สระบัว & อ่างเก็บน้ำกลาง มศว องครักษ์",
        "lat": 14.1057,
        "lng": 100.9809,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนิสิต & ลานกิจกรรมหอพัก มศว องครักษ์",
        "lat": 14.109,
        "lng": 100.9832,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่ มหาวิทยาลัยศรีนครินทรวิโรฒ องครักษ์",
        "lat": 14.1047,
        "lng": 100.9819,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  },
  {
    "campusId": "kmutnb-prachinburi",
    "universityId": "kmutnb",
    "shortCode": "KMUTNB-PC",
    "nameTh": "มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ วิทยาเขตปราจีนบุรี",
    "nameEn": "KMUTNB (Prachinburi Campus)",
    "campusNameTh": "มจพ. ปราจีนบุรี",
    "region": "east",
    "regionLabel": "ภาคตะวันออก",
    "province": "ปราจีนบุรี",
    "latitude": 14.1619,
    "longitude": 101.3636,
    "radiusMeters": 2200,
    "emailDomains": [
      "email.kmutnb.ac.th",
      "kmutnb.ac.th"
    ],
    "website": "https://www.kmutnb.ac.th",
    "color": "#991b1b",
    "studentEstimate": 6500,
    "topSearchKeywords": [
      "หอสมุด มจพ.ปราจีนบุรี",
      "อ่างเก็บน้ำ มจพ.ปราจีนบุรี",
      "สนามกีฬากลาง มจพ.ปราจีนบุรี"
    ],
    "presets": [
      {
        "name": "หอสมุดกลาง มจพ. วิทยาเขตปราจีนบุรี",
        "lat": 14.1633,
        "lng": 101.3624,
        "category": "study"
      },
      {
        "name": "สนามกีฬากลาง & อาคารพลศึกษา มจพ.ปราจีนบุรี",
        "lat": 14.1601,
        "lng": 101.3651,
        "category": "sports"
      },
      {
        "name": "โรงอาหารกลาง & ตลาดนัดหน้า มจพ.ปราจีนบุรี (เนินหอม)",
        "lat": 14.1628,
        "lng": 101.3654,
        "category": "dining"
      },
      {
        "name": "อ่างเก็บน้ำ & สวนสุขภาพ มจพ.ปราจีนบุรี",
        "lat": 14.1607,
        "lng": 101.362,
        "category": "chill"
      },
      {
        "name": "อาคารกิจกรรมนักศึกษา & สโมสรนักศึกษา มจพ.ปราจีนบุรี",
        "lat": 14.164,
        "lng": 101.3643,
        "category": "chill"
      },
      {
        "name": "หอประชุมใหญ่ มจพ. วิทยาเขตปราจีนบุรี",
        "lat": 14.1597,
        "lng": 101.363,
        "category": "chill"
      }
    ],
    "baselineScores": {
      "studyDemand": 94,
      "cafeCulture": 95,
      "sportsActive": 93,
      "nightlifeDining": 94,
      "greenChill": 95,
      "transitAccess": 90
    }
  }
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
  "psu": {
    "universityId": "psu",
    "universityName": "มหาวิทยาลัยสงขลานครินทร์ (PSU)",
    "domains": [
      "psu.ac.th",
      "email.psu.ac.th",
      "phuket.psu.ac.th",
      "pn.psu.ac.th"
    ],
    "formatPattern": "YY 1 FF XXXXX (10 หลัก: 1-2=ปี พ.ศ., 4-5=รหัสคณะตาม myTCAS; วิทยาเขตดูจากรหัสคณะ)",
    "exampleEmail": "6710210317@psu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      3,
      5
    ],
    "defaultCampus": "วิทยาเขตหาดใหญ่",
    "campusByFacultyCode": {
      "10": "วิทยาเขตหาดใหญ่",
      "11": "วิทยาเขตหาดใหญ่",
      "12": "วิทยาเขตหาดใหญ่",
      "13": "วิทยาเขตหาดใหญ่",
      "14": "วิทยาเขตหาดใหญ่",
      "15": "วิทยาเขตหาดใหญ่",
      "16": "วิทยาเขตหาดใหญ่",
      "18": "วิทยาเขตปัตตานี",
      "19": "วิทยาเขตปัตตานี",
      "20": "วิทยาเขตปัตตานี",
      "21": "วิทยาเขตปัตตานี",
      "22": "วิทยาเขตปัตตานี",
      "23": "วิทยาเขตปัตตานี",
      "24": "วิทยาเขตปัตตานี",
      "25": "วิทยาเขตปัตตานี",
      "26": "วิทยาเขตภูเก็ต",
      "27": "วิทยาเขตภูเก็ต",
      "28": "วิทยาเขตภูเก็ต",
      "29": "วิทยาเขตภูเก็ต",
      "30": "วิทยาเขตสุราษฎร์ธานี",
      "31": "วิทยาเขตสุราษฎร์ธานี",
      "33": "วิทยาเขตสุราษฎร์ธานี",
      "34": "วิทยาเขตตรัง",
      "01": "วิทยาเขตหาดใหญ่",
      "02": "วิทยาเขตหาดใหญ่",
      "03": "วิทยาเขตหาดใหญ่",
      "04": "วิทยาเขตหาดใหญ่",
      "05": "วิทยาเขตหาดใหญ่",
      "06": "วิทยาเขตหาดใหญ่",
      "07": "วิทยาเขตหาดใหญ่",
      "08": "วิทยาเขตหาดใหญ่",
      "09": "วิทยาเขตหาดใหญ่"
    },
    "facultyByCode": {
      "10": "คณะศิลปศาสตร์",
      "11": "คณะนิติศาสตร์",
      "12": "คณะเศรษฐศาสตร์",
      "13": "คณะการแพทย์แผนไทย",
      "14": "คณะเทคนิคการแพทย์",
      "15": "วิทยาลัยนานาชาติ",
      "16": "คณะสัตวแพทยศาสตร์",
      "18": "คณะศึกษาศาสตร์",
      "19": "คณะวิทยาศาสตร์และเทคโนโลยี",
      "20": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "21": "คณะวิทยาการอิสลาม",
      "22": "คณะศิลปกรรมศาสตร์",
      "23": "คณะวิทยาการสื่อสาร",
      "24": "คณะรัฐศาสตร์",
      "25": "คณะพยาบาลศาสตร์ (ปัตตานี)",
      "26": "คณะการบริการและการท่องเที่ยว",
      "27": "คณะวิเทศศึกษา",
      "28": "คณะเทคโนโลยีและสิ่งแวดล้อม",
      "29": "วิทยาลัยการคอมพิวเตอร์",
      "30": "คณะวิทยาศาสตร์และเทคโนโลยีอุตสาหกรรม",
      "31": "คณะศิลปศาสตร์และวิทยาการจัดการ",
      "33": "คณะนวัตกรรมการเกษตร ประมง และอาหาร",
      "34": "คณะพาณิชยศาสตร์และการจัดการ",
      "35": "คณะสถาปัตยกรรมศาสตร์",
      "01": "คณะวิศวกรรมศาสตร์",
      "02": "คณะวิทยาศาสตร์",
      "03": "คณะแพทยศาสตร์",
      "04": "คณะพยาบาลศาสตร์",
      "05": "คณะวิทยาการจัดการ",
      "06": "คณะทรัพยากรธรรมชาติ",
      "07": "คณะเภสัชศาสตร์",
      "08": "คณะทันตแพทยศาสตร์",
      "09": "คณะอุตสาหกรรมเกษตร"
    }
  },
  "cu": {
    "universityId": "cu",
    "universityName": "จุฬาลงกรณ์มหาวิทยาลัย (CU)",
    "domains": [
      "student.chula.ac.th",
      "chula.ac.th"
    ],
    "formatPattern": "YY L XXXXX FF (10 หลัก: 1-2=ปี พ.ศ., 9-10 ท้ายรหัส=รหัสคณะ)",
    "exampleEmail": "6730012321@student.chula.ac.th",
    "campusSlice": null,
    "facultySlice": [
      8,
      10
    ],
    "defaultCampus": "สามย่าน (ปทุมวัน)",
    "facultyByCode": {
      "21": "คณะวิศวกรรมศาสตร์",
      "22": "คณะอักษรศาสตร์",
      "23": "คณะวิทยาศาสตร์",
      "24": "คณะรัฐศาสตร์",
      "25": "คณะสถาปัตยกรรมศาสตร์",
      "26": "คณะพาณิชยศาสตร์และการบัญชี",
      "27": "คณะครุศาสตร์",
      "28": "คณะนิเทศศาสตร์",
      "29": "คณะเศรษฐศาสตร์",
      "30": "คณะแพทยศาสตร์",
      "31": "คณะสัตวแพทยศาสตร์",
      "32": "คณะทันตแพทยศาสตร์",
      "33": "คณะเภสัชศาสตร์",
      "34": "คณะนิติศาสตร์",
      "35": "คณะศิลปกรรมศาสตร์",
      "36": "คณะพยาบาลศาสตร์",
      "37": "คณะสหเวชศาสตร์",
      "38": "คณะจิตวิทยา",
      "39": "คณะวิทยาศาสตร์การกีฬา",
      "40": "สำนักวิชาทรัพยากรการเกษตร",
      "56": "สถาบันนวัตกรรมบูรณาการ (BAScii)"
    }
  },
  "tu": {
    "universityId": "tu",
    "universityName": "มหาวิทยาลัยธรรมศาสตร์ (TU)",
    "domains": [
      "dome.tu.ac.th",
      "tu.ac.th",
      "tbs.tu.ac.th"
    ],
    "formatPattern": "YY FF XXXXXX (10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "6701012345@dome.tu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "ศูนย์รังสิต / ท่าพระจันทร์",
    "facultyByCode": {
      "10": "คณะวิศวกรรมศาสตร์",
      "11": "คณะแพทยศาสตร์",
      "12": "คณะสหเวชศาสตร์",
      "13": "คณะทันตแพทยศาสตร์",
      "14": "คณะพยาบาลศาสตร์",
      "15": "คณะศิลปกรรมศาสตร์",
      "16": "คณะสถาปัตยกรรมศาสตร์และการผังเมือง",
      "17": "คณะสาธารณสุขศาสตร์",
      "18": "คณะเภสัชศาสตร์",
      "19": "คณะวิทยาการเรียนรู้และศึกษาศาสตร์",
      "22": "สถาบันเทคโนโลยีนานาชาติสิรินธร (SIIT)",
      "23": "วิทยาลัยนวัตกรรม (CITU)",
      "27": "วิทยาลัยนานาชาติปรีดี พนมยงค์ (PBIC)",
      "28": "วิทยาลัยโลกคดีศึกษา (GSSE)",
      "29": "วิทยาลัยแพทยศาสตร์นานาชาติจุฬาภรณ์",
      "30": "วิทยาลัยพัฒนศาสตร์ ป๋วย อึ๊งภากรณ์",
      "01": "คณะนิติศาสตร์",
      "02": "คณะพาณิชยศาสตร์และการบัญชี",
      "03": "คณะรัฐศาสตร์",
      "04": "คณะเศรษฐศาสตร์",
      "05": "คณะสังคมสงเคราะห์ศาสตร์",
      "06": "คณะศิลปศาสตร์",
      "07": "คณะวารสารศาสตร์และสื่อสารมวลชน",
      "08": "คณะสังคมวิทยาและมานุษยวิทยา",
      "09": "คณะวิทยาศาสตร์และเทคโนโลยี"
    }
  },
  "ku": {
    "universityId": "ku",
    "universityName": "มหาวิทยาลัยเกษตรศาสตร์ (KU)",
    "domains": [
      "ku.th",
      "ku.ac.th"
    ],
    "formatPattern": "YY C FF XXXXX (10 หลัก: 1-2=ปี พ.ศ., 3=วิทยาเขต, 4-5=รหัสคณะ)",
    "exampleEmail": "6710512345@ku.th",
    "campusSlice": [
      2,
      3
    ],
    "facultySlice": [
      3,
      5
    ],
    "defaultCampus": "วิทยาเขตบางเขน",
    "campusByCode": {
      "1": "วิทยาเขตบางเขน",
      "2": "วิทยาเขตกำแพงแสน",
      "3": "วิทยาเขตศรีราชา",
      "4": "วิทยาเขตเฉลิมพระเกียรติ จ.สกลนคร"
    },
    "facultyByCode": {
      "10": "คณะอุตสาหกรรมเกษตร",
      "11": "คณะมนุษยศาสตร์",
      "12": "คณะบริหารธุรกิจ",
      "13": "คณะเทคนิคการสัตวแพทย์",
      "14": "คณะสถาปัตยกรรมศาสตร์",
      "15": "คณะสิ่งแวดล้อม",
      "16": "วิทยาลัยบูรณาการศาสตร์",
      "34": "คณะแพทยศาสตร์",
      "36": "คณะพยาบาลศาสตร์",
      "37": "คณะเภสัชศาสตร์",
      "01": "คณะเกษตร",
      "02": "คณะประมง",
      "03": "คณะวนศาสตร์",
      "04": "คณะวิทยาศาสตร์",
      "05": "คณะวิศวกรรมศาสตร์",
      "06": "คณะศึกษาศาสตร์",
      "07": "คณะเศรษฐศาสตร์",
      "08": "คณะสังคมศาสตร์",
      "09": "คณะสัตวแพทยศาสตร์"
    }
  },
  "mu": {
    "universityId": "mu",
    "universityName": "มหาวิทยาลัยมหิดล (MU)",
    "domains": [
      "student.mahidol.ac.th",
      "mahidol.ac.th",
      "mahidol.edu"
    ],
    "formatPattern": "YY FF XXX (7 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ/ส่วนงาน)",
    "exampleEmail": "6705123@student.mahidol.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "วิทยาเขตศาลายา",
    "campusByFacultyCode": {
      "15": "วิทยาเขตพญาไท",
      "01": "วิทยาเขตบางกอกน้อย (ศิริราช)",
      "02": "วิทยาเขตพญาไท",
      "03": "วิทยาเขตพญาไท",
      "04": "วิทยาเขตพญาไท",
      "05": "วิทยาเขตพญาไท / ศาลายา",
      "08": "วิทยาเขตพญาไท"
    },
    "facultyByCode": {
      "10": "คณะสิ่งแวดล้อมและทรัพยากรศาสตร์",
      "11": "คณะศิลปศาสตร์",
      "12": "คณะสังคมศาสตร์และมนุษยศาสตร์",
      "13": "คณะสัตวแพทยศาสตร์",
      "14": "คณะกายภาพบำบัด",
      "15": "คณะเวชศาสตร์เขตร้อน",
      "16": "วิทยาลัยนานาชาติ (MUIC)",
      "17": "วิทยาลัยดุริยางคศิลป์",
      "18": "วิทยาลัยวิทยาศาสตร์และเทคโนโลยีการกีฬา",
      "19": "วิทยาลัยศาสนศึกษา",
      "20": "วิทยาลัยการจัดการ (CMMU)",
      "21": "คณะเทคโนโลยีสารสนเทศและการสื่อสาร (ICT)",
      "01": "คณะแพทยศาสตร์ศิริราชพยาบาล",
      "02": "คณะแพทยศาสตร์โรงพยาบาลรามาธิบดี",
      "03": "คณะทันตแพทยศาสตร์",
      "04": "คณะเภสัชศาสตร์",
      "05": "คณะวิทยาศาสตร์",
      "06": "คณะพยาบาลศาสตร์",
      "07": "คณะเทคนิคการแพทย์",
      "08": "คณะสาธารณสุขศาสตร์",
      "09": "คณะวิศวกรรมศาสตร์"
    }
  },
  "kmitl": {
    "universityId": "kmitl",
    "universityName": "สจล. ลาดกระบัง (KMITL)",
    "domains": [
      "kmitl.ac.th"
    ],
    "formatPattern": "YY FF XXXX (8 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67011234@kmitl.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "ลาดกระบัง",
    "facultyByCode": {
      "10": "คณะบริหารธุรกิจ (KBS)",
      "11": "วิทยาลัยนวัตกรรมการผลิตขั้นสูง",
      "13": "วิทยาลัยอุตสาหกรรมการบินนานาชาติ",
      "14": "คณะศิลปศาสตร์",
      "15": "คณะแพทยศาสตร์",
      "16": "วิทยาลัยวิศวกรรมสังคีต",
      "17": "คณะทันตแพทยศาสตร์",
      "18": "คณะพยาบาลศาสตร์",
      "01": "คณะวิศวกรรมศาสตร์",
      "02": "คณะสถาปัตยกรรมศาสตร์ ศิลปะและการออกแบบ",
      "03": "คณะครุศาสตร์อุตสาหกรรมและเทคโนโลยี",
      "04": "คณะเทคโนโลยีการเกษตร",
      "05": "คณะวิทยาศาสตร์",
      "07": "คณะเทคโนโลยีสารสนเทศ (IT)",
      "08": "คณะอุตสาหกรรมอาหาร"
    }
  },
  "kmutt": {
    "universityId": "kmutt",
    "universityName": "มจธ. บางมด (KMUTT)",
    "domains": [
      "mail.kmutt.ac.th",
      "kmutt.ac.th"
    ],
    "formatPattern": "YY LL FF DD SSS (11 หลัก: 1-2=ปี พ.ศ., 5-6=รหัสคณะ)",
    "exampleEmail": "67070501001@mail.kmutt.ac.th",
    "campusSlice": null,
    "facultySlice": [
      4,
      6
    ],
    "defaultCampus": "วิทยาเขตบางมด",
    "facultyByCode": {
      "10": "บัณฑิตวิทยาลัยการจัดการและนวัตกรรม (GMI)",
      "01": "คณะวิศวกรรมศาสตร์",
      "02": "คณะครุศาสตร์อุตสาหกรรมและเทคโนโลยี",
      "04": "คณะวิทยาศาสตร์",
      "05": "คณะเทคโนโลยีสารสนเทศ (SIT)",
      "06": "คณะสถาปัตยกรรมศาสตร์และการออกแบบ",
      "07": "สถาบันวิทยาการหุ่นยนต์ภาคสนาม (FIBO)",
      "08": "คณะพลังงาน สิ่งแวดล้อมและวัสดุ",
      "09": "คณะศิลปศาสตร์"
    }
  },
  "kmutnb": {
    "universityId": "kmutnb",
    "universityName": "มจพ. พระนครเหนือ (KMUTNB)",
    "domains": [
      "email.kmutnb.ac.th",
      "kmutnb.ac.th"
    ],
    "formatPattern": "YY FF DD SSSSS C (13 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "6701012610011@email.kmutnb.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "กรุงเทพฯ (วงศ์สว่าง)",
    "campusByFacultyCode": {
      "14": "วิทยาเขตปราจีนบุรี",
      "05": "วิทยาเขตปราจีนบุรี",
      "06": "วิทยาเขตปราจีนบุรี"
    },
    "facultyByCode": {
      "11": "คณะสถาปัตยกรรมและการออกแบบ",
      "14": "คณะบริหารธุรกิจและอุตสาหกรรมบริการ",
      "15": "คณะพัฒนาธุรกิจและอุตสาหกรรม",
      "01": "คณะวิศวกรรมศาสตร์",
      "02": "คณะครุศาสตร์อุตสาหกรรม",
      "03": "วิทยาลัยเทคโนโลยีอุตสาหกรรม (CIT)",
      "04": "คณะวิทยาศาสตร์ประยุกต์",
      "05": "คณะอุตสาหกรรมเกษตรดิจิทัล",
      "06": "คณะเทคโนโลยีและการจัดการอุตสาหกรรม",
      "07": "คณะเทคโนโลยีสารสนเทศและนวัตกรรมดิจิทัล",
      "08": "คณะศิลปศาสตร์ประยุกต์"
    }
  },
  "swu": {
    "universityId": "swu",
    "universityName": "มหาวิทยาลัยศรีนครินทรวิโรฒ (SWU)",
    "domains": [
      "g.swu.ac.th",
      "swu.ac.th"
    ],
    "formatPattern": "YY T FF LL SSSS (11 หลัก: 1-2=ปี พ.ศ., 4-5=รหัสคณะ)",
    "exampleEmail": "67101010001@g.swu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      3,
      5
    ],
    "defaultCampus": "ประสานมิตร (อโศก)",
    "campusByFacultyCode": {
      "10": "องครักษ์ (นครนายก)",
      "12": "องครักษ์ (นครนายก)",
      "05": "องครักษ์ (นครนายก)",
      "06": "องครักษ์ (นครนายก)",
      "07": "องครักษ์ (นครนายก)",
      "08": "องครักษ์ (นครนายก)"
    },
    "facultyByCode": {
      "10": "คณะวิศวกรรมศาสตร์",
      "11": "คณะศิลปกรรมศาสตร์",
      "12": "คณะกายภาพบำบัด",
      "13": "คณะบริหารธุรกิจเพื่อสังคม",
      "14": "คณะเศรษฐศาสตร์",
      "15": "วิทยาลัยนวัตกรรมสื่อสารสังคม (COSCI)",
      "16": "วิทยาลัยอุตสาหกรรมสร้างสรรค์",
      "01": "คณะศึกษาศาสตร์",
      "02": "คณะมนุษยศาสตร์",
      "03": "คณะสังคมศาสตร์",
      "04": "คณะวิทยาศาสตร์",
      "05": "คณะพลศึกษา",
      "06": "คณะแพทยศาสตร์",
      "07": "คณะพยาบาลศาสตร์",
      "08": "คณะเภสัชศาสตร์",
      "09": "คณะทันตแพทยศาสตร์"
    }
  },
  "bu": {
    "universityId": "bu",
    "universityName": "มหาวิทยาลัยกรุงเทพ (BU)",
    "domains": [
      "bumail.net",
      "bu.ac.th"
    ],
    "formatPattern": "YY FF XXXXXX (10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "6703012345@bumail.net",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "วิทยาเขตรังสิต",
    "facultyByCode": {
      "10": "คณะสถาปัตยกรรมศาสตร์",
      "11": "คณะการสร้างเจ้าของธุรกิจและการบริหารกิจการ (BUSEM)",
      "12": "คณะดิจิทัลมีเดียและศิลปะภาพยนตร์",
      "13": "วิทยาลัยนานาชาติ (BUIC)",
      "01": "คณะบัญชี",
      "02": "คณะบริหารธุรกิจ",
      "03": "คณะนิเทศศาสตร์",
      "04": "คณะมนุษยศาสตร์และการจัดการการท่องเที่ยว",
      "05": "คณะนิติศาสตร์",
      "06": "คณะเศรษฐศาสตร์และการลงทุน",
      "07": "คณะเทคโนโลยีสารสนเทศและนวัตกรรม",
      "08": "คณะศิลปกรรมศาสตร์",
      "09": "คณะวิศวกรรมศาสตร์"
    }
  },
  "cmu": {
    "universityId": "cmu",
    "universityName": "มหาวิทยาลัยเชียงใหม่ (CMU)",
    "domains": [
      "cmu.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (9 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "670610123@cmu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "สวนสัก (สุเทพ)",
    "facultyByCode": {
      "10": "คณะเภสัชศาสตร์",
      "11": "คณะเทคนิคการแพทย์",
      "12": "คณะพยาบาลศาสตร์",
      "13": "คณะอุตสาหกรรมเกษตร",
      "14": "คณะสัตวแพทยศาสตร์",
      "15": "คณะบริหารธุรกิจ",
      "16": "คณะเศรษฐศาสตร์",
      "17": "คณะสถาปัตยกรรมศาสตร์",
      "18": "คณะการสื่อสารมวลชน",
      "19": "คณะรัฐศาสตร์และรัฐประศาสนศาสตร์",
      "20": "คณะนิติศาสตร์",
      "21": "วิทยาลัยศิลปะ สื่อ และเทคโนโลยี (CAMT)",
      "24": "วิทยาลัยนานาชาตินวัตกรรมดิจิทัล",
      "01": "คณะมนุษยศาสตร์",
      "02": "คณะศึกษาศาสตร์",
      "03": "คณะวิจิตรศิลป์",
      "04": "คณะสังคมศาสตร์",
      "05": "คณะวิทยาศาสตร์",
      "06": "คณะวิศวกรรมศาสตร์",
      "07": "คณะแพทยศาสตร์",
      "08": "คณะเกษตรศาสตร์",
      "09": "คณะทันตแพทยศาสตร์"
    }
  },
  "mfu": {
    "universityId": "mfu",
    "universityName": "มหาวิทยาลัยแม่ฟ้าหลวง (MFU)",
    "domains": [
      "lamduan.mfu.ac.th",
      "mfu.ac.th"
    ],
    "formatPattern": "YY L FF MM SSS (10 หลัก: 1-2=ปี พ.ศ., 4-5=รหัสสำนักวิชา)",
    "exampleEmail": "6731301001@lamduan.mfu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      3,
      5
    ],
    "defaultCampus": "เชียงราย",
    "facultyByCode": {
      "10": "สำนักวิชาศิลปศาสตร์",
      "11": "สำนักวิชาวิทยาศาสตร์",
      "12": "สำนักวิชาการจัดการ",
      "13": "สำนักวิชาเทคโนโลยีดิจิทัลประยุกต์ (IT)",
      "14": "สำนักวิชาอุตสาหกรรมเกษตร",
      "15": "สำนักวิชานิติศาสตร์",
      "16": "สำนักวิชาวิทยาศาสตร์เครื่องสำอาง",
      "17": "สำนักวิชาวิทยาศาสตร์สุขภาพ",
      "18": "สำนักวิชาพยาบาลศาสตร์",
      "19": "สำนักวิชาเวชศาสตร์ชะลอวัยและฟื้นฟูสุขภาพ",
      "20": "สำนักวิชาแพทยศาสตร์",
      "21": "สำนักวิชาทันตแพทยศาสตร์",
      "22": "สำนักวิชานวัตกรรมสังคม",
      "23": "สำนักวิชาจีนวิทยา",
      "24": "สำนักวิชาการแพทย์บูรณาการ"
    }
  },
  "nu": {
    "universityId": "nu",
    "universityName": "มหาวิทยาลัยนเรศวร (NU)",
    "domains": [
      "nu.ac.th"
    ],
    "formatPattern": "YY FF SSSS (8 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67061234@nu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "พิษณุโลก (ท่าโพธิ์)",
    "facultyByCode": {
      "10": "คณะสาธารณสุขศาสตร์",
      "11": "คณะสหเวชศาสตร์",
      "12": "คณะสถาปัตยกรรมศาสตร์ ศิลปะและการออกแบบ",
      "13": "คณะบริหารธุรกิจ เศรษฐศาสตร์และการสื่อสาร (BEC)",
      "14": "คณะนิติศาสตร์",
      "15": "คณะสังคมศาสตร์",
      "16": "คณะวิทยาศาสตร์การแพทย์",
      "17": "วิทยาลัยนานาชาติ",
      "18": "คณะโลจิสติกส์และดิจิทัลซัพพลายเชน",
      "01": "คณะเกษตรศาสตร์ ทรัพยากรธรรมชาติและสิ่งแวดล้อม",
      "02": "คณะเภสัชศาสตร์",
      "03": "คณะวิทยาศาสตร์",
      "04": "คณะมนุษยศาสตร์",
      "05": "คณะศึกษาศาสตร์",
      "06": "คณะวิศวกรรมศาสตร์",
      "07": "คณะแพทยศาสตร์",
      "08": "คณะพยาบาลศาสตร์",
      "09": "คณะทันตแพทยศาสตร์"
    }
  },
  "up": {
    "universityId": "up",
    "universityName": "มหาวิทยาลัยพะเยา (UP)",
    "domains": [
      "up.ac.th"
    ],
    "formatPattern": "YY FF SSSS (8 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67021234@up.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "พะเยา (แม่กา)",
    "facultyByCode": {
      "10": "คณะสหเวชศาสตร์",
      "11": "คณะทันตแพทยศาสตร์",
      "12": "คณะสาธารณสุขศาสตร์",
      "13": "คณะพลังงานและสิ่งแวดล้อม",
      "14": "คณะบริหารธุรกิจและนิเทศศาสตร์",
      "15": "คณะนิติศาสตร์",
      "16": "คณะศิลปศาสตร์",
      "17": "คณะรัฐศาสตร์และสังคมศาสตร์",
      "18": "วิทยาลัยการศึกษา",
      "01": "คณะเกษตรศาสตร์และทรัพยากรธรรมชาติ",
      "02": "คณะเทคโนโลยีสารสนเทศและการสื่อสาร (ICT)",
      "03": "คณะวิทยาศาสตร์",
      "04": "คณะวิศวกรรมศาสตร์",
      "05": "คณะสถาปัตยกรรมศาสตร์และศิลปกรรมศาสตร์",
      "06": "คณะแพทยศาสตร์",
      "07": "คณะพยาบาลศาสตร์",
      "08": "คณะเภสัชศาสตร์",
      "09": "คณะวิทยาศาสตร์การแพทย์"
    }
  },
  "kku": {
    "universityId": "kku",
    "universityName": "มหาวิทยาลัยขอนแก่น (KKU)",
    "domains": [
      "kkumail.com",
      "kku.ac.th"
    ],
    "formatPattern": "YY L FF XXXXX (10 หลัก: 1-2=ปี พ.ศ., 4-5=รหัสคณะ)",
    "exampleEmail": "6730412345@kkumail.com",
    "campusSlice": null,
    "facultySlice": [
      3,
      5
    ],
    "defaultCampus": "มอดินแดง (ขอนแก่น)",
    "facultyByCode": {
      "11": "คณะสาธารณสุขศาสตร์",
      "13": "คณะทันตแพทยศาสตร์",
      "15": "คณะเภสัชศาสตร์",
      "16": "คณะเทคโนโลยี",
      "18": "คณะสัตวแพทยศาสตร์",
      "20": "คณะสถาปัตยกรรมศาสตร์",
      "21": "คณะบริหารธุรกิจและการบัญชี",
      "22": "คณะศิลปกรรมศาสตร์",
      "27": "คณะนิติศาสตร์",
      "29": "วิทยาลัยนานาชาติ",
      "32": "คณะเศรษฐศาสตร์",
      "38": "วิทยาลัยการคอมพิวเตอร์",
      "45": "คณะสหวิทยาการ",
      "02": "คณะวิทยาศาสตร์",
      "03": "คณะเกษตรศาสตร์",
      "04": "คณะวิศวกรรมศาสตร์",
      "05": "คณะศึกษาศาสตร์",
      "06": "คณะพยาบาลศาสตร์",
      "07": "คณะแพทยศาสตร์",
      "08": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "09": "คณะเทคนิคการแพทย์"
    }
  },
  "sut": {
    "universityId": "sut",
    "universityName": "มหาวิทยาลัยเทคโนโลยีสุรนารี (SUT)",
    "domains": [
      "g.sut.ac.th",
      "sut.ac.th"
    ],
    "formatPattern": "B YY FF SSS (ตัวเลข 7 หลักหลังตัวอักษร: 1-2=ปี พ.ศ., 3-4=สำนักวิชา)",
    "exampleEmail": "b6701123@g.sut.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "นครราชสีมา",
    "facultyByCode": {
      "01": "สำนักวิชาวิศวกรรมศาสตร์",
      "02": "สำนักวิชาเทคโนโลยีการเกษตร",
      "03": "สำนักวิชาเทคโนโลยีสังคม",
      "04": "สำนักวิชาวิทยาศาสตร์",
      "05": "สำนักวิชาแพทยศาสตร์",
      "06": "สำนักวิชาพยาบาลศาสตร์",
      "07": "สำนักวิชาทันตแพทยศาสตร์",
      "08": "สำนักวิชาสาธารณสุขศาสตร์",
      "09": "สำนักวิชาศาสตร์และศิลป์ดิจิทัล"
    }
  },
  "msu": {
    "universityId": "msu",
    "universityName": "มหาวิทยาลัยมหาสารคาม (MSU)",
    "domains": [
      "msu.ac.th"
    ],
    "formatPattern": "YY FF SSSS (8–11 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67011234@msu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "ขามเรียง (ม.ใหม่)",
    "facultyByCode": {
      "10": "คณะศิลปกรรมศาสตร์และวัฒนธรรมศาสตร์",
      "11": "คณะการท่องเที่ยวและการโรงแรม",
      "12": "คณะสถาปัตยกรรมศาสตร์ ผังเมืองและนฤมิตศิลป์",
      "13": "คณะสิ่งแวดล้อมและทรัพยากรศาสตร์",
      "14": "คณะแพทยศาสตร์",
      "15": "คณะสาธารณสุขศาสตร์",
      "16": "คณะสัตวแพทยศาสตร์",
      "17": "คณะนิติศาสตร์",
      "18": "วิทยาลัยการเมืองการปกครอง",
      "19": "วิทยาลัยดุริยางคศิลป์",
      "01": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "02": "คณะวิทยาศาสตร์",
      "03": "คณะวิศวกรรมศาสตร์",
      "04": "คณะพยาบาลศาสตร์",
      "05": "คณะศึกษาศาสตร์",
      "06": "คณะเภสัชศาสตร์",
      "07": "คณะเทคโนโลยี",
      "08": "คณะวิทยาการสารสนเทศ",
      "09": "คณะการบัญชีและการจัดการ (MBS)"
    }
  },
  "ubu": {
    "universityId": "ubu",
    "universityName": "มหาวิทยาลัยอุบลราชธานี (UBU)",
    "domains": [
      "ubu.ac.th"
    ],
    "formatPattern": "YY FF SSSS (8–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67021234@ubu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "วารินชำราบ (อุบลราชธานี)",
    "facultyByCode": {
      "10": "คณะนิติศาสตร์",
      "11": "คณะรัฐศาสตร์",
      "12": "คณะศึกษาศาสตร์",
      "01": "คณะเกษตรศาสตร์",
      "02": "คณะวิศวกรรมศาสตร์",
      "03": "คณะวิทยาศาสตร์",
      "04": "คณะศิลปศาสตร์",
      "05": "คณะเภสัชศาสตร์",
      "06": "คณะบริหารศาสตร์",
      "07": "คณะพยาบาลศาสตร์",
      "08": "วิทยาลัยแพทยศาสตร์และการสาธารณสุข",
      "09": "คณะศิลปประยุกต์และสถาปัตยกรรมศาสตร์"
    }
  },
  "buu": {
    "universityId": "buu",
    "universityName": "มหาวิทยาลัยบูรพา (BUU)",
    "domains": [
      "go.buu.ac.th",
      "buu.ac.th"
    ],
    "formatPattern": "YY FF SSSS (8 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67031234@go.buu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "บางแสน (ชลบุรี)",
    "facultyByCode": {
      "10": "คณะสหเวชศาสตร์",
      "11": "คณะวิทยาการสารสนเทศ",
      "12": "คณะการจัดการและการท่องเที่ยว",
      "13": "คณะรัฐศาสตร์และนิติศาสตร์",
      "14": "คณะโลจิสติกส์",
      "15": "คณะวิทยาศาสตร์การกีฬา",
      "16": "คณะดนตรีและการแสดง",
      "17": "วิทยาลัยนานาชาติ",
      "01": "คณะศึกษาศาสตร์",
      "02": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "03": "คณะวิทยาศาสตร์",
      "04": "คณะพยาบาลศาสตร์",
      "05": "คณะวิศวกรรมศาสตร์",
      "06": "คณะศิลปกรรมศาสตร์",
      "07": "คณะสาธารณสุขศาสตร์",
      "08": "คณะแพทยศาสตร์",
      "09": "คณะเภสัชศาสตร์"
    }
  },
  "su": {
    "universityId": "su",
    "universityName": "มหาวิทยาลัยศิลปากร (SU)",
    "domains": [
      "su.ac.th",
      "silpakorn.edu"
    ],
    "formatPattern": "YY FF SSSSS (9 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "670512345@su.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "พระราชวังสนามจันทร์ (นครปฐม)",
    "campusByFacultyCode": {
      "10": "วังท่าพระ / ตลิ่งชัน",
      "11": "วังท่าพระ",
      "12": "เพชรบุรีไอทีแคมปัส",
      "13": "เพชรบุรีไอทีแคมปัส / สนามจันทร์",
      "14": "เพชรบุรีไอทีแคมปัส / สนามจันทร์",
      "01": "วังท่าพระ",
      "02": "วังท่าพระ / สนามจันทร์",
      "03": "วังท่าพระ",
      "04": "วังท่าพระ / สนามจันทร์",
      "05": "พระราชวังสนามจันทร์",
      "06": "พระราชวังสนามจันทร์",
      "07": "พระราชวังสนามจันทร์",
      "08": "พระราชวังสนามจันทร์",
      "09": "พระราชวังสนามจันทร์"
    },
    "facultyByCode": {
      "10": "คณะดุริยางคศาสตร์",
      "11": "วิทยาลัยนานาชาติ",
      "12": "คณะสัตวศาสตร์และเทคโนโลยีการเกษตร",
      "13": "คณะวิทยาการจัดการ",
      "14": "คณะเทคโนโลยีสารสนเทศและการสื่อสาร (ICT)",
      "01": "คณะจิตรกรรม ประติมากรรมและภาพพิมพ์",
      "02": "คณะสถาปัตยกรรมศาสตร์",
      "03": "คณะโบราณคดี",
      "04": "คณะมัณฑนศิลป์",
      "05": "คณะอักษรศาสตร์",
      "06": "คณะศึกษาศาสตร์",
      "07": "คณะวิทยาศาสตร์",
      "08": "คณะเภสัชศาสตร์",
      "09": "คณะวิศวกรรมศาสตร์และเทคโนโลยีอุตสาหกรรม"
    }
  },
  "wu": {
    "universityId": "wu",
    "universityName": "มหาวิทยาลัยวลัยลักษณ์ (WU)",
    "domains": [
      "wu.ac.th",
      "mail.wu.ac.th"
    ],
    "formatPattern": "B YY FF SSS (ตัวเลข 7–8 หลัก: 1-2=ปี พ.ศ., 3-4=สำนักวิชา)",
    "exampleEmail": "b6701123@wu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "ท่าศาลา (นครศรีธรรมราช)",
    "facultyByCode": {
      "10": "สำนักวิชาเภสัชศาสตร์",
      "11": "สำนักวิชาพยาบาลศาสตร์",
      "12": "สำนักวิชาสหเวชศาสตร์",
      "13": "สำนักวิชาสาธารณสุขศาสตร์",
      "14": "สำนักวิชาเทคโนโลยีการเกษตรและอุตสาหกรรมอาหาร",
      "15": "สำนักวิชาสถาปัตยกรรมศาสตร์และการออกแบบ",
      "01": "สำนักวิชาวิศวกรรมศาสตร์และเทคโนโลยี",
      "02": "สำนักวิชาสารสนเทศศาสตร์",
      "03": "สำนักวิชาการจัดการ",
      "04": "สำนักวิชาการบัญชีและการเงิน",
      "05": "สำนักวิชาศิลปศาสตร์",
      "06": "สำนักวิชารัฐศาสตร์และรัฐประศาสนศาสตร์",
      "07": "สำนักวิชานิติศาสตร์",
      "08": "สำนักวิชาวิทยาศาสตร์",
      "09": "สำนักวิชาแพทยศาสตร์"
    }
  },
  "skru": {
    "universityId": "skru",
    "universityName": "มหาวิทยาลัยราชภัฏสงขลา (SKRU)",
    "domains": [
      "skru.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (9–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "670112345@skru.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "วิทยาเขตสงขลา (เขารูปช้าง)",
    "facultyByCode": {
      "01": "คณะครุศาสตร์",
      "02": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "03": "คณะวิทยาศาสตร์และเทคโนโลยี",
      "04": "คณะวิทยาการจัดการ",
      "05": "คณะเทคโนโลยีการเกษตร",
      "06": "คณะศิลปกรรมศาสตร์",
      "07": "คณะเทคโนโลยีอุตสาหกรรม"
    }
  },
  "tsu": {
    "universityId": "tsu",
    "universityName": "มหาวิทยาลัยทักษิณ (TSU)",
    "domains": [
      "tsu.ac.th",
      "std.tsu.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (9–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "670112345@tsu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "วิทยาเขตสงขลา",
    "campusByFacultyCode": {
      "10": "วิทยาเขตพัทลุง",
      "11": "วิทยาเขตพัทลุง",
      "01": "วิทยาเขตสงขลา",
      "02": "วิทยาเขตสงขลา",
      "03": "วิทยาเขตพัทลุง",
      "04": "วิทยาเขตสงขลา",
      "05": "วิทยาเขตสงขลา",
      "06": "วิทยาเขตสงขลา",
      "07": "วิทยาเขตพัทลุง",
      "08": "วิทยาเขตพัทลุง",
      "09": "วิทยาเขตพัทลุง"
    },
    "facultyByCode": {
      "10": "คณะพยาบาลศาสตร์",
      "11": "คณะอุตสาหกรรมเกษตรและชีวภาพ",
      "01": "คณะศึกษาศาสตร์",
      "02": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "03": "คณะวิทยาศาสตร์และนวัตกรรมดิจิทัล",
      "04": "คณะเศรษฐศาสตร์และบริหารธุรกิจ",
      "05": "คณะนิติศาสตร์",
      "06": "คณะศิลปกรรมศาสตร์",
      "07": "คณะวิทยาการสุขภาพและการกีฬา",
      "08": "คณะเทคโนโลยีและการพัฒนาชุมชน",
      "09": "คณะวิศวกรรมศาสตร์"
    }
  },
  "pkru": {
    "universityId": "pkru",
    "universityName": "มหาวิทยาลัยราชภัฏภูเก็ต (PKRU)",
    "domains": [
      "pkru.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (9–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "670112345@pkru.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "ภูเก็ต",
    "facultyByCode": {
      "01": "คณะครุศาสตร์",
      "02": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "03": "คณะวิทยาศาสตร์และเทคโนโลยี",
      "04": "คณะวิทยาการจัดการ",
      "05": "คณะเทคโนโลยีการเกษตร"
    }
  },
  "ruts": {
    "universityId": "ruts",
    "universityName": "มหาวิทยาลัยเทคโนโลยีราชมงคลศรีวิชัย (RUTS)",
    "domains": [
      "rmutsv.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (9–11 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "670112345@rmutsv.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "วิทยาเขตสงขลา",
    "facultyByCode": {
      "01": "คณะวิศวกรรมศาสตร์",
      "02": "คณะบริหารธุรกิจ",
      "03": "คณะศิลปศาสตร์",
      "04": "คณะครุศาสตร์อุตสาหกรรมและเทคโนโลยี",
      "05": "คณะสถาปัตยกรรมศาสตร์",
      "06": "คณะวิทยาศาสตร์และเทคโนโลยีการประมง",
      "07": "คณะเกษตรศาสตร์",
      "08": "คณะสัตวแพทยศาสตร์",
      "09": "วิทยาลัยโรงแรมและการท่องเที่ยว"
    }
  },
  "sru": {
    "universityId": "sru",
    "universityName": "มหาวิทยาลัยราชภัฏสุราษฎร์ธานี (SRU)",
    "domains": [
      "sru.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (9–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "670112345@sru.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "สุราษฎร์ธานี (ขุนทะเล)",
    "facultyByCode": {
      "01": "คณะครุศาสตร์",
      "02": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "03": "คณะวิทยาศาสตร์และเทคโนโลยี",
      "04": "คณะวิทยาการจัดการ",
      "05": "คณะนิติศาสตร์",
      "06": "คณะพยาบาลศาสตร์",
      "07": "วิทยาลัยนานาชาติการท่องเที่ยว"
    }
  },
  "nstru": {
    "universityId": "nstru",
    "universityName": "มหาวิทยาลัยราชภัฏนครศรีธรรมราช (NSTRU)",
    "domains": [
      "nstru.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (9–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "670112345@nstru.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "นครศรีธรรมราช (ท่างิ้ว)",
    "facultyByCode": {
      "01": "คณะครุศาสตร์",
      "02": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "03": "คณะวิทยาศาสตร์และเทคโนโลยี",
      "04": "คณะวิทยาการจัดการ",
      "05": "คณะเทคโนโลยีอุตสาหกรรม"
    }
  },
  "ru": {
    "universityId": "ru",
    "universityName": "มหาวิทยาลัยรามคำแหง (RU)",
    "domains": [
      "ru.ac.th",
      "rumail.ru.ac.th"
    ],
    "formatPattern": "YY FF XXXXXX (10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "6701012345@rumail.ru.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "วิทยาเขตหัวหมาก",
    "facultyByCode": {
      "10": "คณะศิลปกรรมศาสตร์",
      "11": "คณะพัฒนาทรัพยากรมนุษย์",
      "12": "คณะสาธารณสุขศาสตร์",
      "01": "คณะนิติศาสตร์",
      "02": "คณะบริหารธุรกิจ",
      "03": "คณะมนุษยศาสตร์",
      "04": "คณะศึกษาศาสตร์",
      "05": "คณะวิทยาศาสตร์",
      "06": "คณะรัฐศาสตร์",
      "07": "คณะเศรษฐศาสตร์",
      "08": "คณะสื่อสารมวลชน",
      "09": "คณะวิศวกรรมศาสตร์"
    }
  },
  "rmutt": {
    "universityId": "rmutt",
    "universityName": "มหาวิทยาลัยเทคโนโลยีราชมงคลธัญบุรี (RMUTT)",
    "domains": [
      "rmutt.ac.th",
      "mail.rmutt.ac.th"
    ],
    "formatPattern": "YY FF XXXXXXX (11–12 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67011234567@mail.rmutt.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "ศูนย์รังสิต-คลองหก",
    "facultyByCode": {
      "10": "คณะสถาปัตยกรรมศาสตร์",
      "11": "คณะการแพทย์บูรณาการ",
      "12": "คณะพยาบาลศาสตร์",
      "01": "คณะวิศวกรรมศาสตร์",
      "02": "คณะบริหารธุรกิจ",
      "03": "คณะเทคโนโลยีคหกรรมศาสตร์",
      "04": "คณะศิลปกรรมศาสตร์",
      "05": "คณะเทคโนโลยีการเกษตร",
      "06": "คณะครุศาสตร์อุตสาหกรรม",
      "07": "คณะวิทยาศาสตร์และเทคโนโลยี",
      "08": "คณะเทคโนโลยีสื่อสารมวลชน",
      "09": "คณะศิลปศาสตร์"
    }
  },
  "spu": {
    "universityId": "spu",
    "universityName": "มหาวิทยาลัยศรีปทุม (SPU)",
    "domains": [
      "spu.ac.th",
      "spumail.net"
    ],
    "formatPattern": "YY FF XXXXX (8–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67011234@spu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "บางเขน",
    "facultyByCode": {
      "10": "วิทยาลัยโลจิสติกส์และซัพพลายเชน",
      "01": "คณะเทคโนโลยีสารสนเทศ",
      "02": "คณะบริหารธุรกิจ",
      "03": "คณะบัญชี",
      "04": "คณะนิเทศศาสตร์",
      "05": "คณะดิจิทัลมีเดีย",
      "06": "คณะวิศวกรรมศาสตร์",
      "07": "คณะการออกแบบและสถาปัตยกรรมศาสตร์",
      "08": "คณะนิติศาสตร์",
      "09": "วิทยาลัยการท่องเที่ยวและการบริการ"
    }
  },
  "rsu": {
    "universityId": "rsu",
    "universityName": "มหาวิทยาลัยรังสิต (RSU)",
    "domains": [
      "rsu.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (7–9 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ/วิทยาลัย)",
    "exampleEmail": "6701123@rsu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "เมืองเอก (ปทุมธานี)",
    "facultyByCode": {
      "10": "คณะดิจิทัลอาร์ต",
      "11": "วิทยาลัยนิเทศศาสตร์",
      "12": "คณะบริหารธุรกิจ",
      "13": "คณะบัญชี",
      "14": "สถาบันการบิน (RSU Aviation)",
      "01": "วิทยาลัยแพทยศาสตร์",
      "02": "วิทยาลัยทันตแพทยศาสตร์",
      "03": "วิทยาลัยเภสัชศาสตร์",
      "04": "คณะพยาบาลศาสตร์",
      "05": "คณะเทคนิคการแพทย์",
      "06": "คณะกายภาพบำบัดและเวชศาสตร์การกีฬา",
      "07": "วิทยาลัยวิศวกรรมศาสตร์",
      "08": "วิทยาลัยนวัตกรรมดิจิทัลเทคโนโลยี",
      "09": "คณะสถาปัตยกรรมศาสตร์"
    }
  },
  "dpu": {
    "universityId": "dpu",
    "universityName": "มหาวิทยาลัยธุรกิจบัณฑิตย์ (DPU)",
    "domains": [
      "dpu.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (8–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ/วิทยาลัย)",
    "exampleEmail": "67011234@dpu.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "หลักสี่ (ประชาชื่น)",
    "facultyByCode": {
      "10": "คณะศิลปศาสตร์",
      "01": "วิทยาลัยบริหารธุรกิจนวัตกรรมและการบัญชี (CIBA)",
      "02": "วิทยาลัยนวัตกรรมด้านเทคโนโลยีและวิศวกรรมศาสตร์ (CITE)",
      "03": "วิทยาลัยครีเอทีฟดีไซน์ แอนด์ เอ็นเตอร์เทนเมนต์เทคโนโลยี (ANT)",
      "04": "วิทยาลัยการแพทย์บูรณาการ (CIM)",
      "05": "วิทยาลัยการพัฒนาและฝึกอบรมด้านการบิน (CADT)",
      "06": "คณะนิเทศศาสตร์",
      "07": "คณะศิลปกรรมศาสตร์",
      "08": "คณะนิติศาสตร์ปรีดี พนมยงค์",
      "09": "คณะการท่องเที่ยวและการโรงแรม"
    }
  },
  "utcc": {
    "universityId": "utcc",
    "universityName": "มหาวิทยาลัยหอการค้าไทย (UTCC)",
    "domains": [
      "utcc.ac.th",
      "live4.utcc.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (8–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67011234@live4.utcc.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "ดินแดง (วิภาวดีรังสิต)",
    "facultyByCode": {
      "10": "คณะดิจิทัลอาร์ตและดีไซน์",
      "01": "คณะบริหารธุรกิจ",
      "02": "คณะบัญชี",
      "03": "คณะเศรษฐศาสตร์",
      "04": "คณะมนุษยศาสตร์",
      "05": "คณะวิทยาศาสตร์และเทคโนโลยี",
      "06": "คณะนิเทศศาสตร์",
      "07": "คณะวิศวกรรมศาสตร์",
      "08": "คณะนิติศาสตร์",
      "09": "คณะการท่องเที่ยวและอุตสาหกรรมบริการ"
    }
  },
  "mju": {
    "universityId": "mju",
    "universityName": "มหาวิทยาลัยแม่โจ้ (MJU)",
    "domains": [
      "mju.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "6701123456@mju.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "เชียงใหม่ (สันทราย)",
    "facultyByCode": {
      "10": "คณะสารสนเทศและการสื่อสาร",
      "11": "คณะสัตวศาสตร์และเทคโนโลยี",
      "12": "คณะพยาบาลศาสตร์",
      "01": "คณะผลิตกรรมการเกษตร",
      "02": "คณะวิศวกรรมและอุตสาหกรรมเกษตร",
      "03": "คณะวิทยาศาสตร์",
      "04": "คณะบริหารธุรกิจ",
      "05": "คณะเศรษฐศาสตร์",
      "06": "คณะพัฒนาการท่องเที่ยว",
      "07": "คณะเทคโนโลยีการประมงและทรัพยากรทางน้ำ",
      "08": "คณะศิลปศาสตร์",
      "09": "คณะสถาปัตยกรรมศาสตร์และการออกแบบสิ่งแวดล้อม"
    }
  },
  "cmru": {
    "universityId": "cmru",
    "universityName": "มหาวิทยาลัยราชภัฏเชียงใหม่ (CMRU)",
    "domains": [
      "cmru.ac.th",
      "g.cmru.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (8–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67011234@g.cmru.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "เวียงบัว (เชียงใหม่)",
    "facultyByCode": {
      "01": "คณะครุศาสตร์",
      "02": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "03": "คณะวิทยาศาสตร์และเทคโนโลยี",
      "04": "คณะวิทยาการจัดการ",
      "05": "คณะเทคโนโลยีการเกษตร",
      "06": "วิทยาลัยนานาชาติ"
    }
  },
  "udru": {
    "universityId": "udru",
    "universityName": "มหาวิทยาลัยราชภัฏอุดรธานี (UDRU)",
    "domains": [
      "udru.ac.th"
    ],
    "formatPattern": "YY FF XXXXX (9–10 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "670112345@udru.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "อุดรธานี (หมากแข้ง)",
    "facultyByCode": {
      "01": "คณะครุศาสตร์",
      "02": "คณะมนุษยศาสตร์และสังคมศาสตร์",
      "03": "คณะวิทยาศาสตร์",
      "04": "คณะวิทยาการจัดการ",
      "05": "คณะเทคโนโลยี",
      "06": "คณะพยาบาลศาสตร์"
    }
  },
  "rmuti": {
    "universityId": "rmuti",
    "universityName": "มหาวิทยาลัยเทคโนโลยีราชมงคลอีสาน (RMUTI)",
    "domains": [
      "rmuti.ac.th"
    ],
    "formatPattern": "YY FF XXXXXXX (11–12 หลัก: 1-2=ปี พ.ศ., 3-4=รหัสคณะ)",
    "exampleEmail": "67011234567@rmuti.ac.th",
    "campusSlice": null,
    "facultySlice": [
      2,
      4
    ],
    "defaultCampus": "ศูนย์กลางนครราชสีมา",
    "facultyByCode": {
      "01": "คณะวิศวกรรมศาสตร์และเทคโนโลยี",
      "02": "คณะบริหารธุรกิจ",
      "03": "คณะวิทยาศาสตร์และศิลปศาสตร์",
      "04": "คณะสถาปัตยกรรมศาสตร์และศิลปกรรมสร้างสรรค์",
      "05": "คณะระบบรางและการขนส่ง"
    }
  }
};

// v3: expanded to all 37 nationwide universities + automatic synthesis for any custom campus added via API.
const CUSTOM_STUDENT_ID_RULES_STORAGE_KEY = 'campusmate_custom_student_id_rules_v3';

export function getStudentIdRulesMap(): Record<string, UniversityStudentIdRule> {
  const base: Record<string, UniversityStudentIdRule> = JSON.parse(
    JSON.stringify(UNIVERSITY_STUDENT_ID_RULES_WEB),
  );
  // Ensure every university in getAllUniversityCampuses() (including custom API universities) is present!
  try {
    for (const c of getAllUniversityCampuses()) {
      const uniId = c.universityId;
      if (uniId && !base[uniId]) {
        const domain = c.emailDomains?.[0] || 'ac.th';
        base[uniId] = {
          universityId: uniId,
          universityName: `${c.nameTh} (${c.shortCode})`,
          domains: c.emailDomains?.length ? c.emailDomains : [domain],
          formatPattern: 'YY FF XXXXX (หลักที่ 1-2=ปี พ.ศ., 3-4=รหัสคณะ)',
          exampleEmail: `670112345@${domain}`,
          campusSlice: null,
          facultySlice: [2, 4],
          defaultCampus: c.campusNameTh,
          facultyByCode: {
            '01': 'คณะวิศวกรรมศาสตร์',
            '02': 'คณะวิทยาศาสตร์และเทคโนโลยี',
            '03': 'คณะบริหารธุรกิจและวิทยาการจัดการ',
            '04': 'คณะมนุษยศาสตร์และสังคมศาสตร์',
            '05': 'คณะครุศาสตร์ / ศึกษาศาสตร์',
          },
        };
      }
    }
  } catch {}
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
  return getStudentIdRulesMap();
}

export function deleteStudentIdRule(universityId: string): Record<string, UniversityStudentIdRule> {
  const map = getStudentIdRulesMap();
  if (UNIVERSITY_STUDENT_ID_RULES_WEB[universityId]) {
    map[universityId] = JSON.parse(JSON.stringify(UNIVERSITY_STUDENT_ID_RULES_WEB[universityId]));
  } else {
    delete map[universityId];
  }
  saveAllStudentIdRulesMap(map);
  return map;
}

export function getStudentIdPrimaryPositions(rule: UniversityStudentIdRule) {
  const positions: { key: string; label: string; start: number; end: number }[] = [];
  if (rule.facultySlice) {
    positions.push({ key: 'faculty', label: 'รหัสคณะ', start: rule.facultySlice[0] + 1, end: rule.facultySlice[1] });
  }
  if (rule.campusSlice) {
    positions.push({ key: 'campus', label: 'รหัสวิทยาเขต', start: rule.campusSlice[0] + 1, end: rule.campusSlice[1] });
  }
  return positions;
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

  let campusName = rule.defaultCampus || '';
  if (rule.campusSlice && rule.campusByCode) {
    const [cStart, cEnd] = rule.campusSlice;
    const cCode = digits.slice(cStart, cEnd);
    if (rule.campusByCode[cCode]) {
      campusName = `${rule.campusByCode[cCode]}`;
    }
  }
  if (rule.campusByFacultyCode?.[facultyCode]) {
    campusName = rule.campusByFacultyCode[facultyCode];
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

  const decodeInput = email.includes('@') && /^[a-z]?\d{7,13}@/.test(email)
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
