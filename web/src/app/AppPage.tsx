import { Suspense, lazy, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Users, Heart, MessageCircle, UserRound, MapPin, Moon, Sun, X, RotateCw, LogOut, Settings } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { currentUser, signOut, subscribe, rpc, type Principal } from './api';
import { AuthScreen } from './AuthScreen';
import { DiscoveryDeck } from './DiscoveryDeck';
import { LikesTab, type IncomingLike } from './LikesTab';
import { ChatTab, withRoomPreview, type Conversation, type RoomPreview } from './ChatTab';
import { ProfileTab, type MyProfile } from './ProfileTab';
import type { ThemeMode } from './ProfileSettingsSection';
import { PlacesTab } from './PlacesTab';
import { AppSidebar, type AppTab } from './AppSidebar';
import { findInstitutionByEmail, isAllowedInstitutionEmail } from './institutions.mjs';
import { isRoomClosed, profileImageUrl } from './shared';
import { subscribeRealtime } from './realtime';
import { startPresenceHeartbeat, useChatPresence } from './presence';
import { locationPermission, syncLocation, type LocationPermission } from './location';
import { needsProfileSetup } from './profileSetup';
import { FaceVerificationGate } from './FaceVerificationGate';
import { stopTrack } from './trackPreview';
import { LoadBoundary } from './LoadBoundary';
import { PlusModal } from './PlusModal';
import { PromotionsModal } from './PromotionsModal';
import {
  clearPendingPromo,
  extractPromoTokenFromSearch,
  readPendingPromo,
  savePendingPromo,
  subscribePromotionsOpen,
} from './promoApi';
import { FaceUpgradeBanner, MaintenanceScreen } from './SiteNotices';
import { applyClientResetIfNeeded, fetchSiteStatus, type SiteStatus } from './siteStatus';
import { webAnalyticsManager } from '../lib/analytics-manager';
import { syncGa4ConsentFromProfile, trackGa4PageView } from '../lib/ga4';

// Only first-time users need the setup wizard, so it loads on demand.
const ProfileSetupWizard = lazy(() => import('./ProfileSetupWizard').then((m) => ({ default: m.ProfileSetupWizard })));

function ProfileGateScreen({ failed, onRetry, onSignOut }: { failed: boolean; onRetry: () => void; onSignOut: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center text-foreground">
      <div className="flex max-w-xs flex-col items-center gap-4">
        <img src="/brand-icon.png" alt="CampusMate" width={56} height={56} className="size-14 rounded-2xl shadow-sm ring-1 ring-black/10" />
        {failed ? (
          <>
            <p className="text-lg font-black">โหลดข้อมูลไม่สำเร็จ</p>
            <p className="text-sm text-muted-foreground">ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง</p>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground"
            >
              <RotateCw size={16} /> ลองอีกครั้ง
            </button>
            <button type="button" onClick={onSignOut} className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
              <LogOut size={15} /> ออกจากระบบ
            </button>
          </>
        ) : (
          <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground" role="status">
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="h-4 w-28" />
          </p>
        )}
      </div>
    </div>
  );
}

type Tab = AppTab;

const THEME_STORAGE_KEY = 'campusmate_app_theme';

const TABS: { key: Tab; label: string; subtitle: string; icon: typeof Users }[] = [
  { key: 'home', label: 'หาเพื่อน', subtitle: 'ค้นหาเพื่อนร่วมกิจกรรมและทำความรู้จัก', icon: Users },
  { key: 'likes', label: 'ถูกใจ', subtitle: 'คนที่ส่งความรู้สึกดีๆ มาให้คุณ', icon: Heart },
  { key: 'chat', label: 'แชต', subtitle: 'กล่องข้อความสนทนาแบบเข้ารหัส E2EE', icon: MessageCircle },
  { key: 'places', label: 'กิจกรรม', subtitle: 'สถานที่จริงในวิทยาเขตและจุดนัดพบแนะนำ', icon: MapPin },
  { key: 'profile', label: 'โปรไฟล์', subtitle: 'ข้อมูลส่วนตัว รูปภาพ และการ์ดความสนใจของฉัน', icon: UserRound },
];

const SETTINGS_TAB_META: { key: Tab; label: string; subtitle: string; icon: typeof Users } = {
  key: 'settings',
  label: 'การตั้งค่า',
  subtitle: 'จัดการบัญชี การหาเพื่อน ศูนย์ความปลอดภัย 2FA และการแจ้งเตือน',
  icon: Settings,
};

function readInitialDarkMode(): boolean {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    if (saved === 'system' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
  } catch {}
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
}

function likePhoto(like?: IncomingLike) {
  const p = like?.profile;
  return profileImageUrl(p?.avatarUri || p?.photoURL || p?.gallery?.[0]);
}

export function AppPage() {
  const [user, setUser] = useState<Principal | null>(currentUser);
  const [blockedNotice, setBlockedNotice] = useState('');
  const [tab, setTab] = useState<Tab>('home');
  const [promotionsOpen, setPromotionsOpen] = useState(false);
  const [promoToken, setPromoToken] = useState<string | null>(null);
  const [likesCount, setLikesCount] = useState<number>(0);
  const [likePreview, setLikePreview] = useState<string | undefined>(undefined);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const roomPreviewsRef = useRef<Record<string, RoomPreview>>({});
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(readInitialDarkMode);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [profileSummary, setProfileSummary] = useState<MyProfile | null>(null);
  const [locationPerm, setLocationPerm] = useState<LocationPermission | null>(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [discoveryRefresh, setDiscoveryRefresh] = useState(0);
  // The app opens only after the profile is known, so a new or unfinished
  // profile goes to the setup wizard first, as in the phone app.
  const [profileStatus, setProfileStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [siteStatus, setSiteStatus] = useState<SiteStatus | null>(null);

  useEffect(() => subscribe(setUser), []);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetchSiteStatus()
        .then((next) => {
          if (!active) return;
          setSiteStatus(next);
          applyClientResetIfNeeded(next.webSystem);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const isTextField = (element: EventTarget | null) =>
      element instanceof HTMLElement &&
      (element.isContentEditable || element.matches('input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="password"], input[type="tel"], input[type="url"], input[type="number"], textarea'));
    const onFocusIn = (event: FocusEvent) => {
      if (isTextField(event.target)) setKeyboardOpen(true);
    };
    const onFocusOut = () => setKeyboardOpen(false);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
      } catch {}
      return next;
    });
  };

  const applyThemePreference = (mode: ThemeMode) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {}
    if (mode === 'dark') {
      setDarkMode(true);
    } else if (mode === 'light') {
      setDarkMode(false);
    } else {
      const prefersDark =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      setDarkMode(prefersDark);
    }
  };

  const allowedUser = Boolean(user && isAllowedInstitutionEmail(user.email));
  const authorizedUser = Boolean(allowedUser && user?.emailVerified);

  useEffect(() => {
    if (user && !allowedUser) {
      setBlockedNotice(
        `ไม่อนุญาตให้เข้าใช้งานด้วย ${user.email || 'บัญชีนี้'} — กรุณาใช้อีเมล @สถาบันที่เลือกได้เท่านั้น`,
      );
      void signOut();
    }
  }, [user, allowedUser]);

  const refreshBadges = useCallback(async () => {
    if (!user || !isAllowedInstitutionEmail(user.email) || !user.emailVerified) return;
    try {
      const [likesRes, chatsRes] = await Promise.all([
        rpc<{ pendingCount?: number; pendingLikes?: IncomingLike[] }>('getIncomingLikeSummary', {}).catch(() => null),
        rpc<{ conversations?: Conversation[] }>('listConversations', {}).catch(() => null),
      ]);
      if (typeof likesRes?.pendingCount === 'number') {
        setLikesCount(likesRes.pendingCount);
        setLikePreview(likePhoto(likesRes.pendingLikes?.find((like) => likePhoto(like))));
      }
      if (Array.isArray(chatsRes?.conversations)) {
        const rooms = chatsRes.conversations.map((room) => withRoomPreview(room, roomPreviewsRef.current[room.id]));
        setConversations(rooms);
        setUnreadCount(rooms.reduce((sum, c) => sum + (c.unreadCounts?.[user.uid] || 0), 0));
      }
    } catch {
      // Ignore background badge refresh errors
    }
  }, [user]);

  const userId = user?.uid;
  useEffect(() => {
    if (!authorizedUser || !userId) {
      setProfileSummary(null);
      setProfileStatus('loading');
      return;
    }
    let active = true;
    setProfileStatus((current) => (current === 'ready' ? current : 'loading'));
    rpc<{ profile?: MyProfile | null }>('getMyProfile', {})
      .then((res) => {
        if (!active) return;
        setProfileSummary(res?.profile ?? null);
        setProfileStatus('ready');
      })
      .catch(() => {
        if (active) setProfileStatus((current) => (current === 'ready' ? current : 'error'));
      });
    return () => {
      active = false;
    };
  }, [authorizedUser, userId, profileAttempt]);

  useEffect(() => {
    if (!authorizedUser) return;

    void refreshBadges();
    const interval = setInterval(() => {
      void refreshBadges();
    }, 30_000);
    const stopRealtime = subscribeRealtime((signal) => {
      if (signal.topic === 'conversations' || signal.topic === 'decisions' || signal.topic === 'resync') void refreshBadges();
    });
    return () => {
      clearInterval(interval);
      stopRealtime();
    };
  }, [authorizedUser, refreshBadges]);

  useEffect(() => {
    return subscribePromotionsOpen((token) => {
      setPromoToken(token ?? null);
      setPromotionsOpen(true);
    });
  }, []);

  // Persist any promo/referral query parameter immediately so it survives email login and first-time setup.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const token = extractPromoTokenFromSearch(window.location.search);
    if (!token) return;
    savePendingPromo(token);
    const params = new URLSearchParams(window.location.search);
    for (const key of ['promo', 'qr', 'cmqr', 'ref', 'd']) {
      params.delete(key);
    }
    const cleanSearch = params.toString();
    const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
  }, []);

  const canShowMainApp =
    authorizedUser &&
    siteStatus?.notice?.kind !== 'maintenance' &&
    profileStatus === 'ready' &&
    !needsProfileSetup(profileSummary);

  // Enable GA4 only after authenticated profile PDPA acceptance (unless opted out in Settings).
  useEffect(() => {
    if (profileStatus !== 'ready' || !profileSummary) return;
    const accepted = Boolean(
      (profileSummary as { consentAcceptedAt?: unknown }).consentAcceptedAt,
    );
    syncGa4ConsentFromProfile(accepted);
  }, [profileStatus, profileSummary]);

  useEffect(() => {
    if (!canShowMainApp) return;
    webAnalyticsManager.setScreen(tab);
    webAnalyticsManager.track('screen_view', { screen_name: tab }, tab);
    trackGa4PageView(`/app/${tab}`, `CampusMate · ${tab}`);
  }, [canShowMainApp, tab]);

  useEffect(() => {
    if (canShowMainApp && promotionsOpen) {
      webAnalyticsManager.track(
        'promo_modal_opened',
        { has_token: Boolean(promoToken) },
        tab,
      );
    }
  }, [canShowMainApp, promotionsOpen, promoToken, tab]);

  useEffect(() => {
    if (!canShowMainApp || typeof window === 'undefined') return;
    const urlToken = extractPromoTokenFromSearch(window.location.search);
    const token = urlToken || readPendingPromo();
    if (!token) return;
    clearPendingPromo();
    setPromoToken(token);
    setPromotionsOpen(true);
    if (urlToken) {
      const params = new URLSearchParams(window.location.search);
      for (const key of ['promo', 'qr', 'cmqr', 'ref', 'd']) {
        params.delete(key);
      }
      const cleanSearch = params.toString();
      const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [canShowMainApp]);

  // Online status: this tab reports itself while visible, like the phone app.
  useEffect(() => {
    if (!authorizedUser) return;
    return startPresenceHeartbeat();
  }, [authorizedUser]);

  const openRoomIds = useMemo(
    () => (conversations ?? []).filter((room) => !isRoomClosed(room)).map((room) => room.id),
    [conversations],
  );
  const chatPresence = useChatPresence(authorizedUser ? openRoomIds : []);

  // Location: refresh silently only when the browser already allows it and
  // the profile shares location; otherwise the deck offers a button.
  const profileLoaded = Boolean(profileSummary);
  const locationEnabled = profileSummary?.locationEnabled !== false;
  useEffect(() => {
    if (!authorizedUser || !profileLoaded || !user) return;
    let active = true;
    void locationPermission().then((perm) => {
      if (!active) return;
      setLocationPerm(perm);
      if (perm === 'granted' && locationEnabled) {
        void syncLocation(user.uid).then((result) => {
          if (active && result.saved) setDiscoveryRefresh((n) => n + 1);
        }).catch(() => undefined);
      }
    });
    return () => {
      active = false;
    };
  }, [authorizedUser, profileLoaded, locationEnabled, user]);

  const enableLocation = useCallback(async () => {
    if (!user || locationBusy) return;
    setLocationBusy(true);
    setLocationError('');
    try {
      const result = await syncLocation(user.uid, { enable: true });
      if (result.error) {
        setLocationError(result.error);
        setLocationPerm(await locationPermission());
        return;
      }
      setLocationPerm('granted');
      setProfileSummary((current) => (current ? { ...current, locationEnabled: true, latitude: result.latitude, longitude: result.longitude } : current));
      setDiscoveryRefresh((n) => n + 1);
    } catch {
      setLocationError('บันทึกตำแหน่งไม่สำเร็จ ลองอีกครั้ง');
    } finally {
      setLocationBusy(false);
    }
  }, [user, locationBusy]);

  const myAvatar = useMemo(
    () =>
      profileImageUrl(
        profileSummary?.avatarUri ||
          profileSummary?.photoURL ||
          profileSummary?.avatarUrl ||
          profileSummary?.gallery?.[0],
      ),
    [profileSummary],
  );

  // Each page opens at its top, on the desktop column and the phone window alike.
  const mainScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [tab]);

  const navigate = useCallback(
    (next: Tab) => {
      stopTrack();
      setTab(next);
      void refreshBadges();
    },
    [refreshBadges],
  );

  const handleRoomPreview = useCallback((roomId: string, preview: RoomPreview) => {
    roomPreviewsRef.current[roomId] = preview;
    setConversations((current) =>
      current?.map((room) => (room.id === roomId ? withRoomPreview(room, preview) : room)) ?? current,
    );
  }, []);

  const openRoom = useCallback(
    (roomId: string | null) => {
      setActiveRoomId(roomId);
      setTab('chat');
      if (roomId && user) {
        setConversations((current) =>
          current?.map((room) =>
            room.id === roomId && room.unreadCounts?.[user.uid]
              ? { ...room, unreadCounts: { ...room.unreadCounts, [user.uid]: 0 } }
              : room,
          ) ?? current,
        );
      }
    },
    [user],
  );

  if (!user || !allowedUser || !user.emailVerified) {
    return (
      <AuthScreen
        pendingUser={allowedUser && user && !user.emailVerified ? user : null}
        blockedNotice={blockedNotice}
        onClearBlockedNotice={() => setBlockedNotice('')}
      />
    );
  }

  const maintenanceNotice = siteStatus?.notice?.kind === 'maintenance' ? siteStatus.notice : null;
  if (maintenanceNotice && user.role !== 'admin') {
    return <MaintenanceScreen notice={maintenanceNotice} isAdmin={false} onContinue={() => undefined} />;
  }

  if (profileStatus !== 'ready') {
    return (
      <ProfileGateScreen
        failed={profileStatus === 'error'}
        onRetry={() => setProfileAttempt((n) => n + 1)}
        onSignOut={() => void signOut()}
      />
    );
  }

  // First sign-up, or a profile still missing its name, age or main photo.
  if (needsProfileSetup(profileSummary)) {
    return (
      <LoadBoundary
        fallback={<ProfileGateScreen failed onRetry={() => window.location.reload()} onSignOut={() => void signOut()} />}
      >
        <Suspense fallback={<ProfileGateScreen failed={false} onRetry={() => undefined} onSignOut={() => void signOut()} />}>
          <ProfileSetupWizard
            user={user}
            initialProfile={profileSummary ?? {}}
            onComplete={(profile) => {
              clearPendingPromo();
              setProfileSummary(profile);
              setTab('home');
              setDiscoveryRefresh((n) => n + 1);
            }}
            onSignOut={() => void signOut()}
          />
        </Suspense>
      </LoadBoundary>
    );
  }

  const activeTabMeta = tab === 'settings' ? SETTINGS_TAB_META : TABS.find((t) => t.key === tab) || TABS[0];
  const institution = findInstitutionByEmail(user.email);
  const displayTitle =
    profileSummary?.nickname || profileSummary?.name || user.email.split('@')[0] || 'นักศึกษา';
  const sidebarSubtitle = [profileSummary?.faculty, institution?.shortName].filter(Boolean).join(' · ') || 'โปรไฟล์ของฉัน';
  const showDesktopTitleBar = tab === 'likes' || tab === 'places' || tab === 'profile' || tab === 'settings';

  return (
    <>
      <FaceUpgradeBanner system={siteStatus?.webSystem} needsVerification={!profileSummary?.isFaceVerified} avatarUri={profileSummary?.avatarUri} />
      <FaceVerificationGate profile={profileSummary ?? {}} onProfileChange={setProfileSummary} onSignOut={() => void signOut()}>
      {maintenanceNotice && <p role="status" className="fixed inset-x-0 bottom-0 z-[90] bg-destructive px-4 py-2 text-center text-xs font-bold text-white">โหมดปรับปรุงเปิดอยู่ ผู้ใช้ทั่วไปจะเห็นหน้าปิดปรับปรุง</p>}
      <div className="flex min-h-(--cm-app-h) bg-background font-sans text-foreground selection:bg-primary/20 selection:text-primary md:h-(--cm-app-h) md:overflow-hidden">
        <AppSidebar
          userId={user.uid}
          displayTitle={displayTitle}
          subtitle={sidebarSubtitle}
          avatar={myAvatar}
          isFaceVerified={profileSummary?.isFaceVerified}
          conversations={conversations}
          likesCount={likesCount}
          likePreview={likePreview}
          activeTab={tab}
          activeRoomId={activeRoomId}
          darkMode={darkMode}
          onNavigate={navigate}
          onOpenRoom={openRoom}
          onToggleTheme={toggleTheme}
          onSignOut={() => void signOut()}
          onConversationsRefresh={() => void refreshBadges()}
          presence={chatPresence}
        />

        {/* Main area */}
        <div ref={mainScrollRef} className="flex min-w-0 flex-1 flex-col md:h-(--cm-app-h) md:overflow-y-auto md:scrollbar-subtle">
          {/* Mobile Top Header (< md) */}
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border/80 bg-card/85 px-4 py-3 pt-[calc(env(safe-area-inset-top)+8px)] backdrop-blur-xl transition-colors md:hidden">
            <div className="flex items-center gap-2.5">
              <img
                src="/brand-icon.png"
                alt="CampusMate"
                width={36}
                height={36}
                className="size-9 rounded-xl shadow-xs ring-1 ring-black/10"
              />
              <div>
                <h1 className="text-base font-extrabold leading-none tracking-tight text-foreground">CampusMate</h1>
                <span className="text-[11px] font-semibold text-muted-foreground">{activeTabMeta.label}</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {tab === 'home' && likesCount > 0 && (
                <button
                  type="button"
                  onClick={() => navigate('likes')}
                  className="flex items-center gap-1.5 rounded-full border border-coral/20 bg-coral/10 px-3 py-1 text-xs font-bold text-coral transition hover:bg-coral/15 active:scale-95"
                  aria-label={`มี ${likesCount} คนถูกใจคุณ`}
                >
                  <Heart size={13} className="fill-current" />
                  <span>{likesCount} ถูกใจ</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={darkMode ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
                className="grid size-8 place-items-center rounded-full border border-border bg-background/70 text-muted-foreground hover:text-foreground"
              >
                {darkMode ? <Sun size={15} /> : <Moon size={15} />}
              </button>
              <button
                type="button"
                onClick={() => navigate(tab === 'settings' ? 'profile' : 'settings')}
                aria-label="การตั้งค่า"
                title="การตั้งค่า"
                className={`grid size-8 place-items-center rounded-full border transition ${
                  tab === 'settings'
                    ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                    : 'border-border bg-background/70 text-muted-foreground hover:text-foreground'
                }`}
              >
                <Settings size={15} />
              </button>
            </div>
          </header>

          {/* Desktop title bar for the secondary pages (>= md) */}
          {showDesktopTitleBar && (
            <header className="sticky top-0 z-20 hidden h-16 shrink-0 items-center justify-between gap-4 border-b border-border/70 bg-card/80 px-6 backdrop-blur-xl md:flex lg:px-8">
              <div className="min-w-0">
                <h1 className="text-base font-black leading-tight tracking-tight text-foreground">{activeTabMeta.label}</h1>
                <p className="truncate text-xs text-muted-foreground">{activeTabMeta.subtitle}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {tab === 'profile' && (
                  <button
                    type="button"
                    onClick={() => navigate('settings')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted active:scale-95"
                  >
                    <Settings size={14} />
                    การตั้งค่า
                  </button>
                )}
                {tab === 'settings' && (
                  <button
                    type="button"
                    onClick={() => navigate('profile')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted active:scale-95"
                  >
                    <UserRound size={14} />
                    โปรไฟล์ของฉัน
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate('home')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted active:scale-95"
                >
                  <X size={14} />
                  กลับไปหาเพื่อน
                </button>
              </div>
            </header>
          )}

          <main className="flex min-h-0 flex-1 flex-col pb-[calc(env(safe-area-inset-bottom)+88px)] md:pb-0">
            {/* Stays mounted so the queue and rewind history survive a trip to chat. */}
            <DiscoveryDeck
              user={user}
              myAvatar={myAvatar}
              active={tab === 'home'}
              refreshKey={discoveryRefresh}
              location={{
                permission: locationPerm,
                enabled: locationEnabled,
                busy: locationBusy,
                error: locationError,
                onEnable: () => void enableLocation(),
              }}
              onOpenChat={(conversationId) => openRoom(conversationId ?? null)}
              onActionComplete={() => void refreshBadges()}
            />
            {tab === 'likes' && (
              <LikesTab
                myAvatar={myAvatar}
                onNavigateToChat={(conversationId) => {
                  void refreshBadges();
                  openRoom(conversationId ?? null);
                }}
                onFindFriends={() => navigate('home')}
                onLikesChanged={() => void refreshBadges()}
              />
            )}
            {tab === 'chat' && (
              <ChatTab
                userId={user.uid}
                myProfile={
                  profileSummary
                    ? {
                        id: user.uid,
                        nickname: profileSummary.nickname,
                        name: profileSummary.name,
                        avatarUri: myAvatar,
                      }
                    : undefined
                }
                activeRoomId={activeRoomId}
                onActiveRoomChange={setActiveRoomId}
                onBadgesRefresh={() => void refreshBadges()}
                onRoomPreview={handleRoomPreview}
                presence={chatPresence}
              />
            )}
            {tab === 'places' && (
              <PlacesTab
                userPosition={
                  typeof profileSummary?.latitude === 'number' && typeof profileSummary?.longitude === 'number' && profileSummary.locationEnabled !== false
                    ? { latitude: profileSummary.latitude, longitude: profileSummary.longitude }
                    : null
                }
                locationPermission={locationPerm}
                locationBusy={locationBusy}
                locationError={locationError}
                onEnableLocation={() => void enableLocation()}
              />
            )}
            {(tab === 'profile' || tab === 'settings') && (
              <ProfileTab
                userId={user.uid}
                email={user.email}
                emailVerified={user.emailVerified}
                view={tab === 'settings' ? 'settings' : 'profile'}
                onOpenSettings={() => navigate('settings')}
                onBackToProfile={() => navigate('profile')}
                onSignOut={() => void signOut()}
                onProfileSync={setProfileSummary}
                onOpenLikes={() => navigate('likes')}
                onOpenChat={() => openRoom(null)}
                onThemeChange={applyThemePreference}
              />
            )}
          </main>
        </div>

        <PlusModal />
        <PromotionsModal
          open={promotionsOpen}
          initialQrToken={promoToken}
          onClose={() => {
            setPromotionsOpen(false);
            setPromoToken(null);
          }}
        />

        {/* Mobile Floating Glass Tab Bar (< md), same as the phone app */}
        <nav
          className={`pointer-events-none fixed inset-x-0 bottom-4 z-40 mx-auto w-[calc(100%-2rem)] max-w-sm transition-transform duration-200 md:hidden ${keyboardOpen || (tab === 'chat' && activeRoomId) ? 'translate-y-[calc(100%+2rem)]' : ''}`}
          aria-label="แถบนำทางหลัก"
        >
          <div className="pointer-events-auto relative flex items-center justify-around rounded-full border border-white/60 bg-card/85 p-1.5 shadow-[0_8px_32px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:border-white/10 dark:bg-[#26221E]/85 dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
            {TABS.map(({ key, label, icon: Icon }) => {
              const active = tab === key;
              const badge = key === 'likes' ? likesCount : key === 'chat' ? unreadCount : 0;

              return (
                <button
                  key={key}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    if (key === 'chat') setActiveRoomId(null);
                    navigate(key);
                  }}
                  className={`relative flex flex-1 flex-col items-center justify-center rounded-full py-1.5 transition-all duration-200 active:scale-95 ${
                    active
                      ? 'bg-primary/10 font-bold text-primary dark:bg-primary/20'
                      : 'font-medium text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <div className="relative">
                    <Icon size={22} className={active ? 'stroke-[2.5]' : 'stroke-2'} />
                    {badge > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[10px] font-bold text-white shadow-xs">
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </div>
                  <span className="mt-0.5 text-[11px] leading-tight">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
      </FaceVerificationGate>
    </>
  );
}
