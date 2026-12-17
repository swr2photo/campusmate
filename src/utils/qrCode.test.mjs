import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCampusQrScanValue,
  buildCampusShareLink,
  extractCampusQrCandidate,
  formatRemainingPlusWindow,
  generateQrMatrix,
} from './qrCode.js';

test('generateQrMatrix encodes CampusMate signed tokens cleanly with valid finder patterns', () => {
  const token = 'CMQR1.eyJ2IjoxLCJrIjoicmVmZXJyYWwiLCJ1IjoiY2FtcHVzbWF0ZV91c2VyXzEyMyJ9.abcdef0123456789abcdef0123456789';
  const { size, matrix } = generateQrMatrix(token);
  assert.ok(size >= 29 && (size - 21) % 4 === 0);
  assert.equal(matrix.length, size);
  assert.equal(matrix[0].length, size);

  // Top-left finder pattern outer 7x7 dark border corners
  assert.equal(matrix[0][0], 1);
  assert.equal(matrix[0][6], 1);
  assert.equal(matrix[6][0], 1);
  assert.equal(matrix[6][6], 1);
  // Center 3x3 dark block at (3,3)
  assert.equal(matrix[3][3], 1);
  // Surrounding separator white
  assert.equal(matrix[7][0], 0);
  assert.equal(matrix[0][7], 0);
});

test('mobile QR parser mirrors web exclusive token and URL rules', () => {
  const token = 'CMQR1.eyJ2IjoxLCJrIjoicHJvbW8iLCJjIjoiRlJFU0g3RCJ9.0123456789abcdef01234567';
  const shareUrl = buildCampusShareLink(token);
  const scanUrl = buildCampusQrScanValue(token);
  assert.equal(shareUrl, `https://getcampusmate.app/promo?promo=${token}`);
  assert.equal(scanUrl, shareUrl);
  // Ensure the full URL QR payload fits cleanly inside QR Versions 1-15 matrix generation.
  assert.ok(generateQrMatrix(scanUrl).size >= 37);
  assert.deepEqual(extractCampusQrCandidate(token), { valid: true, value: token });
  assert.deepEqual(extractCampusQrCandidate(shareUrl), { valid: true, value: token });
  assert.deepEqual(extractCampusQrCandidate(buildCampusShareLink(shareUrl)), { valid: true, value: token });
  assert.equal(extractCampusQrCandidate('https://other.site/test').valid, false);
  assert.equal(extractCampusQrCandidate('promptpay://0812345678').valid, false);
  assert.equal(extractCampusQrCandidate('fresh7d').value, 'FRESH7D');
  assert.equal(formatRemainingPlusWindow(Date.now() + 3600_000 * 50).startsWith('เหลือ'), true);
});
