export interface SelectableInstitution {
  id: string;
  nameTh: string;
  shortName: string;
  primaryDomain: string;
  emailDomains: string[];
  region: string;
  studentIdRule: string;
  placeholder: string;
  popular?: boolean;
}

export const REGION_CATEGORIES: ReadonlyArray<{ id: string; label: string }>;
export const SELECTABLE_INSTITUTIONS: ReadonlyArray<SelectableInstitution>;

export function matchesRegionCategory(item: SelectableInstitution, catId: string): boolean;
export function findInstitutionById(id: string): SelectableInstitution;
export function findInstitutionByEmail(email: string): SelectableInstitution | null;
export function matchesInstitutionDomain(email: string, institution: SelectableInstitution): boolean;
export function isAllowedInstitutionEmail(email: string): boolean;
export function composeInstitutionEmail(localInput: string, domain: string): string;
export function validateInstitutionEmail(
  email: string,
  institution: SelectableInstitution,
  mode?: 'signin' | 'signup',
): string | null;
