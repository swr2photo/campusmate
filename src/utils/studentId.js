import {
  getAdmissionYearCode,
  getCampusFromStudentId,
  getFacultyCodeFromStudentId,
  getFacultyFromStudentId,
  getStudentGeneration,
  getStudentIdRule,
  getStudentIdPrimaryPositions,
  getStudentLevelFromId,
  resolveUniversityRuleKey,
  UNIVERSITY_STUDENT_ID_RULES,
} from '../data/faculties.js';
import { isCampusEmail } from './campusEmail.js';

export {
  getAdmissionYearCode,
  getCampusFromStudentId,
  getFacultyCodeFromStudentId,
  getFacultyFromStudentId,
  getStudentGeneration,
  getStudentIdPrimaryPositions,
  getStudentLevelFromId,
  resolveUniversityRuleKey,
  UNIVERSITY_STUDENT_ID_RULES,
};

export const STUDENT_ID_LENGTH = 10;
export const STUDENT_ID_PATTERN = /^\d{10}$/;
export const MULTI_UNI_STUDENT_ID_PATTERN = /^\d{7,13}$/;
export const STUDENT_ID_REQUIRED_MESSAGE =
  'อีเมลมหาวิทยาลัยต้องขึ้นต้นด้วยรหัสนักศึกษา 10 หลัก เช่น 6912345678@psu.ac.th';
export const STUDENT_YEAR_UNAVAILABLE_MESSAGE =
  'ไม่พบข้อมูลชั้นปี กรุณาตรวจสอบอีเมลมหาวิทยาลัย';
export const STUDENT_FACULTY_UNAVAILABLE_MESSAGE =
  'ไม่พบข้อมูลคณะ กรุณาตรวจสอบอีเมลมหาวิทยาลัย';

// The first two digits are the Buddhist academic admission year. During
// academic year 2569, 69 is year 1, 68 is year 2, 67 is year 3, and 66 is
// year 4. Keeping this calculation date-based means next year's cohort rolls
// forward automatically without letting users edit the result themselves.
export function getCurrentAcademicYearCode(date = new Date()) {
  const buddhistYear = date.getFullYear() + 543;
  return buddhistYear % 100;
}

export function normalizeStudentId(value) {
  return String(value || '').trim();
}

export function isValidStudentId(value) {
  return STUDENT_ID_PATTERN.test(normalizeStudentId(value));
}

export function getStudentIdFromEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  const [localPart, domain] = normalized.split('@');
  if (!localPart || !domain) return '';
  if (domain === 'psu.ac.th' || domain === 'email.psu.ac.th') {
    return isValidStudentId(localPart) ? localPart : '';
  }
  if (!isCampusEmail(normalized)) return '';
  // A university with a known layout (including SUT/WU's letter prefix); any
  // other university's numeric ID still gives the admission year.
  if (getStudentIdRule(localPart, normalized)) return localPart;
  return MULTI_UNI_STUDENT_ID_PATTERN.test(localPart) ? localPart : '';
}

export function getStudentIdFromProfile(profile = {}) {
  const fromEmail = getStudentIdFromEmail(profile.campusEmail)
    || getStudentIdFromEmail(profile.email);
  if (fromEmail) return fromEmail;
  const activeEmail = String(profile.campusEmail || profile.email || '').trim().toLowerCase();
  if (activeEmail && !activeEmail.endsWith('@psu.ac.th') && isCampusEmail(activeEmail)) {
    const manualId = normalizeStudentId(profile.studentId);
    if (MULTI_UNI_STUDENT_ID_PATTERN.test(manualId)) return manualId;
  }
  return '';
}

export function getAcademicYearFromStudentId(studentId, date = new Date(), universityOrEmail = '') {
  const normalized = normalizeStudentId(studentId);
  // Universities whose IDs encode the degree level say so instead of a year.
  const level = universityOrEmail ? getStudentLevelFromId(normalized, universityOrEmail) : null;
  if (level === 'master') return 'ปริญญาโท';
  if (level === 'doctoral') return 'ปริญญาเอก';
  if (level === 'graduate') return '';
  const ruled = universityOrEmail ? getAdmissionYearCode(normalized, universityOrEmail) : null;
  if (ruled == null && !MULTI_UNI_STUDENT_ID_PATTERN.test(normalized)) return '';

  const admissionYearCode = ruled ?? Number(normalized.slice(0, 2));
  const currentYearCode = getCurrentAcademicYearCode(date);
  const yearsSinceAdmission = currentYearCode - admissionYearCode;
  if (yearsSinceAdmission < 0 || yearsSinceAdmission > 3) return '';
  return `ชั้นปีที่ ${yearsSinceAdmission + 1}`;
}

/** Year values are already stored as "ชั้นปีที่ 1". Don't prefix that again. */
export function formatStudyYearLabel(year) {
  const value = String(year || '').replace(/\s+/g, ' ').trim();
  if (!value) return '';
  if (value.startsWith('ชั้นปี')) return value;
  return `ชั้นปี ${value}`;
}

export const ACADEMIC_YEARS = [
  'ชั้นปีที่ 1',
  'ชั้นปีที่ 2',
  'ชั้นปีที่ 3',
  'ชั้นปีที่ 4',
  'ชั้นปีที่ 5',
  'ชั้นปีที่ 6',
  'ปริญญาโท',
  'ปริญญาเอก',
];

export function getStudentAcademicProfile(profile = {}, date = new Date()) {
  const studentId = getStudentIdFromProfile(profile);
  const emailContext = String(profile.campusEmail || profile.email || '').trim().toLowerCase();
  const isNonPsu = emailContext && !emailContext.endsWith('@psu.ac.th') && !emailContext.endsWith('@email.psu.ac.th');
  const uniContext = isNonPsu ? emailContext : '';
  const derivedYear = getAcademicYearFromStudentId(studentId, date, uniContext);
  const derivedFaculty = getFacultyFromStudentId(studentId, uniContext);
  return {
    studentId,
    year: profile.year || derivedYear || '',
    faculty: profile.faculty || derivedFaculty || '',
    facultyCode: getFacultyCodeFromStudentId(studentId, uniContext) || profile.facultyCode || '',
    campus: getCampusFromStudentId(studentId, uniContext) || profile.campus || '',
  };
}

