import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REGION_CATEGORIES,
  SELECTABLE_INSTITUTIONS,
  composeInstitutionEmail,
  findInstitutionByEmail,
  findInstitutionById,
  isAllowedInstitutionEmail,
  matchesInstitutionDomain,
  matchesRegionCategory,
  validateInstitutionEmail,
} from './institutions.mjs';

test('every selectable institution domain is compatible with backend campus domains', () => {
  const allowedSuffixes = ['ac.th', 'ku.th', 'kkumail.com', 'bumail.net', 'silpakorn.edu', 'mahidol.edu'];
  assert.ok(SELECTABLE_INSTITUTIONS.length >= 35);
  for (const uni of SELECTABLE_INSTITUTIONS) {
    assert.ok(uni.emailDomains.includes(uni.primaryDomain), `${uni.id} missing primaryDomain in emailDomains`);
    for (const domain of uni.emailDomains) {
      const ok = allowedSuffixes.some((suffix) =>
        (domain === suffix && suffix !== 'ac.th') || domain.endsWith(`.${suffix}`),
      );
      assert.equal(ok, true, `domain ${domain} for ${uni.id} must satisfy backend is_university_email`);
    }
  }
});

test('rejects non-institution addresses including gmail and lookalike domains', () => {
  for (const blocked of [
    'student@gmail.com',
    'user@hotmail.com',
    'admin@yahoo.com',
    'x@psu.ac.th.evil.test',
    'x@evilku.th',
    'x@ac.th',
    'not-an-email',
    '',
  ]) {
    assert.equal(isAllowedInstitutionEmail(blocked), false, blocked);
    assert.equal(findInstitutionByEmail(blocked), null, blocked);
  }
});

test('enforces strict matching against the selected institution domain', () => {
  const psu = findInstitutionById('psu');
  const cu = findInstitutionById('cu');
  assert.equal(matchesInstitutionDomain('6710210317@psu.ac.th', psu), true);
  assert.equal(matchesInstitutionDomain('6710210317@email.psu.ac.th', psu), true);
  assert.equal(matchesInstitutionDomain('6710210317@phuket.psu.ac.th', psu), true);
  assert.equal(matchesInstitutionDomain('student@cmu.ac.th', psu), false);
  assert.equal(matchesInstitutionDomain('student@gmail.com', psu), false);
  assert.equal(matchesInstitutionDomain('6730012321@student.chula.ac.th', cu), true);
  assert.equal(matchesInstitutionDomain('6710210317@psu.ac.th', cu), false);
});

test('validates PSU 10-digit student ID on signup and locks composed domain', () => {
  const psu = findInstitutionById('psu');
  const email = composeInstitutionEmail('6710210317', 'psu.ac.th');
  assert.equal(email, '6710210317@psu.ac.th');
  assert.equal(validateInstitutionEmail(email, psu, 'signup'), null);
  assert.ok(validateInstitutionEmail('s64123456@psu.ac.th', psu, 'signup'));
  assert.equal(validateInstitutionEmail('s64123456@psu.ac.th', psu, 'signin'), null);
  assert.ok(validateInstitutionEmail('6710210317@gmail.com', psu, 'signin'));
});

test('has no un-locked other wildcard institution and covers all region categories', () => {
  assert.equal(SELECTABLE_INSTITUTIONS.some((uni) => uni.id === 'other'), false);
  for (const uni of SELECTABLE_INSTITUTIONS) {
    assert.ok(uni.emailDomains.length >= 1, `${uni.id} must have >= 1 domain`);
  }
  for (const cat of REGION_CATEGORIES) {
    const matched = SELECTABLE_INSTITUTIONS.filter((uni) => matchesRegionCategory(uni, cat.id));
    assert.ok(matched.length > 0, `category ${cat.id} should match at least one institution`);
  }
});
