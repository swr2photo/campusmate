import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FACULTIES,
  FACULTY_CODE_BY_NAME,
  FACULTY_DIRECTORY,
  getCampusFromStudentId,
  getFacultyCodeFromStudentId,
  getFacultyFromStudentId,
} from './faculties.js';

test('PSU faculty codes follow the myTCAS listing', () => {
  assert.deepEqual(
    FACULTY_DIRECTORY.slice(0, 16).map((faculty) => faculty.code),
    ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16']
  );
  assert.equal(FACULTIES[0], 'คณะวิศวกรรมศาสตร์');
  assert.equal(FACULTIES[2], 'คณะแพทยศาสตร์');
});

test('faculty codes are metadata and do not replace persisted faculty names', () => {
  assert.equal(FACULTY_CODE_BY_NAME['คณะวิศวกรรมศาสตร์'], '01');
  assert.equal(FACULTY_CODE_BY_NAME['คณะมนุษยศาสตร์และสังคมศาสตร์'], '20');
  assert.equal(FACULTY_CODE_BY_NAME['คณะอื่น ๆ'], undefined);
});

test('student ID positions decode the faculty, and the faculty gives the campus', () => {
  assert.equal(getCampusFromStudentId('6710210317'), 'วิทยาเขตหาดใหญ่');
  assert.equal(getFacultyCodeFromStudentId('6710210317'), '02');
  assert.equal(getFacultyFromStudentId('6710210317'), 'คณะวิทยาศาสตร์');
  assert.equal(getFacultyFromStudentId('6710310001'), 'คณะแพทยศาสตร์');
  assert.equal(getFacultyFromStudentId('6710410001'), 'คณะพยาบาลศาสตร์');
  // Every campus uses 1 as the third digit; Pattani's faculties are 18-25.
  assert.equal(getFacultyFromStudentId('6612112345'), 'คณะวิทยาการอิสลาม');
  assert.equal(getCampusFromStudentId('6612112345'), 'วิทยาเขตปัตตานี');
  assert.equal(getFacultyFromStudentId('6612512345'), 'คณะพยาบาลศาสตร์');
  assert.equal(getCampusFromStudentId('6612512345'), 'วิทยาเขตปัตตานี');
  assert.equal(getCampusFromStudentId('6612912345'), 'วิทยาเขตภูเก็ต');
  assert.equal(getFacultyFromStudentId('6719912345'), '');
});
