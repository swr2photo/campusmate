import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatStudyYearLabel,
  getAcademicYearFromStudentId,
  getCurrentAcademicYearCode,
  getFacultyFromStudentId,
  getStudentAcademicProfile,
  getStudentIdFromEmail,
  isValidStudentId,
} from './studentId.js';

const currentAcademicDate = new Date(2026, 8, 22);

test('study year labels are not prefixed twice', () => {
  assert.equal(formatStudyYearLabel('ชั้นปีที่ 1'), 'ชั้นปีที่ 1');
  assert.equal(formatStudyYearLabel('1'), 'ชั้นปี 1');
  assert.equal(formatStudyYearLabel('  ชั้นปีที่ 2  '), 'ชั้นปีที่ 2');
  assert.equal(formatStudyYearLabel(''), '');
});

test('student IDs must be exactly ten digits', () => {
  assert.equal(isValidStudentId('6912345678'), true);
  assert.equal(isValidStudentId('691234567'), false);
  assert.equal(isValidStudentId('69123456789'), false);
  assert.equal(isValidStudentId('69ABC45678'), false);
});

test('student ID is derived from the local part of a PSU email', () => {
  assert.equal(getStudentIdFromEmail('6710210317@psu.ac.th'), '6710210317');
  assert.equal(getStudentIdFromEmail('person@gmail.com'), '');
  assert.equal(getStudentIdFromEmail('student@psu.ac.th'), '');
});

test('current academic year maps 69 to year 1 and 66 to year 4', () => {
  assert.equal(getCurrentAcademicYearCode(currentAcademicDate), 69);
  assert.equal(getAcademicYearFromStudentId('6912345678', currentAcademicDate), 'ชั้นปีที่ 1');
  assert.equal(getAcademicYearFromStudentId('6812345678', currentAcademicDate), 'ชั้นปีที่ 2');
  assert.equal(getAcademicYearFromStudentId('6712345678', currentAcademicDate), 'ชั้นปีที่ 3');
  assert.equal(getAcademicYearFromStudentId('6612345678', currentAcademicDate), 'ชั้นปีที่ 4');
  assert.equal(getAcademicYearFromStudentId('6512345678', currentAcademicDate), '');
});

test('profile identity prefers the campus email and derives the year', () => {
  assert.deepEqual(
    getStudentAcademicProfile({
      email: 'legacy@gmail.com',
      campusEmail: '6810210317@psu.ac.th',
      studentId: '6912345678',
    }, currentAcademicDate),
    {
      studentId: '6810210317',
      year: 'ชั้นปีที่ 2',
      faculty: 'คณะวิทยาศาสตร์',
      facultyCode: '02',
      campus: 'วิทยาเขตหาดใหญ่',
    }
  );
});

test('does not trust a stored student id when the profile has no valid campus email', () => {
  assert.deepEqual(
    getStudentAcademicProfile({ studentId: '6912345678' }, currentAcademicDate),
    {
      studentId: '',
      year: '',
      faculty: '',
      facultyCode: '',
      campus: '',
    }
  );
});

test('persisted faculty and year from initial setup take precedence', () => {
  assert.deepEqual(
    getStudentAcademicProfile({
      email: 'user@psu.ac.th',
      campusEmail: '6810210317@psu.ac.th',
      faculty: 'คณะวิศวกรรมศาสตร์',
      year: 'ชั้นปีที่ 3',
    }, currentAcademicDate),
    {
      studentId: '6810210317',
      year: 'ชั้นปีที่ 3',
      faculty: 'คณะวิศวกรรมศาสตร์',
      facultyCode: '02',
      campus: 'วิทยาเขตหาดใหญ่',
    }
  );
});

test('automatically derives initial faculty and academic year from student email on first setup', () => {
  const profile = { email: '6810210317@psu.ac.th' };
  const academic = getStudentAcademicProfile(profile, currentAcademicDate);

  assert.equal(academic.studentId, '6810210317');
  assert.equal(academic.faculty, 'คณะวิทยาศาสตร์');
  assert.equal(academic.year, 'ชั้นปีที่ 2');
  assert.equal(getFacultyFromStudentId(academic.studentId), 'คณะวิทยาศาสตร์');
  assert.equal(getAcademicYearFromStudentId(academic.studentId, currentAcademicDate), 'ชั้นปีที่ 2');
});

test('leaves faculty and year empty on first setup when email has no student id', () => {
  const profile = { email: 'somchai.s@psu.ac.th' };
  const academic = getStudentAcademicProfile(profile, currentAcademicDate);

  assert.equal(academic.studentId, '');
  assert.equal(academic.faculty, '');
  assert.equal(academic.year, '');
});


import { createRequire } from 'node:module';
import {
  getAdmissionYearCode,
  getCampusFromStudentId,
  getStudentGeneration,
  getStudentLevelFromId,
  UNIVERSITY_STUDENT_ID_RULES,
} from './studentId.js';

const catalog = createRequire(import.meta.url)('../data/educationDirectory.json');
const CATALOG_ID = { psu: 'psu', chula: 'cu', tu: 'tu', ku: 'ku', mahidol: 'mu', cmu: 'cmu', kku: 'kku', kmitl: 'kmitl' };

test('every faculty a student ID can name is one the catalog (and the server) accepts', () => {
  for (const [key, rule] of Object.entries(UNIVERSITY_STUDENT_ID_RULES)) {
    const names = Object.values(rule.facultyByCode || {});
    if (!names.length) continue;
    const institution = catalog.find((entry) => entry.id === CATALOG_ID[key]);
    assert.ok(institution, key);
    for (const name of names) assert.ok(institution.faculties.includes(name), `${key}: ${name}`);
    for (const domain of rule.domains) assert.ok(institution.domains.includes(domain), `${key}: ${domain}`);
  }
});

test('each university reads the faculty from its own positions', () => {
  // Chula keeps the faculty in the last two digits.
  assert.equal(getFacultyFromStudentId('6931234521', '6931234521@student.chula.ac.th'), 'คณะวิศวกรรมศาสตร์');
  // Thammasat: digits 3-4 faculty, 5-6 level.
  assert.equal(getFacultyFromStudentId('6901610015', 'x@dome.tu.ac.th'), 'คณะนิติศาสตร์');
  // Kasetsart Bang Khen; other campuses number faculties differently.
  assert.equal(getFacultyFromStudentId('6910501238', 'x@ku.th'), 'คณะวิศวกรรมศาสตร์');
  assert.equal(getCampusFromStudentId('6910501238', 'x@ku.th'), 'วิทยาเขตบางเขน');
  assert.equal(getFacultyFromStudentId('6920501238', 'x@ku.th'), '');
  assert.equal(getCampusFromStudentId('6920501238', 'x@ku.th'), 'วิทยาเขตกำแพงแสน');
  assert.equal(getFacultyFromStudentId('6911201238', 'x@ku.th'), 'คณะบริหารธุรกิจ');
  // Mahidol's seven-digit IDs give the year; its faculty codes are unconfirmed.
  assert.equal(getFacultyFromStudentId('6905042', 'x@student.mahidol.ac.th'), '');
  assert.equal(getAdmissionYearCode('6905042', 'x@student.mahidol.ac.th'), 69);
  assert.equal(getAdmissionYearCode('690504211', 'x@student.mahidol.ac.th'), null, 'a length the university does not use');
  assert.equal(getFacultyFromStudentId('690610123', 'x@cmu.ac.th'), 'คณะวิศวกรรมศาสตร์');
  assert.equal(getFacultyFromStudentId('6930412345', 'x@kkumail.com'), 'คณะวิศวกรรมศาสตร์');
  assert.equal(getFacultyFromStudentId('6933812345', 'x@kkumail.com'), 'วิทยาลัยการคอมพิวเตอร์');
  assert.equal(getFacultyFromStudentId('69070123', '69070123@kmitl.ac.th'), 'คณะเทคโนโลยีสารสนเทศ (IT)');
  assert.equal(getFacultyFromStudentId('69100123', '69100123@kmitl.ac.th'), 'คณะบริหารธุรกิจ (KBS)');
});

test('the degree level comes from the ID where the university encodes it', () => {
  assert.equal(getStudentLevelFromId('6901610015', 'x@dome.tu.ac.th'), 'bachelor');
  assert.equal(getStudentLevelFromId('6901150015', 'x@dome.tu.ac.th'), 'master');
  assert.equal(getStudentLevelFromId('6901350015', 'x@dome.tu.ac.th'), 'doctoral');
  assert.equal(getAcademicYearFromStudentId('6950412345', currentAcademicDate, 'x@kkumail.com'), 'ปริญญาโท');
  assert.equal(getAcademicYearFromStudentId('6910501238', currentAcademicDate, 'x@ku.th'), 'ชั้นปีที่ 1');
  assert.equal(getAcademicYearFromStudentId('6914501238', currentAcademicDate, 'x@ku.th'), 'ปริญญาโท');
  assert.equal(getAcademicYearFromStudentId('6971234521', currentAcademicDate, 'x@student.chula.ac.th'), '', 'graduate, but master or doctoral is not known');
});

test('SUT and Walailak IDs start with the degree letter, then the year', () => {
  assert.equal(getStudentIdFromEmail('b6712345@g.sut.ac.th'), 'b6712345');
  assert.equal(getAdmissionYearCode('B6712345', 'x@g.sut.ac.th'), 67);
  assert.equal(getAcademicYearFromStudentId('B6712345', currentAcademicDate, 'x@g.sut.ac.th'), 'ชั้นปีที่ 3');
  assert.equal(getAcademicYearFromStudentId('M6812345', currentAcademicDate, 'x@wu.ac.th'), 'ปริญญาโท');
});

test('a university without a rule gets no PSU guess, only the admission year', () => {
  assert.equal(getFacultyFromStudentId('6610210317', 'x@ubu.ac.th'), '');
  assert.equal(getCampusFromStudentId('6610210317', 'x@ubu.ac.th'), '');
  assert.equal(getAcademicYearFromStudentId('6610210317', currentAcademicDate, 'x@ubu.ac.th'), 'ชั้นปีที่ 4');
});

test('PSU cohort number is the admission year minus nine', () => {
  assert.equal(getStudentGeneration('6910210317'), 'รุ่น 60');
  assert.equal(getStudentGeneration('6910210317', 'x@chula.ac.th'), '');
});
