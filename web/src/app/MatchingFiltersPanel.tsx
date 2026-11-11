import { useState } from 'react';
import { Lock, SlidersHorizontal, X } from 'lucide-react';

export type DiscoveryFilterState = {
  genders: string[];
  years: string[];
  faculties: string[];
  universities: string[];
};

export type EducationCatalogRow = { id: string; name: string; domains: string[]; faculties: string[] };

export const EMPTY_DISCOVERY_FILTERS: DiscoveryFilterState = {
  genders: [],
  years: [],
  faculties: [],
  universities: [],
};

export const GENDER_FILTER_OPTIONS = [
  { value: 'male', label: 'ชาย' },
  { value: 'female', label: 'หญิง' },
] as const;

export const YEAR_FILTER_OPTIONS = [
  { value: 'ชั้นปีที่ 1', label: 'ปี 1' },
  { value: 'ชั้นปีที่ 2', label: 'ปี 2' },
  { value: 'ชั้นปีที่ 3', label: 'ปี 3' },
  { value: 'ชั้นปีที่ 4', label: 'ปี 4+' },
  { value: 'ปริญญาโท', label: 'ป.โท' },
  { value: 'ปริญญาเอก', label: 'ป.เอก' },
] as const;

export function activeFilterCount(filters: DiscoveryFilterState): number {
  return filters.genders.length + filters.years.length + filters.faculties.length + filters.universities.length;
}

export function toServerFilters(filters: DiscoveryFilterState): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (filters.genders.length) payload.genders = filters.genders;
  if (filters.years.length) payload.years = filters.years;
  if (filters.faculties.length) payload.faculties = filters.faculties;
  if (filters.universities.length) payload.universities = filters.universities;
  return payload;
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function MatchingFiltersPanel({
  value,
  onApply,
  catalog,
  ownInstitutionId,
  canAdvanced,
}: {
  value: DiscoveryFilterState;
  onApply: (next: DiscoveryFilterState) => void;
  catalog: EducationCatalogRow[];
  ownInstitutionId: string | null;
  canAdvanced: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DiscoveryFilterState>(value);

  const openPanel = () => {
    setDraft(value);
    setOpen(true);
  };

  const apply = () => {
    onApply(canAdvanced ? draft : { ...draft, faculties: [], years: [] });
    setOpen(false);
  };

  const reset = () => {
    setDraft(EMPTY_DISCOVERY_FILTERS);
  };

  const count = activeFilterCount(value);
  const universityChoices = canAdvanced ? catalog : catalog.filter((row) => row.id === ownInstitutionId);
  const facultyChoices = [
    ...new Set(
      (draft.universities.length
        ? catalog.filter((row) => draft.universities.includes(row.id))
        : catalog.filter((row) => row.id === ownInstitutionId)
      ).flatMap((row) => row.faculties),
    ),
  ].sort((a, b) => a.localeCompare(b, 'th'));

  return (
    <>
      <button
        type="button"
        onClick={openPanel}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted"
      >
        <SlidersHorizontal size={14} />
        ตัวกรอง{count > 0 ? ` (${count})` : ''}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="ตัวกรองการค้นหา"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-background shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold">ตัวกรองการค้นหา</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="ปิด" className="rounded-full p-1 hover:bg-muted">
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <FilterGroup title="คนที่คุณสนใจ">
                {GENDER_FILTER_OPTIONS.map((option) => (
                  <Chip
                    key={option.value}
                    label={option.label}
                    active={draft.genders.includes(option.value)}
                    onClick={() => setDraft({ ...draft, genders: toggle(draft.genders, option.value) })}
                  />
                ))}
              </FilterGroup>
              <FilterGroup title="มหาวิทยาลัย" note={canAdvanced ? undefined : 'ฟรี: ดูได้เฉพาะมหาวิทยาลัยของคุณ'}>
                {universityChoices.map((row) => (
                  <Chip
                    key={row.id}
                    label={row.name}
                    active={draft.universities.includes(row.id)}
                    onClick={() => setDraft({ ...draft, universities: toggle(draft.universities, row.id) })}
                  />
                ))}
              </FilterGroup>
              <FilterGroup title="คณะ" locked={!canAdvanced} note={canAdvanced ? undefined : 'ต้องเป็นสมาชิก Plus'}>
                {facultyChoices.map((faculty) => (
                  <Chip
                    key={faculty}
                    label={faculty}
                    disabled={!canAdvanced}
                    active={draft.faculties.includes(faculty)}
                    onClick={() => setDraft({ ...draft, faculties: toggle(draft.faculties, faculty) })}
                  />
                ))}
              </FilterGroup>
              <FilterGroup title="ชั้นปี" locked={!canAdvanced} note={canAdvanced ? undefined : 'ต้องเป็นสมาชิก Plus'}>
                {YEAR_FILTER_OPTIONS.map((option) => (
                  <Chip
                    key={option.value}
                    label={option.label}
                    disabled={!canAdvanced}
                    active={draft.years.includes(option.value)}
                    onClick={() => setDraft({ ...draft, years: toggle(draft.years, option.value) })}
                  />
                ))}
              </FilterGroup>
            </div>
            <div className="flex gap-2 border-t border-border p-4">
              <button type="button" onClick={reset} className="rounded-full border border-border px-4 py-2 text-sm font-bold">
                ล้างค่า
              </button>
              <button type="button" onClick={apply} className="flex-1 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
                ใช้ตัวกรอง
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function FilterGroup({
  title,
  note,
  locked = false,
  children,
}: {
  title: string;
  note?: string;
  locked?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {locked && <Lock size={12} />}
        {title}
        {note && <span className="font-normal normal-case tracking-normal text-muted-foreground/80">· {note}</span>}
      </h3>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Chip({
  label,
  active,
  disabled = false,
  onClick,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`rounded-full px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
        active ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-muted-foreground'
      }`}
    >
      {label}
    </button>
  );
}