export const TEST_ACCESS_ADMIN_EMAIL = '6710210317@psu.ac.th';

export function isSuperAdminEmail(email) {
  return String(email || '').trim().toLowerCase() === TEST_ACCESS_ADMIN_EMAIL;
}