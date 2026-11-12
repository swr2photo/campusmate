import { sameProfilePhoto } from './profilePhoto.js';
import { interestCardsShown } from '../data/profileInterestCards.js';

// The profile card other students see, built from the editor draft. The
// privacy switches hide fields the same way toPublicProfile in
// services/firestoreService.js does: age, gender, faculty + year and the
// activity details can be hidden; name, bio, photos, interests and music are
// always public. Verification comes only from the server-loaded profile.

const HIDDEN_FIELD_LABELS = [
  ['showAge', 'อายุ'],
  ['showGender', 'เพศ'],
  ['showFaculty', 'คณะและชั้นปี'],
  ['showActivity', 'กิจกรรม'],
  ['showInterests', 'สิ่งที่คุณสนใจ'],
];

const list = (value) => (Array.isArray(value) ? value.filter(Boolean) : []);

/** Labels of the details a privacy switch hides from other students. */
export function hiddenProfileFields(privacy) {
  const safe = privacy && typeof privacy === 'object' ? privacy : {};
  return HIDDEN_FIELD_LABELS
    .filter(([key]) => (key === 'showInterests' ? !interestCardsShown(safe) : safe[key] === false))
    .map(([, label]) => label);
}

export function buildProfilePreviewCandidate(draft = {}, savedProfile = {}) {
  const saved = savedProfile && typeof savedProfile === 'object' ? savedProfile : {};
  const privacy = (draft.privacy && typeof draft.privacy === 'object' ? draft.privacy : saved.privacy) || {};
  const avatarUri = draft.avatarUri || null;
  // A draft main photo that differs from the published one has not passed
  // the server's face check, so it never inherits the verified badge.
  const publishedAvatar = Boolean(avatarUri && saved.avatarUri && sameProfilePhoto(avatarUri, saved.avatarUri));
  const candidate = {
    id: saved.id || 'preview',
    isAdmin: saved.isAdmin === true,
    role: saved.role,
    isFaceVerified: saved.isFaceVerified === true && publishedAvatar,
    avatarUri,
    gallery: list(draft.gallery),
    name: draft.name,
    nickname: saved.nickname,
    bio: draft.bio,
    interests: list(draft.activities),
    favoriteTracks: list(draft.favoriteTracks),
    campusId: draft.campusId || saved.campusId,
    campusName: draft.campusName || saved.campusName,
    university: draft.university || saved.university,
    universityId: draft.universityId || saved.universityId,
    studentId: draft.studentId || saved.studentId,
    email: draft.email || saved.email,
  };
  if (publishedAvatar && saved.avatarRevision !== undefined) candidate.avatarRevision = saved.avatarRevision;
  if (privacy.showAge !== false) candidate.age = draft.age;
  if (privacy.showGender !== false) candidate.gender = draft.gender;
  if (privacy.showFaculty !== false) {
    candidate.faculty = draft.faculty;
    candidate.year = draft.year;
  }
  if (privacy.showActivity !== false) {
    candidate.activities = list(draft.activities);
    candidate.activityDetails = draft.activityDetails;
    candidate.skill = draft.skill;
  }
  if (interestCardsShown(privacy) && saved.interestCards !== undefined) candidate.interestCards = saved.interestCards;
  return candidate;
}

/**
 * What a student should know before trusting the preview: whether the card
 * is shown in Discover at all, and which details are hidden. Discover lists
 * only face-verified (or admin) profiles that have not opted out.
 */
export function profilePreviewNotes(savedProfile = {}, { dirty = false } = {}) {
  const saved = savedProfile && typeof savedProfile === 'object' ? savedProfile : {};
  const isAdmin = saved.isAdmin === true || saved.role === 'admin';
  const notes = [];
  if (saved.isDiscoverable === false) {
    notes.push({ key: 'hidden', tone: 'warning', text: 'คุณปิดการแสดงโปรไฟล์อยู่ เพื่อนใหม่จะไม่เห็นการ์ดนี้ในหน้าค้นหา', action: 'visibility' });
  } else if (saved.isFaceVerified !== true && !isAdmin) {
    notes.push({ key: 'verify', tone: 'warning', text: 'การ์ดนี้จะแสดงในหน้าค้นหาหลังยืนยันใบหน้ากับรูปหลัก', action: 'photos' });
  }
  const hidden = hiddenProfileFields(saved.privacy);
  if (hidden.length) notes.push({ key: 'privacy', tone: 'info', text: `ซ่อนจากเพื่อน: ${hidden.join(' · ')}`, action: 'privacy' });
  if (dirty) notes.push({ key: 'draft', tone: 'info', text: 'ตัวอย่างนี้รวมการแก้ไขที่ยังไม่ได้บันทึก' });
  return notes;
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((out, key) => {
      if (value[key] !== undefined) out[key] = stable(value[key]);
      return out;
    }, {});
  }
  return value;
}

/** A comparable key of the editable profile fields, for the unsaved-changes state. */
export function profileDraftKey(values = {}) {
  const text = (value) => (typeof value === 'string' ? value.trim() : value == null ? '' : String(value));
  return JSON.stringify(stable([
    text(values.name),
    text(values.faculty),
    text(values.year),
    text(values.age),
    text(values.gender),
    text(values.bio),
    list(values.interests),
    values.activityDetails || {},
    text(values.skill),
    list(values.favoriteTracks).map((track) => track?.id ?? track),
    values.avatarUri || null,
    list(values.gallery),
  ]));
}

/** Completion of the details friends look at first, with the next missing piece. */
export function profileEditorCompletion({ name, photoCount = 0, faculty, year, age, gender, interests, bio }, recommendedPhotos = 3) {
  const steps = [
    [typeof name === 'string' && name.trim().length >= 2, 'เพิ่มชื่อที่อยากให้เพื่อนเรียก'],
    [photoCount >= recommendedPhotos, `เพิ่มรูปอีก ${Math.max(recommendedPhotos - photoCount, 0)} รูป ให้เพื่อนเห็นมุมต่าง ๆ ของคุณ`],
    [Boolean(faculty), 'บอกคณะของคุณ'],
    [Boolean(year), 'บอกชั้นปีของคุณ'],
    [Boolean(age), 'เลือกอายุของคุณ'],
    [Boolean(gender), 'เลือกเพศของคุณ'],
    [list(interests).length > 0, 'เลือกกิจกรรมที่ชอบ เพื่อเจอเพื่อนสายเดียวกัน'],
    [typeof bio === 'string' && bio.trim().length > 0, 'เขียนประโยคแนะนำตัวสั้น ๆ'],
  ];
  const done = steps.filter(([ok]) => ok).length;
  return {
    percent: Math.round((done / steps.length) * 100),
    nextStep: steps.find(([ok]) => !ok)?.[1] || '',
  };
}
