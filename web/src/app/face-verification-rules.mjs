/** Admins are exempt from the face check, as the server's admin bypass is. */
export function isPrivilegedProfileSummary(profile) {
  return profile?.isAdmin === true && profile.role !== 'user';
}

/**
 * True when an existing account must verify its face again before the app opens.
 * REVIEW_REQUIRED is already in a manual review, so it is not asked to scan again.
 */
export function needsFaceVerification(profile, status) {
  if (!status || isPrivilegedProfileSummary(profile)) return false;
  return status.status !== 'VERIFIED' && status.status !== 'REVIEW_REQUIRED';
}