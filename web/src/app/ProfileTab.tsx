import { useEffect, useState } from 'react';
import {
  Check,
  Film,
  Gamepad2,
  GraduationCap,
  Music,
  Crown,
  Heart,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  Tv,
  User,
  Utensils,
  X,
} from 'lucide-react';
import { errorMessage, rpc } from './api';
import { AccountSettingsSection } from './AccountSettingsSection';
import { BlockedUsersSection } from './BlockedUsersSection';
import { ProfileSecuritySection } from './ProfileSecuritySection';
import { addGalleryPhoto, saveGallery } from './gallery';
import { facultyColor, getInterestCard, profileImageUrl } from './shared';

const GALLERY_MAX = 8;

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

type FavoriteTrack = { id: string; name: string; artists?: string; albumArt?: string; previewUrl?: string };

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
  onSignOut,
  onProfileSync,
}: {
  userId: string;
  email: string;
  emailVerified: boolean;
  onSignOut: () => void;
  onProfileSync?: (profile: MyProfile) => void;
}) {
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
  const [galleryMessage, setGalleryMessage] = useState('');
  const [plusActive, setPlusActive] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [matchCount, setMatchCount] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      rpc<{ plus?: boolean }>('getMembershipState', {}).catch(() => null),
      rpc<{ pendingCount?: number }>('getIncomingLikeSummary', {}).catch(() => null),
      rpc<{ conversations?: MatchConversation[] }>('listConversations', {}).catch(() => null),
    ]).then(([membership, likes, chats]) => {
      if (!active) return;
      setPlusActive(membership?.plus === true);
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

  async function save() {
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
    } catch (failure) {
      setMessage(errorMessage(failure));
      setStatus('error');
    }
  }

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

  async function handleAddPhoto(file: File) {
    setGalleryBusy(true);
    setGalleryMessage('');
    try {
      const next = await addGalleryPhoto(file, profile?.gallery ?? []);
      setProfile((current) => (current ? { ...current, gallery: next } : current));
    } catch (failure) {
      setGalleryMessage(errorMessage(failure));
    } finally {
      setGalleryBusy(false);
    }
  }

  function removeGalleryPhoto(uri: string) {
    void updateGallery((profile?.gallery ?? []).filter((item) => item !== uri));
  }

  function moveGalleryPhoto(uri: string, delta: number) {
    const list = [...(profile?.gallery ?? [])];
    const from = list.findIndex((item) => profileImageUrl(item) === uri);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
    void updateGallery(list);
  }
  async function makeMainPhoto(uri: string) {
    const currentMain = profile?.avatarUri;
    if (!profile?.isFaceVerified || !currentMain) return;
    setGalleryBusy(true);
    setGalleryMessage('');
    try {
      const nextGallery = (profile.gallery ?? []).map((item) => (item === uri ? currentMain : item));
      await rpc('saveMyProfile', { patch: { avatarUri: uri, gallery: nextGallery } });
      setProfile((current) => (current ? { ...current, avatarUri: uri, gallery: nextGallery } : current));
    } catch (failure) {
      setGalleryMessage(errorMessage(failure));
    } finally {
      setGalleryBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 pb-28 md:p-6 md:pb-10 lg:px-8 lg:py-6">
      {/* Top Hero Profile Banner */}
      <section className="flex flex-col items-center gap-4 rounded-3xl border border-border bg-card p-5 text-center shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-6 sm:text-left">
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="relative shrink-0">
            <div className="size-20 overflow-hidden rounded-full border-2 border-card bg-muted shadow-md sm:size-22">
              {avatar && !avatarFailed ? (
                <img
                  src={avatar}
                  alt="รูปโปรไฟล์"
                  onError={() => setAvatarFailed(true)}
                  className="size-full object-cover"
                />
              ) : (
                <div className="flex size-full items-center justify-center text-3xl font-black text-muted-foreground">
                  {(draft.nickname || email || 'C').slice(0, 1)}
                </div>
              )}
            </div>
            {profile?.isFaceVerified && (
              <div className="absolute bottom-0 right-0 rounded-full bg-primary p-1 text-white shadow-md">
                <ShieldCheck size={15} />
              </div>
            )}
          </div>

          <div className="min-w-0">
            <h1 className="text-xl font-black text-foreground">
              {draft.nickname || profile?.name || 'ผู้ใช้ CampusMate'}
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">{email}</p>

            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
              {draft.faculty && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs"
                  style={{ backgroundColor: tagColor }}
                >
                  <GraduationCap size={12} />
                  {draft.faculty}
                </span>
              )}
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  emailVerified
                    ? 'bg-green-500/10 text-green-600 dark:text-green-400'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {emailVerified ? 'ยืนยันอีเมลแล้ว' : 'ยังไม่ได้ยืนยันอีเมล'}
              </span>
              {profile?.age ? (
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">อายุ {profile.age} ปี</span>
              ) : null}
              {profile?.gender && GENDER_LABELS[profile.gender] ? (
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">{GENDER_LABELS[profile.gender]}</span>
              ) : null}
              {profile?.year ? (
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">{profile.year}</span>
              ) : null}
              {profile?.isFaceVerified && (
                <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
                  ยืนยันใบหน้าแล้ว
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="hidden sm:inline-flex shrink-0 rounded-full border border-border bg-background px-5 py-2 text-xs font-bold text-muted-foreground transition hover:border-destructive/40 hover:text-destructive active:scale-95"
        >
          ออกจากระบบ
        </button>
      </section>

      {/* PLUS banner and stats, mirroring the app's profile hub */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex items-center justify-between gap-4 rounded-3xl bg-gradient-to-br from-[#F59E0B] to-[#D97706] p-5 text-white shadow-md dark:from-[#B45309] dark:to-[#78350F]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Crown size={17} className="text-[#FFEAA7]" />
              <span className="text-sm font-black tracking-wide">CAMPUSMATE</span>
              <span className="rounded-full bg-white/25 px-2 py-0.5 text-[10px] font-black">PLUS</span>
            </div>
            <p className="mt-1.5 text-xs font-semibold text-white/90">
              {plusActive ? 'สิทธิ์ Plus ของคุณพร้อมใช้งาน' : 'ดูว่าใครถูกใจ แล้วเริ่มรู้จักกันเร็วขึ้น'}
            </p>
          </div>
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/20 text-sm font-black">›</span>
        </div>

        <div className="grid grid-cols-2 divide-x divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-xs">
          <div className="flex flex-col items-center justify-center gap-1 p-4">
            <Heart size={20} className="fill-current text-[#8BB2E9]" />
            <span className="text-2xl font-black text-foreground">{likesCount}</span>
            <span className="text-[11px] font-semibold text-muted-foreground">ถูกใจคุณ</span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 p-4">
            <MessageCircle size={20} className="text-[#D995CD]" />
            <span className="text-2xl font-black text-foreground">{matchCount}</span>
            <span className="text-[11px] font-semibold text-muted-foreground">จับคู่แล้ว</span>
          </div>
        </div>
      </section>
      {/* Profile sections matching the app: photos, bio, favourite music, then interests */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
<div className="rounded-3xl border border-border bg-card p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                รูปภาพของฉัน ({totalPhotos})
              </h2>
            </div>
            {galleryMessage && <p role="alert" className="mb-2 text-xs text-destructive">{galleryMessage}</p>}
            <div className="grid grid-cols-3 gap-2.5">
              {avatar && (
                <div className="relative aspect-square overflow-hidden rounded-2xl border-2 border-primary bg-muted shadow-xs">
                  <img
                    src={avatar}
                    alt=""
                    className="size-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                  <span className="absolute bottom-1 left-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[9px] font-bold text-white backdrop-blur-xs">
                    รูปหลัก
                  </span>
                </div>
              )}
              {extraGallery.map((uri, idx) => (
                <div key={uri} className="relative aspect-square overflow-hidden rounded-2xl border border-border/80 bg-muted">
                  <img
                    src={uri}
                    alt=""
                    className="size-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                  <div className="absolute inset-x-1 bottom-1 flex flex-wrap items-center justify-between gap-1">
                    <button
                      type="button"
                      aria-label="เลื่อนรูปไปก่อนหน้า"
                      disabled={galleryBusy || idx === 0}
                      onClick={() => moveGalleryPhoto(uri, -1)}
                      className="rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white disabled:opacity-40"
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      aria-label="เลื่อนรูปไปถัดไป"
                      disabled={galleryBusy || idx === extraGallery.length - 1}
                      onClick={() => moveGalleryPhoto(uri, 1)}
                      className="rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white disabled:opacity-40"
                    >
                      ▶
                    </button>
                    {profile?.isFaceVerified && avatar && (
                      <button
                        type="button"
                        disabled={galleryBusy}
                        onClick={() => makeMainPhoto(uri)}
                        className="rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white disabled:opacity-50"
                      >
                        ตั้งเป็นรูปหลัก
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={galleryBusy}
                      onClick={() => removeGalleryPhoto(uri)}
                      className="rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white disabled:opacity-50"
                    >
                      ลบ
                    </button>
                  </div>
                </div>
              ))}
              {totalPhotos < GALLERY_MAX && (
                <label className="flex aspect-square cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border text-xs font-bold text-muted-foreground hover:bg-muted">
                  {galleryBusy ? 'กำลังอัปโหลด…' : '+ เพิ่มรูป'}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={galleryBusy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void handleAddPhoto(file);
                    }}
                  />
                </label>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <section className="space-y-3 rounded-3xl border border-border bg-card p-5 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">ประโยคชวนรู้จักของฉัน</h2>
            <p className={`whitespace-pre-line text-sm leading-relaxed ${profile?.bio?.trim() ? 'text-foreground' : 'text-muted-foreground'}`}>
              {profile?.bio?.trim() || 'กิจกรรมที่ชอบ เรื่องที่คุยได้ทั้งวัน หรือเพื่อนแบบที่อยากเจอ…'}
            </p>
          </section>

          <section className="space-y-3 rounded-3xl border border-border bg-card p-5 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">เพลงที่ชอบ</h2>
            {profile?.favoriteTracks?.length ? (
              <ul className="space-y-2.5">
                {profile.favoriteTracks.map((track) => (
                  <li key={track.id} className="flex items-center gap-3">
                    {track.albumArt ? (
                      <img src={track.albumArt} alt="" className="size-11 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                        <Music size={18} />
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-foreground">{track.name}</span>
                      {track.artists && <span className="block truncate text-xs text-muted-foreground">{track.artists}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">ยังไม่มีเพลงที่ชอบ เลือกเพลงได้จากแอป CampusMate ในหน้าโปรไฟล์</p>
            )}
          </section>
        </div>
      </div>

      {/* Main 2-Column Workspace on Desktop */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(370px,1fr)]">
        {/* Left Column: Profile Editor Form */}
        <div className="flex flex-col gap-5">
          {status !== 'loading' ? (
            <form
              className="flex flex-col gap-5"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              {/* General Info Card */}
              <div className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-xs">
                <div className="flex items-center gap-1.5">
                  <User size={16} className="text-primary" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    ข้อมูลส่วนตัว
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
                    ชื่อจริง
                    <input
                      value={identityDraft.name}
                      maxLength={120}
                      onChange={(e) => setIdentityDraft({ ...identityDraft, name: e.target.value })}
                      placeholder="ชื่อ-นามสกุล"
                      className="rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-normal outline-none focus:border-primary"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
                    อายุ
                    <select
                      value={identityDraft.age}
                      onChange={(e) => setIdentityDraft({ ...identityDraft, age: e.target.value })}
                      className="rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-normal outline-none focus:border-primary"
                    >
                      <option value="">เลือกอายุ</option>
                      {ageOptions.map((age) => (
                        <option key={age} value={age}>{age} ปี</option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
                    เพศ
                    <select
                      value={identityDraft.gender}
                      onChange={(e) => setIdentityDraft({ ...identityDraft, gender: e.target.value })}
                      className="rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-normal outline-none focus:border-primary"
                    >
                      <option value="">ไม่ระบุ</option>
                      <option value="male">ชาย</option>
                      <option value="female">หญิง</option>
                      <option value="unspecified">ไม่ระบุ (อื่น ๆ)</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
                    ชั้นปี
                    <select
                      value={identityDraft.year}
                      disabled={Boolean(profile?.year)}
                      onChange={(e) => setIdentityDraft({ ...identityDraft, year: e.target.value })}
                      className="rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-normal outline-none focus:border-primary disabled:opacity-60"
                    >
                      <option value="">เลือกชั้นปี</option>
                      {ACADEMIC_YEARS.map((year) => (
                        <option key={year} value={year}>{year}</option>
                      ))}
                    </select>
                    {profile?.year && <span className="text-[11px] font-normal text-muted-foreground">ล็อกตามที่ตั้งไว้แล้ว</span>}
                  </label>

                  <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
                    ชื่อเล่น
                    <input
                      value={draft.nickname}
                      maxLength={100}
                      onChange={(e) => setDraft({ ...draft, nickname: e.target.value })}
                      placeholder="เช่น เกม, มอส, ฟ้า"
                      className="rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-normal outline-none focus:border-primary"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
                    คณะ
                    <input
                      value={draft.faculty}
                      disabled={Boolean(profile?.faculty)}
                      maxLength={100}
                      onChange={(e) => setDraft({ ...draft, faculty: e.target.value })}
                      placeholder="เช่น คณะวิศวกรรมศาสตร์"
                      className="rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-normal outline-none focus:border-primary disabled:opacity-60"
                    />
                    {profile?.faculty && <span className="text-[11px] font-normal text-muted-foreground">ล็อกตามที่ตั้งไว้แล้ว</span>}
                  </label>
                </div>

                <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
                  แนะนำตัว
                  <textarea
                    value={draft.bio}
                    maxLength={BIO_MAX}
                    rows={4}
                    onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
                    placeholder="เขียนแนะนำตัวเอง สไตล์ กิจกรรมที่ชอบ…"
                    className="resize-none rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-normal outline-none focus:border-primary"
                  />
                </label>
              </div>

              {/* Favorite Tracks Section */}
              <div className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">เพลงโปรด ({favoriteTracks.length}/{MAX_FAVORITE_TRACKS})</h2>
                  {favoriteTracks.length < MAX_FAVORITE_TRACKS && (
                    <button
                      type="button"
                      onClick={() => setTrackSearchOpen(true)}
                      className="flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary transition hover:bg-primary/20 active:scale-95"
                    >
                      <Plus size={12} />
                      เพิ่มเพลง
                    </button>
                  )}
                </div>
                {favoriteTracks.length === 0 ? (
                  <p className="text-xs italic text-muted-foreground">ยังไม่ได้เลือกเพลง</p>
                ) : (
                  <ul className="space-y-2.5">
                    {favoriteTracks.map((track) => (
                      <li key={track.id} className="flex items-center gap-3">
                        {track.albumArt ? (
                          <img src={track.albumArt} alt="" className="size-11 shrink-0 rounded-xl object-cover" />
                        ) : (
                          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                            <Music size={18} />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-foreground">{track.name}</span>
                          {track.artists && <span className="block truncate text-xs text-muted-foreground">{track.artists}</span>}
                        </span>
                        <button
                          type="button"
                          onClick={() => setFavoriteTracks((current) => current.filter((item) => item.id !== track.id))}
                          className="rounded-full px-2 py-1 text-xs font-bold text-muted-foreground hover:text-destructive"
                        >
                          ลบ
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Interest Cards Section */}
              <div className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-xs">
                <div className="flex items-center gap-1.5">
                  <Sparkles size={16} className="text-primary" />
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Interests ของฉัน
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                      เลือกศิลปิน เกม หนัง อนิเมะ หรือของกินที่กำลังอิน
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {CARD_CONFIGS.map((cfg) => {
                    const items = interestCards[cfg.key] || [];
                    const cardDef = getInterestCard(cfg.key);
                    const IconComponent = cfg.icon;

                    return (
                      <div key={cfg.key} className="rounded-2xl border border-border/80 bg-background/50 p-3.5">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                            <IconComponent size={14} className="text-muted-foreground" />
                            {cardDef?.title || cfg.title}
                          </span>
                          {items.length < 5 && (
                            <button
                              type="button"
                              onClick={() => setAddingCardKey(cfg.key)}
                              className="flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary transition hover:bg-primary/20 active:scale-95"
                            >
                              <Plus size={12} />
                              เพิ่ม
                            </button>
                          )}
                        </div>

                        {items.length === 0 ? (
                          <p className="text-xs italic text-muted-foreground">ยังไม่มีรายการ</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {items.map((it, idx) => {
                              const label = typeof it === 'string' ? it : it.title;
                              const subtitle = typeof it === 'object' ? it.subtitle : null;

                              return (
                                <span
                                  key={idx}
                                  className="group flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-2xs"
                                >
                                  <span>{label}</span>
                                  {subtitle && (
                                    <span className="text-[10px] text-muted-foreground">({subtitle})</span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => removeInterestItem(cfg.key, idx)}
                                    className="ml-0.5 text-muted-foreground hover:text-destructive active:scale-95"
                                    aria-label="ลบ"
                                  >
                                    <X size={12} />
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {status === 'error' && (
                <p
                  role="alert"
                  className="rounded-2xl bg-destructive/10 p-3 text-center text-xs font-semibold text-destructive"
                >
                  {message}
                </p>
              )}

              <div className="flex items-center justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-7 py-3.5 text-sm font-bold text-primary-foreground shadow-md transition active:scale-98 disabled:opacity-50 sm:w-auto"
                >
                  {status === 'saving' ? (
                    'กำลังบันทึก…'
                  ) : status === 'saved' ? (
                    <>
                      <Check size={16} /> บันทึกสำเร็จแล้ว
                    </>
                  ) : (
                    'บันทึกโปรไฟล์'
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-3xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
              กำลังโหลดข้อมูลโปรไฟล์…
            </div>
          )}
        </div>

        {/* Right Column: Gallery & 2FA Security (Strictly outside <form>) */}
        <div className="flex flex-col gap-5">
          <section className="space-y-4 rounded-3xl border border-border bg-card p-5 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">การค้นหาและความเป็นส่วนตัว</h2>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
                อายุต่ำสุดที่สนใจ
                <input
                  value={matchingDraft.ageMin}
                  inputMode="numeric"
                  maxLength={3}
                  onChange={(e) => setMatchingDraft({ ...matchingDraft, ageMin: e.target.value.replace(/\D/g, '') })}
                  className="rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-normal outline-none focus:border-primary"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
                อายุสูงสุดที่สนใจ
                <input
                  value={matchingDraft.ageMax}
                  inputMode="numeric"
                  maxLength={3}
                  onChange={(e) => setMatchingDraft({ ...matchingDraft, ageMax: e.target.value.replace(/\D/g, '') })}
                  className="rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm font-normal outline-none focus:border-primary"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={matchingDraft.sameFacultyOnly}
                onChange={(e) => setMatchingDraft({ ...matchingDraft, sameFacultyOnly: e.target.checked })}
              />
              แสดงเฉพาะคณะเดียวกัน
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={matchingDraft.requirePhoto}
                onChange={(e) => setMatchingDraft({ ...matchingDraft, requirePhoto: e.target.checked })}
              />
              แสดงเฉพาะคนที่มีรูปโปรไฟล์
            </label>
            <div className="space-y-2 text-sm">
              <p className="text-xs font-bold text-muted-foreground">แสดงข้อมูลต่อผู้อื่น</p>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={privacyDraft.showAge} onChange={(e) => setPrivacyDraft({ ...privacyDraft, showAge: e.target.checked })} />
                อายุ
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={privacyDraft.showGender} onChange={(e) => setPrivacyDraft({ ...privacyDraft, showGender: e.target.checked })} />
                เพศ
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={privacyDraft.showFaculty} onChange={(e) => setPrivacyDraft({ ...privacyDraft, showFaculty: e.target.checked })} />
                คณะ
              </label>
            </div>
          </section>

          <ProfileSecuritySection />
          <BlockedUsersSection />
          <AccountSettingsSection onSignOut={onSignOut} />
        </div>
      </div>

      {/* Mobile Sign Out Button (Desktop has sign out in sidebar & header banner) */}
      <button
        type="button"
        onClick={onSignOut}
        className="self-center rounded-full border border-border px-6 py-2.5 text-xs font-bold text-muted-foreground hover:text-foreground active:scale-95 sm:hidden"
      >
        ออกจากระบบ
      </button>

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
    </div>
  );
}

function TrackSearchModal({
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
          {searching && <li className="text-xs text-muted-foreground">กำลังค้นหา…</li>}
          {!searching && queryText.trim() && results.length === 0 && (
            <li className="text-xs text-muted-foreground">ไม่พบเพลง</li>
          )}
          {results.filter((track) => !excludeIds.includes(track.id)).map((track) => (
            <li key={track.id}>
              <button
                type="button"
                onClick={() => onSelect(track)}
                className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-muted"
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

              {searching && <p className="py-4 text-center text-xs text-muted-foreground">กำลังค้นหา…</p>}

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
