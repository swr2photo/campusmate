import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight, Lock, SlidersHorizontal, Sparkles, X } from 'lucide-react';

export type DiscoveryFilterState = {
  genders: string[];
  years: string[];
  faculties: string[];
  universities: string[];
  /** 0 means no distance limit (server default). */
  distanceKm: number;
  minAge: number;
  maxAge: number;
  requirePhoto: boolean;
};

export const AGE_MIN = 18;
export const AGE_MAX = 100;
const AGE_CHOICES = Array.from({ length: 43 }, (_, i) => i + 18); // 18–60

export type EducationCatalogRow = { id: string; name: string; domains: string[]; faculties: string[] };

export const EMPTY_DISCOVERY_FILTERS: DiscoveryFilterState = {
  genders: [],
  years: [],
  faculties: [],
  universities: [],
  distanceKm: 0,
  minAge: AGE_MIN,
  maxAge: AGE_MAX,
  requirePhoto: false,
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
  return (
    filters.genders.length +
    filters.years.length +
    filters.faculties.length +
    filters.universities.length +
    (filters.distanceKm > 0 ? 1 : 0) +
    (filters.minAge !== AGE_MIN || filters.maxAge !== AGE_MAX ? 1 : 0) +
    (filters.requirePhoto ? 1 : 0)
  );
}

export function toServerFilters(filters: DiscoveryFilterState): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (filters.genders.length) payload.genders = filters.genders;
  if (filters.years.length) payload.years = filters.years;
  if (filters.faculties.length) payload.faculties = filters.faculties;
  if (filters.universities.length) payload.universities = filters.universities;
  if (filters.distanceKm > 0) payload.distanceKm = filters.distanceKm;
  if (filters.minAge !== AGE_MIN || filters.maxAge !== AGE_MAX) {
    payload.minAge = filters.minAge;
    payload.maxAge = filters.maxAge;
  }
  if (filters.requirePhoto) payload.requirePhoto = true;
  return payload;
}

type Option = { value: string; label: string };
type PopupKey = 'genders' | 'universities' | 'faculties' | 'years';

function summary(options: readonly Option[], selected: string[], allLabel = 'ทั้งหมด') {
  if (!selected.length) return allLabel;
  const labels = options.filter((o) => selected.includes(o.value)).map((o) => o.label);
  if (labels.length <= 2) return labels.join(', ');
  return `${labels.slice(0, 2).join(', ')} +${labels.length - 2}`;
}

/** Search settings, laid out like the app's "ตั้งค่าการค้นหา" sheet. */
export function MatchingFiltersPanel({
  value,
  onApply,
  catalog,
  canAdvanced,
  locationReady = false,
}: {
  value: DiscoveryFilterState;
  onApply: (next: DiscoveryFilterState) => void;
  catalog: EducationCatalogRow[];
  canAdvanced: boolean;
  /** Distance only works once this person shares a location. */
  locationReady?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DiscoveryFilterState>(value);
  const [popup, setPopup] = useState<PopupKey | null>(null);
  const [lockedNote, setLockedNote] = useState(false);

  const openPanel = () => {
    setDraft(value);
    setPopup(null);
    setLockedNote(false);
    setOpen(true);
  };

  const close = () => {
    setPopup(null);
    setOpen(false);
  };

  const apply = () => {
    const basic = locationReady ? draft : { ...draft, distanceKm: 0 };
    onApply(canAdvanced ? basic : { ...basic, faculties: [], years: [], universities: [] });
    close();
  };
  const [lastDistance, setLastDistance] = useState(25);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (popup) setPopup(null);
      else close();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, popup]);

  const count = activeFilterCount(value);
  const universityOptions: Option[] = catalog.map((row) => ({ value: row.id, label: row.name }));
  const facultyOptions: Option[] = useMemo(
    () =>
      [
        ...new Set(
          (draft.universities.length ? catalog.filter((row) => draft.universities.includes(row.id)) : catalog).flatMap(
            (row) => row.faculties,
          ),
        ),
      ]
        .sort((a, b) => a.localeCompare(b, 'th'))
        .map((faculty) => ({ value: faculty, label: faculty })),
    [catalog, draft.universities],
  );

  const openLocked = (key: PopupKey) => {
    if (canAdvanced) setPopup(key);
    else setLockedNote(true);
  };

  const popupConfig: Record<PopupKey, { title: string; options: readonly Option[] }> = {
    genders: { title: 'คนที่สนใจ', options: GENDER_FILTER_OPTIONS },
    universities: { title: 'มหาวิทยาลัย', options: universityOptions },
    faculties: { title: 'คณะ', options: facultyOptions },
    years: { title: 'ชั้นปี', options: YEAR_FILTER_OPTIONS },
  };

  const sheet = open ? (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/45 backdrop-blur-[2px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="ตั้งค่าการค้นหา"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="cm-fade-up relative flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-background shadow-2xl sm:rounded-[28px]">
        {/* Header: ✕  title  ✓ (same as the app) */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <button
            type="button"
            onClick={close}
            aria-label="ปิดโดยไม่บันทึก"
            className="grid size-10 place-items-center rounded-full text-muted-foreground transition hover:bg-muted"
          >
            <X size={21} />
          </button>
          <h2 className="text-base font-bold text-foreground">ตั้งค่าการค้นหา</h2>
          <button
            type="button"
            onClick={apply}
            aria-label="บันทึกการตั้งค่าค้นหา"
            className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground shadow-md shadow-primary/30 transition hover:bg-primary/90 active:scale-95"
          >
            <Check size={22} strokeWidth={2.8} />
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto px-4 pb-6 pt-4 scrollbar-subtle">
          <p className="px-1 text-sm text-muted-foreground">เลือกคนที่คุณอยากเจอ และกิจกรรมที่อยากทำด้วยกัน</p>

          <SectionLabel>การค้นหาพื้นฐาน</SectionLabel>
          <p className="px-1 text-xs leading-relaxed text-muted-foreground">
            ค่าเริ่มต้นค้นหาทุกมหาวิทยาลัย · เลือกเจาะจงมหาวิทยาลัยได้ด้วย CampusMate Plus
          </p>
          <SettingsCard>
            <div className={`border-b border-border px-4 py-3 ${locationReady ? '' : 'opacity-60'}`}>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[15px] text-foreground">ระยะห่างสูงสุด</span>
                <span className="text-sm font-semibold text-secondary-foreground">
                  {locationReady && draft.distanceKm > 0 ? `${draft.distanceKm} กม.` : 'ไม่จำกัด'}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={100}
                aria-label="ระยะห่างสูงสุด (กม.)"
                disabled={!locationReady}
                value={draft.distanceKm || lastDistance}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setLastDistance(next);
                  setDraft({ ...draft, distanceKm: next });
                }}
                className="mt-2 w-full accent-[var(--primary)]"
              />
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>1 กม.</span>
                <span>100 กม.</span>
              </div>
              <ToggleRow
                label="ไม่จำกัดระยะทาง"
                checked={!locationReady || draft.distanceKm === 0}
                disabled={!locationReady}
                onChange={(unlimited) => setDraft({ ...draft, distanceKm: unlimited ? 0 : lastDistance })}
              />
              {!locationReady && (
                <p className="text-xs text-muted-foreground">เปิดตำแหน่งในหน้าหาเพื่อนก่อน จึงกรองตามระยะทางได้</p>
              )}
            </div>
            <SelectionRow
              label="คนที่สนใจ"
              value={summary(GENDER_FILTER_OPTIONS, draft.genders)}
              onClick={() => setPopup('genders')}
            />
            <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-border px-4 py-2">
              <span className="text-[15px] text-foreground">ช่วงอายุ</span>
              <span className="flex items-center gap-1.5 text-sm">
                <select
                  aria-label="อายุต่ำสุด"
                  value={draft.minAge}
                  onChange={(e) => {
                    const min = Number(e.target.value);
                    setDraft({ ...draft, minAge: min, maxAge: Math.max(min, draft.maxAge) });
                  }}
                  className="rounded-lg bg-muted px-2 py-1.5 text-foreground outline-none focus:ring-2 focus:ring-primary"
                >
                  {AGE_CHOICES.map((age) => (
                    <option key={age} value={age}>{age}</option>
                  ))}
                </select>
                <span className="text-muted-foreground">–</span>
                <select
                  aria-label="อายุสูงสุด"
                  value={draft.maxAge}
                  onChange={(e) => {
                    const max = Number(e.target.value);
                    setDraft({ ...draft, maxAge: max, minAge: Math.min(max, draft.minAge) });
                  }}
                  className="rounded-lg bg-muted px-2 py-1.5 text-foreground outline-none focus:ring-2 focus:ring-primary"
                >
                  {AGE_CHOICES.filter((age) => age >= draft.minAge).map((age) => (
                    <option key={age} value={age}>{age}</option>
                  ))}
                  <option value={AGE_MAX}>ไม่จำกัด</option>
                </select>
                <span className="text-muted-foreground">ปี</span>
              </span>
            </div>
            <div className="px-4">
              <ToggleRow label="ต้องมีรูปโปรไฟล์" checked={draft.requirePhoto} onChange={(value) => setDraft({ ...draft, requirePhoto: value })} />
            </div>
          </SettingsCard>
          <p className="px-1 text-xs text-muted-foreground">แสดงระยะใกล้กว่า 1 กม. เป็น "&lt; 1 กม." เพื่อรักษาความเป็นส่วนตัว</p>

          <div className="flex items-center justify-between gap-2 pt-3">
            <SectionLabel inline>ตัวกรองเพิ่มเติม</SectionLabel>
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold text-secondary-foreground">
              <Sparkles size={12} />
              CampusMate Plus
            </span>
          </div>
          <SettingsCard>
            <SelectionRow
              label="มหาวิทยาลัย"
              value={summary(universityOptions, draft.universities, 'ทุกมหาวิทยาลัย')}
              locked={!canAdvanced}
              onClick={() => openLocked('universities')}
            />
            <SelectionRow
              label="คณะ"
              value={summary(facultyOptions, draft.faculties, 'ทุกคณะ')}
              locked={!canAdvanced}
              onClick={() => openLocked('faculties')}
            />
            <SelectionRow
              label="ชั้นปี"
              value={summary(YEAR_FILTER_OPTIONS, draft.years)}
              locked={!canAdvanced}
              onClick={() => openLocked('years')}
              last
            />
          </SettingsCard>
          {!canAdvanced && (
            <p className={`px-1 text-xs ${lockedNote ? 'font-bold text-amber' : 'text-muted-foreground'}`}>
              ตัวกรองเพิ่มเติมจะทำงานเมื่อใช้ CampusMate Plus · สมัครได้ในแอปมือถือ
            </p>
          )}

          <button
            type="button"
            onClick={() => setDraft(EMPTY_DISCOVERY_FILTERS)}
            className="mt-4 w-full rounded-2xl bg-card py-3.5 text-sm font-bold text-secondary-foreground shadow-[0_1px_3px_rgba(29,41,66,0.06)] transition hover:bg-muted active:scale-[0.99]"
          >
            รีเซ็ตตัวกรอง
          </button>
          <p className="pt-1 text-center text-xs text-muted-foreground">แตะ ✓ เพื่อบันทึก · ปิดหน้าต่างเพื่อยกเลิกการเปลี่ยนแปลง</p>
        </div>

        {popup && (
          <SelectionPopup
            title={popupConfig[popup].title}
            options={popupConfig[popup].options}
            selected={draft[popup]}
            onChange={(next) => setDraft((current) => ({ ...current, [popup]: next }))}
            onClose={() => setPopup(null)}
          />
        )}
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        type="button"
        onClick={openPanel}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition hover:bg-muted ${
          count > 0 ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-card text-foreground'
        }`}
      >
        <SlidersHorizontal size={14} />
        ตัวกรอง{count > 0 ? ` (${count})` : ''}
      </button>
      {sheet && typeof document !== 'undefined' ? createPortal(sheet, document.body) : null}
    </>
  );
}

function SectionLabel({ children, inline = false }: { children: ReactNode; inline?: boolean }) {
  return <h3 className={`px-1 text-[15px] font-bold text-foreground ${inline ? '' : 'pt-3'}`}>{children}</h3>;
}

function SettingsCard({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-[22px] bg-card shadow-[0_1px_3px_rgba(29,41,66,0.06)]">{children}</div>;
}

function SelectionRow({
  label,
  value,
  locked = false,
  last = false,
  onClick,
}: {
  label: string;
  value: string;
  locked?: boolean;
  last?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value}${locked ? ' (CampusMate Plus)' : ''}`}
      className={`relative flex min-h-[52px] w-full items-center justify-between gap-3 px-4 text-left transition hover:bg-muted/60 ${
        locked ? 'opacity-70' : ''
      }`}
    >
      <span className="text-[15px] text-foreground">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
        <span className="truncate text-sm">{value}</span>
        {locked ? <Lock size={13} className="shrink-0" /> : <ChevronRight size={16} className="shrink-0" />}
      </span>
      {!last && <span aria-hidden className="absolute bottom-0 left-4 right-0 h-px bg-border" />}
    </button>
  );
}

function ToggleRow({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className={`flex min-h-[44px] items-center justify-between gap-4 ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
      <span className="text-[15px] text-foreground">{label}</span>
      <span className="relative inline-flex h-[30px] w-[50px] shrink-0">
        <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span className="absolute inset-0 rounded-full bg-muted-foreground/30 transition peer-checked:bg-green peer-focus-visible:ring-2 peer-focus-visible:ring-primary" />
        <span className="absolute left-[2px] top-[2px] size-[26px] rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

function SelectionPopup({
  title,
  options,
  selected,
  onChange,
  onClose,
}: {
  title: string;
  options: readonly Option[];
  selected: string[];
  onChange: (next: string[]) => void;
  onClose: () => void;
}) {
  const all = selected.length === 0;
  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]);

  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/35" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cm-fade-up flex max-h-[78%] flex-col overflow-hidden rounded-t-[24px] bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h4 className="text-base font-bold text-foreground">{title}</h4>
          <button
            type="button"
            onClick={onClose}
            aria-label="เสร็จสิ้นการเลือก"
            className="grid size-9 place-items-center rounded-full text-secondary-foreground hover:bg-muted"
          >
            <Check size={22} strokeWidth={2.6} />
          </button>
        </div>
        <p className="px-5 pt-2.5 text-xs text-muted-foreground">เลือกได้มากกว่าหนึ่งรายการ · ทั้งหมดหมายถึงไม่จำกัด</p>
        <div className="mt-1 overflow-y-auto pb-3 scrollbar-subtle" role="listbox" aria-multiselectable="true">
          <PopupOption label="ทั้งหมด" active={all} onClick={() => onChange([])} />
          {options.map((option) => (
            <PopupOption
              key={option.value}
              label={option.label}
              active={!all && selected.includes(option.value)}
              onClick={() => toggle(option.value)}
            />
          ))}
          {options.length === 0 && <p className="px-5 py-4 text-sm text-muted-foreground">ยังไม่มีตัวเลือก</p>}
        </div>
      </div>
    </div>
  );
}

function PopupOption({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="option"
      aria-label={label}
      aria-selected={active}
      onClick={onClick}
      className={`flex min-h-[50px] w-full items-center justify-between gap-3 border-b border-border/70 px-5 text-left text-[15px] transition ${
        active ? 'bg-secondary font-semibold text-secondary-foreground' : 'text-foreground hover:bg-muted/60'
      }`}
    >
      <span className="min-w-0 truncate">{label}</span>
      {active ? <Check size={18} className="shrink-0" /> : <span className="w-[18px]" />}
    </button>
  );
}
