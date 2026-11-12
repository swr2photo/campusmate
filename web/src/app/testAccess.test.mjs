import test from 'node:test';
import assert from 'node:assert/strict';
import { isSuperAdminEmail } from './testAccess.mjs';

test('only the configured super-admin email gets test access controls', () => {
  assert.equal(isSuperAdminEmail('6710210317@psu.ac.th'), true);
  assert.equal(isSuperAdminEmail(' 6710210317@PSU.ac.th '), true);
  assert.equal(isSuperAdminEmail('6710210318@psu.ac.th'), false);
  assert.equal(isSuperAdminEmail('6710210317@psu.ac.th.evil.test'), false);
  assert.equal(isSuperAdminEmail(''), false);
  assert.equal(isSuperAdminEmail(undefined), false);
});