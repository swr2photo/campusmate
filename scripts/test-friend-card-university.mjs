import test from 'node:test';
import assert from 'node:assert/strict';
import { getProfileUniversityLabel } from '../src/utils/discoveryPresentation.js';
import { buildProfilePreviewCandidate } from '../src/utils/profilePreview.js';

test('getProfileUniversityLabel resolves campusId accurately', () => {
  assert.equal(getProfileUniversityLabel({ campusId: 'psu-hatyai' }), 'ม.อ. หาดใหญ่');
  assert.equal(getProfileUniversityLabel({ campusId: 'psu-pattani' }), 'ม.อ. ปัตตานี');
  assert.equal(getProfileUniversityLabel({ campusId: 'cu-samyan' }), 'จุฬาฯ');
});

test('getProfileUniversityLabel resolves universityId accurately', () => {
  assert.equal(getProfileUniversityLabel({ universityId: 'psu' }), 'ม.อ. PSU');
  assert.equal(getProfileUniversityLabel({ universityId: 'tu' }), 'มธ. TU');
  assert.equal(getProfileUniversityLabel({ universityId: 'ku' }), 'มก. KU');
});

test('getProfileUniversityLabel resolves PSU campus from studentId', () => {
  // 6910210156 has faculty code 02 (Hat Yai)
  assert.equal(getProfileUniversityLabel({ studentId: '6910210156' }), 'ม.อ. หาดใหญ่');
  // 6912410156 has faculty code 24 (Pattani Political Science)
  assert.equal(getProfileUniversityLabel({ studentId: '6912410156' }), 'ม.อ. ปัตตานี');
});

test('getProfileUniversityLabel resolves university from student email', () => {
  assert.equal(getProfileUniversityLabel({ email: 's6910210156@email.psu.ac.th' }), 'ม.อ. หาดใหญ่');
  assert.equal(getProfileUniversityLabel({ email: 'student@chula.ac.th' }), 'จุฬาฯ');
});

test('getProfileUniversityLabel falls back gracefully to user campus or default', () => {
  assert.equal(getProfileUniversityLabel({}, { campusNameTh: 'ม.อ. หาดใหญ่ (วิทยาเขตหลัก)' }), 'ม.อ. หาดใหญ่');
  assert.equal(getProfileUniversityLabel({}), 'ม.อ. หาดใหญ่');
});

test('buildProfilePreviewCandidate preserves campus and university fields', () => {
  const draft = {
    name: 'น้องสมใจ',
    faculty: 'วิศวกรรมศาสตร์',
    year: 'ปี 2',
    campusId: 'psu-hatyai',
    studentId: '6910210156',
  };
  const saved = {
    id: 'user-123',
    universityId: 'psu',
  };

  const candidate = buildProfilePreviewCandidate(draft, saved);
  assert.equal(candidate.campusId, 'psu-hatyai');
  assert.equal(candidate.studentId, '6910210156');
  assert.equal(candidate.universityId, 'psu');

  const label = getProfileUniversityLabel(candidate);
  assert.equal(label, 'ม.อ. หาดใหญ่');
});
