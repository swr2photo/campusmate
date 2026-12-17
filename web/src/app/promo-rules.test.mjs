import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCampusQrScanValue,
  buildCampusShareLink,
  decodePublicCampusQrPreview,
  extractCampusQrCandidate,
  extractPromoTokenFromSearch,
  formatRemainingPlusWindow,
} from './promo-rules.mjs';

test('accepts signed CMQR1 tokens directly and inside CampusMate URL query params', () => {
  const token = 'CMQR1.eyJ2IjoxLCJrIjoiY2FtcGFpZ24ifQ.signature1234567890';
  assert.deepEqual(extractCampusQrCandidate(token), {
    valid: true,
    value: token,
  });

  const deepLink = `https://campusmate-7f1ab.web.app/?promo=${encodeURIComponent(token)}#open`;
  assert.deepEqual(extractCampusQrCandidate(deepLink), {
    valid: true,
    value: token,
  });

  const altLink = `campusmate://open?d=${encodeURIComponent(token)}`;
  assert.deepEqual(extractCampusQrCandidate(altLink), {
    valid: true,
    value: token,
  });
});

test('rejects malformed CMQR1 payloads and external QR links like PromptPay or random URLs', () => {
  assert.equal(extractCampusQrCandidate('').valid, false);
  assert.equal(extractCampusQrCandidate('CMQR1.short.sig').valid, false);
  assert.equal(extractCampusQrCandidate('https://evil.example.com/phish').valid, false);
  assert.equal(extractCampusQrCandidate('00020101021129370016A000000677010111011300668123456785802TH53037646304ABCD').valid, false);
  assert.equal(extractCampusQrCandidate('promptpay://pay/123').valid, false);
  assert.equal(extractCampusQrCandidate('ab').valid, false);
});

test('normalizes valid manual promo or referral codes to uppercase', () => {
  assert.deepEqual(extractCampusQrCandidate('  freshy-7d  '), {
    valid: true,
    value: 'FRESHY-7D',
  });
  assert.deepEqual(extractCampusQrCandidate('cm-abcd1234'), {
    valid: true,
    value: 'CM-ABCD1234',
  });
});

test('builds shareable promo handoff link, decodes public preview, and formats remaining Plus window accurately', () => {
  const token = 'CMQR1.eyJ2IjoxLCJrIjoicmVmIiwiYyI6IkNNSjVZTldBIn0.signature12345678';
  const link = buildCampusShareLink(token, 'https://campusmate.app');
  assert.equal(link, `https://campusmate.app/promo?promo=${token}`);
  // Must not double-wrap when already passed a CampusMate URL.
  assert.equal(buildCampusShareLink(link, 'https://campusmate.app'), link);
  assert.equal(
    buildCampusQrScanValue(token, 'https://getcampusmate.app'),
    `https://getcampusmate.app/promo?promo=${token}`,
  );
  assert.equal(
    extractPromoTokenFromSearch(`?promo=${encodeURIComponent(token)}`),
    token,
  );
  assert.equal(extractPromoTokenFromSearch('?ref=freshy-7d'), 'FRESHY-7D');
  assert.deepEqual(decodePublicCampusQrPreview(token), {
    kind: 'ref',
    code: 'CMJ5YNWA',
    token,
  });

  const now = 1_700_000_000_000;
  assert.equal(formatRemainingPlusWindow(now - 1000, now), 'หมดอายุแล้ว');
  assert.equal(formatRemainingPlusWindow(now + 5 * 3_600_000, now), 'เหลือ 5 ชั่วโมง');
  assert.equal(formatRemainingPlusWindow(now + 26 * 3_600_000, now), 'เหลือ 1 วัน 2 ชม.');
  assert.equal(formatRemainingPlusWindow(now + 48 * 3_600_000, now), 'เหลือ 2 วัน');
});
