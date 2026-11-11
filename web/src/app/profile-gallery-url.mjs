const PROFILE_CDN_ORIGIN = 'https://images.getcampusmate.app';
const STORAGE_HOST = 'firebasestorage.googleapis.com';
const GALLERY_OBJECT = /^\/v0\/b\/[^/]+\/o\/(profile_gallery%2F[A-Za-z0-9_-]+%2F[A-Za-z0-9][A-Za-z0-9._-]*)$/;

/** Legacy Storage gallery links without a download token are denied; the same object lives on the profile CDN. */
export function profileGalleryCdnUrl(url) {
  if (typeof url !== 'string') return null;
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== 'https:' || parsed.hostname !== STORAGE_HOST || parsed.searchParams.has('token')) return null;
  const object = GALLERY_OBJECT.exec(parsed.pathname)?.[1];
  if (!object) return null;
  return `${PROFILE_CDN_ORIGIN}/${decodeURIComponent(object)}`;
}