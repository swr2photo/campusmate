import directory from './educationDirectory.json';
export const EDUCATION_INSTITUTIONS = directory;
export function resolveEducationInstitution(profile = {}, catalog = directory) {
  const domain = String(profile.campusEmail || profile.email || '').trim().toLowerCase().split('@')[1];
  return catalog.find(row => row.domains.some(d => domain === d || domain?.endsWith('.' + d)))
    || catalog.find(row => row.id === profile.universityId || row.name === profile.universityName);
}
// A university the catalog does not list yet offers every faculty name the
// catalog knows; the server accepts any faculty for such a university.
export function educationFaculties(profile = {}, universityId, catalog = directory) {
  const ownId = universityId || resolveEducationInstitution(profile, catalog)?.id;
  const selected = universityId === 'all' || !ownId ? catalog : catalog.filter(row => row.id === ownId);
  const names = [...new Set(selected.flatMap(row => row.faculties))];
  return selected === catalog ? names.sort((a, b) => a.localeCompare(b, 'th')) : names;
}
export function canonicalEducationFaculty(profile, name) {
  const base = value => String(value || '').split(' (')[0].trim();
  return educationFaculties(profile).find(value => base(value) === base(name)) || '';
}
