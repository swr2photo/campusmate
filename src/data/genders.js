// Gender follows the international ISO/IEC 5218 categories: male, female, or
// not stated. Profiles saved by older builds may still hold the finer values
// those builds offered; they are read through canonicalGender.
export const GENDER_OPTIONS = [
  { value: 'male', label: 'ชาย', icon: 'person.fill' },
  { value: 'female', label: 'หญิง', icon: 'person.fill' },
  { value: 'unspecified', label: 'ไม่ระบุ', icon: 'person.crop.circle' },
];

const LEGACY_GENDER = { trans_male: 'male', trans_female: 'female' };

/** male | female | unspecified for any stored value, '' when there is none. */
export function canonicalGender(value) {
  if (!value) return '';
  if (value === 'male' || value === 'female' || value === 'unspecified') return value;
  return LEGACY_GENDER[value] || 'unspecified';
}

export function genderOptionLabel(value) {
  const gender = canonicalGender(value);
  return GENDER_OPTIONS.find((option) => option.value === gender)?.label || '';
}
