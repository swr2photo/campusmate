import { useEffect, useState, useCallback, useMemo } from 'react';
import { Users, Heart, MessageCircle, UserRound, MapPin, Moon, Sun, X } from 'lucide-react';
import { currentUser, signOut, subscribe, rpc, type Principal } from './api';
import { AuthScreen } from './AuthScreen';
import { DiscoveryDeck } from './DiscoveryDeck';
import { LikesTab, type IncomingLike } from './LikesTab';
import { ChatTab, type Conversation } from './ChatTab';
import { ProfileTab, type MyProfile } from './ProfileTab';
import { PlacesTab } from './PlacesTab';
import { AppSidebar, type AppTab } from './AppSidebar';
import { findInstitutionByEmail, isAllowedInstitutionEmail } from './institutions.mjs';
import { profileImageUrl } from './shared';
import { subscribeRealtime } from './realtime';

type Tab = AppTab;

const THEME_STORAGE_KEY = 'campusmate_app_theme';

const TABS: { key: Tab; label: string; subtitle: string; icon: typeof Users }[] = [
  { key: 'home', label: 'หาเพื่อน', subtitle: 'ค้นหาเพื่อนร่วมกิจกรรมและทำความรู้จัก', icon: Users },
  { key: 'likes', label: 'ถูกใจ', subtitle: 'คนที่ส่งความรู้สึกดีๆ มาให้คุณ', icon: Heart },
  { key: 'chat', label: 'แชต', subtitle: 'กล่องข้อความสนทนาแบบเข้ารหัส E2EE', icon: MessageCircle },
  { key: 'places', label: 'กิจกรรม', subtitle: 'สถานที่จริงในวิทยาเขตและจุดนัดพบแนะนำ', icon: MapPin },
  { key: 'profile', label: 'โปรไฟล์', subtitle: 'ข้อมูลส่วนตัว การ์ดความสนใจ และความปลอดภัย 2FA', icon: UserRound },
];

function readInitialDarkMode(): boolean {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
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
  const [likesCount, setLikesCount] = useState<number>(0);
  const [likePreview, setLikePreview] = useState<string | undefined>(undefined);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(readInitialDarkMode);
  const [profileSummary, setProfileSummary] = useState<MyProfile | null>(null);

  useEffect(() => subscribe(setUser), []);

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
        const rooms = chatsRes.conversations;
        setConversations(rooms);
        setUnreadCount(rooms.reduce((sum, c) => sum + (c.unreadCounts?.[user.uid] || 0), 0));
      }
    } catch {
      // Ignore background badge refresh errors
    }
  }, [user]);

  useEffect(() => {
    if (!authorizedUser) {
      setProfileSummary(null);
      return;
    }
    let active = true;
    rpc<{ profile?: MyProfile | null }>('getMyProfile', {})
      .then((res) => {
        if (active && res?.profile) setProfileSummary(res.profile);
      })
      .catch(() => {});

    void refreshBadges();
    const interval = setInterval(() => {
      void refreshBadges();
    }, 30_000);
    const stopRealtime = subscribeRealtime((signal) => {
      if (signal.topic === 'conversations' || signal.topic === 'decisions' || signal.topic === 'resync') void refreshBadges();
    });
    return () => {
      active = false;
      clearInterval(interval);
      stopRealtime();
    };
  }, [authorizedUser, refreshBadges]);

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

  const navigate = useCallback(
    (next: Tab) => {
      setTab(next);
      void refreshBadges();
    },
    [refreshBadges],
  );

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

  const activeTabMeta = TABS.find((t) => t.key === tab) || TABS[0];
  const institution = findInstitutionByEmail(user.email);
  const displayTitle =
    profileSummary?.nickname || profileSummary?.name || user.email.split('@')[0] || 'นักศึกษา';
  const sidebarSubtitle = [profileSummary?.faculty, institution?.shortName].filter(Boolean).join(' · ') || 'โปรไฟล์ของฉัน';
  const showDesktopTitleBar = tab === 'likes' || tab === 'places' || tab === 'profile';

  return (
    <div className="flex min-h-dvh bg-background font-sans text-foreground selection:bg-primary/20 selection:text-primary md:h-dvh md:overflow-hidden">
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
      />

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col md:h-dvh md:overflow-y-auto md:scrollbar-subtle">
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
          </div>
        </header>

        {/* Desktop title bar for the secondary pages (>= md) */}
        {showDesktopTitleBar && (
          <header className="sticky top-0 z-20 hidden h-16 shrink-0 items-center justify-between gap-4 border-b border-border/70 bg-card/80 px-6 backdrop-blur-xl md:flex lg:px-8">
            <div className="min-w-0">
              <h1 className="text-base font-black leading-tight tracking-tight text-foreground">{activeTabMeta.label}</h1>
              <p className="truncate text-xs text-muted-foreground">{activeTabMeta.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('home')}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted active:scale-95"
            >
              <X size={14} />
              กลับไปหาเพื่อน
            </button>
          </header>
        )}

        <main className="flex min-h-0 flex-1 flex-col pb-[calc(env(safe-area-inset-bottom)+88px)] md:pb-0">
          {/* Stays mounted so the queue and rewind history survive a trip to chat. */}
          <DiscoveryDeck
            user={user}
            myAvatar={myAvatar}
            active={tab === 'home'}
            onOpenChat={(conversationId) => openRoom(conversationId ?? null)}
            onActionComplete={() => void refreshBadges()}
          />
          {tab === 'likes' && (
            <LikesTab
              onNavigateToChat={() => {
                void refreshBadges();
                openRoom(null);
              }}
              onLikesChanged={() => void refreshBadges()}
            />
          )}
          {tab === 'chat' && (
            <ChatTab
              userId={user.uid}
              activeRoomId={activeRoomId}
              onActiveRoomChange={setActiveRoomId}
              onBadgesRefresh={() => void refreshBadges()}
            />
          )}
          {tab === 'places' && <PlacesTab />}
          {tab === 'profile' && (
            <ProfileTab
              userId={user.uid}
              email={user.email}
              emailVerified={user.emailVerified}
              onSignOut={() => void signOut()}
              onProfileSync={setProfileSummary}
            />
          )}
        </main>
      </div>

      {/* Mobile Floating Glass Tab Bar (< md), same as the phone app */}
      <nav
        className="pointer-events-none fixed inset-x-0 bottom-4 z-40 mx-auto w-[calc(100%-2rem)] max-w-sm md:hidden"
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
  );
}
