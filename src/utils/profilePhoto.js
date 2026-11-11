/** Compare profile photo URLs by origin and path. Download tokens are not part of the object. */
export function sameProfilePhoto(left, right) {
  const canonical = (value) => {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (!trimmed) return '';
    try {
      const url = new URL(trimmed);
      const path = decodeURIComponent(url.pathname).replace(/\/+$/, '');
      return `${url.origin}${path}`;
    } catch {
      return trimmed;
    }
  };
  const first = canonical(left);
  const second = canonical(right);
  return first.length > 0 && first === second;
}

export function uniqueProfileGallery(avatarUri, gallery) {
  const seen = [];
  return (Array.isArray(gallery) ? gallery : [])
    .filter((uri) => typeof uri === 'string' && uri.trim())
    .filter((uri) => {
      if (sameProfilePhoto(uri, avatarUri) || seen.some((previous) => sameProfilePhoto(previous, uri))) {
        return false;
      }
      seen.push(uri);
      return true;
    });
}

/**
 * The gallery once `candidate` becomes the main photo (same rule as the
 * server's `gallery_after_promotion`). A promoted gallery photo swaps places
 * with the old main photo. A brand-new main photo keeps the old one first
 * only while there is room: no unrelated gallery photo is pushed out.
 */
export function galleryAfterPromotion(avatarUri, gallery, candidate, limit) {
  const photos = uniqueProfileGallery(null, gallery);
  const slot = photos.findIndex((uri) => sameProfilePhoto(uri, candidate));
  const rest = photos.filter((uri) => !sameProfilePhoto(uri, candidate));
  const previous = typeof avatarUri === 'string' && avatarUri.trim() && !sameProfilePhoto(avatarUri, candidate)
    ? avatarUri
    : null;
  if (previous && !rest.some((uri) => sameProfilePhoto(uri, previous)) && rest.length < limit) {
    rest.splice(Math.min(Math.max(slot, 0), rest.length), 0, previous);
  }
  return rest.slice(0, limit);
}

/** The server has published this exact photo and marked the profile verified. */
export function isCommittedProfilePhoto(profile, photoUri) {
  return profile?.isFaceVerified === true && sameProfilePhoto(profile.avatarUri, photoUri);
}

/**
 * Check if the profile or user is currently in privileged/admin mode,
 * exempting them from mandatory liveness selfie scans when updating profile photo.
 * If the profile is explicitly in user role (e.g. admin switched to user role),
 * they are treated as a normal user and must verify their face like before.
 */
export function isPrivilegedProfile(profile, user) {
  // If explicitly in user mode (admin switched to user role), do NOT treat as admin.
  // Require them to verify their face like a normal user!
  if (profile?.isAdmin === false || profile?.role === 'user') {
    return false;
  }
  return Boolean(
    profile?.isAdmin === true ||
    profile?.role === 'admin' ||
    user?.role === 'admin' ||
    user?.isAdmin === true
  );
}

/**
 * Determine if promoting a candidate photo to main photo can be done
 * without triggering face verification (e.g. admin accounts in active admin mode).
 * When in user mode (or when an admin switches to user role), this returns false
 * so face verification is required like before.
 */
export function canBypassPhotoVerification(profile, user, candidateUri) {
  // If explicitly in user mode (admin switched to user role), DO NOT bypass!
  // Require face verification like before!
  if (profile?.isAdmin === false || profile?.role === 'user') {
    return false;
  }
  if (isPrivilegedProfile(profile, user) || !profile?.avatarUri) {
    return true;
  }
  return false;
}