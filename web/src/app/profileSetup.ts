// First-run profile setup rules for the web app, matching the phone app's
// ProfileSetupScreen. Shared data (activities, interest cards, student-ID
// rules) comes from the app's own modules so both clients stay in step.
import * as activityData from '../../../src/data/activityCategories.js';
import * as interestData from '../../../src/data/profileInterestCards.js';
import * as studentIdRules from '../../../src/utils/studentId.js';
import * as educationData from '../../../src/data/education.js';
import { isPrivilegedProfileSummary, needsFaceVerification } from './face-verification-rules.mjs';
export { isPrivilegedProfileSummary, needsFaceVerification };

export type ActivityCategory = { id: string; label: string; shortLabel: string; icon: string; color: string; primary?: boolean };
export type InterestCardConfig = { key: string; title: string; hint: string; color: string; examples: string[] };
export type EducationInstitution = { id: string; name: string; domains: string[]; faculties: string[] };

export const SELECTABLE_ACTIVITIES = activityData.SELECTABLE_ACTIVITY_CATEGORIES as ActivityCategory[];
export const ACTIVITY_BY_ID = activityData.ACTIVITY_CATEGORY_BY_ID as Record<string, ActivityCategory>;
export const RUNNING_PACE_OPTIONS = activityData.RUNNING_PACE_OPTIONS as string[];
export const sanitizeActivityDetails = activityData.sanitizeActivityDetails as (
  details: unknown,
  activities?: string[],
) => Record<string, Record<string, unknown>>;
export const getRunningPace = activityData.getRunningPace as (details: unknown) => string;

export const INTEREST_CARDS = interestData.INTEREST_CARDS as InterestCardConfig[];
export const INTEREST_CARD_MAX_ITEMS = interestData.INTEREST_CARD_MAX_ITEMS as number;

export const ACADEMIC_YEARS = studentIdRules.ACADEMIC_YEARS as string[];
const getStudentAcademicProfile = studentIdRules.getStudentAcademicProfile as (profile: Record<string, unknown>) => {
  studentId: string;
  year: string;
  faculty: string;
};
const getFacultyFromStudentId = studentIdRules.getFacultyFromStudentId as (studentId: string, email?: string) => string;
const getAcademicYearFromStudentId = studentIdRules.getAcademicYearFromStudentId as (
  studentId: string,
  date?: Date,
  email?: string,
) => string;
const educationFaculties = educationData.educationFaculties as (
  profile: Record<string, unknown>,
  universityId?: string,
  catalog?: EducationInstitution[],
) => string[];
const canonicalEducationFaculty = educationData.canonicalEducationFaculty as (
  profile: Record<string, unknown>,
  name: string,
) => string;

export const PHOTO_SLOTS = 6;
export const BIO_MAX_LENGTH = 300;
export const DEFAULT_AGE = '20';
export const AGE_OPTIONS = Array.from({ length: 17 }, (_, index) => String(index + 19));
export const MAX_FAVORITE_TRACKS = 10;
export const GENDER_OPTIONS = [
  { value: 'male', label: 'ชาย' },
  { value: 'female', label: 'หญิง' },
  { value: 'unspecified', label: 'ไม่ระบุ' },
];
export const BIO_STARTERS = ['กำลังหาเพื่อนไปทำกิจกรรมด้วยกัน', 'ชอบลองร้านใหม่ ๆ แถวมหาลัย', 'ทักมาคุยกันได้เลยนะ'];

export type SetupStepId = 'intro' | 'photos' | 'verify' | 'lifestyle' | 'interests' | 'music' | 'referral';

export const SETUP_STEPS: { id: SetupStepId; title: string; subtitle: string }[] = [
  { id: 'intro', title: 'ยินดีต้อนรับสู่ CampusMate!', subtitle: 'มาทำความรู้จักกันสักนิด ใช้เวลาไม่ถึง 2 นาที' },
  { id: 'photos', title: 'โชว์ความเป็นตัวคุณ', subtitle: 'รูปหลักควรเห็นหน้าชัด อยู่คนเดียวในรูป' },
  { id: 'verify', title: 'ยืนยันใบหน้า', subtitle: 'สแกนใบหน้าสั้น ๆ ให้เพื่อนมั่นใจว่ารูปหลักเป็นคุณจริง' },
  { id: 'lifestyle', title: 'ชอบทำอะไรบ้าง?', subtitle: 'เลือกได้หลายอย่าง เพื่อเจอเพื่อนที่ชอบเหมือนกัน' },
  { id: 'interests', title: 'สิ่งที่คุณสนใจ', subtitle: 'เพิ่มได้ทีละหมวด ข้ามได้ถ้ายังไม่อยากกรอก' },
  { id: 'music', title: 'เพลงที่ฟังวนบ่อย ๆ', subtitle: 'แชร์เพลงโปรดให้เพื่อนรู้จักสไตล์คุณ ข้ามขั้นนี้ไปก่อนก็ได้' },
  { id: 'referral', title: 'คนที่แนะนำคุณ', subtitle: 'เลือกเพื่อนที่แนะนำหรือสแกน QR เพื่อรับทดลอง CampusMate Plus ฟรี 1 วัน (ข้ามได้)' },
];

type ProfileLike = {
  isNewUser?: boolean;
  name?: string;
  nickname?: string;
  age?: number | string;
  avatarUri?: string;
  photoURL?: string;
} | null | undefined;

/**
 * True for a first sign-up and for anyone whose profile still lacks what the
 * app's setup asks for first: a name, an age and a main photo.
 */
export function needsProfileSetup(profile: ProfileLike): boolean {
  if (!profile) return true;
  if (profile.isNewUser === true) return true;
  const name = String(profile.name || profile.nickname || '').trim();
  const age = Number(profile.age);
  if (name.length < 2 || !Number.isInteger(age) || age < 18 || age > 100) return true;
  return !String(profile.avatarUri || '').trim();
}

export type SetupValues = {
  name: string;
  faculty: string;
  year: string;
  age: string;
  gender: string;
  avatarUri: string;
  faceVerified: boolean;
  interests: string[];
  pace: string;
  bio: string;
};

/** What still blocks Next on a step, or null when the step is complete. */
export function setupStepError(step: SetupStepId, values: SetupValues): string | null {
  if (step === 'intro') {
    if (values.name.trim().length < 2) return 'บอกชื่อที่อยากให้เพื่อนเรียกก่อนนะ (อย่างน้อย 2 ตัวอักษร)';
    if (!values.faculty.trim() || values.faculty === 'all') return 'เลือกคณะของคุณ';
    if (!values.year) return 'เลือกชั้นปีของคุณ';
    const age = Number(values.age);
    if (!values.age || !Number.isInteger(age) || age < 18 || age > 100) return 'เลือกอายุของคุณ (18–100 ปี)';
    if (!values.gender) return 'เลือกเพศที่ต้องการแสดง';
  }
  if (step === 'photos' && !values.avatarUri) return 'เพิ่มรูปหลักสักรูปก่อนไปต่อ';
  if (step === 'verify' && !values.faceVerified) return 'ยืนยันใบหน้าให้ผ่านก่อนไปต่อ';
  if (step === 'lifestyle') {
    if (!values.interests.length) return 'เลือกกิจกรรมที่ชอบอย่างน้อย 1 อย่าง';
    if (values.interests.includes('running') && !values.pace) return 'เลือกเพซวิ่งที่สบายสำหรับคุณ';
    if (!values.bio.trim()) return 'เขียนแนะนำตัวสั้น ๆ สักประโยค';
  }
  return null;
}

/** Student ID, faculty and year derived from the university email, when its rules allow. */
export function academicDefaults(profile: Record<string, unknown>, email: string) {
  const context = { ...profile, email: profile.email || email, campusEmail: profile.campusEmail || email };
  const academic = getStudentAcademicProfile(context);
  const studentId = academic.studentId || '';
  const emailContext = String(context.campusEmail || context.email || '');
  const derivedFaculty = studentId
    ? canonicalEducationFaculty(context, getFacultyFromStudentId(studentId, emailContext)) || ''
    : '';
  const derivedYear = studentId ? getAcademicYearFromStudentId(studentId, undefined, emailContext) || '' : '';
  return {
    // The server stores at most ten digits.
    studentId: /^\d{1,10}$/.test(studentId) ? studentId : '',
    derivedFaculty,
    derivedYear,
    faculty: derivedFaculty || String(profile.faculty || '') || academic.faculty || '',
    year: derivedYear || String(profile.year || '') || academic.year || '',
  };
}

export function facultyOptions(email: string, catalog?: EducationInstitution[]): string[] {
  try {
    return educationFaculties({ email, campusEmail: email }, undefined, catalog);
  } catch {
    return [];
  }
}
