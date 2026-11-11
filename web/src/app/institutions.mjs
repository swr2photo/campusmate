export const REGION_CATEGORIES = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'popular', label: 'ยอดนิยม' },
  { id: 'south', label: 'ภาคใต้' },
  { id: 'central', label: 'กรุงเทพฯ & กลาง' },
  { id: 'north', label: 'ภาคเหนือ' },
  { id: 'northeast', label: 'ภาคอีสาน' },
  { id: 'east', label: 'ภาคตะวันออก' },
];

export const SELECTABLE_INSTITUTIONS = [
  {
    id: 'psu',
    nameTh: 'มหาวิทยาลัยสงขลานครินทร์ (ม.อ.)',
    shortName: 'ม.อ. PSU',
    primaryDomain: 'psu.ac.th',
    emailDomains: ['psu.ac.th', 'email.psu.ac.th', 'phuket.psu.ac.th', 'pn.psu.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'รหัสนักศึกษา 10 หลัก (เช่น 6710210317)',
    placeholder: '6710210317',
    popular: true,
  },
  {
    id: 'cu',
    nameTh: 'จุฬาลงกรณ์มหาวิทยาลัย (CU)',
    shortName: 'จุฬาฯ CU',
    primaryDomain: 'student.chula.ac.th',
    emailDomains: ['student.chula.ac.th', 'chula.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'รหัสนักศึกษา 10 หลัก หรืออีเมลจุฬาฯ',
    placeholder: '6730012321',
    popular: true,
  },
  {
    id: 'tu',
    nameTh: 'มหาวิทยาลัยธรรมศาสตร์ (TU)',
    shortName: 'มธ. TU',
    primaryDomain: 'dome.tu.ac.th',
    emailDomains: ['dome.tu.ac.th', 'tu.ac.th', 'tbs.tu.ac.th'],
    region: 'กรุงเทพฯ/ปทุมธานี',
    studentIdRule: 'อีเมลโดม หรือรหัสนักศึกษา @dome.tu.ac.th',
    placeholder: '6701234567',
    popular: true,
  },
  {
    id: 'cmu',
    nameTh: 'มหาวิทยาลัยเชียงใหม่ (CMU)',
    shortName: 'มช. CMU',
    primaryDomain: 'cmu.ac.th',
    emailDomains: ['cmu.ac.th'],
    region: 'ภาคเหนือ',
    studentIdRule: 'อีเมลนักศึกษา มช. @cmu.ac.th',
    placeholder: 'student_name',
    popular: true,
  },
  {
    id: 'ku',
    nameTh: 'มหาวิทยาลัยเกษตรศาสตร์ (KU)',
    shortName: 'มก. KU',
    primaryDomain: 'ku.th',
    emailDomains: ['ku.th', 'ku.ac.th'],
    region: 'กรุงเทพฯ/วิทยาเขต',
    studentIdRule: 'อีเมล KU Google/Nontri @ku.th',
    placeholder: 'student.name',
    popular: true,
  },
  {
    id: 'kku',
    nameTh: 'มหาวิทยาลัยขอนแก่น (KKU)',
    shortName: 'มข. KKU',
    primaryDomain: 'kkumail.com',
    emailDomains: ['kkumail.com', 'kku.ac.th'],
    region: 'ภาคอีสาน',
    studentIdRule: 'อีเมล KKU Mail @kkumail.com',
    placeholder: 'student',
    popular: true,
  },
  {
    id: 'mu',
    nameTh: 'มหาวิทยาลัยมหิดล (MU)',
    shortName: 'มหิดล MU',
    primaryDomain: 'student.mahidol.ac.th',
    emailDomains: ['student.mahidol.ac.th', 'mahidol.ac.th', 'mahidol.edu'],
    region: 'กรุงเทพฯ/ศาลายา',
    studentIdRule: 'อีเมลนักศึกษา @student.mahidol.ac.th หรือ @mahidol.edu',
    placeholder: 'student.nam',
    popular: true,
  },
  {
    id: 'kmitl',
    nameTh: 'สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง (สจล.)',
    shortName: 'สจล. KMITL',
    primaryDomain: 'kmitl.ac.th',
    emailDomains: ['kmitl.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @kmitl.ac.th',
    placeholder: '67xxxxxx',
    popular: true,
  },
  {
    id: 'kmutt',
    nameTh: 'มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าธนบุรี (มจธ. บางมด)',
    shortName: 'มจธ. KMUTT',
    primaryDomain: 'mail.kmutt.ac.th',
    emailDomains: ['mail.kmutt.ac.th', 'kmutt.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @mail.kmutt.ac.th',
    placeholder: 'student',
    popular: true,
  },
  {
    id: 'kmutnb',
    nameTh: 'มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ (มจพ.)',
    shortName: 'มจพ. KMUTNB',
    primaryDomain: 'kmutnb.ac.th',
    emailDomains: ['email.kmutnb.ac.th', 'kmutnb.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @kmutnb.ac.th',
    placeholder: 's67xxxxxxxx',
  },
  {
    id: 'swu',
    nameTh: 'มหาวิทยาลัยศรีนครินทรวิโรฒ (มศว)',
    shortName: 'มศว SWU',
    primaryDomain: 'g.swu.ac.th',
    emailDomains: ['g.swu.ac.th', 'swu.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @g.swu.ac.th',
    placeholder: 'student',
  },
  {
    id: 'wu',
    nameTh: 'มหาวิทยาลัยวลัยลักษณ์ (WU)',
    shortName: 'ม.วลัยลักษณ์',
    primaryDomain: 'mail.wu.ac.th',
    emailDomains: ['mail.wu.ac.th', 'wu.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @mail.wu.ac.th',
    placeholder: 'student',
    popular: true,
  },
  {
    id: 'tsu',
    nameTh: 'มหาวิทยาลัยทักษิณ (TSU)',
    shortName: 'ม.ทักษิณ',
    primaryDomain: 'tsu.ac.th',
    emailDomains: ['tsu.ac.th', 'std.tsu.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @tsu.ac.th หรือ @std.tsu.ac.th',
    placeholder: '67xxxxxx',
    popular: true,
  },
  {
    id: 'skru',
    nameTh: 'มหาวิทยาลัยราชภัฏสงขลา (SKRU)',
    shortName: 'มรภ.สงขลา',
    primaryDomain: 'skru.ac.th',
    emailDomains: ['skru.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @skru.ac.th',
    placeholder: 'student',
  },
  {
    id: 'pkru',
    nameTh: 'มหาวิทยาลัยราชภัฏภูเก็ต (PKRU)',
    shortName: 'มรภ.ภูเก็ต',
    primaryDomain: 'pkru.ac.th',
    emailDomains: ['pkru.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @pkru.ac.th',
    placeholder: 'student',
  },
  {
    id: 'ruts',
    nameTh: 'มทร.ศรีวิชัย (RUTS)',
    shortName: 'มทร.ศรีวิชัย',
    primaryDomain: 'rmutsv.ac.th',
    emailDomains: ['rmutsv.ac.th', 'ruts.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @rmutsv.ac.th หรือ @ruts.ac.th',
    placeholder: 'student',
  },
  {
    id: 'sru',
    nameTh: 'มหาวิทยาลัยราชภัฏสุราษฎร์ธานี (SRU)',
    shortName: 'มรภ.สุราษฎร์ฯ',
    primaryDomain: 'sru.ac.th',
    emailDomains: ['sru.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @sru.ac.th',
    placeholder: 'student',
  },
  {
    id: 'nstru',
    nameTh: 'มหาวิทยาลัยราชภัฏนครศรีธรรมราช (NSTRU)',
    shortName: 'มรภ.นครศรีฯ',
    primaryDomain: 'nstru.ac.th',
    emailDomains: ['nstru.ac.th'],
    region: 'ภาคใต้',
    studentIdRule: 'อีเมลนักศึกษา @nstru.ac.th',
    placeholder: 'student',
  },
  {
    id: 'buu',
    nameTh: 'มหาวิทยาลัยบูรพา (BUU)',
    shortName: 'ม.บูรพา',
    primaryDomain: 'go.buu.ac.th',
    emailDomains: ['go.buu.ac.th', 'buu.ac.th'],
    region: 'ภาคตะวันออก',
    studentIdRule: 'อีเมลนักศึกษา @go.buu.ac.th',
    placeholder: '67xxxxxx',
  },
  {
    id: 'mfu',
    nameTh: 'มหาวิทยาลัยแม่ฟ้าหลวง (MFU)',
    shortName: 'มฟล. MFU',
    primaryDomain: 'lamduan.mfu.ac.th',
    emailDomains: ['lamduan.mfu.ac.th', 'mfu.ac.th'],
    region: 'ภาคเหนือ',
    studentIdRule: 'อีเมลนักศึกษา @lamduan.mfu.ac.th',
    placeholder: '67xxxxxx',
  },
  {
    id: 'nu',
    nameTh: 'มหาวิทยาลัยนเรศวร (NU)',
    shortName: 'ม.นเรศวร',
    primaryDomain: 'nu.ac.th',
    emailDomains: ['nu.ac.th'],
    region: 'ภาคเหนือ',
    studentIdRule: 'อีเมลนักศึกษา @nu.ac.th',
    placeholder: 'student',
  },
  {
    id: 'up',
    nameTh: 'มหาวิทยาลัยพะเยา (UP)',
    shortName: 'ม.พะเยา',
    primaryDomain: 'up.ac.th',
    emailDomains: ['up.ac.th'],
    region: 'ภาคเหนือ',
    studentIdRule: 'อีเมลนักศึกษา @up.ac.th',
    placeholder: 'up67xxxxxx',
  },
  {
    id: 'mju',
    nameTh: 'มหาวิทยาลัยแม่โจ้ (MJU)',
    shortName: 'ม.แม่โจ้',
    primaryDomain: 'mju.ac.th',
    emailDomains: ['mju.ac.th'],
    region: 'ภาคเหนือ',
    studentIdRule: 'อีเมลนักศึกษา @mju.ac.th',
    placeholder: 'mju67xxxxx',
  },
  {
    id: 'cmru',
    nameTh: 'มหาวิทยาลัยราชภัฏเชียงใหม่ (CMRU)',
    shortName: 'มรภ.เชียงใหม่',
    primaryDomain: 'g.cmru.ac.th',
    emailDomains: ['g.cmru.ac.th', 'cmru.ac.th'],
    region: 'ภาคเหนือ',
    studentIdRule: 'อีเมลนักศึกษา @g.cmru.ac.th หรือ @cmru.ac.th',
    placeholder: 'student',
  },
  {
    id: 'sut',
    nameTh: 'มหาวิทยาลัยเทคโนโลยีสุรนารี (มทส.)',
    shortName: 'มทส. SUT',
    primaryDomain: 'g.sut.ac.th',
    emailDomains: ['g.sut.ac.th', 'sut.ac.th'],
    region: 'ภาคอีสาน',
    studentIdRule: 'อีเมลนักศึกษา @g.sut.ac.th',
    placeholder: 'b67xxxxx',
  },
  {
    id: 'msu',
    nameTh: 'มหาวิทยาลัยมหาสารคาม (MSU)',
    shortName: 'ม.มหาสารคาม',
    primaryDomain: 'msu.ac.th',
    emailDomains: ['msu.ac.th'],
    region: 'ภาคอีสาน',
    studentIdRule: 'อีเมลนักศึกษา @msu.ac.th',
    placeholder: '67xxxxxx',
  },
  {
    id: 'ubu',
    nameTh: 'มหาวิทยาลัยอุบลราชธานี (UBU)',
    shortName: 'ม.อุบลราชธานี',
    primaryDomain: 'ubu.ac.th',
    emailDomains: ['ubu.ac.th'],
    region: 'ภาคอีสาน',
    studentIdRule: 'อีเมลนักศึกษา @ubu.ac.th',
    placeholder: 'student',
  },
  {
    id: 'udru',
    nameTh: 'มหาวิทยาลัยราชภัฏอุดรธานี (UDRU)',
    shortName: 'มรภ.อุดรธานี',
    primaryDomain: 'udru.ac.th',
    emailDomains: ['udru.ac.th'],
    region: 'ภาคอีสาน',
    studentIdRule: 'อีเมลนักศึกษา @udru.ac.th',
    placeholder: 'student',
  },
  {
    id: 'rmuti',
    nameTh: 'มทร.อีสาน (RMUTI)',
    shortName: 'มทร.อีสาน',
    primaryDomain: 'rmuti.ac.th',
    emailDomains: ['rmuti.ac.th'],
    region: 'ภาคอีสาน',
    studentIdRule: 'อีเมลนักศึกษา @rmuti.ac.th',
    placeholder: 'student',
  },
  {
    id: 'bu',
    nameTh: 'มหาวิทยาลัยกรุงเทพ (BU)',
    shortName: 'ม.กรุงเทพ',
    primaryDomain: 'bumail.net',
    emailDomains: ['bumail.net', 'bu.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @bumail.net',
    placeholder: 'student',
  },
  {
    id: 'su',
    nameTh: 'มหาวิทยาลัยศิลปากร (SU)',
    shortName: 'ม.ศิลปากร',
    primaryDomain: 'su.ac.th',
    emailDomains: ['su.ac.th', 'silpakorn.edu'],
    region: 'กรุงเทพฯ/นครปฐม',
    studentIdRule: 'อีเมลนักศึกษา @silpakorn.edu หรือ @su.ac.th',
    placeholder: 'student',
  },
  {
    id: 'ru',
    nameTh: 'มหาวิทยาลัยรามคำแหง (RU)',
    shortName: 'ม.รามคำแหง',
    primaryDomain: 'rumail.ru.ac.th',
    emailDomains: ['rumail.ru.ac.th', 'ru.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @rumail.ru.ac.th หรือ @ru.ac.th',
    placeholder: '67xxxxxx',
  },
  {
    id: 'rmutt',
    nameTh: 'มทร.ธัญบุรี (RMUTT)',
    shortName: 'มทร.ธัญบุรี',
    primaryDomain: 'mail.rmutt.ac.th',
    emailDomains: ['mail.rmutt.ac.th', 'rmutt.ac.th'],
    region: 'กรุงเทพฯ/ปทุมธานี',
    studentIdRule: 'อีเมลนักศึกษา @mail.rmutt.ac.th หรือ @rmutt.ac.th',
    placeholder: 'student',
  },
  {
    id: 'spu',
    nameTh: 'มหาวิทยาลัยศรีปทุม (SPU)',
    shortName: 'ม.ศรีปทุม',
    primaryDomain: 'spu.ac.th',
    emailDomains: ['spu.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @spu.ac.th',
    placeholder: 'student',
  },
  {
    id: 'rsu',
    nameTh: 'มหาวิทยาลัยรังสิต (RSU)',
    shortName: 'ม.รังสิต',
    primaryDomain: 'rsu.ac.th',
    emailDomains: ['rsu.ac.th'],
    region: 'กรุงเทพฯ/ปทุมธานี',
    studentIdRule: 'อีเมลนักศึกษา @rsu.ac.th',
    placeholder: 'student',
  },
  {
    id: 'dpu',
    nameTh: 'มหาวิทยาลัยธุรกิจบัณฑิตย์ (DPU)',
    shortName: 'ม.ธุรกิจบัณฑิตย์',
    primaryDomain: 'dpu.ac.th',
    emailDomains: ['dpu.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @dpu.ac.th',
    placeholder: 'student',
  },
  {
    id: 'utcc',
    nameTh: 'มหาวิทยาลัยหอการค้าไทย (UTCC)',
    shortName: 'ม.หอการค้าไทย',
    primaryDomain: 'live4.utcc.ac.th',
    emailDomains: ['live4.utcc.ac.th', 'utcc.ac.th'],
    region: 'กรุงเทพฯ',
    studentIdRule: 'อีเมลนักศึกษา @live4.utcc.ac.th หรือ @utcc.ac.th',
    placeholder: 'student',
  },
  {
    id: 'huachiew',
    nameTh: 'มหาวิทยาลัยหัวเฉียวเฉลิมพระเกียรติ (HCU)',
    shortName: 'ม.หัวเฉียว',
    primaryDomain: 'huachiew.ac.th',
    emailDomains: ['huachiew.ac.th'],
    region: 'กรุงเทพฯ/สมุทรปราการ',
    studentIdRule: 'อีเมลนักศึกษา @huachiew.ac.th',
    placeholder: 'student',
  },
  {
    id: 'pim',
    nameTh: 'สถาบันการจัดการปัญญาภิวัฒน์ (PIM)',
    shortName: 'ปัญญาภิวัฒน์ PIM',
    primaryDomain: 'stu.pim.ac.th',
    emailDomains: ['stu.pim.ac.th', 'pim.ac.th'],
    region: 'กรุงเทพฯ/นนทบุรี',
    studentIdRule: 'อีเมลนักศึกษา @stu.pim.ac.th หรือ @pim.ac.th',
    placeholder: 'student',
  },
];

const LOCAL_PART_RE = /^[a-z0-9](?:[a-z0-9._%+\-]*[a-z0-9])?$/i;
const PSU_STUDENT_ID_RE = /^\d{10}$/;

function splitEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  const at = clean.indexOf('@');
  if (at <= 0 || at !== clean.lastIndexOf('@')) return null;
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  if (!local || !domain || local.length > 64 || clean.length > 254) return null;
  if (local.includes('..') || !LOCAL_PART_RE.test(local)) return null;
  if (/\s/.test(clean)) return null;
  return { clean, local, domain };
}

function domainBelongsToList(domain, emailDomains) {
  return emailDomains.some((d) => domain === d || domain.endsWith(`.${d}`));
}

export function matchesRegionCategory(item, catId) {
  if (!item) return false;
  if (catId === 'all') return true;
  if (catId === 'popular') return Boolean(item.popular);
  const reg = String(item.region || '');
  if (catId === 'south') return reg.includes('ใต้');
  if (catId === 'central') {
    return (
      reg.includes('กรุงเทพ') ||
      reg.includes('ปทุม') ||
      reg.includes('นครปฐม') ||
      reg.includes('ศาลายา') ||
      reg.includes('สมุทรปราการ') ||
      reg.includes('นนทบุรี')
    );
  }
  if (catId === 'north') return reg.includes('เหนือ');
  if (catId === 'northeast') return reg.includes('อีสาน');
  if (catId === 'east') return reg.includes('ตะวันออก');
  return true;
}

export function findInstitutionById(id) {
  return SELECTABLE_INSTITUTIONS.find((uni) => uni.id === id) || SELECTABLE_INSTITUTIONS[0];
}

export function findInstitutionByEmail(email) {
  const parts = splitEmail(email);
  if (!parts) return null;
  return SELECTABLE_INSTITUTIONS.find((uni) => domainBelongsToList(parts.domain, uni.emailDomains)) || null;
}

export function matchesInstitutionDomain(email, institution) {
  if (!institution) return false;
  const parts = splitEmail(email);
  if (!parts) return false;
  return domainBelongsToList(parts.domain, institution.emailDomains);
}

export function isAllowedInstitutionEmail(email) {
  return findInstitutionByEmail(email) !== null;
}

export function composeInstitutionEmail(localInput, domain) {
  const cleanLocal = String(localInput || '').trim().toLowerCase();
  const cleanDomain = String(domain || '').trim().toLowerCase();
  if (!cleanLocal || !cleanDomain) return '';
  return `${cleanLocal}@${cleanDomain}`;
}

export function validateInstitutionEmail(email, institution, mode = 'signin') {
  const parts = splitEmail(email);
  if (!parts) {
    return institution?.id === 'psu'
      ? 'กรอกรหัสนักศึกษาหรือชื่อบัญชีหน้า @ ให้ถูกต้อง'
      : 'รูปแบบอีเมลนักศึกษาไม่ถูกต้อง';
  }
  if (!institution || !domainBelongsToList(parts.domain, institution.emailDomains)) {
    return `ไม่อนุญาตให้เข้าใช้งานด้วย ${parts.clean} — ต้องใช้อีเมลของ ${institution?.shortName || 'สถาบันที่เลือก'} เท่านั้น`;
  }
  if (mode === 'signup' && parts.domain === 'psu.ac.th' && !PSU_STUDENT_ID_RE.test(parts.local)) {
    return 'สำหรับ @psu.ac.th ต้องใช้รหัสนักศึกษา 10 หลัก (เช่น 6710210317)';
  }
  return null;
}
