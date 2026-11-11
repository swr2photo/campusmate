// PSU faculty codes (digits 4-5 of a 10-digit ID) as PSU lists them on myTCAS,
// course.mytcas.com/universities/010, checked 2026-10-30. Each campus has its own
// range (18-25 Pattani, 26-29 Phuket, 30-33 Surat Thani, 34 Trang); the third
// digit is 1 on every campus, so the campus comes from the faculty code.
// Keep the code separate from the persisted display name so existing profiles
// and matching filters remain backward compatible.
export const FACULTY_DIRECTORY = [
  { code: '01', name: 'คณะวิศวกรรมศาสตร์', campus: 'หาดใหญ่' },
  { code: '02', name: 'คณะวิทยาศาสตร์', campus: 'หาดใหญ่' },
  { code: '03', name: 'คณะแพทยศาสตร์', campus: 'หาดใหญ่' },
  { code: '04', name: 'คณะพยาบาลศาสตร์', campus: 'หาดใหญ่' },
  { code: '05', name: 'คณะวิทยาการจัดการ', campus: 'หาดใหญ่' },
  { code: '06', name: 'คณะทรัพยากรธรรมชาติ', campus: 'หาดใหญ่' },
  { code: '07', name: 'คณะเภสัชศาสตร์', campus: 'หาดใหญ่' },
  { code: '08', name: 'คณะทันตแพทยศาสตร์', campus: 'หาดใหญ่' },
  { code: '09', name: 'คณะอุตสาหกรรมเกษตร', campus: 'หาดใหญ่' },
  { code: '10', name: 'คณะศิลปศาสตร์', campus: 'หาดใหญ่' },
  { code: '11', name: 'คณะนิติศาสตร์', campus: 'หาดใหญ่' },
  { code: '12', name: 'คณะเศรษฐศาสตร์', campus: 'หาดใหญ่' },
  { code: '13', name: 'คณะการแพทย์แผนไทย', campus: 'หาดใหญ่' },
  { code: '14', name: 'คณะเทคนิคการแพทย์', campus: 'หาดใหญ่' },
  { code: '15', name: 'วิทยาลัยนานาชาติ', campus: 'หาดใหญ่' },
  { code: '16', name: 'คณะสัตวแพทยศาสตร์', campus: 'หาดใหญ่' },
  { code: '18', name: 'คณะศึกษาศาสตร์', campus: 'ปัตตานี' },
  { code: '19', name: 'คณะวิทยาศาสตร์และเทคโนโลยี', campus: 'ปัตตานี' },
  { code: '20', name: 'คณะมนุษยศาสตร์และสังคมศาสตร์', campus: 'ปัตตานี' },
  { code: '21', name: 'คณะวิทยาการอิสลาม', campus: 'ปัตตานี' },
  { code: '22', name: 'คณะศิลปกรรมศาสตร์', campus: 'ปัตตานี' },
  { code: '23', name: 'คณะวิทยาการสื่อสาร', campus: 'ปัตตานี' },
  { code: '24', name: 'คณะรัฐศาสตร์', campus: 'ปัตตานี' },
  { code: '26', name: 'คณะการบริการและการท่องเที่ยว', campus: 'ภูเก็ต' },
  { code: '27', name: 'คณะวิเทศศึกษา', campus: 'ภูเก็ต' },
  { code: '28', name: 'คณะเทคโนโลยีและสิ่งแวดล้อม', campus: 'ภูเก็ต' },
  { code: '29', name: 'วิทยาลัยการคอมพิวเตอร์', campus: 'ภูเก็ต' },
  { code: '30', name: 'คณะวิทยาศาสตร์และเทคโนโลยีอุตสาหกรรม', campus: 'สุราษฎร์ธานี' },
  { code: '31', name: 'คณะศิลปศาสตร์และวิทยาการจัดการ', campus: 'สุราษฎร์ธานี' },
  { code: '33', name: 'คณะนวัตกรรมการเกษตร ประมง และอาหาร', campus: 'สุราษฎร์ธานี' },
  { code: '34', name: 'คณะพาณิชยศาสตร์และการจัดการ', campus: 'ตรัง' },
  { code: '35', name: 'คณะสถาปัตยกรรมศาสตร์', campus: null },
  { code: null, name: 'คณะการจัดการสิ่งแวดล้อม', campus: 'หาดใหญ่' },
  { code: null, name: 'คณะการสื่อสารมวลชน', campus: null },
  { code: null, name: 'คณะอื่น ๆ', campus: null },
];

export const FACULTIES = FACULTY_DIRECTORY.map((faculty) => faculty.name);

export const FACULTY_CODE_BY_NAME = Object.fromEntries(
  FACULTY_DIRECTORY
    .filter((faculty) => faculty.code)
    .map((faculty) => [faculty.name, faculty.code])
);

export const FACULTY_BY_CODE = Object.fromEntries(
  FACULTY_DIRECTORY
    .filter((faculty) => faculty.code)
    .map((faculty) => [faculty.code, faculty])
);

// Pattani's nursing faculty has its own code but the same name as Hat Yai's.
const PSU_FACULTY_BY_CODE = {
  ...Object.fromEntries(FACULTY_DIRECTORY.filter((f) => f.code).map((f) => [f.code, f.name])),
  '25': 'คณะพยาบาลศาสตร์',
};
const PSU_CAMPUS_BY_FACULTY_CODE = {
  ...Object.fromEntries(FACULTY_DIRECTORY.filter((f) => f.code && f.campus).map((f) => [f.code, `วิทยาเขต${f.campus}`])),
  '25': 'วิทยาเขตปัตตานี',
};

// Student ID layouts per university, from the user-supplied overview of Thai
// student ID structures (2026-10-30). Faculty codes are the ones each university
// lists on myTCAS (course.mytcas.com/universities), checked 2026-10-30. Two digits of the Buddhist admission
// year come first nearly everywhere; the other positions differ. Faculty names
// are exactly those in the education catalog (educationDirectory.json), which
// the server validates on save, so a code whose faculty the catalog does not
// list is left out and the person picks it instead.
const bachelorOnly = () => 'bachelor';

export const UNIVERSITY_STUDENT_ID_RULES = {
  psu: {
    universityName: 'มหาวิทยาลัยสงขลานครินทร์ (PSU)',
    domains: ['psu.ac.th', 'email.psu.ac.th', 'phuket.psu.ac.th', 'pn.psu.ac.th'],
    formatPattern: 'YY 1 FF MM SSS (10 หลัก)',
    lengths: [10],
    yearSlice: [0, 2],
    facultySlice: [3, 5],
    campusByFacultyCode: PSU_CAMPUS_BY_FACULTY_CODE,
    facultyByCode: PSU_FACULTY_BY_CODE,
    level: bachelorOnly,
    // "รุ่น ม.อ." counts from the university's first intake: 69 is รุ่น 60.
    generation: (yearCode) => yearCode - 9,
  },
  chula: {
    universityName: 'จุฬาลงกรณ์มหาวิทยาลัย (CU)',
    domains: ['chula.ac.th', 'student.chula.ac.th'],
    formatPattern: 'YY G SSSS C FF (10 หลัก - รหัสคณะอยู่ 2 หลักท้าย)',
    lengths: [10],
    yearSlice: [0, 2],
    levelSlice: [2, 3],
    facultySlice: [8, 10],
    defaultCampus: 'สามย่าน (ปทุมวัน)',
    // 3 and 4 are bachelor's; 7 and 8 are graduate (master's or doctoral).
    level: (code) => (code === '3' || code === '4' ? 'bachelor' : code === '7' || code === '8' ? 'graduate' : null),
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
    universityName: 'มหาวิทยาลัยธรรมศาสตร์ (TU)',
    domains: ['dome.tu.ac.th', 'tu.ac.th', 'tbs.tu.ac.th'],
    formatPattern: 'YY FF LL SSS C (10 หลัก)',
    lengths: [10],
    yearSlice: [0, 2],
    facultySlice: [2, 4],
    levelSlice: [4, 6],
    defaultCampus: 'ศูนย์รังสิต / ท่าพระจันทร์',
    // 01-29 master's, 30-39 doctoral, 40-99 bachelor's (61/68 regular, 64 international, 65 special).
    level: (code) => {
      const value = Number(code);
      if (value >= 40) return 'bachelor';
      if (value >= 30) return 'doctoral';
      return value >= 1 ? 'master' : null;
    },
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
  ku: {
    universityName: 'มหาวิทยาลัยเกษตรศาสตร์ (KU)',
    domains: ['ku.th', 'ku.ac.th'],
    formatPattern: 'YY B FF SSSS C (10 หลัก)',
    lengths: [10],
    yearSlice: [0, 2],
    campusSlice: [2, 3],
    facultySlice: [3, 5],
    // The faculty digits also carry the level: 01-39 bachelor's, 41-69 master's, 71-99 doctoral.
    levelSlice: [3, 5],
    level: (code) => {
      const value = Number(code);
      if (value >= 71) return 'doctoral';
      if (value >= 41) return 'master';
      return value >= 1 && value <= 39 ? 'bachelor' : null;
    },
    campusByCode: {
      '1': 'วิทยาเขตบางเขน',
      '2': 'วิทยาเขตกำแพงแสน',
      '3': 'วิทยาเขตศรีราชา',
      '4': 'วิทยาเขตเฉลิมพระเกียรติ จ.สกลนคร',
      '6': 'โครงการจัดตั้งวิทยาเขตสุพรรณบุรี',
    },
    // These are the Bang Khen bachelor's codes; other campuses number differently.
    facultyCampusCodes: ['1'],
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
  mahidol: {
    universityName: 'มหาวิทยาลัยมหิดล (MU)',
    domains: ['student.mahidol.ac.th', 'mahidol.ac.th', 'mahidol.edu'],
    // The pasted Mahidol codes and its myTCAS codes disagree and neither is
    // confirmed, so the faculty is picked rather than guessed.
    formatPattern: 'YY FF SSS (7 หลัก)',
    lengths: [7],
    yearSlice: [0, 2],
    defaultCampus: 'ศาลายา / พญาไท',
    level: bachelorOnly,
  },
  cmu: {
    universityName: 'มหาวิทยาลัยเชียงใหม่ (CMU)',
    domains: ['cmu.ac.th'],
    formatPattern: 'YY FF LL SSS (9 หลัก)',
    lengths: [9],
    yearSlice: [0, 2],
    facultySlice: [2, 4],
    programSlice: [4, 6],
    programByCode: { '10': 'ภาคปกติ', '30': 'ภาคพิเศษ', '50': 'หลักสูตรนานาชาติ' },
    defaultCampus: 'สวนสัก (เชียงใหม่)',
    level: bachelorOnly,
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
  kku: {
    universityName: 'มหาวิทยาลัยขอนแก่น (KKU)',
    domains: ['kkumail.com', 'kku.ac.th'],
    formatPattern: 'YY L FF SSSS-C (10 หลัก)',
    lengths: [10],
    yearSlice: [0, 2],
    levelSlice: [2, 3],
    facultySlice: [3, 5],
    defaultCampus: 'มอดินแดง (ขอนแก่น)',
    level: (code) => ({ 3: 'bachelor', 5: 'master', 7: 'doctoral' })[code] || null,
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
    universityName: 'สจล. ลาดกระบัง (KMITL)',
    domains: ['kmitl.ac.th'],
    formatPattern: 'YY FF SSSS (8 หลัก)',
    lengths: [8],
    yearSlice: [0, 2],
    facultySlice: [2, 4],
    defaultCampus: 'ลาดกระบัง',
    level: bachelorOnly,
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
  // Layout known, faculty list not supplied: the year is read, the faculty is picked.
  kmutt: {
    universityName: 'มจธ. (KMUTT)',
    domains: ['mail.kmutt.ac.th', 'kmutt.ac.th'],
    formatPattern: 'YY LL FF DD SSS (11 หลัก)',
    lengths: [11],
    yearSlice: [0, 2],
    defaultCampus: 'บางมด',
  },
  kmutnb: {
    universityName: 'มจพ. (KMUTNB)',
    domains: ['email.kmutnb.ac.th', 'kmutnb.ac.th'],
    formatPattern: 'YY BB FF DD SSSS C (13 หลัก)',
    lengths: [13],
    yearSlice: [0, 2],
  },
  swu: {
    universityName: 'มหาวิทยาลัยศรีนครินทรวิโรฒ (SWU)',
    domains: ['g.swu.ac.th', 'swu.ac.th'],
    formatPattern: 'YY T FF LL SSSS (11 หลัก)',
    lengths: [11],
    yearSlice: [0, 2],
  },
  su: {
    universityName: 'มหาวิทยาลัยศิลปากร (SU)',
    domains: ['su.ac.th', 'silpakorn.edu'],
    formatPattern: 'YY FF SSSSS (9 หลัก)',
    lengths: [9],
    yearSlice: [0, 2],
  },
  buu: {
    universityName: 'มหาวิทยาลัยบูรพา (BUU)',
    domains: ['go.buu.ac.th', 'buu.ac.th'],
    formatPattern: 'YY FF SSSS (8 หลัก)',
    lengths: [8],
    yearSlice: [0, 2],
    defaultCampus: 'บางแสน',
  },
  nu: {
    universityName: 'มหาวิทยาลัยนเรศวร (NU)',
    domains: ['nu.ac.th'],
    formatPattern: 'YY FF SSSS (8 หลัก)',
    lengths: [8],
    yearSlice: [0, 2],
    defaultCampus: 'พิษณุโลก',
  },
  up: {
    universityName: 'มหาวิทยาลัยพะเยา (UP)',
    domains: ['up.ac.th'],
    formatPattern: 'YY FF SSSS (8 หลัก)',
    lengths: [8],
    yearSlice: [0, 2],
    defaultCampus: 'พะเยา',
  },
  msu: {
    universityName: 'มหาวิทยาลัยมหาสารคาม (MSU)',
    domains: ['msu.ac.th'],
    formatPattern: 'YY FF SSSS (8 หลัก)',
    lengths: [8],
    yearSlice: [0, 2],
    defaultCampus: 'มหาสารคาม',
  },
  mfu: {
    universityName: 'มหาวิทยาลัยแม่ฟ้าหลวง (MFU)',
    domains: ['lamduan.mfu.ac.th', 'mfu.ac.th'],
    formatPattern: 'YY L FF MM SSS (10 หลัก)',
    lengths: [10],
    yearSlice: [0, 2],
    levelSlice: [2, 3],
    level: (code) => (code === '3' ? 'bachelor' : null),
    defaultCampus: 'เชียงราย',
  },
  // B/M/D for bachelor's, master's, doctoral, then the year.
  sut: {
    universityName: 'มหาวิทยาลัยเทคโนโลยีสุรนารี (SUT)',
    domains: ['g.sut.ac.th', 'sut.ac.th'],
    formatPattern: 'B YY L SSSS (8 หลัก)',
    idPattern: /^[bmd]\d{7}$/i,
    yearSlice: [1, 3],
    levelSlice: [0, 1],
    level: (code) => ({ b: 'bachelor', m: 'master', d: 'doctoral' })[code.toLowerCase()] || null,
    defaultCampus: 'นครราชสีมา',
  },
  wu: {
    universityName: 'มหาวิทยาลัยวลัยลักษณ์ (WU)',
    domains: ['wu.ac.th', 'mail.wu.ac.th'],
    formatPattern: 'B YY L SSSS (8 หลัก)',
    idPattern: /^[bmd]\d{7}$/i,
    yearSlice: [1, 3],
    levelSlice: [0, 1],
    level: (code) => ({ b: 'bachelor', m: 'master', d: 'doctoral' })[code.toLowerCase()] || null,
    defaultCampus: 'นครศรีธรรมราช',
  },
};

/** Which rule an email or domain belongs to: PSU without context, null for a university with no rule. */
export function resolveUniversityRuleKey(universityOrEmail = '') {
  const raw = String(universityOrEmail || '').trim().toLowerCase();
  if (!raw) return 'psu';
  const domain = raw.includes('@') ? raw.split('@')[1] : raw;
  for (const [key, rule] of Object.entries(UNIVERSITY_STUDENT_ID_RULES)) {
    if (key === domain || rule.domains.some((d) => domain === d || domain.endsWith(`.${d}`))) {
      return key;
    }
  }
  return null;
}

/** The rule and the normalized ID when the ID has that university's shape, else null. */
export function getStudentIdRule(studentId, universityOrEmail = '') {
  const id = String(studentId || '').trim();
  const rule = UNIVERSITY_STUDENT_ID_RULES[resolveUniversityRuleKey(universityOrEmail)];
  if (!rule) return null;
  const shaped = rule.idPattern ? rule.idPattern.test(id) : /^\d+$/.test(id) && rule.lengths.includes(id.length);
  return shaped ? { rule, id } : null;
}

const part = (id, slice) => (slice ? id.slice(slice[0], slice[1]) : '');

/** bachelor | master | doctoral | graduate (one of the two) | null when the ID does not say. */
export function getStudentLevelFromId(studentId, universityOrEmail = '') {
  const match = getStudentIdRule(studentId, universityOrEmail);
  if (!match?.rule.level) return null;
  return match.rule.level(part(match.id, match.rule.levelSlice));
}

function facultyCode(match) {
  if (!match?.rule.facultySlice || !match.rule.facultyByCode) return '';
  const { rule, id } = match;
  if (rule.facultyCampusCodes && !rule.facultyCampusCodes.includes(part(id, rule.campusSlice))) return '';
  const code = part(id, rule.facultySlice);
  return /^\d{2}$/.test(code) ? code : '';
}

export function getFacultyFromStudentId(studentId, universityOrEmail = '') {
  const match = getStudentIdRule(studentId, universityOrEmail);
  return match ? match.rule.facultyByCode?.[facultyCode(match)] || '' : '';
}

export function getFacultyCodeFromStudentId(studentId, universityOrEmail = '') {
  return facultyCode(getStudentIdRule(studentId, universityOrEmail));
}

export function getCampusFromStudentId(studentId, universityOrEmail = '') {
  const match = getStudentIdRule(studentId, universityOrEmail);
  if (!match) return '';
  const { rule, id } = match;
  return (rule.campusByFacultyCode?.[facultyCode(match)])
    || (rule.campusSlice && rule.campusByCode?.[part(id, rule.campusSlice)])
    || rule.defaultCampus || '';
}

/** Two-digit Buddhist admission year from the university's layout, or null. */
export function getAdmissionYearCode(studentId, universityOrEmail = '') {
  const match = getStudentIdRule(studentId, universityOrEmail);
  if (!match) return null;
  const year = part(match.id, match.rule.yearSlice);
  return /^\d{2}$/.test(year) ? Number(year) : null;
}

/** PSU's "รุ่น" (cohort) number, or '' for other universities. */
export function getStudentGeneration(studentId, universityOrEmail = '') {
  const match = getStudentIdRule(studentId, universityOrEmail);
  const year = getAdmissionYearCode(studentId, universityOrEmail);
  if (!match?.rule.generation || year == null) return '';
  return `รุ่น ${match.rule.generation(year)}`;
}

/** The digit ranges that carry the faculty and campus codes, for showing "ตำแหน่งหลัก". */
export function getStudentIdPrimaryPositions(universityOrEmail = '') {
  const rule = UNIVERSITY_STUDENT_ID_RULES[resolveUniversityRuleKey(universityOrEmail) || 'psu'];
  if (!rule) return [];
  const positions = [];
  if (rule.facultySlice) {
    positions.push({ key: 'faculty', label: 'รหัสคณะ', start: rule.facultySlice[0] + 1, end: rule.facultySlice[1] });
  }
  if (rule.campusSlice) {
    positions.push({ key: 'campus', label: 'รหัสวิทยาเขต', start: rule.campusSlice[0] + 1, end: rule.campusSlice[1] });
  }
  return positions;
}
export const FACULTIES_BY_GROUP = [
  {
    group: 'เรียงตามรหัสคณะ',
    faculties: FACULTIES,
  },
];
