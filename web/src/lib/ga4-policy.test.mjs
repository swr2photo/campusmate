import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GA4_MEASUREMENT_ID,
  resolveGa4MeasurementId,
  sanitizeGa4Params,
  shouldEnableGa4ForProfile,
} from './ga4-policy.mjs';

test('resolveGa4MeasurementId rejects placeholders and accepts real GA4 IDs', () => {
  assert.equal(resolveGa4MeasurementId(''), DEFAULT_GA4_MEASUREMENT_ID);
  assert.equal(resolveGa4MeasurementId('G-CAMPUSMATE01'), DEFAULT_GA4_MEASUREMENT_ID);
  assert.equal(resolveGa4MeasurementId('G-XXXXXXXXXX'), DEFAULT_GA4_MEASUREMENT_ID);
  assert.equal(resolveGa4MeasurementId('not-an-id'), DEFAULT_GA4_MEASUREMENT_ID);
  assert.equal(resolveGa4MeasurementId('g-l9v90p7fw1'), 'G-L9V90P7FW1');
  assert.equal(resolveGa4MeasurementId('G-ABC1234567'), 'G-ABC1234567');
});

test('shouldEnableGa4ForProfile enforces strict PDPA opt-in and withdrawal', () => {
  assert.equal(
    shouldEnableGa4ForProfile({ storedConsent: null, hasProfilePdpaConsent: false }),
    false,
  );
  assert.equal(
    shouldEnableGa4ForProfile({ storedConsent: null, hasProfilePdpaConsent: true }),
    true,
  );
  assert.equal(
    shouldEnableGa4ForProfile({ storedConsent: 'denied', hasProfilePdpaConsent: true }),
    false,
  );
  assert.equal(
    shouldEnableGa4ForProfile({ storedConsent: 'granted', hasProfilePdpaConsent: false }),
    true,
  );
});

test('sanitizeGa4Params drops PII keys and email values', () => {
  const out = sanitizeGa4Params({
    source: 'landing_hero',
    email: '6710210317@psu.ac.th',
    studentId: '6710210317',
    note: 'user@psu.ac.th',
    token: 'secret-token',
    count: 3,
    is_ios: true,
  });
  assert.deepEqual(out, {
    source: 'landing_hero',
    count: 3,
    is_ios: true,
  });
});
