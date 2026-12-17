import { SkeletonLines } from '@/components/ui/skeleton';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Check,
  LogOut,
  RefreshCw,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  Film,
  Gamepad2,
  GraduationCap,
  Music,
  Crown,
  Heart,
  Pencil,
  Plus,
  QrCode,
  Quote,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Trophy,
  Tv,
  User,
  Users,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import { errorMessage, requestPlus, rpc, subscribePlusChanges } from './api';
import { DeleteAccountModal } from './DeleteAccountModal';
import { FaceVerificationDialog } from './FaceVerificationDialog';
import { formatRemainingPlusWindow, openPromotionsModal } from './promoApi';
import { ProfileSettingsSection, type ThemeMode } from './ProfileSettingsSection';
import { checkForNewVersion, subscribeNewVersion } from './versionCheck';
import { addGalleryPhoto, saveGallery } from './gallery';
import { TrackPlayButton } from './TrackPlayButton';
import { PhotoGridEditor, PHOTO_SLOTS } from './PhotoGridEditor';
import { setShowOnlineStatus } from './presence';
import { facultyColor, getInterestCard, profileImageUrl } from './shared';

// Main photo + 8 gallery photos (server limit), the app's 3×3 grid.
const GALLERY_MAX = PHOTO_SLOTS;

type EditFocus = 'photos' | 'info' | 'bio' | 'interests' | 'music' | 'search';

const ACADEMIC_YEARS = [
  'ชั้นปีที่ 1',
  'ชั้นปีที่ 2',
  'ชั้นปีที่ 3',
  'ชั้นปีที่ 4',
  'ชั้นปีที่ 5',
  'ชั้นปีที่ 6',
  'ปริญญาโท',
  'ปริญญาเอก',
];

export type InterestItem = {
  id: string;
  category: string;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  previewUrl?: string;
};

export type FavoriteTrack = { id: string; name: string; artists?: string; albumArt?: string; previewUrl?: string };

export type MyProfile = {
  favoriteTracks?: FavoriteTrack[];
  name?: string;
  nickname?: string;
  bio?: string;
  faculty?: string;
  year?: string;
  gender?: string;
  age?: number;
  avatarUri?: string;
  photoURL?: string;
  avatarUrl?: string;
  gallery?: string[];
  privacy?: Record<string, boolean>;
  matchingPreferences?: {
    ageMin?: number;
    ageMax?: number;
    sameFacultyOnly?: boolean;
    requirePhoto?: boolean;
  };
  isFaceVerified?: boolean;
  interestCards?: Record<string, (string | InterestItem)[]>;
  locationEnabled?: boolean;
  latitude?: number;
  longitude?: number;
  // Read by the first-run setup wizard (ProfileSetupWizard).
  isNewUser?: boolean;
  isDiscoverable?: boolean;
  isAdmin?: boolean;
  role?: string;
  email?: string;
  campusEmail?: string;
  studentId?: string;
  activities?: string[];
  interests?: string[];
  activityDetails?: Record<string, unknown>;
  notificationsEnabled?: boolean;
  boostUntil?: number;
  lastBoostAt?: number;
};

type ProfileResult = { profile: MyProfile | null; revision?: number };

const BIO_MAX = 1000;
const AGE_OPTIONS = Array.from({ length: 17 }, (_, index) => String(index + 19));
const MAX_FAVORITE_TRACKS = 10;

type MatchConversation = {
  active?: boolean;
  participants?: string[];
  participantSettings?: Record<string, { isHidden?: boolean } | undefined>;
};

function countMatches(conversations: MatchConversation[] | undefined, myId: string | undefined) {
  if (!Array.isArray(conversations)) return 0;
  const peers = new Set<string>();
  for (const conversation of conversations) {
    if (conversation.active === false) continue;
    const peer = conversation.participants?.find((id) => id && id !== myId);
    if (!peer) continue;
    if (myId && conversation.participantSettings?.[myId]?.isHidden) continue;
    peers.add(peer);
  }
  return peers.size;
}
const GENDER_LABELS: Record<string, string> = { male: 'ชาย', female: 'หญิง', unspecified: 'ไม่ระบุ' };

const CARD_CONFIGS = [
  { key: 'eating', title: 'ช่วงนี้กำลังอิน', category: 'eating', icon: Utensils, hint: 'ของกินหรือเมนูที่ชอบ (พิมพ์เอง)' },
  { key: 'artist', title: 'ศิลปินคนโปรด', category: 'artist', icon: Music, hint: 'ค้นหาศิลปินและเพลง' },
  { key: 'watching', title: 'กำลังดู', category: 'anime', icon: Tv, hint: 'ค้นหาอนิเมะหรือซีรีส์' },
  { key: 'movies', title: 'หนังที่ชอบ', category: 'movie', icon: Film, hint: 'ค้นหาภาพยนตร์' },
  { key: 'games', title: 'ช่วงนี้เล่น', category: 'game', icon: Gamepad2, hint: 'ค้นหาเกม' },
  { key: 'team', title: 'เชียร์ทีม', category: 'sports', icon: Trophy, hint: 'ค้นหาทีมกีฬา' },
];

export function ProfileTab({
  userId,
  email,
  emailVerified,
  view = 'profile',
  onOpenSettings,
  onBackToProfile,
  onSignOut,
  onProfileSync,
  onOpenLikes,
  onOpenChat,
  onThemeChange,
}: {
  userId: string;
  email: string;
  emailVerified: boolean;
  view?: 'profile' | 'settings';
  onOpenSettings?: () => void;
  onBackToProfile?: () => void;
  onSignOut: () => void;
  onProfileSync?: (profile: MyProfile) => void;
  onOpenLikes?: () => void;
  onOpenChat?: () => void;
  onThemeChange?: (mode: ThemeMode) => void;
}) {
  // Like the app: a profile hub first, editing on its own screen.
  const [mode, setMode] = useState<'hub' | 'edit'>('hub');
  const [editFocus, setEditFocus] = useState<EditFocus | null>(null);

  useEffect(() => {
    setMode('hub');
    setEditFocus(null);
  }, [view]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [candidate, setCandidate] = useState<string | null>(null);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [draft, setDraft] = useState({
    nickname: '',
    bio: '',
    faculty: '',
  });
  const [identityDraft, setIdentityDraft] = useState({
    name: '',
    age: '',
    gender: '',
    year: '',
  });
  const [interestCards, setInterestCards] = useState<Record<string, (string | InterestItem)[]>>({});
  const [favoriteTracks, setFavoriteTracks] = useState<FavoriteTrack[]>([]);
  const [trackSearchOpen, setTrackSearchOpen] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [addingCardKey, setAddingCardKey] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [matchingDraft, setMatchingDraft] = useState({ ageMin: '18', ageMax: '35', sameFacultyOnly: false, requirePhoto: false });
  const [privacyDraft, setPrivacyDraft] = useState({ showAge: true, showGender: true, showFaculty: true });
  const [locationDraft, setLocationDraft] = useState(true);
  const [onlineStatus, setOnlineStatus] = useState<boolean | null>(null);
  const [onlineStatusError, setOnlineStatusError] = useState('');

  useEffect(() => {
    let active = true;
    rpc<{ preferences?: { showOnlineStatus?: boolean } }>('getAppPreferences', {})
      .then((result) => {
        if (active) setOnlineStatus(result?.preferences?.showOnlineStatus !== false);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function changeOnlineStatus(value: boolean) {
    const previous = onlineStatus;
    setOnlineStatus(value);
    setOnlineStatusError('');
    try {
      await rpc('saveAppPreferences', { settings: { showOnlineStatus: value } });
      setShowOnlineStatus(value);
    } catch (failure) {
      setOnlineStatus(previous);
      setOnlineStatusError(errorMessage(failure));
    }
  }
  const [galleryMessage, setGalleryMessage] = useState('');
  const [plusActive, setPlusActive] = useState(false);
  const [membershipFeatures, setMembershipFeatures] = useState<Record<string, boolean>>({});
  const [promoGrant, setPromoGrant] = useState<{ activeUntil: number; campaignTitle?: string } | null>(null);
  const [boostState, setBoostState] = useState<{ boostUntil: number; lastBoostAt: number } | null>(null);
  const [boosting, setBoosting] = useState(false);
  const [boostNotice, setBoostNotice] = useState('');
  const [likesCount, setLikesCount] = useState(0);
  const [matchCount, setMatchCount] = useState(0);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [hasUpdateAvailable, setHasUpdateAvailable] = useState(false);
  const [versionNotice, setVersionNotice] = useState<string | null>(null);

  useEffect(() => subscribeNewVersion(setHasUpdateAvailable), []);

  async function handleCheckVersion() {
    if (!import.meta.env.PROD) {
      setVersionNotice('กำลังทำงานในโหมดพัฒนา (Dev Build)');
      return;
    }
    setCheckingUpdate(true);
    setVersionNotice(null);
    let detected = false;
    const unsubscribe = subscribeNewVersion((next) => {
      if (next) detected = true;
    });
    try {
      await checkForNewVersion();
      if (detected || hasUpdateAvailable) {
        setHasUpdateAvailable(true);
        setVersionNotice('พบเวอร์ชันใหม่พร้อมอัปเดตแล้ว');
      } else {
        setVersionNotice('คุณกำลังใช้เวอร์ชันล่าสุดแล้ว');
      }
    } finally {
      unsubscribe();
      setCheckingUpdate(false);
    }
  }

  async function changeDiscoverable(next: boolean) {
    await rpc('saveMyProfile', { patch: {}, isDiscoverable: next });
    setProfile((curr) => (curr ? { ...curr, isDiscoverable: next } : curr));
  }

  function applyMembership(
    membership:
      | {
          plus?: boolean;
          features?: Record<string, boolean>;
          record?: {
            promoGrant?: {
              activeUntil?: number;
              campaignTitle?: string;
            } | null;
          } | null;
        }
      | null
      | undefined,
  ) {
    setPlusActive(membership?.plus === true);
    if (membership?.features && typeof membership.features === 'object') {
      setMembershipFeatures(membership.features);
    }
    const pg = membership?.record?.promoGrant;
    if (pg && typeof pg.activeUntil === 'number' && pg.activeUntil > Date.now()) {
      setPromoGrant({ activeUntil: pg.activeUntil, campaignTitle: pg.campaignTitle });
    } else {
      setPromoGrant(null);
    }
  }

  const canUseBoost =
    typeof membershipFeatures.profileBoost === 'boolean'
      ? membershipFeatures.profileBoost
      : plusActive;
  const showVipBadge =
    plusActive &&
    (typeof membershipFeatures.vipBadge === 'boolean' ? membershipFeatures.vipBadge : true);
  const boostUntil = Math.max(boostState?.boostUntil || 0, Number(profile?.boostUntil || 0));
  const lastBoostAt = Math.max(boostState?.lastBoostAt || 0, Number(profile?.lastBoostAt || 0));
  const nowMs = Date.now();
  const isBoostActive = boostUntil > nowMs;
  const BOOST_WEEK_MS = 7 * 86_400_000;
  const boostNextAt = lastBoostAt > 0 ? lastBoostAt + BOOST_WEEK_MS : 0;
  const isBoostCooldown = !isBoostActive && boostNextAt > nowMs;
  const boostHoursLeft = isBoostActive ? Math.max(1, Math.ceil((boostUntil - nowMs) / 3_600_000)) : 0;
  const boostCooldownDays = isBoostCooldown ? Math.max(1, Math.ceil((boostNextAt - nowMs) / 86_400_000)) : 0;

  async function handleBoostProfile() {
    if (boosting) return;
    if (isBoostActive) {
      setBoostNotice(`โปรไฟล์กำลัง Boost อยู่ (ใช้งานได้อีก ${boostHoursLeft} ชม.)`);
      return;
    }
    if (isBoostCooldown) {
      setBoostNotice(`ใช้สิทธิ์ Boost สัปดาห์นี้ไปแล้ว (1 วัน/สัปดาห์) ใช้ได้อีกใน ${boostCooldownDays} วัน`);
      return;
    }
    setBoosting(true);
    setBoostNotice('');
    try {
      const res = await rpc<{ boostUntil?: number; lastBoostAt?: number }>('activateProfileBoost', {});
      setBoostState({
        boostUntil: Number(res?.boostUntil || Date.now() + 24 * 3_600_000),
        lastBoostAt: Number(res?.lastBoostAt || Date.now()),
      });
      setBoostNotice('บูสต์โปรไฟล์สำเร็จ! แสดงอันดับแรกในฟีด 24 ชม. (1 วัน/สัปดาห์)');
    } catch (failure) {
      setBoostNotice(errorMessage(failure) || 'ไม่สามารถบูสต์โปรไฟล์ได้ กรุณาลองใหม่');
    } finally {
      setBoosting(false);
    }
  }

  useEffect(() => subscribePlusChanges(() => {
    void rpc<{ plus?: boolean; features?: Record<string, boolean>; plusConfig?: Record<string, boolean> }>('getMembershipState', {})
      .then((membership) => applyMembership(membership))
      .catch(() => undefined);
  }), []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      rpc<{ plus?: boolean; features?: Record<string, boolean>; plusConfig?: Record<string, boolean> }>('getMembershipState', {}).catch(() => null),
      rpc<{ pendingCount?: number }>('getIncomingLikeSummary', {}).catch(() => null),
      rpc<{ conversations?: MatchConversation[] }>('listConversations', {}).catch(() => null),
    ]).then(([membership, likes, chats]) => {
      if (!active) return;
      applyMembership(membership);
      setLikesCount(typeof likes?.pendingCount === 'number' ? likes.pendingCount : 0);
      setMatchCount(countMatches(chats?.conversations, userId));
    });
    rpc<ProfileResult>('getMyProfile', {})
      .then((result) => {
        if (!active) return;
        const loaded = result.profile ?? {};
        setProfile(loaded);
        onProfileSync?.(loaded);
        setDraft({
          nickname: loaded.nickname ?? '',
          bio: loaded.bio ?? '',
          faculty: loaded.faculty ?? '',
        });
        setMatchingDraft({
          ageMin: String(loaded.matchingPreferences?.ageMin ?? 18),
          ageMax: String(loaded.matchingPreferences?.ageMax ?? 35),
          sameFacultyOnly: loaded.matchingPreferences?.sameFacultyOnly === true,
          requirePhoto: loaded.matchingPreferences?.requirePhoto === true,
        });
        setPrivacyDraft({
          showAge: loaded.privacy?.showAge !== false,
          showGender: loaded.privacy?.showGender !== false,
          showFaculty: loaded.privacy?.showFaculty !== false,
        });
        setLocationDraft(loaded.locationEnabled !== false);
        setIdentityDraft({
          name: loaded.name ?? '',
          age: loaded.age ? String(loaded.age) : '',
          gender: loaded.gender ?? '',
          year: loaded.year ?? '',
        });
        setInterestCards(loaded.interestCards ?? {});
        setFavoriteTracks(Array.isArray(loaded.favoriteTracks) ? loaded.favoriteTracks.slice(0, MAX_FAVORITE_TRACKS) : []);
        setStatus('ready');
      })
      .catch((failure) => {
        if (active) {
          setMessage(errorMessage(failure));
          setStatus('error');
        }
      });
    return () => {
      active = false;
    };
  }, []);

const INTEREST_TEXT_MAX = 60;

function clipInterestText(value: string | undefined) {
  return value?.trim().slice(0, INTEREST_TEXT_MAX) || undefined;
}

function sanitizeInterestCards(cards: Record<string, (string | InterestItem)[]>) {
  const cleaned: Record<string, (string | InterestItem)[]> = {};
  for (const [key, list] of Object.entries(cards)) {
    cleaned[key] = list.flatMap((item): (string | InterestItem)[] => {
      if (typeof item === 'string') {
        const label = clipInterestText(item);
        return label ? [label] : [];
      }
      const title = clipInterestText(item.title);
      if (!title || !item.id?.trim() || !item.category) return [];
      return [{ ...item, title, subtitle: clipInterestText(item.subtitle) }];
    });
  }
  return cleaned;
}

  function openEditor(focus: EditFocus) {
    setMode('edit');
    setEditFocus(focus);
  }

  async function save(): Promise<boolean> {
    setStatus('saving');
    setMessage('');
    try {
      const patch: Record<string, unknown> = {
        nickname: draft.nickname.trim(),
        bio: draft.bio.trim().slice(0, BIO_MAX),
        interestCards: sanitizeInterestCards(interestCards),
      };
      const name = identityDraft.name.trim();
      if (name) patch.name = name.slice(0, 120);
      if (identityDraft.age) {
        const age = Number(identityDraft.age);
        if (!Number.isInteger(age) || age < 18 || age > 100) throw new Error('อายุต้องอยู่ระหว่าง 18 ถึง 100 ปี');
        patch.age = age;
      }
      patch.favoriteTracks = favoriteTracks;
      if (identityDraft.gender) patch.gender = identityDraft.gender;
      if (identityDraft.year && !profile?.year) patch.year = identityDraft.year;
      if (draft.faculty.trim() && !profile?.faculty) patch.faculty = draft.faculty.trim();
      const ageMin = Number(matchingDraft.ageMin);
      const ageMax = Number(matchingDraft.ageMax);
      if (!Number.isInteger(ageMin) || !Number.isInteger(ageMax) || ageMin < 18 || ageMax > 100 || ageMin > ageMax) {
        throw new Error('ช่วงอายุที่ค้นหาต้องอยู่ระหว่าง 18 ถึง 100 และขั้นต่ำไม่เกินขั้นสูง');
      }
      patch.matchingPreferences = {
        ...profile?.matchingPreferences,
        ageMin,
        ageMax,
        sameFacultyOnly: matchingDraft.sameFacultyOnly,
        requirePhoto: matchingDraft.requirePhoto,
      };
      patch.privacy = { ...profile?.privacy, ...privacyDraft };
      patch.locationEnabled = locationDraft;
      await rpc('saveMyProfile', { patch });
      setProfile((current) => {
        const next = current ? { ...current, ...patch } : patch;
        onProfileSync?.(next);
        return next;
      });
      setStatus('saved');
      setTimeout(() => {
        setStatus((s) => (s === 'saved' ? 'ready' : s));
      }, 3000);
      return true;
    } catch (failure) {
      setMessage(errorMessage(failure));
      setStatus('error');
      return false;
    }
  }

  // Opening the editor jumps to the section that was tapped on the hub.
  useEffect(() => {
    if (mode !== 'edit') return;
    const target = editFocus ? document.getElementById(`profile-edit-${editFocus}`) : null;
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else window.scrollTo({ top: 0 });
  }, [mode, editFocus]);

  const removeInterestItem = (cardKey: string, indexToRemove: number) => {
    setInterestCards((prev) => {
      const currentList = prev[cardKey] || [];
      const updatedList = currentList.filter((_, i) => i !== indexToRemove);
      return { ...prev, [cardKey]: updatedList };
    });
  };

  const addInterestItem = (cardKey: string, item: string | InterestItem) => {
    setInterestCards((prev) => {
      const currentList = prev[cardKey] || [];
      if (currentList.length >= 5) return prev;
      const itemKey = typeof item === 'string' ? item : item.id;
      const duplicate = currentList.some((entry) => (typeof entry === 'string' ? entry : entry.id) === itemKey);
      if (duplicate) return prev;
      return { ...prev, [cardKey]: [...currentList, item] };
    });
  };

  const busy = status === 'loading' || status === 'saving';
  const avatar = profileImageUrl(
    profile?.avatarUri || profile?.photoURL || profile?.avatarUrl || profile?.gallery?.[0],
  );
  const gallery = (Array.isArray(profile?.gallery) ? profile.gallery : [])
    .map(profileImageUrl)
    .filter((u): u is string => Boolean(u));
  const extraGallery = Array.from(new Set(gallery)).filter((uri) => uri !== avatar);
  const totalPhotos = (avatar ? 1 : 0) + extraGallery.length;

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatar]);

  const tagColor = facultyColor(draft.faculty || profile?.faculty);
  const ageOptions = identityDraft.age && !AGE_OPTIONS.includes(identityDraft.age) ? [...AGE_OPTIONS, identityDraft.age] : AGE_OPTIONS;

  async function updateGallery(next: string[]) {
    setGalleryBusy(true);
    setGalleryMessage('');
    try {
      await saveGallery(next);
      setProfile((current) => (current ? { ...current, gallery: next } : current));
    } catch (failure) {
      setGalleryMessage(errorMessage(failure));
    } finally {
      setGalleryBusy(false);
    }
  }

  // Saved gallery entries in order, without the main photo or duplicates.
  const rawGallery = Array.from(
    new Map((profile?.gallery ?? []).filter(Boolean).map((raw) => [profileImageUrl(raw), raw] as const)).entries(),
  )
    .filter(([display]) => display && display !== avatar)
    .map(([, raw]) => raw);

  async function handleAddPhotos(files: File[]) {
    setGalleryBusy(true);
    setGalleryMessage('');
    let current = rawGallery;
    try {
      for (const file of files) {
        current = await addGalleryPhoto(file, current);
        const next = current;
        setProfile((profileNow) => (profileNow ? { ...profileNow, gallery: next } : profileNow));
      }
    } catch (failure) {
      setGalleryMessage(errorMessage(failure));
    } finally {
      setGalleryBusy(false);
    }
  }

  function removeGalleryPhoto(raw: string) {
    void updateGallery(rawGallery.filter((item) => item !== raw));
  }
  function makeMainPhoto(uri: string) {
    setGalleryMessage('');
    if (!profile?.avatarUri) {
      setGalleryMessage('ยังไม่มีรูปหลักให้เทียบ กรุณาเพิ่มรูปหลักก่อน');
      return;
    }
    setCandidate(uri);
    setVerifyOpen(true);
  }

  const modals = (
    <>
      {trackSearchOpen && (
        <TrackSearchModal
          excludeIds={favoriteTracks.map((track) => track.id)}
          onClose={() => setTrackSearchOpen(false)}
          onSelect={(track) => {
            setFavoriteTracks((current) => (
              current.some((item) => item.id === track.id) || current.length >= MAX_FAVORITE_TRACKS ? current : [...current, track]
            ));
            setTrackSearchOpen(false);
          }}
        />
      )}

      {/* Add Interest Modal */}
      {addingCardKey && (
        <AddInterestModal
          cardKey={addingCardKey}
          onClose={() => setAddingCardKey(null)}
          onAdd={(item) => {
            addInterestItem(addingCardKey, item);
            setAddingCardKey(null);
          }}
        />
      )}
    </>
  );

  const photos = [...(avatar ? [avatar] : []), ...extraGallery];
  const candidateUrl = profileImageUrl(candidate ?? undefined);
  const previewPhotos = candidateUrl ? [candidateUrl, ...photos.filter((uri) => uri !== candidateUrl)] : photos;
  const displayName = profile?.nickname || profile?.name || email.split('@')[0] || 'ผู้ใช้ CampusMate';
  const savedInterests = profile?.interestCards ?? {};
  const savedTracks = Array.isArray(profile?.favoriteTracks) ? profile.favoriteTracks : [];
  const hasBio = Boolean(profile?.bio?.trim());
  const interestCount = Object.values(savedInterests).filter((list) => Array.isArray(list) && list.length > 0).length;
  const completionSteps = [
    { done: photos.length >= 2, label: 'เพิ่มรูปอย่างน้อย 2 รูป', focus: 'photos' as const },
    { done: hasBio, label: 'เขียนประโยคชวนรู้จัก', focus: 'bio' as const },
    { done: interestCount >= 2, label: 'เพิ่ม Interests 2 หมวด', focus: 'interests' as const },
    { done: savedTracks.length > 0, label: 'เลือกเพลงโปรด', focus: 'music' as const },
    { done: Boolean(profile?.isFaceVerified), label: 'ยืนยันใบหน้า', focus: null },
  ];
  const completion = Math.round((completionSteps.filter((s) => s.done).length / completionSteps.length) * 100);
  const nextStep = completionSteps.find((s) => !s.done);
  const detailChips = [
    profile?.age ? { label: `${profile.age} ปี`, icon: User } : null,
    profile?.gender && GENDER_LABELS[profile.gender] ? { label: GENDER_LABELS[profile.gender], icon: User } : null,
    profile?.year ? { label: profile.year, icon: GraduationCap } : null,
    profile?.faculty ? { label: profile.faculty, icon: GraduationCap, color: tagColor } : null,
  ].filter(Boolean) as { label: string; icon: typeof User; color?: string }[];

  const card = 'rounded-[22px] bg-card shadow-[0_1px_3px_rgba(29,41,66,0.07)] ring-1 ring-border/50';

  const verifyDialog = verifyOpen ? (
    <FaceVerificationDialog
      avatarUrl={avatar}
      candidateAvatarUri={candidate}
      onClose={() => {
        setVerifyOpen(false);
        setCandidate(null);
      }}
      onVerified={(committed) => {
        setCandidate(null);
        if (!committed) return;
        setProfile(committed);
        onProfileSync?.(committed);
      }}
    />
  ) : null;

  if (mode === 'edit') {
    return (
      <div className="mx-auto w-full max-w-3xl pb-28 md:pb-12">
        {/* Edit header: back · title · save, like the app's edit screen */}
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border/70 bg-background/90 px-4 py-3 backdrop-blur md:top-16 md:px-6">
          <button
            type="button"
            onClick={() => setMode('hub')}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronLeft size={18} />
            โปรไฟล์
          </button>
          <h1 className="text-base font-bold text-foreground">แก้ไขโปรไฟล์</h1>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save().then((ok) => ok && setMode('hub'))}
            className="inline-flex min-w-[76px] items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground shadow-sm shadow-primary/30 disabled:opacity-50"
          >
            {status === 'saving' ? 'กำลังบันทึก…' : status === 'saved' ? <><Check size={15} /> บันทึกแล้ว</> : 'บันทึก'}
          </button>
        </div>

        <form
          className="space-y-7 px-4 pt-5 md:px-6"
          onSubmit={(event) => {
            event.preventDefault();
            void save().then((ok) => ok && setMode('hub'));
          }}
        >
          {status === 'error' && (
            <p role="alert" className="rounded-2xl bg-destructive/10 p-3 text-center text-xs font-semibold text-destructive">
              {message}
            </p>
          )}

          <EditSection
            id="profile-edit-photos"
            title={`รูปภาพของฉัน (${totalPhotos}/${GALLERY_MAX})`}
            hint="รูปแรกคือรูปหลัก · ลากรูปเพื่อจัดลำดับ (บนมือถือกดค้างแล้วลาก) · ลากไฟล์รูปมาวางเพื่อเพิ่ม"
          >
            {galleryMessage && <p role="alert" className="mb-2 text-xs text-destructive">{galleryMessage}</p>}
            <PhotoGridEditor
              avatar={avatar}
              gallery={rawGallery}
              busy={galleryBusy}
              canPromote={Boolean(profile?.isFaceVerified && profile?.avatarUri)}
              onAdd={(files) => void handleAddPhotos(files)}
              onRemove={removeGalleryPhoto}
              onReorder={(next) => void updateGallery(next)}
              onPromote={(raw) => void makeMainPhoto(raw)}
            />
          </EditSection>

          <EditSection id="profile-edit-info" title="ข้อมูลส่วนตัว">
            <div className={`${card} divide-y divide-border/70`}>
              <FieldRow label="ชื่อเล่น">
                <input value={draft.nickname} maxLength={100} onChange={(e) => setDraft({ ...draft, nickname: e.target.value })} placeholder="เช่น เกม, มอส, ฟ้า" className={fieldInput} />
              </FieldRow>
              <FieldRow label="ชื่อจริง">
                <input value={identityDraft.name} maxLength={120} onChange={(e) => setIdentityDraft({ ...identityDraft, name: e.target.value })} placeholder="ชื่อ-นามสกุล" className={fieldInput} />
              </FieldRow>
              <FieldRow label="อายุ">
                <select value={identityDraft.age} onChange={(e) => setIdentityDraft({ ...identityDraft, age: e.target.value })} className={fieldInput}>
                  <option value="">เลือกอายุ</option>
                  {ageOptions.map((age) => (
                    <option key={age} value={age}>{age} ปี</option>
                  ))}
                </select>
              </FieldRow>
              <FieldRow label="เพศ">
                <select value={identityDraft.gender} onChange={(e) => setIdentityDraft({ ...identityDraft, gender: e.target.value })} className={fieldInput}>
                  <option value="">ไม่ระบุ</option>
                  <option value="male">ชาย</option>
                  <option value="female">หญิง</option>
                  <option value="unspecified">ไม่ระบุ (อื่น ๆ)</option>
                </select>
              </FieldRow>
              <FieldRow label="ชั้นปี" note={profile?.year ? 'ล็อกตามที่ตั้งไว้แล้ว' : undefined}>
                <select value={identityDraft.year} disabled={Boolean(profile?.year)} onChange={(e) => setIdentityDraft({ ...identityDraft, year: e.target.value })} className={fieldInput}>
                  <option value="">เลือกชั้นปี</option>
                  {ACADEMIC_YEARS.map((year) => (
                    <option key={year} value={year}>{year}</option>
                  ))}
                </select>
              </FieldRow>
              <FieldRow label="คณะ" note={profile?.faculty ? 'ล็อกตามที่ตั้งไว้แล้ว' : undefined}>
                <input value={draft.faculty} disabled={Boolean(profile?.faculty)} maxLength={100} onChange={(e) => setDraft({ ...draft, faculty: e.target.value })} placeholder="เช่น คณะวิศวกรรมศาสตร์" className={fieldInput} />
              </FieldRow>
            </div>
          </EditSection>

          <EditSection id="profile-edit-bio" title="ประโยคชวนรู้จักของฉัน" hint="กิจกรรมที่ชอบ เรื่องที่คุยได้ทั้งวัน หรือเพื่อนแบบที่อยากเจอ">
            <div className={`${card} p-4`}>
              <textarea
                value={draft.bio}
                maxLength={BIO_MAX}
                rows={5}
                onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
                placeholder="เขียนแนะนำตัวเอง สไตล์ กิจกรรมที่ชอบ…"
                className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
              />
              <p className="text-right text-[11px] text-muted-foreground">{draft.bio.length}/{BIO_MAX}</p>
            </div>
          </EditSection>

          <EditSection id="profile-edit-interests" title="Interests ของฉัน" hint="เลือกศิลปิน เกม หนัง อนิเมะ หรือของกินที่กำลังอิน (สูงสุด 5 รายการต่อหมวด)">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CARD_CONFIGS.map((cfg) => {
                const items = interestCards[cfg.key] || [];
                const IconComponent = cfg.icon;
                return (
                  <div key={cfg.key} className={`${card} p-4`}>
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-sm font-bold text-foreground">
                        <span className="grid size-8 place-items-center rounded-xl bg-secondary text-secondary-foreground">
                          <IconComponent size={16} />
                        </span>
                        {getInterestCard(cfg.key)?.title || cfg.title}
                      </span>
                      {items.length < 5 && (
                        <button type="button" onClick={() => setAddingCardKey(cfg.key)} className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-bold text-white active:scale-95">
                          <Plus size={12} />
                          เพิ่ม
                        </button>
                      )}
                    </div>
                    {items.length === 0 ? (
                      <p className="text-xs text-muted-foreground">{cfg.hint}</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {items.map((it, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-foreground">
                            {typeof it === 'string' ? it : it.title}
                            <button type="button" onClick={() => removeInterestItem(cfg.key, idx)} aria-label="ลบ" className="text-muted-foreground hover:text-destructive">
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </EditSection>

          <EditSection
            id="profile-edit-music"
            title={`เพลงโปรด (${favoriteTracks.length}/${MAX_FAVORITE_TRACKS})`}
            action={
              favoriteTracks.length < MAX_FAVORITE_TRACKS ? (
                <button type="button" onClick={() => setTrackSearchOpen(true)} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-white active:scale-95">
                  <Plus size={13} />
                  เพิ่มเพลง
                </button>
              ) : null
            }
          >
            <div className={card}>
              {favoriteTracks.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">ยังไม่ได้เลือกเพลง</p>
              ) : (
                <ul className="divide-y divide-border/70">
                  {favoriteTracks.map((track) => (
                    <li key={track.id} className="flex items-center gap-3 px-4 py-2.5">
                      <TrackArt track={track} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-foreground">{track.name}</span>
                        {track.artists && <span className="block truncate text-xs text-muted-foreground">{track.artists}</span>}
                      </span>
                      <TrackPlayButton track={track} size={34} />
                      <button type="button" onClick={() => setFavoriteTracks((current) => current.filter((item) => item.id !== track.id))} aria-label={`ลบ ${track.name}`} className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive">
                        <X size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </EditSection>

          <EditSection id="profile-edit-search" title="การค้นหาและความเป็นส่วนตัว">
            <div className={`${card} divide-y divide-border/70`}>
              <FieldRow label="อายุที่สนใจ">
                <span className="flex items-center gap-2">
                  <input value={matchingDraft.ageMin} inputMode="numeric" maxLength={3} aria-label="อายุต่ำสุดที่สนใจ" onChange={(e) => setMatchingDraft({ ...matchingDraft, ageMin: e.target.value.replace(/\D/g, '') })} className={`${fieldInput} w-16 text-center`} />
                  <span className="text-muted-foreground">–</span>
                  <input value={matchingDraft.ageMax} inputMode="numeric" maxLength={3} aria-label="อายุสูงสุดที่สนใจ" onChange={(e) => setMatchingDraft({ ...matchingDraft, ageMax: e.target.value.replace(/\D/g, '') })} className={`${fieldInput} w-16 text-center`} />
                  <span className="text-sm text-muted-foreground">ปี</span>
                </span>
              </FieldRow>
              <ToggleRow label="แสดงเฉพาะคณะเดียวกัน" checked={matchingDraft.sameFacultyOnly} onChange={(value) => setMatchingDraft({ ...matchingDraft, sameFacultyOnly: value })} />
              <ToggleRow label="ต้องมีรูปโปรไฟล์" checked={matchingDraft.requirePhoto} onChange={(value) => setMatchingDraft({ ...matchingDraft, requirePhoto: value })} />
            </div>
            <p className="mt-4 px-1 text-[13px] font-bold text-muted-foreground">แสดงข้อมูลต่อผู้อื่น</p>
            <div className={`${card} mt-2 divide-y divide-border/70`}>
              <ToggleRow label="อายุ" checked={privacyDraft.showAge} onChange={(value) => setPrivacyDraft({ ...privacyDraft, showAge: value })} />
              <ToggleRow label="เพศ" checked={privacyDraft.showGender} onChange={(value) => setPrivacyDraft({ ...privacyDraft, showGender: value })} />
              <ToggleRow label="คณะ" checked={privacyDraft.showFaculty} onChange={(value) => setPrivacyDraft({ ...privacyDraft, showFaculty: value })} />
              <ToggleRow label="ระยะห่างจากตำแหน่งของฉัน" checked={locationDraft} onChange={setLocationDraft} />
            </div>
          </EditSection>

          <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-7 py-3.5 text-sm font-bold text-primary-foreground shadow-md shadow-primary/25 transition active:scale-[0.99] disabled:opacity-50">
            {status === 'saving' ? 'กำลังบันทึก…' : status === 'saved' ? <><Check size={16} /> บันทึกสำเร็จแล้ว</> : 'บันทึกโปรไฟล์'}
          </button>
        </form>
        {modals}
        {verifyDialog}
      </div>
    );
  }

  if (view === 'settings') {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pb-28 pt-5 md:px-6 md:pb-12 md:pt-7">
        {/* Compact Account Summary Header + Quick Back to Profile */}
        <section className={`${card} flex items-center justify-between gap-3.5 p-4`}>
          <div className="flex min-w-0 items-center gap-3.5">
            <span className={`size-13 shrink-0 overflow-hidden rounded-2xl bg-muted ring-2 ${showVipBadge ? 'ring-amber' : 'ring-border/60'}`}>
              {avatar && !avatarFailed ? (
                <img src={avatar} alt="รูปโปรไฟล์" onError={() => setAvatarFailed(true)} className="size-full object-cover" />
              ) : (
                <span className="grid size-full place-items-center text-lg font-black text-muted-foreground">{displayName.slice(0, 1)}</span>
              )}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-base font-extrabold text-foreground">{displayName}</h1>
                {profile?.isFaceVerified && (
                  <BadgeCheck size={17} aria-label="ยืนยันใบหน้าแล้ว" className="shrink-0 fill-[#3B82F6] text-white dark:text-background" />
                )}
                {showVipBadge && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber/15 px-1.5 py-0.5 text-[9px] font-black text-amber">
                    <Crown size={10} className="fill-current" />
                    PLUS
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-muted-foreground">{email}</p>
            </div>
          </div>

          {onBackToProfile && (
            <button
              type="button"
              onClick={onBackToProfile}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-2 text-xs font-bold text-foreground transition hover:bg-muted active:scale-95"
            >
              <User size={14} />
              ดูโปรไฟล์
            </button>
          )}
        </section>

        <section className="space-y-4">
          <ProfileSettingsSection
            email={email}
            emailVerified={emailVerified}
            studentId={profile?.studentId}
            isDiscoverable={profile?.isDiscoverable !== false}
            profileIsAdmin={profile?.isAdmin}
            membershipFeatures={membershipFeatures}
            searchSummary={`อายุ ${matchingDraft.ageMin}–${matchingDraft.ageMax} ปี${matchingDraft.sameFacultyOnly ? ' · คณะเดียวกัน' : ''}${
              profile?.locationEnabled === false ? ' · ไม่แชร์ตำแหน่ง' : ' · แชร์ระยะห่าง'
            }`}
            onlineStatus={onlineStatus !== false}
            onlineStatusError={onlineStatusError}
            onChangeOnlineStatus={changeOnlineStatus}
            onOpenSearchEditor={() => openEditor('search')}
            onJumpToSecurity={() => undefined}
            onThemeChange={onThemeChange}
            onDiscoverableChange={changeDiscoverable}
          />

          {/* Sign Out & Version & Danger Zone */}
          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={onSignOut}
              className="flex w-full items-center justify-center gap-2 rounded-[22px] bg-card py-3.5 text-sm font-bold text-foreground ring-1 ring-border/60 transition hover:bg-muted/50"
            >
              <LogOut size={16} />
              ออกจากระบบ
            </button>

            {/* Current Version Card */}
            <div className="rounded-[22px] bg-card px-4 py-3.5 ring-1 ring-border/50">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold text-foreground">
                    CampusMate เวอร์ชัน {typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '3.2.7'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Build {typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'web'} · Web{' '}
                    {typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev'}
                  </p>
                </div>
                {hasUpdateAvailable ? (
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-extrabold text-primary-foreground shadow-xs"
                  >
                    <RefreshCw size={12} />
                    รีเฟรชเพื่ออัปเดต
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={checkingUpdate}
                    onClick={() => void handleCheckVersion()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted disabled:opacity-50"
                  >
                    <RefreshCw size={12} className={checkingUpdate ? 'animate-spin' : ''} />
                    {checkingUpdate ? 'กำลังตรวจสอบ...' : 'ตรวจสอบอัปเดต'}
                  </button>
                )}
              </div>
              {versionNotice && (
                <p className="mt-2 text-[11.5px] font-semibold text-primary">{versionNotice}</p>
              )}
            </div>

            {/* Delete Account Danger Button */}
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[22px] border border-destructive/30 bg-destructive/8 py-3.5 text-sm font-extrabold text-destructive transition hover:bg-destructive/15"
              >
                <Trash2 size={16} />
                ลบบัญชีผู้ใช้ถาวร
              </button>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                การลบบัญชีต้องยืนยันรหัสผ่านและรหัส OTP ทางอีเมลสถาบัน
              </p>
            </div>
          </div>

          <DeleteAccountModal
            open={deleteModalOpen}
            email={email}
            onClose={() => setDeleteModalOpen(false)}
          />
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-7 px-4 pb-28 pt-5 md:px-6 md:pb-12 md:pt-7">
      {/* Profile header: stacked photos, name, badges, quick actions (as in the app) */}
      <section className="space-y-5">
        <div className="flex items-center gap-5">
          <button type="button" onClick={() => openEditor('photos')} aria-label="แก้ไขรูปภาพ" className="relative h-[104px] w-[100px] shrink-0">
            {photos[1] && (
              <img src={photos[1]} alt="" className="absolute left-0 top-2 h-[88px] w-[72px] -rotate-[8deg] rounded-[20px] object-cover opacity-80 shadow-md ring-2 ring-card" />
            )}
            <span className={`absolute bottom-0 right-0 block h-[96px] w-[78px] overflow-hidden rounded-[22px] bg-muted shadow-lg ring-[3px] ${showVipBadge ? 'ring-amber' : 'ring-card'}`}>
              {avatar && !avatarFailed ? (
                <img src={avatar} alt="รูปโปรไฟล์" onError={() => setAvatarFailed(true)} className="size-full object-cover" />
              ) : (
                <span className="grid size-full place-items-center text-3xl font-black text-muted-foreground">{displayName.slice(0, 1)}</span>
              )}
            </span>
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="truncate text-2xl font-extrabold tracking-tight text-foreground">{displayName}</h1>
              {profile?.isFaceVerified && <BadgeCheck size={21} aria-label="ยืนยันใบหน้าแล้ว" className="shrink-0 fill-[#3B82F6] text-white dark:text-background" />}
              {showVipBadge && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber/15 px-2 py-0.5 text-[10px] font-black text-amber">
                  <Crown size={11} className="fill-current" />
                  PLUS
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">
              {[profile?.faculty, profile?.year].filter(Boolean).join(' · ') || email}
            </p>
            <p className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold ${emailVerified ? 'text-green' : 'text-muted-foreground'}`}>
              <ShieldCheck size={12} />
              {emailVerified ? 'ยืนยันอีเมลมหาวิทยาลัยแล้ว' : 'ยังไม่ได้ยืนยันอีเมล'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUseBoost && (
            <button
              type="button"
              disabled={boosting}
              onClick={() => void handleBoostProfile()}
              aria-label="บูสต์โปรไฟล์ขึ้นอันดับหนึ่ง (1 วัน / สัปดาห์)"
              className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-bold transition active:scale-[0.98] disabled:opacity-60 ${
                isBoostActive
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : isBoostCooldown
                  ? 'bg-card text-muted-foreground ring-1 ring-border hover:bg-muted'
                  : 'bg-[#F59E0B] text-white shadow-sm hover:bg-[#D97706]'
              }`}
            >
              <Zap size={15} className={isBoostCooldown ? '' : 'fill-current'} />
              <span>
                {boosting
                  ? 'กำลังบูสต์...'
                  : isBoostActive
                  ? `Boosted ${boostHoursLeft}ชม.`
                  : isBoostCooldown
                  ? `อีก ${boostCooldownDays}วัน`
                  : 'Boost · 1วัน'}
              </span>
            </button>
          )}
          <button type="button" onClick={() => openEditor('info')} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-foreground px-4 text-sm font-semibold text-background transition hover:opacity-90 active:scale-[0.98]">
            <Pencil size={15} />
            แก้ไขโปรไฟล์
          </button>
          <button type="button" onClick={() => setPreviewOpen(true)} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-card px-4 text-sm font-semibold text-foreground ring-1 ring-border transition hover:bg-muted active:scale-[0.98]">
            <Eye size={16} />
            ดูตัวอย่าง
          </button>
          <button type="button" onClick={() => openEditor('search')} aria-label="การค้นหาและความเป็นส่วนตัว" title="การค้นหาและความเป็นส่วนตัว" className="grid size-11 shrink-0 place-items-center rounded-full bg-card text-foreground ring-1 ring-border transition hover:bg-muted">
            <SlidersHorizontal size={17} />
          </button>
          {onOpenSettings && (
            <button type="button" onClick={onOpenSettings} aria-label="การตั้งค่า" title="การตั้งค่า" className="grid size-11 shrink-0 place-items-center rounded-full bg-card text-foreground ring-1 ring-border transition hover:bg-muted">
              <Settings size={17} />
            </button>
          )}
        </div>

        {boostNotice && (
          <p className="rounded-2xl border border-amber/30 bg-amber/10 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
            {boostNotice}
          </p>
        )}

        {completion < 100 && nextStep && (
          <button type="button" onClick={() => (nextStep.focus ? openEditor(nextStep.focus) : setVerifyOpen(true))} className={`${card} flex w-full items-center gap-4 p-4 text-left transition hover:bg-muted/40`}>
            <span className="relative grid size-14 shrink-0 place-items-center">
              <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--muted)" strokeWidth="3.5" />
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--primary)" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${(completion / 100) * 97.4} 97.4`} />
              </svg>
              <span className="text-sm font-black text-foreground">{completion}%</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold text-foreground">โปรไฟล์ครบแล้ว {completion}%</span>
              <span className="block truncate text-[13px] text-muted-foreground">ขั้นถัดไป: {nextStep.label}</span>
            </span>
            <ChevronRight size={17} className="shrink-0 text-muted-foreground" />
          </button>
        )}

        {detailChips.length > 0 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 scrollbar-none md:mx-0 md:flex-wrap md:px-0">
            {detailChips.map((chip) => (
              <button key={chip.label} type="button" onClick={() => openEditor('info')} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 text-[13px] font-semibold text-foreground ring-1 ring-border/70 transition hover:bg-muted">
                <chip.icon size={14} style={{ color: chip.color || 'var(--muted-foreground)' }} />
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </section>

      <HubSection title="รูปภาพของฉัน" incomplete={photos.length < 2} hint="รูปที่ชัดและหลากหลายช่วยให้เพื่อนอยากทักมากขึ้น">
        <div className={`${card} p-4`}>
          <div className="-mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1 scrollbar-none">
            {Array.from({ length: Math.max(4, Math.min(photos.length + 1, GALLERY_MAX)) }, (_, index) => {
              const uri = photos[index];
              return (
                <button key={uri || `slot-${index}`} type="button" onClick={() => openEditor('photos')} aria-label={uri ? `รูปที่ ${index + 1}` : 'เพิ่มรูป'} className={`relative aspect-[3/4] w-[92px] shrink-0 overflow-hidden rounded-2xl ${uri ? 'bg-muted' : 'grid place-items-center border-2 border-dashed border-border text-foreground'}`}>
                  {uri ? <img src={uri} alt="" className="size-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : <Plus size={22} />}
                  {index === 0 && uri && <span className="absolute left-1.5 top-1.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[9px] font-bold text-white">รูปหลัก</span>}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[13px] leading-snug text-foreground">
              เล่าเรื่องของคุณผ่านรูปภาพ
              <br />
              <span className="text-muted-foreground">เพิ่มได้สูงสุด {GALLERY_MAX} รูป</span>
            </p>
            <button type="button" onClick={() => openEditor('photos')} className="shrink-0 rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background">
              แก้ไข
            </button>
          </div>
        </div>
      </HubSection>

      <HubSection title="ประโยคชวนรู้จักของฉัน" incomplete={!hasBio}>
        <button type="button" onClick={() => openEditor('bio')} className={`${card} block w-full p-4 text-left transition hover:bg-muted/40`}>
          <span className="flex items-center justify-between text-muted-foreground">
            <Quote size={22} className="fill-current opacity-60" />
            {hasBio ? <Pencil size={18} className="text-foreground" /> : <Plus size={20} className="text-foreground" />}
          </span>
          <span className={`mt-2 line-clamp-4 block whitespace-pre-line text-[15px] leading-relaxed ${hasBio ? 'text-foreground' : 'text-muted-foreground'}`}>
            {profile?.bio?.trim() || 'กิจกรรมที่ชอบ เรื่องที่คุยได้ทั้งวัน หรือเพื่อนแบบที่อยากเจอ…'}
          </span>
          <span className="mt-2 block text-xs text-muted-foreground">{hasBio ? 'แตะเพื่อแก้ไขคำแนะนำตัว' : 'เพิ่มประโยคแรก แล้วให้เพื่อนทักมารู้จักคุณ'}</span>
        </button>
      </HubSection>

      <HubSection title="Interests ของฉัน" incomplete={interestCount === 0} hint="เล่าเรื่องที่อินช่วงนี้ ให้เพื่อนมีเรื่องทักมาคุย">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {CARD_CONFIGS.map((cfg) => {
            const items = (savedInterests[cfg.key] || []).map((it) => (typeof it === 'string' ? it : it.title)).filter(Boolean);
            const cover = (savedInterests[cfg.key] || []).find((it): it is InterestItem => typeof it === 'object' && Boolean(it.imageUrl));
            const IconComponent = cfg.icon;
            return (
              <button key={cfg.key} type="button" onClick={() => openEditor('interests')} className={`${card} relative flex min-h-[112px] flex-col justify-between overflow-hidden p-3.5 text-left transition hover:bg-muted/40`}>
                {cover?.imageUrl && <img src={cover.imageUrl} alt="" className="absolute inset-0 size-full object-cover opacity-20" />}
                <span className="relative flex items-center justify-between">
                  <span className="grid size-8 place-items-center rounded-xl bg-secondary text-secondary-foreground">
                    <IconComponent size={16} />
                  </span>
                  {items.length ? <span className="text-[11px] font-bold text-muted-foreground">{items.length}/5</span> : <Plus size={17} className="text-foreground" />}
                </span>
                <span className="relative mt-2 block">
                  <span className="block text-[13px] font-bold text-foreground">{getInterestCard(cfg.key)?.title || cfg.title}</span>
                  <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{items.length ? items.slice(0, 3).join(' · ') : 'ยังไม่ได้เพิ่ม'}</span>
                </span>
              </button>
            );
          })}
        </div>
      </HubSection>

      <HubSection
        title={savedTracks.length ? `เพลงโปรด (${savedTracks.length}/${MAX_FAVORITE_TRACKS})` : 'เพลงโปรด'}
        incomplete={savedTracks.length === 0}
        action={
          <button type="button" onClick={() => openEditor('music')} className="rounded-full px-3 py-1.5 text-sm font-semibold text-secondary-foreground hover:bg-secondary">
            {savedTracks.length ? 'แก้ไข' : 'เพิ่มเพลง'}
          </button>
        }
      >
        <div className={card}>
          {savedTracks.length ? (
            <ul className="divide-y divide-border/70">
              {savedTracks.map((track) => (
                <li key={track.id} className="flex items-center gap-3 px-4 py-2.5">
                  <TrackArt track={track} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">{track.name}</span>
                    {track.artists && <span className="block truncate text-xs text-muted-foreground">{track.artists}</span>}
                  </span>
                  <TrackPlayButton track={track} size={36} />
                </li>
              ))}
            </ul>
          ) : (
            <button type="button" onClick={() => openEditor('music')} className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-muted/40">
              <span className="grid size-11 place-items-center rounded-xl bg-green-soft text-green">
                <Music size={19} />
              </span>
              <span className="text-sm text-muted-foreground">เลือกเพลงที่ชอบ ให้เพื่อนรู้จักสไตล์คุณ</span>
            </button>
          )}
        </div>
      </HubSection>

      {!profile?.isFaceVerified && (
        <button
          type="button"
          onClick={() => setVerifyOpen(true)}
          disabled={!profile?.avatarUri}
          className={`${card} flex w-full items-center gap-3.5 p-4 text-left transition hover:bg-muted/40 disabled:opacity-60`}
        >
          <BadgeCheck size={28} className="shrink-0 text-coral" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-foreground">ยืนยันใบหน้า</span>
            <span className="block text-[13px] text-muted-foreground">
              {profile?.avatarUri
                ? 'สแกนใบหน้าสั้น ๆ เพื่อให้คนอื่นเห็นโปรไฟล์ของคุณ และรู้ว่าเป็นคุณจริง ๆ'
                : 'เพิ่มรูปหลักก่อน แล้วจึงยืนยันใบหน้าได้'}
            </span>
          </span>
          <ChevronRight size={17} className="shrink-0 text-muted-foreground" />
        </button>
      )}

      {/* CampusMate Plus + stats, like the bottom of the app's profile hub */}
      <section className="space-y-3">
        <button
          type="button"
          onClick={() => requestPlus('membership')}
          className="flex w-full items-center justify-between gap-4 rounded-[22px] bg-gradient-to-br from-[#F59E0B] to-[#D97706] p-5 text-left text-white shadow-md transition hover:brightness-105 active:scale-[0.99] dark:from-[#B45309] dark:to-[#78350F]"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Crown size={17} className="text-[#FFEAA7]" />
              <span className="text-sm font-black tracking-wide">CAMPUSMATE</span>
              <span className="rounded-full bg-white/25 px-2 py-0.5 text-[10px] font-black">PLUS</span>
            </div>
            <p className="mt-1.5 text-xs font-semibold text-white/95">
              {plusActive ? 'สิทธิ์ Plus ของคุณพร้อมใช้งาน' : 'ดูว่าใครถูกใจ แล้วเริ่มรู้จักกันเร็วขึ้น'}
            </p>
          </div>
          <ChevronRight size={19} className="shrink-0 text-white/90" />
        </button>
        <button
          type="button"
          onClick={() => openPromotionsModal()}
          className="flex w-full items-center justify-between gap-3 rounded-[22px] border border-white/20 bg-gradient-to-r from-[#4F46E5] to-[#E11D48] px-4 py-3.5 text-left text-white shadow-sm transition hover:brightness-105 active:scale-[0.99] dark:from-[#312E81] dark:to-[#881337]"
        >
          <div className="flex min-w-0 items-center gap-3">
            <QrCode size={19} className="shrink-0 text-white" />
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold">โปรโมชั่นพิเศษ</p>
              <p className="truncate text-xs text-white/90">
                {promoGrant
                  ? formatRemainingPlusWindow(promoGrant.activeUntil)
                  : 'สแกนรับสิทธิ์ Plus'}
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-extrabold text-white">
            สแกน QR
          </span>
        </button>
        <div className={`${card} grid grid-cols-2 divide-x divide-border/70 overflow-hidden`}>
          <button type="button" onClick={onOpenLikes} disabled={!onOpenLikes} className="flex flex-col items-center gap-1 p-4 transition hover:bg-muted/40">
            <Heart size={21} className="fill-current text-[#8BB2E9]" />
            <span className="text-2xl font-black text-foreground">{likesCount}</span>
            <span className="text-xs font-semibold text-muted-foreground">ถูกใจคุณ</span>
          </button>
          <button type="button" onClick={onOpenChat} disabled={!onOpenChat} className="flex flex-col items-center gap-1 p-4 transition hover:bg-muted/40">
            <Users size={21} className="text-[#D995CD]" />
            <span className="text-2xl font-black text-foreground">{matchCount}</span>
            <span className="text-xs font-semibold text-muted-foreground">จับคู่แล้ว</span>
          </button>
        </div>
      </section>

      {previewOpen && (
        <ProfilePreview
          name={displayName}
          age={profile?.privacy?.showAge === false ? undefined : profile?.age}
          faculty={profile?.privacy?.showFaculty === false ? undefined : profile?.faculty}
          year={profile?.year}
          bio={profile?.bio}
          photos={previewPhotos}
          verified={Boolean(profile?.isFaceVerified) && !candidateUrl}
          isDiscoverable={profile?.isDiscoverable !== false}
          interestCards={savedInterests}
          favoriteTracks={savedTracks}
          onEdit={() => {
            setPreviewOpen(false);
            openEditor('info');
          }}
          onClose={() => setPreviewOpen(false)}
        />
      )}
      {modals}
      {verifyDialog}
    </div>
  );
}

const fieldInput =
  'w-full min-w-0 rounded-xl bg-muted/70 px-3 py-2 text-[15px] text-foreground outline-none ring-1 ring-transparent transition focus:bg-card focus:ring-primary disabled:opacity-60 sm:w-64';

function HubSection({ title, hint, incomplete = false, action, children }: { title: string; hint?: string; incomplete?: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-[19px] font-extrabold tracking-tight text-foreground">
            {title}
            {incomplete && <span className="size-2 rounded-full bg-coral" aria-label="ยังไม่ครบ" />}
          </h2>
          {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function EditSection({ id, title, hint, action, children }: { id: string; title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-36 space-y-2.5">
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="text-[17px] font-extrabold text-foreground">{title}</h2>
          {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function FieldRow({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <span className="text-[15px] text-foreground">
        {label}
        {note && <span className="ml-2 text-[11px] text-muted-foreground">{note}</span>}
      </span>
      {children}
    </label>
  );
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
      <span className="text-[15px] text-foreground">{label}</span>
      <span className="relative inline-flex h-[30px] w-[50px] shrink-0">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
        <span className="absolute inset-0 rounded-full bg-muted-foreground/30 transition peer-checked:bg-green peer-focus-visible:ring-2 peer-focus-visible:ring-primary" />
        <span className="absolute left-[2px] top-[2px] size-[26px] rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

function TrackArt({ track }: { track: { albumArt?: string } }) {
  const [failed, setFailed] = useState(false);
  return track.albumArt && !failed ? (
    <img src={track.albumArt} alt="" onError={() => setFailed(true)} className="size-11 shrink-0 rounded-xl object-cover" />
  ) : (
    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-green-soft text-green">
      <Music size={18} />
    </span>
  );
}

function ProfilePreview({
  name,
  age,
  faculty,
  year,
  bio,
  photos,
  verified,
  isDiscoverable,
  interestCards,
  favoriteTracks,
  onEdit,
  onClose,
}: {
  name: string;
  age?: number;
  faculty?: string;
  year?: string;
  bio?: string;
  photos: string[];
  verified: boolean;
  isDiscoverable: boolean;
  interestCards: Record<string, (string | InterestItem)[]>;
  favoriteTracks: FavoriteTrack[];
  onEdit: () => void;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [bioExpanded, setBioExpanded] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const safeIndex = photos.length ? Math.min(index, photos.length - 1) : 0;
  const src = photos[safeIndex];
  const prevPhoto = () => setIndex((i) => (photos.length > 1 ? (i - 1 + photos.length) % photos.length : 0));
  const nextPhoto = () => setIndex((i) => (photos.length > 1 ? (i + 1) % photos.length : 0));

  // Build per-photo info slots matching mobile's PhotoInfoSwitcher & DiscoveryDeck
  const infoSlots = (() => {
    const slots: {
      key: string;
      kind: 'about' | 'chips' | 'music';
      title?: string;
      text?: string;
      chips?: { text: string; color?: string }[];
      track?: FavoriteTrack;
    }[] = [];
    if (bio?.trim()) {
      slots.push({ key: 'about', kind: 'about', text: bio.trim() });
    }
    const studyChips: { text: string; color?: string }[] = [];
    if (faculty) {
      studyChips.push({
        text: faculty.startsWith('คณะ') ? faculty : `คณะ${faculty}`,
        color: facultyColor(faculty),
      });
    }
    if (year) studyChips.push({ text: year });
    studyChips.push({ text: 'มหาวิทยาลัยสงขลานครินทร์' });
    if (studyChips.length) {
      slots.push({ key: 'study', kind: 'chips', chips: studyChips });
    }
    for (const cfg of CARD_CONFIGS) {
      const items = (interestCards[cfg.key] || [])
        .map((it) => (typeof it === 'string' ? it : it.title))
        .filter(Boolean)
        .slice(0, 4);
      if (items.length > 0) {
        slots.push({
          key: `card-${cfg.key}`,
          kind: 'chips',
          title: getInterestCard(cfg.key)?.title || cfg.title,
          chips: items.map((text) => ({ text })),
        });
      }
    }
    const firstTrack = favoriteTracks.find((t) => Boolean(t?.name));
    if (firstTrack) {
      slots.push({
        key: 'music',
        kind: 'music',
        text: firstTrack.artists ? `${firstTrack.name} · ${firstTrack.artists}` : firstTrack.name,
        track: firstTrack,
      });
    }
    return slots;
  })();

  const groupCount = Math.max(1, Math.min(Math.max(1, photos.length), infoSlots.length || 1));
  const activeGroup = safeIndex % groupCount;
  const visibleSlots = infoSlots.filter((_, idx) => idx % groupCount === activeGroup);

  const filledInterestCards = CARD_CONFIGS.map((cfg) => ({
    ...cfg,
    items: (interestCards[cfg.key] || [])
      .map((it) => (typeof it === 'string' ? { title: it } : it))
      .filter((it) => Boolean(it.title)),
  })).filter((c) => c.items.length > 0);

  const readyForDiscovery = photos.length > 0 && isDiscoverable;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ตัวอย่างโปรไฟล์"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-5"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[94dvh] w-full max-w-[410px] flex-col overflow-hidden rounded-[30px] border border-border/60 bg-background shadow-2xl">
        {/* Top App-style Navigation Bar */}
        <div className="flex items-center justify-between border-b border-border/60 bg-card/90 px-4 py-3 backdrop-blur">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <ChevronLeft size={16} />
            โปรไฟล์
          </button>
          <span className="text-sm font-extrabold text-foreground">ตัวอย่างโปรไฟล์</span>
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-3 py-1 text-xs font-extrabold text-primary transition hover:bg-primary/20"
          >
            <Pencil size={12} />
            แก้ไข
          </button>
        </div>

        {/* App-style Preview Readiness Banner (matches ProfileScreen.js previewNotice) */}
        <div className="mx-3 mt-2.5 flex items-center justify-between gap-2.5 rounded-2xl border border-border/70 bg-card px-3.5 py-2.5 shadow-2xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`grid size-6 shrink-0 place-items-center rounded-full ${
                readyForDiscovery
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              }`}
            >
              <Check size={13} strokeWidth={2.8} />
            </span>
            <p className="truncate text-xs font-bold text-foreground">
              {readyForDiscovery
                ? 'เพื่อนเห็นการ์ดของคุณแบบนี้ในหน้าค้นหา'
                : !isDiscoverable
                ? 'คุณปิดการแสดงโปรไฟล์ในหน้าค้นหาอยู่'
                : 'เพิ่มรูปโปรไฟล์เพื่อแสดงการ์ดในหน้าค้นหา'}
            </p>
          </div>
        </div>

        {/* Main Card Container (matches DiscoverProfileScreen ProfileCardView + ProfileDetailsSections) */}
        <div className="flex-1 overflow-y-auto p-3 scrollbar-subtle">
          <div className="relative overflow-hidden rounded-[26px] bg-card shadow-xl ring-1 ring-border/60">
            {/* Hero Photo Section */}
            <div
              className={`group relative w-full select-none overflow-hidden bg-muted transition-all ${
                detailsExpanded ? 'aspect-[3/4] max-h-[340px]' : 'aspect-[2/3] min-h-[450px]'
              }`}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                if (photos.length < 2) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (e.clientX - rect.left < rect.width / 2) prevPhoto();
                else nextPhoto();
              }}
            >
              {src ? (
                <img src={src} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
              ) : (
                <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-primary/30 via-muted to-coral/25 text-7xl font-black text-white/80">
                  {name.slice(0, 1)}
                </div>
              )}

              {/* Segmented Photo Progress Bars */}
              {photos.length > 1 && (
                <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex gap-1">
                  {photos.map((p, i) => (
                    <span
                      key={`${p}-${i}`}
                      className={`h-[3.5px] flex-1 rounded-full transition-colors ${
                        i === safeIndex ? 'bg-white shadow-2xs' : 'bg-white/35'
                      }`}
                    />
                  ))}
                </div>
              )}

              {/* Desktop Hover Photo Arrows */}
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="รูปก่อนหน้า"
                    onClick={(e) => {
                      e.stopPropagation();
                      prevPhoto();
                    }}
                    className="absolute left-2.5 top-1/2 z-20 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur-xs transition group-hover:opacity-100 hover:bg-black/55 sm:grid"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    aria-label="รูปถัดไป"
                    onClick={(e) => {
                      e.stopPropagation();
                      nextPhoto();
                    }}
                    className="absolute right-2.5 top-1/2 z-20 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur-xs transition group-hover:opacity-100 hover:bg-black/55 sm:grid"
                  >
                    <ChevronRight size={18} />
                  </button>
                </>
              )}

              {/* Collapsed Hero Copy + PhotoInfoSwitcher + Expand Button + Preview Action Bar */}
              {!detailsExpanded && (
                <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col justify-end bg-gradient-to-t from-black/92 via-black/55 to-transparent px-4 pb-3.5 pt-24 text-white">
                  <div className="flex items-end justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-[26px] font-extrabold leading-tight tracking-tight drop-shadow-xs">
                          {name}
                        </h2>
                        {age ? <span className="text-[24px] font-normal text-white/95">{age}</span> : null}
                        {verified && <BadgeCheck size={22} className="shrink-0 fill-[#38BDF8] text-white" />}
                      </div>

                      {/* Per-Photo Dynamic Info Switcher (matches mobile PhotoInfoSwitcher) */}
                      <div key={safeIndex} className="mt-2 min-h-[38px] space-y-1.5">
                        {visibleSlots.length === 0 ? (
                          <p className="text-xs text-white/80">แตะเพื่อดูรายละเอียดโปรไฟล์ทั้งหมด</p>
                        ) : (
                          visibleSlots.map((slot) => {
                            if (slot.kind === 'about') {
                              return (
                                <p key={slot.key} className="line-clamp-2 text-xs leading-relaxed text-white/90">
                                  {slot.text}
                                </p>
                              );
                            }
                            if (slot.kind === 'music' && slot.track) {
                              return (
                                <div
                                  key={slot.key}
                                  className="inline-flex max-w-full items-center gap-2 rounded-full bg-white/15 py-1 pl-1 pr-3 text-xs font-semibold text-white backdrop-blur-md"
                                >
                                  <TrackPlayButton track={slot.track} size={24} tone="glass" />
                                  <Music size={12} className="shrink-0" />
                                  <span className="truncate">{slot.text}</span>
                                </div>
                              );
                            }
                            return (
                              <div key={slot.key}>
                                {slot.title && (
                                  <p className="mb-1 text-[10px] font-bold tracking-wider text-white/70 uppercase">
                                    {slot.title}
                                  </p>
                                )}
                                <div className="flex flex-wrap gap-1.5">
                                  {slot.chips?.map((chip) => (
                                    <span
                                      key={chip.text}
                                      style={chip.color ? { backgroundColor: chip.color } : undefined}
                                      className={`max-w-full truncate rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white ${
                                        chip.color ? 'shadow-2xs' : 'border border-white/15 bg-white/15 backdrop-blur-md'
                                      }`}
                                    >
                                      {chip.text}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* White Circle ArrowUp Button to Expand Full Details (matches mobile DiscoverProfileScreen) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailsExpanded(true);
                      }}
                      aria-label="ดูรายละเอียดทั้งหมด"
                      className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-slate-900 shadow-lg transition hover:scale-105 active:scale-95"
                    >
                      <ArrowUp size={20} strokeWidth={2.6} />
                    </button>
                  </div>

                  {/* Mobile App's Preview Action Bar (✕ | ส่งข้อความ... | ★ | ♥) */}
                  <div className="pointer-events-none mt-3.5 flex items-center gap-2 pt-1">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-rose-50/90 text-rose-500 shadow-xs">
                      <X size={18} strokeWidth={2.6} />
                    </span>
                    <span className="flex h-10 flex-1 items-center rounded-full bg-black/40 px-4 text-xs font-medium text-white/85 ring-1 ring-white/15 backdrop-blur-xs">
                      ส่งข้อความ...
                    </span>
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-blue-50/90 text-blue-500 shadow-xs">
                      <Star size={17} className="fill-current" />
                    </span>
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-rose-50/90 text-rose-500 shadow-xs">
                      <Heart size={18} className="fill-current" />
                    </span>
                  </div>
                </div>
              )}

              {/* Floating Collapse Arrow when Expanded */}
              {detailsExpanded && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDetailsExpanded(false);
                  }}
                  aria-label="ย่อรายละเอียด"
                  className="absolute bottom-3 right-3 z-20 grid size-10 place-items-center rounded-full bg-black/65 text-white shadow-lg backdrop-blur-xs transition hover:scale-105"
                >
                  <ArrowDown size={19} strokeWidth={2.5} />
                </button>
              )}
            </div>

            {/* Expanded Full Profile Details Sheet (matches ProfileDetailsSections.js on mobile) */}
            {detailsExpanded && (
              <div className="space-y-4 bg-card px-4 pb-5 pt-3 text-foreground">
                {/* Sheet Grabber Handle */}
                <div className="mx-auto h-1 w-10 rounded-full bg-muted-foreground/25" />

                {/* 1. Identity Header + Collapse Pill */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-xl font-black text-foreground">
                        {name}
                        {age ? <span className="ml-1.5 font-normal text-muted-foreground">{age}</span> : null}
                      </h3>
                      {verified && <BadgeCheck size={18} className="shrink-0 fill-[#38BDF8] text-white" />}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailsExpanded(false)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-3 py-1.5 text-xs font-extrabold text-foreground transition hover:bg-muted/80"
                  >
                    <ChevronUp size={14} />
                    ย่อรายละเอียด
                  </button>
                </div>

                {/* 2. Candidate Profile Chips */}
                <div className="flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                    <GraduationCap size={13} className="text-muted-foreground" />
                    มหาวิทยาลัยสงขลานครินทร์
                  </span>
                  {faculty && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                      <GraduationCap size={13} style={{ color: facultyColor(faculty) }} />
                      {faculty.startsWith('คณะ') ? faculty : `คณะ${faculty}`}
                    </span>
                  )}
                  {year && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                      {year}
                    </span>
                  )}
                  {age && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                      <User size={13} className="text-muted-foreground" />
                      {age} ปี
                    </span>
                  )}
                </div>

                {/* 3. Bio Section (แนะนำตัว) */}
                {bio?.trim() && (
                  <div className="rounded-2xl border border-border/70 bg-muted/35 p-3.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                      <Quote size={14} className="text-primary" />
                      แนะนำตัว
                    </div>
                    <p
                      className={`whitespace-pre-line text-xs leading-relaxed text-foreground/90 ${
                        bioExpanded ? '' : 'line-clamp-3'
                      }`}
                    >
                      {bio.trim()}
                    </p>
                    {bio.trim().length > 110 && (
                      <button
                        type="button"
                        onClick={() => setBioExpanded((v) => !v)}
                        className="mt-1.5 text-xs font-extrabold text-primary"
                      >
                        {bioExpanded ? 'ย่อคำแนะนำตัว' : 'อ่านคำแนะนำตัวทั้งหมด'}
                      </button>
                    )}
                  </div>
                )}

                {/* 4. Interest Cards Section (Interests ของฉัน) */}
                {filledInterestCards.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-extrabold text-foreground">ความสนใจ (Interests)</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {filledInterestCards.map((cfg) => {
                        const IconComp = cfg.icon;
                        return (
                          <div
                            key={cfg.key}
                            className="rounded-2xl border border-border/70 bg-muted/30 p-3"
                          >
                            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-foreground">
                              <IconComp size={14} className="text-primary" />
                              {getInterestCard(cfg.key)?.title || cfg.title}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {cfg.items.map((item, idx) => (
                                <span
                                  key={`${item.title}-${idx}`}
                                  className="rounded-full bg-card px-2.5 py-0.5 text-[11px] font-semibold text-foreground ring-1 ring-border/60"
                                >
                                  {item.title}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 5. Favorite Tracks Section (เพลงโปรด) */}
                {favoriteTracks.length > 0 && (
                  <div className="space-y-2 rounded-2xl border border-border/70 bg-muted/30 p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                      <Music size={14} className="text-emerald-600" />
                      เพลงโปรด ({favoriteTracks.length})
                    </div>
                    <ul className="divide-y divide-border/50">
                      {favoriteTracks.map((track) => (
                        <li key={track.id} className="flex items-center gap-2.5 py-2 first:pt-0 last:pb-0">
                          <TrackArt track={track} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-bold text-foreground">
                              {track.name}
                            </span>
                            {track.artists && (
                              <span className="block truncate text-[11px] text-muted-foreground">
                                {track.artists}
                              </span>
                            )}
                          </span>
                          <TrackPlayButton track={track} size={30} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function TrackSearchModal({
  excludeIds,
  onClose,
  onSelect,
}: {
  excludeIds: string[];
  onClose: () => void;
  onSelect: (track: FavoriteTrack) => void;
}) {
  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState<FavoriteTrack[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const trimmed = queryText.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await rpc<{ tracks?: FavoriteTrack[] }>('searchSpotifyTracks', { q: trimmed, limit: 10 });
        setResults(res.tracks ?? []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [queryText]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="เพิ่มเพลงโปรด"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full flex-col gap-4 rounded-t-3xl bg-card p-5 sm:max-w-md sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-foreground">เพิ่มเพลงโปรด</h3>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:text-foreground" aria-label="ปิด">
            <X size={16} />
          </button>
        </div>
        <input
          autoFocus
          value={queryText}
          onChange={(event) => setQueryText(event.target.value)}
          placeholder="ค้นหาชื่อเพลงหรือศิลปิน"
          className="rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-primary"
        />
        <ul className="flex-1 space-y-2 overflow-y-auto">
          {searching && <li className="p-2"><SkeletonLines lines={2} /></li>}
          {!searching && queryText.trim() && results.length === 0 && (
            <li className="text-xs text-muted-foreground">ไม่พบเพลง</li>
          )}
          {results.filter((track) => !excludeIds.includes(track.id)).map((track) => (
            <li key={track.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelect(track)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-muted"
              >
                {track.albumArt ? (
                  <img src={track.albumArt} alt="" className="size-10 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                    <Music size={16} />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-foreground">{track.name}</span>
                  {track.artists && <span className="block truncate text-xs text-muted-foreground">{track.artists}</span>}
                </span>
              </button>
              <TrackPlayButton track={track} size={32} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function AddInterestModal({
  cardKey,
  onClose,
  onAdd,
}: {
  cardKey: string;
  onClose: () => void;
  onAdd: (item: string | InterestItem) => void;
}) {
  const config = CARD_CONFIGS.find((c) => c.key === cardKey) || CARD_CONFIGS[0];
  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState<InterestItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [customText, setCustomText] = useState('');

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (config.category === 'eating') return;

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await rpc<{ items?: InterestItem[] }>('searchInterestCards', {
          category: config.category,
          q: queryText.trim(),
        });
        setResults(res.items ?? []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [queryText, config.category]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="เพิ่มความสนใจ"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-card pb-[calc(env(safe-area-inset-bottom)+12px)] shadow-2xl sm:rounded-3xl sm:pb-4">
        <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
          <h3 className="text-sm font-bold text-foreground">เพิ่ม: {config.title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto p-4 scrollbar-subtle">
          {config.category === 'eating' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (customText.trim()) onAdd(customText.trim());
              }}
              className="flex flex-col gap-3"
            >
              <label className="text-xs text-muted-foreground">พิมพ์เมนู ขนม หรือร้านที่กำลังอิน</label>
              <input
                type="text"
                autoFocus
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                placeholder="เช่น ชาบู, ชานมไข่มุก, ข้าวมันไก่…"
                className="w-full rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={!customText.trim()}
                className="rounded-full bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground disabled:opacity-40"
              >
                เพิ่มรายการ
              </button>
            </form>
          ) : (
            <>
              <div className="relative">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  autoFocus
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder={`ค้นหา${config.title}…`}
                  className="w-full rounded-2xl border border-border bg-background py-2.5 pl-9 pr-4 text-sm outline-none focus:border-primary"
                />
              </div>

              {searching && <div className="py-4"><SkeletonLines lines={3} /></div>}

              <ul className="flex max-h-64 flex-col divide-y divide-border/60 overflow-y-auto scrollbar-subtle">
                {results.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onAdd(item)}
                      className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-muted/50 active:bg-muted"
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt=""
                          className="size-11 rounded-xl bg-muted object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        <div className="flex size-11 items-center justify-center rounded-xl bg-muted text-xs font-bold text-muted-foreground">
                          {item.title.slice(0, 1)}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-foreground">{item.title}</p>
                        {item.subtitle && (
                          <p className="truncate text-[11px] text-muted-foreground">{item.subtitle}</p>
                        )}
                      </div>
                      <Plus size={16} className="shrink-0 text-primary" />
                    </button>
                  </li>
                ))}
                {!searching && queryText && results.length === 0 && (
                  <li className="py-6 text-center text-xs text-muted-foreground">ไม่พบผลการค้นหา</li>
                )}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
