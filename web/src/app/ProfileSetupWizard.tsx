import { Skeleton } from '@/components/ui/skeleton';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BadgeCheck,
  Building2,
  Camera,
  Check,
  ChevronLeft,
  Gauge,
  Gift,
  GraduationCap,
  Heart,
  ImagePlus,
  Loader2,
  LogOut,
  Music,
  Plus,
  ScanFace,
  ScanLine,
  Search,
  ShieldAlert,
  Smile,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { errorMessage, getEducationCatalog, notifyPlusChanged, rpc, uploadProfileGalleryPhoto, type Principal } from './api';
import { CampusQrScannerModal } from './CampusQrScannerModal';
import {
  claimReferrer,
  clearPendingPromo,
  formatThaiDateTime,
  readPendingPromo,
  searchReferrers,
  type QrRedeemResult,
  type ReferrerSummary,
} from './promoApi';
import { compressImage } from './gallery';
import { profileImageUrl } from './shared';
import { Mascot } from '../components/mascot';
import { FaceVerificationDialog } from './FaceVerificationDialog';
import { TrackSearchModal, type FavoriteTrack, type MyProfile } from './ProfileTab';
import {
  ACADEMIC_YEARS,
  ACTIVITY_BY_ID,
  AGE_OPTIONS,
  BIO_MAX_LENGTH,
  BIO_STARTERS,
  DEFAULT_AGE,
  GENDER_OPTIONS,
  INTEREST_CARDS,
  INTEREST_CARD_MAX_ITEMS,
  MAX_FAVORITE_TRACKS,
  PHOTO_SLOTS,
  RUNNING_PACE_OPTIONS,
  SELECTABLE_ACTIVITIES,
  SETUP_STEPS,
  academicDefaults,
  facultyOptions,
  getRunningPace,
  sanitizeActivityDetails,
  setupStepError,
  type EducationInstitution,
  type SetupStepId,
} from './profileSetup';

const STEP_ICONS: Record<SetupStepId, typeof Smile> = {
  intro: Smile,
  photos: Camera,
  verify: ScanFace,
  lifestyle: Sparkles,
  interests: Heart,
  music: Music,
  referral: Gift,
};

type InterestCards = Record<string, (string | { title?: string })[]>;

function itemLabel(item: string | { title?: string }) {
  return typeof item === 'string' ? item : item?.title || '';
}

function chipClass(active: boolean) {
  return `inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition active:scale-[0.97] ${
    active
      ? 'border-primary bg-primary text-primary-foreground shadow-sm'
      : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-primary/5'
  }`;
}

function Field({ label, children, htmlFor }: { label: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-2">
      <label htmlFor={htmlFor} className="block text-xs font-extrabold text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

const inputClass =
  'w-full rounded-2xl border border-border bg-card px-4 text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-2 focus:ring-primary/20';

export function ProfileSetupWizard({
  user,
  initialProfile,
  onComplete,
  onSignOut,
}: {
  user: Principal;
  initialProfile: MyProfile;
  onComplete: (profile: MyProfile) => void;
  onSignOut: () => void;
}) {
  // Seeded once; later server updates (photo, badge) are merged explicitly.
  const [seed] = useState(initialProfile);
  const academic = useMemo(() => academicDefaults(seed as Record<string, unknown>, user.email), [seed, user.email]);
  const privileged = seed.isAdmin === true && seed.role !== 'user';

  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [name, setName] = useState(seed.name || seed.nickname || '');
  const [faculty, setFaculty] = useState(academic.faculty);
  const [year, setYear] = useState(academic.year);
  const [age, setAge] = useState(seed.age ? String(seed.age) : DEFAULT_AGE);
  // Same mapping as the app's canonicalGender: older builds stored finer values.
  const [gender, setGender] = useState(() => {
    const value = String(seed.gender || '');
    if (value === 'male' || value === 'trans_male') return 'male';
    if (value === 'female' || value === 'trans_female') return 'female';
    return 'unspecified';
  });
  // The server's main photo. It changes only by a first upload, or when a
  // verification publishes a new candidate.
  const [avatarUri, setAvatarUri] = useState(seed.avatarUri || '');
  const [faceVerified, setFaceVerified] = useState(seed.isFaceVerified === true);
  const [gallery, setGallery] = useState<string[]>(() =>
    (Array.isArray(seed.gallery) ? seed.gallery : []).filter((uri) => typeof uri === 'string' && uri && uri !== seed.avatarUri),
  );
  const [interests, setInterests] = useState<string[]>(() => {
    const list = [seed.interests, seed.activities].find((value) => Array.isArray(value) && value.length > 0);
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string' && ACTIVITY_BY_ID[id] && id !== 'all') : [];
  });
  const [pace, setPace] = useState(() => getRunningPace(sanitizeActivityDetails(seed.activityDetails)) || '');
  const [bio, setBio] = useState(seed.bio || '');
  const [interestCards, setInterestCards] = useState<InterestCards>(() => (seed.interestCards as InterestCards) || {});
  const [favoriteTracks, setFavoriteTracks] = useState<FavoriteTrack[]>(() =>
    Array.isArray(seed.favoriteTracks) ? seed.favoriteTracks.slice(0, MAX_FAVORITE_TRACKS) : [],
  );
  const [catalog, setCatalog] = useState<EducationInstitution[] | undefined>(undefined);
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [photoNotice, setPhotoNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [candidate, setCandidate] = useState<string | null>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [trackSearchOpen, setTrackSearchOpen] = useState(false);
  const [refQuery, setRefQuery] = useState('');
  const [refResults, setRefResults] = useState<ReferrerSummary[]>([]);
  const [refSearching, setRefSearching] = useState(false);
  const [refClaimingUid, setRefClaimingUid] = useState<string | null>(null);
  const [refError, setRefError] = useState('');
  const [claimedReferral, setClaimedReferral] = useState<QrRedeemResult | null>(null);
  const [pendingUrlToken, setPendingUrlToken] = useState<string | null>(() => readPendingPromo());
  const [refScannerInitialToken, setRefScannerInitialToken] = useState<string | null>(null);
  const [refScannerOpen, setRefScannerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const pickTarget = useRef<number>(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    getEducationCatalog()
      .then((rows) => {
        if (active && Array.isArray(rows) && rows.length) setCatalog(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const faculties = useMemo(() => facultyOptions(user.email, catalog), [catalog, user.email]);
  const steps = SETUP_STEPS;
  const step = steps[stepIndex];
  const isLastStep = stepIndex === steps.length - 1;
  const values = { name, faculty, year, age, gender, avatarUri, faceVerified: faceVerified || privileged, interests, pace, bio };
  const pending = setupStepError(step.id, values);
  const photoBusy = busySlot !== null;

  useEffect(() => {
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [stepIndex]);

  useEffect(() => {
    if (step.id !== 'referral' || claimedReferral) return;
    const trimmed = refQuery.trim();
    if (trimmed.length < 2) {
      setRefResults([]);
      setRefSearching(false);
      return;
    }
    let active = true;
    setRefSearching(true);
    const timer = window.setTimeout(() => {
      void searchReferrers(trimmed, 8)
        .then((rows) => {
          if (active) setRefResults(rows);
        })
        .catch(() => {
          if (active) setRefResults([]);
        })
        .finally(() => {
          if (active) setRefSearching(false);
        });
    }, 240);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [step.id, refQuery, claimedReferral]);

  async function handleClaimReferrerByUid(uid: string) {
    if (refClaimingUid || claimedReferral) return;
    setRefClaimingUid(uid);
    setRefError('');
    try {
      const res = await claimReferrer({ referrerUid: uid });
      clearPendingPromo();
      setPendingUrlToken(null);
      setClaimedReferral(res);
      notifyPlusChanged();
    } catch (err) {
      setRefError(errorMessage(err) || 'ไม่สามารถยืนยันเพื่อนที่แนะนำได้');
    } finally {
      setRefClaimingUid(null);
    }
  }

  async function handleClaimReferrerByCode(code: string) {
    if (refClaimingUid || claimedReferral) return;
    setRefClaimingUid('code');
    setRefError('');
    try {
      const res = await claimReferrer({ code: code.trim().toUpperCase() });
      clearPendingPromo();
      setPendingUrlToken(null);
      setClaimedReferral(res);
      notifyPlusChanged();
    } catch (err) {
      setRefError(errorMessage(err) || 'ไม่พบรหัสแนะนำเพื่อนนี้หรือรหัสไม่ถูกต้อง');
    } finally {
      setRefClaimingUid(null);
    }
  }

  const moveTo = useCallback(
    (next: number) => {
      setDirection(next > stepIndex ? 1 : -1);
      setStepIndex(Math.max(0, Math.min(steps.length - 1, next)));
    },
    [stepIndex, steps.length],
  );

  function openPicker(slot: number) {
    if (photoBusy) return;
    pickTarget.current = slot;
    fileInput.current?.click();
  }

  async function handleFile(file: File) {
    const slot = pickTarget.current;
    setPhotoNotice(null);
    setBusySlot(slot);
    try {
      if (!file.type.startsWith('image/')) throw new Error('กรุณาเลือกไฟล์รูปภาพ');
      if (file.size > 20 * 1024 * 1024) throw new Error('รูปภาพมีขนาดใหญ่เกินไป (สูงสุด 20MB)');
      // Every upload is moderated by the server before it can be used.
      const url = await uploadProfileGalleryPhoto(await compressImage(file));
      if (slot === 0) {
        if (privileged) {
          await rpc('saveMyProfile', { patch: { avatarUri: url } });
          setAvatarUri(url);
        } else {
          // The server publishes any main photo, first one included, only after a passed check.
          setCandidate(url);
          setVerifyOpen(true);
        }
      } else {
        setGallery((current) => {
          const next = [...current];
          next[Math.min(slot - 1, next.length)] = url;
          // The server keeps at most eight gallery photos.
          return next.filter(Boolean).slice(0, 8);
        });
      }
    } catch (failure) {
      setPhotoNotice({ tone: 'error', text: errorMessage(failure) || 'ยังเพิ่มรูปนี้ไม่ได้ ลองอีกครั้งนะ' });
    } finally {
      setBusySlot(null);
    }
  }

  const handleVerified = useCallback(
    (committed: MyProfile | null) => {
      if (committed?.avatarUri) setAvatarUri(committed.avatarUri);
      if (committed?.isFaceVerified === true) setFaceVerified(true);
      setCandidate(null);
    },
    [],
  );

  function closeVerify() {
    setVerifyOpen(false);
    // A passed check clears the candidate first; one still here was not published.
    if (candidate) {
      setCandidate(null);
      setPhotoNotice({ tone: 'info', text: 'รูปหลักจะเปลี่ยนหลังยืนยันใบหน้าผ่านแล้ว ลองอีกครั้งได้ทุกเมื่อ' });
    }
  }

  function toggleInterest(id: string) {
    setInterests((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  function toggleCardItem(cardKey: string, label: string) {
    setInterestCards((current) => {
      const list = Array.isArray(current[cardKey]) ? current[cardKey] : [];
      const on = list.some((item) => itemLabel(item).toLowerCase() === label.toLowerCase());
      if (!on && list.length >= INTEREST_CARD_MAX_ITEMS) return current;
      const next = on ? list.filter((item) => itemLabel(item).toLowerCase() !== label.toLowerCase()) : [...list, label];
      return { ...current, [cardKey]: next };
    });
  }

  async function finish() {
    const failing = steps.findIndex((item) => setupStepError(item.id, values));
    if (failing >= 0) {
      moveTo(failing);
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const activities = interests.filter((id) => ACTIVITY_BY_ID[id]);
      const previousDetails = sanitizeActivityDetails(seed.activityDetails);
      const activityDetails = sanitizeActivityDetails(
        {
          ...previousDetails,
          ...(activities.includes('running') ? { running: { ...(previousDetails.running || {}), pace } } : {}),
        },
        activities,
      );
      const cleanedCards: InterestCards = {};
      for (const [key, list] of Object.entries(interestCards)) {
        if (Array.isArray(list)) cleanedCards[key] = list.slice(0, INTEREST_CARD_MAX_ITEMS);
      }
      const patch: Record<string, unknown> = {
        name: name.trim().slice(0, 120),
        faculty: faculty.trim().slice(0, 120),
        year,
        age: Number(age),
        gender,
        activity: activities[0],
        activities,
        interests: activities,
        activityLabel: activities.map((id) => ACTIVITY_BY_ID[id]?.label || id).join(', ').slice(0, 120),
        activityDetails,
        pace: getRunningPace(activityDetails) || '',
        bio: bio.trim().slice(0, BIO_MAX_LENGTH),
        interestCards: cleanedCards,
        gallery: gallery.filter(Boolean),
        favoriteTracks,
      };
      if (!seed.nickname) patch.nickname = name.trim().slice(0, 120);
      if (academic.studentId) patch.studentId = academic.studentId;
      // Saving name and age is what marks the account as set up on the server.
      await rpc('saveMyProfile', { patch, isDiscoverable: true });
      clearPendingPromo();
      setPendingUrlToken(null);
      const fresh = await rpc<{ profile?: MyProfile | null }>('getMyProfile', {}).catch(() => null);
      onComplete(fresh?.profile ?? { ...seed, ...(patch as MyProfile), avatarUri, isFaceVerified: faceVerified, isNewUser: false });
    } catch (failure) {
      setSaveError(errorMessage(failure) || 'ยังสร้างโปรไฟล์ไม่สำเร็จ ลองอีกครั้งนะ');
    } finally {
      setSaving(false);
    }
  }

  function goNext() {
    if (photoBusy) return;
    if (pending) return;
    if (isLastStep) void finish();
    else moveTo(stepIndex + 1);
  }

  const avatarSrc = profileImageUrl(avatarUri);
  const primaryLabel = !isLastStep
    ? (step.id === 'interests' && !Object.values(interestCards).some((list) => list?.length)) ||
        (step.id === 'music' && !favoriteTracks.length)
      ? 'ข้ามขั้นนี้'
      : 'ถัดไป'
    : claimedReferral
      ? 'สร้างโปรไฟล์'
      : 'ข้ามและสร้างโปรไฟล์';
  const StepIcon = STEP_ICONS[step.id];

  const renderIntro = () => (
    <div className="space-y-6">
      <Field label="ชื่อที่อยากให้เพื่อนเรียก" htmlFor="setup-name">
        <input
          id="setup-name"
          value={name}
          maxLength={40}
          autoComplete="nickname"
          onChange={(event) => setName(event.target.value)}
          placeholder="เช่น มายด์, ต้นกล้า"
          className={`${inputClass} h-14 text-xl font-bold`}
        />
      </Field>

      <Field label="ข้อมูลการศึกษา">
        <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-3 px-4 py-3">
            <Building2 size={18} className="shrink-0 text-primary" />
            <span className="w-16 shrink-0 text-sm font-semibold">คณะ</span>
            {academic.derivedFaculty ? (
              <span className="min-w-0 flex-1 text-right">
                <span className="block truncate text-sm font-semibold">{faculty}</span>
                <span className="block text-[11px] text-muted-foreground">ตั้งให้อัตโนมัติจากรหัสนักศึกษา</span>
              </span>
            ) : faculties.length ? (
              <select
                value={faculty}
                onChange={(event) => setFaculty(event.target.value)}
                className="min-w-0 flex-1 truncate bg-transparent text-right text-sm font-semibold outline-none"
                aria-label="คณะ"
              >
                <option value="">เลือกคณะ</option>
                {faculty && !faculties.includes(faculty) && <option value={faculty}>{faculty}</option>}
                {faculties.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={faculty}
                maxLength={120}
                onChange={(event) => setFaculty(event.target.value)}
                placeholder="ระบุคณะ / สำนักวิชา"
                className="min-w-0 flex-1 bg-transparent text-right text-sm font-semibold outline-none placeholder:text-muted-foreground/70"
                aria-label="คณะ / สำนักวิชา"
              />
            )}
          </div>
          <div className="flex items-center gap-3 px-4 py-3">
            <GraduationCap size={18} className="shrink-0 text-primary" />
            <span className="w-16 shrink-0 text-sm font-semibold">ชั้นปี</span>
            {academic.derivedYear ? (
              <span className="min-w-0 flex-1 text-right">
                <span className="block text-sm font-semibold">{year}</span>
                <span className="block text-[11px] text-muted-foreground">ตั้งให้อัตโนมัติจากรหัสนักศึกษา</span>
              </span>
            ) : (
              <select
                value={year}
                onChange={(event) => setYear(event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-right text-sm font-semibold outline-none"
                aria-label="ชั้นปี"
              >
                <option value="">เลือกชั้นปี</option>
                {year && !ACADEMIC_YEARS.includes(year) && <option value={year}>{year}</option>}
                {ACADEMIC_YEARS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </Field>

      <Field label="เกี่ยวกับคุณ">
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
          <span className="w-16 shrink-0 text-sm font-semibold">อายุ</span>
          <select
            value={age}
            onChange={(event) => setAge(event.target.value)}
            className="min-w-0 flex-1 bg-transparent text-right text-sm font-semibold outline-none"
            aria-label="อายุ"
          >
            {age && !AGE_OPTIONS.includes(age) && <option value={age}>{age} ปี</option>}
            {AGE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option} ปี
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="เพศ">
          {GENDER_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={gender === option.value}
              onClick={() => setGender(option.value)}
              className={chipClass(gender === option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </Field>
    </div>
  );

  const renderPhotos = () => {
    const slots = Array.from({ length: PHOTO_SLOTS }, (_, index) => (index === 0 ? avatarSrc : profileImageUrl(gallery[index - 1])));
    const firstEmptyExtra = slots.findIndex((photo, index) => index > 0 && !photo);
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-3 grid-rows-2 gap-2.5 sm:gap-3">
          {slots.map((photo, index) => {
            const main = index === 0;
            const reachable = main || index <= gallery.length + 1;
            const busy = busySlot === index;
            return (
              <div
                key={index}
                className={`relative overflow-hidden rounded-2xl border bg-muted/50 ${
                  main ? 'col-span-2 row-span-2 aspect-square border-primary/30' : 'aspect-square border-border'
                }`}
              >
                {photo ? (
                  <img src={photo} alt={main ? 'รูปหลัก' : `รูปที่ ${index + 1}`} className="size-full object-cover" />
                ) : null}
                <button
                  type="button"
                  disabled={photoBusy || !reachable}
                  onClick={() => openPicker(photo || main || firstEmptyExtra < 0 ? index : firstEmptyExtra)}
                  aria-label={photo ? (main ? 'เปลี่ยนรูปหลัก' : `เปลี่ยนรูปที่ ${index + 1}`) : main ? 'เพิ่มรูปหลัก' : 'เพิ่มรูป'}
                  className={`absolute inset-0 grid place-items-center transition ${
                    photo ? 'bg-black/0 hover:bg-black/15' : 'text-muted-foreground hover:bg-primary/5 hover:text-primary'
                  } disabled:cursor-not-allowed`}
                >
                  {!photo && !busy && (
                    <span className="flex flex-col items-center gap-1.5">
                      {main ? <ImagePlus size={30} /> : <Plus size={22} />}
                      <span className={`font-bold ${main ? 'text-sm' : 'text-[11px]'}`}>{main ? 'เพิ่มรูปหลัก' : 'เพิ่ม'}</span>
                    </span>
                  )}
                </button>
                {busy && (
                  <span className="absolute inset-0 grid place-items-center bg-background/60">
                    <Skeleton className="size-full rounded-none opacity-60" />
                  </span>
                )}
                {main && photo && (
                  <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white">
                    รูปหลัก
                  </span>
                )}
                {main && photo && faceVerified && (
                  <span className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-[#18A878]">
                    <BadgeCheck size={13} /> ยืนยันใบหน้าแล้ว
                  </span>
                )}
                {!main && photo && (
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => setGallery((current) => current.filter((_, position) => position !== index - 1))}
                    aria-label={`ลบรูปที่ ${index + 1}`}
                    className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white transition hover:bg-black/75"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {photoNotice && (
          <p
            role={photoNotice.tone === 'error' ? 'alert' : 'status'}
            className={`rounded-2xl p-3 text-sm font-semibold ${
              photoNotice.tone === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-secondary text-secondary-foreground'
            }`}
          >
            {photoNotice.text}
          </p>
        )}
        <ul className="space-y-2 text-sm text-muted-foreground">
          <li className="flex items-center gap-2">
            <Smile size={16} className="shrink-0 text-primary" /> รูปหลักเห็นหน้าชัด อยู่คนเดียวในรูป
          </li>
          <li className="flex items-center gap-2">
            <ImagePlus size={16} className="shrink-0 text-primary" /> รูปอื่น ๆ เพิ่มตอนนี้หรือภายหลังก็ได้
          </li>
        </ul>
      </div>
    );
  };

  const renderVerify = () => (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-4 rounded-[24px] border border-border bg-card p-6 text-center">
        <div className="relative">
          {avatarSrc ? (
            <img src={avatarSrc} alt="รูปหลักของคุณ" className="size-28 rounded-full object-cover ring-4 ring-background" />
          ) : (
            <span className="grid size-28 place-items-center rounded-full bg-muted text-muted-foreground">
              <Camera size={30} />
            </span>
          )}
          <span
            className={`absolute -bottom-1 -right-1 grid size-10 place-items-center rounded-full ring-4 ring-card ${
              faceVerified ? 'bg-[#18A878] text-white' : 'bg-primary text-primary-foreground'
            }`}
          >
            {faceVerified ? <Check size={20} strokeWidth={3} /> : <ScanFace size={20} />}
          </span>
        </div>
        {faceVerified ? (
          <div className="space-y-1">
            <p className="text-lg font-black text-[#18A878]">ยืนยันใบหน้าแล้ว</p>
            <p className="text-sm text-muted-foreground">เพื่อน ๆ จะเห็นเครื่องหมายยืนยันบนโปรไฟล์ของคุณ</p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              ทำท่าทางสั้น ๆ ตามหน้าจอ แล้วระบบจะตรวจว่าเป็นคนจริงและตรงกับรูปหลัก ใช้เวลาประมาณ 1 นาที
            </p>
            <button
              type="button"
              disabled={!avatarUri}
              onClick={() => setVerifyOpen(true)}
              className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-[15px] font-bold text-primary-foreground shadow-sm transition hover:brightness-105 active:scale-[0.98] disabled:opacity-45"
            >
              <ScanFace size={18} />
              เริ่มยืนยันใบหน้า
            </button>
          </div>
        )}
      </div>
      {!faceVerified && (
        <p className="flex gap-2.5 rounded-2xl bg-amber-500/10 p-3.5 text-sm text-amber-800 dark:text-amber-200">
          <ShieldAlert size={18} className="mt-0.5 shrink-0" />
          โปรไฟล์จะแสดงให้คนอื่นเห็นหลังยืนยันใบหน้าผ่านแล้ว ต้องยืนยันก่อนจึงจะสร้างโปรไฟล์ได้
        </p>
      )}
    </div>
  );

  const renderLifestyle = () => (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {SELECTABLE_ACTIVITIES.map((category) => {
          const active = interests.includes(category.id);
          return (
            <button
              key={category.id}
              type="button"
              aria-pressed={active}
              onClick={() => toggleInterest(category.id)}
              className={chipClass(active)}
            >
              <span aria-hidden="true">{category.icon}</span>
              {category.label}
            </button>
          );
        })}
      </div>
      {interests.includes('running') && (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <p className="flex items-center gap-1.5 text-xs font-extrabold text-muted-foreground">
            <Gauge size={15} className="text-coral" /> เพซวิ่งของคุณ
          </p>
          <div className="flex flex-wrap gap-2">
            {RUNNING_PACE_OPTIONS.map((option) => (
              <button key={option} type="button" aria-pressed={pace === option} onClick={() => setPace(option)} className={chipClass(pace === option)}>
                {option}
              </button>
            ))}
          </div>
        </div>
      )}
      <Field label="แนะนำตัวสั้น ๆ" htmlFor="setup-bio">
        <textarea
          id="setup-bio"
          value={bio}
          maxLength={BIO_MAX_LENGTH}
          rows={4}
          onChange={(event) => setBio(event.target.value)}
          placeholder="เล่าให้เพื่อนรู้จักคุณมากขึ้น"
          className={`${inputClass} resize-none py-3 text-[15px] leading-relaxed`}
        />
        <p className="text-right text-xs text-muted-foreground">
          {bio.length}/{BIO_MAX_LENGTH}
        </p>
        <p className="text-xs text-muted-foreground">ไม่รู้จะเริ่มยังไง? แตะประโยคด้านล่างได้เลย</p>
        <div className="flex flex-wrap gap-2">
          {BIO_STARTERS.map((starter) => (
            <button
              key={starter}
              type="button"
              onClick={() =>
                setBio((current) => {
                  const trimmed = current.trim();
                  return `${trimmed}${trimmed ? ' ' : ''}${starter}`.slice(0, BIO_MAX_LENGTH);
                })
              }
              className={chipClass(false)}
            >
              {starter}
            </button>
          ))}
        </div>
      </Field>
    </div>
  );

  const renderInterests = () => (
    <div className="space-y-6">
      {INTEREST_CARDS.map((card) => {
        const items = Array.isArray(interestCards[card.key]) ? interestCards[card.key] : [];
        const labels = items.map(itemLabel).filter(Boolean);
        const options = [...new Set([...labels, ...card.examples])];
        const full = labels.length >= INTEREST_CARD_MAX_ITEMS;
        return (
          <div key={card.key} className="space-y-2">
            <p className="text-xs font-extrabold text-muted-foreground">
              {card.title} ({labels.length}/{INTEREST_CARD_MAX_ITEMS})
            </p>
            <p className="text-xs text-muted-foreground/80">{card.hint}</p>
            <div className="flex flex-wrap gap-2">
              {options.map((option) => {
                const active = labels.some((label) => label.toLowerCase() === option.toLowerCase());
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={active}
                    disabled={!active && full}
                    onClick={() => toggleCardItem(card.key, option)}
                    className={`${chipClass(active)} disabled:opacity-40`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
            {full && <p className="text-xs text-muted-foreground">เลือกได้สูงสุด {INTEREST_CARD_MAX_ITEMS} รายการในหมวดนี้</p>}
          </div>
        );
      })}
    </div>
  );

  const renderMusic = () => (
    <div className="space-y-4">
      <p className="text-xs font-extrabold text-muted-foreground">
        เพลงโปรด ({favoriteTracks.length}/{MAX_FAVORITE_TRACKS})
      </p>
      {favoriteTracks.length > 0 && (
        <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border bg-card">
          {favoriteTracks.map((track) => (
            <li key={track.id} className="flex items-center gap-3 p-3">
              {track.albumArt ? (
                <img src={track.albumArt} alt="" className="size-11 rounded-lg object-cover" />
              ) : (
                <span className="grid size-11 place-items-center rounded-lg bg-green-soft text-green">
                  <Music size={18} />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{track.name}</span>
                {track.artists && <span className="block truncate text-xs text-muted-foreground">{track.artists}</span>}
              </span>
              <button
                type="button"
                onClick={() => setFavoriteTracks((current) => current.filter((item) => item.id !== track.id))}
                aria-label={`ลบเพลง ${track.name}`}
                className="grid size-9 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-destructive"
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {favoriteTracks.length < MAX_FAVORITE_TRACKS ? (
        <button
          type="button"
          onClick={() => setTrackSearchOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-secondary py-3.5 text-sm font-bold text-secondary-foreground transition hover:brightness-95"
        >
          <Music size={17} /> ค้นหาและเพิ่มเพลง
        </button>
      ) : (
        <p className="text-xs text-muted-foreground">ครบ {MAX_FAVORITE_TRACKS} เพลงแล้ว ลบเพลงเดิมเพื่อเพิ่มเพลงใหม่ได้</p>
      )}
    </div>
  );

  const renderReferral = () => {
    const trimmedQuery = refQuery.trim();
    const looksLikeRefCode = /^CM[-_]?[A-Z0-9]{4,}$/i.test(trimmedQuery);

    if (claimedReferral) {
      const friend = claimedReferral.referrer;
      const avatar = friend?.photoUrl ? profileImageUrl(friend.photoUrl) : '';
      return (
        <div className="space-y-4">
          <div className="rounded-3xl border border-emerald-500/35 bg-emerald-500/10 p-5">
            <div className="flex items-start gap-3.5">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-emerald-500 text-white">
                <UserCheck size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-base font-black text-emerald-700 dark:text-emerald-300">
                  รับสิทธิ์ทดลอง CampusMate Plus ฟรี {claimedReferral.grantedDays} วันแล้ว!
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  ใช้งานได้ถึง {formatThaiDateTime(claimedReferral.newUntilMs)}
                </p>
              </div>
            </div>

            {friend && (
              <div className="mt-4 flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-3.5">
                {avatar ? (
                  <img src={avatar} alt={friend.displayName} className="size-11 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-black text-primary">
                    {friend.displayName.slice(0, 1).toUpperCase() || 'C'}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-bold">{friend.displayName}</p>
                    {friend.isFaceVerified && <BadgeCheck size={15} className="shrink-0 text-sky-500" />}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {friend.username ? `@${friend.username} · ` : ''}
                    {friend.faculty || friend.university || 'เพื่อนใน CampusMate'}
                  </p>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  ผู้แนะนำ
                </span>
              </div>
            )}
          </div>
          <p className="text-center text-xs text-muted-foreground">
            กด &ldquo;สร้างโปรไฟล์&rdquo; ด้านล่างเพื่อเริ่มใช้งาน CampusMate Plus ได้ทันที
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {pendingUrlToken && (
          <div className="rounded-3xl border border-amber-500/35 bg-amber-500/10 p-4">
            <div className="flex items-start gap-2.5">
              <Sparkles size={19} className="mt-0.5 shrink-0 text-amber-500" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-black">มีลิงก์โปรโมชั่น / เพื่อนแนะนำรอรับสิทธิ์อยู่</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  กดปุ่มด้านล่างเพื่อตรวจสอบและรับสิทธิ์ CampusMate Plus จากลิงก์ที่คุณเปิดได้ทันที
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setRefError('');
                setRefScannerInitialToken(pendingUrlToken);
                setRefScannerOpen(true);
              }}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99]"
            >
              <Gift size={17} />
              กดรับสิทธิ์จากลิงก์นี้เลย
            </button>
          </div>
        )}

        <div className="rounded-3xl border border-primary/25 bg-[linear-gradient(135deg,color-mix(in_oklab,var(--primary)_12%,transparent),color-mix(in_oklab,#F59E0B_10%,transparent))] p-4">
          <div className="flex items-start gap-2.5">
            <Gift size={20} className="mt-0.5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black">เพื่อนชวนมาเล่นใช่ไหม? รับ Plus ฟรี 1 วัน</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                สแกน QR เพื่อน, โค้ดโปรโมชั่น หรือค้นหาชื่อ / @username (ข้ามขั้นนี้ได้)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setRefError('');
              setRefScannerInitialToken(null);
              setRefScannerOpen(true);
            }}
            className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground shadow-sm transition hover:brightness-105 active:scale-[0.99]"
          >
            <ScanLine size={18} />
            สแกน QR เพื่อน / โปรโมชั่น Plus
          </button>
        </div>

        <div className="space-y-2">
          <label htmlFor="setup-referrer-search" className="block text-xs font-bold text-muted-foreground">
            หรือค้นหาเพื่อนที่แนะนำ (ชื่อ / @username / รหัสแนะนำ)
          </label>
          <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-3.5 py-2.5 focus-within:border-primary">
            <Search size={17} className="shrink-0 text-muted-foreground" />
            <input
              id="setup-referrer-search"
              value={refQuery}
              onChange={(event) => {
                setRefQuery(event.target.value);
                setRefError('');
              }}
              placeholder="พิมพ์อย่างน้อย 2 ตัวอักษร เช่น @mild หรือ CM-XXXX"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
            />
          </div>
        </div>

        {refError && (
          <p className="rounded-2xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive">
            {refError}
          </p>
        )}

        {refSearching && refResults.length === 0 && (
          <div role="status" aria-busy="true" className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border bg-card">
            <span className="sr-only">กำลังค้นหาเพื่อนที่แนะนำ…</span>
            {[0, 1].map((idx) => (
              <div key={idx} className="flex items-center gap-3 p-3">
                <Skeleton className="size-11 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-3 w-44" />
                </div>
                <Skeleton className="h-7 w-24 rounded-full" />
              </div>
            ))}
          </div>
        )}

        {refResults.length > 0 && (
          <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border bg-card">
            {refResults.map((person) => {
              const avatar = person.photoUrl ? profileImageUrl(person.photoUrl) : '';
              const busy = refClaimingUid === person.uid;
              return (
                <div key={person.uid} className="flex items-center gap-3 p-3">
                  {avatar ? (
                    <img src={avatar} alt={person.displayName} className="size-11 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-black text-primary">
                      {person.displayName.slice(0, 1).toUpperCase() || 'C'}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-bold">{person.displayName}</p>
                      {person.isFaceVerified && <BadgeCheck size={14} className="shrink-0 text-sky-500" />}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {person.username ? `@${person.username} · ` : ''}
                      {person.faculty || person.university || 'CampusMate'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(refClaimingUid)}
                    onClick={() => void handleClaimReferrerByUid(person.uid)}
                    className="shrink-0 rounded-full bg-primary/12 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/20 disabled:opacity-50"
                  >
                    {busy ? 'กำลังบันทึก...' : 'เลือก & รับ Plus 1 วัน'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {!refSearching && trimmedQuery.length >= 2 && refResults.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-4 text-center">
            <p className="text-xs text-muted-foreground">ไม่พบผู้ใช้ที่ตรงกับ &ldquo;{trimmedQuery}&rdquo;</p>
            {looksLikeRefCode && (
              <button
                type="button"
                disabled={Boolean(refClaimingUid)}
                onClick={() => void handleClaimReferrerByCode(trimmedQuery)}
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
              >
                <Sparkles size={14} />
                ใช้รหัสแนะนำ {trimmedQuery.toUpperCase()} รับ Plus 1 วัน
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const content = {
    intro: renderIntro,
    photos: renderPhotos,
    verify: renderVerify,
    lifestyle: renderLifestyle,
    interests: renderInterests,
    music: renderMusic,
    referral: renderReferral,
  }[step.id]();

  const progress = ((stepIndex + 1) / steps.length) * 100;

  return (
    <div className="min-h-dvh bg-background text-foreground md:bg-[radial-gradient(ellipse_at_top,_color-mix(in_oklab,var(--primary)_10%,transparent),transparent_60%)]">
      <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col md:py-8">
        <div className="flex min-h-dvh flex-1 flex-col bg-background md:min-h-0 md:overflow-hidden md:rounded-[32px] md:border md:border-border/70 md:bg-card md:shadow-[0_20px_60px_rgba(0,0,0,0.08)]">
          <header className="sticky top-0 z-20 bg-background/90 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+10px)] backdrop-blur-xl md:static md:bg-transparent md:px-6 md:pt-5">
            <div className="flex h-11 items-center">
              {stepIndex > 0 ? (
                <button
                  type="button"
                  onClick={() => moveTo(stepIndex - 1)}
                  aria-label="ย้อนกลับ"
                  className="grid size-11 place-items-center rounded-full transition hover:bg-muted"
                >
                  <ChevronLeft size={22} />
                </button>
              ) : (
                <span className="size-11" />
              )}
              <p className="flex-1 text-center text-xs font-bold text-muted-foreground">
                ขั้นตอนที่ {stepIndex + 1} จาก {steps.length}
              </p>
              <button
                type="button"
                onClick={onSignOut}
                aria-label="ออกจากระบบ"
                title="ออกจากระบบ"
                className="grid size-11 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <LogOut size={18} />
              </button>
            </div>
            <div
              className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-label={`ขั้นตอนที่ ${stepIndex + 1} จาก ${steps.length}`}
              aria-valuemin={1}
              aria-valuemax={steps.length}
              aria-valuenow={stepIndex + 1}
            >
              <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${progress}%` }} />
            </div>
          </header>

          <main className="flex-1 px-4 pb-8 pt-3 md:px-8 md:pt-4">
            {pendingUrlToken && !claimedReferral && step.id !== 'referral' && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <Sparkles size={15} className="shrink-0 text-amber-500" />
                  <p className="truncate font-semibold text-foreground">มีลิงก์แนะนำ / โปรโมชั่น Plus รอรับสิทธิ์</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRefError('');
                    setRefScannerInitialToken(pendingUrlToken);
                    setRefScannerOpen(true);
                  }}
                  className="shrink-0 rounded-full bg-amber-500 px-3 py-1 text-[11px] font-bold text-white transition hover:brightness-105"
                >
                  รับสิทธิ์เลย
                </button>
              </div>
            )}
            <div key={step.id} className={direction > 0 ? 'setup-step-in-right' : 'setup-step-in-left'}>
              {step.id === 'intro' ? (
                <div className="mb-7 flex flex-col items-center text-center">
                  <Mascot size={92} mood="happy" />
                  <h1 ref={headingRef} tabIndex={-1} className="mt-4 text-[26px] font-black leading-tight tracking-tight outline-none">
                    {step.title}
                  </h1>
                  <p className="mt-1.5 text-[15px] text-muted-foreground">{step.subtitle}</p>
                </div>
              ) : (
                <div className="mb-6">
                  <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                    <StepIcon size={22} />
                  </span>
                  <h1 ref={headingRef} tabIndex={-1} className="text-[26px] font-black leading-tight tracking-tight outline-none">
                    {step.title}
                  </h1>
                  <p className="mt-1.5 text-[15px] text-muted-foreground">{step.subtitle}</p>
                </div>
              )}
              {content}
            </div>
          </main>

          <footer className="sticky bottom-0 z-20 bg-background/90 px-4 pb-[calc(env(safe-area-inset-bottom)+14px)] pt-3 backdrop-blur-xl md:bg-card/90 md:px-8 md:pb-6">
            {(pending || saveError) && (
              <p
                aria-live="polite"
                className={`mb-2.5 text-center text-sm ${saveError ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}
              >
                {saveError || pending}
              </p>
            )}
            <button
              type="button"
              onClick={goNext}
              disabled={Boolean(pending) || photoBusy || saving}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-primary text-base font-bold text-primary-foreground shadow-[0_6px_20px_color-mix(in_oklab,var(--primary)_35%,transparent)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-45 disabled:shadow-none"
            >
              {saving ? <Loader2 size={20} className="animate-spin" /> : isLastStep ? <Check size={20} /> : null}
              {saving ? 'กำลังสร้างโปรไฟล์…' : primaryLabel}
            </button>
          </footer>
        </div>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void handleFile(file);
        }}
      />

      {verifyOpen && (
        <FaceVerificationDialog
          avatarUrl={profileImageUrl(candidate || avatarUri)}
          candidateAvatarUri={candidate}
          onClose={closeVerify}
          onVerified={handleVerified}
        />
      )}
      <CampusQrScannerModal
        open={refScannerOpen}
        initialToken={refScannerInitialToken}
        title="สแกน QR เพื่อน / โปรโมชั่น Plus"
        onClose={() => {
          setRefScannerOpen(false);
          setRefScannerInitialToken(null);
        }}
        onSuccess={(res) => {
          clearPendingPromo();
          setPendingUrlToken(null);
          setRefScannerInitialToken(null);
          setClaimedReferral(res);
          setRefError('');
          notifyPlusChanged();
        }}
      />
      {trackSearchOpen && (
        <TrackSearchModal
          excludeIds={favoriteTracks.map((track) => track.id)}
          onClose={() => setTrackSearchOpen(false)}
          onSelect={(track) => {
            setFavoriteTracks((current) =>
              current.some((item) => item.id === track.id) || current.length >= MAX_FAVORITE_TRACKS ? current : [...current, track],
            );
            setTrackSearchOpen(false);
          }}
        />
      )}
    </div>
  );
}
