import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Users,
  Heart,
  MessageCircle,
  UserRound,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Moon,
  Sun,
  ShieldCheck,
  GraduationCap,
} from 'lucide-react';
import { currentUser, signOut, subscribe, rpc, type Principal } from './api';
import { AuthScreen } from './AuthScreen';
import { DiscoveryDeck } from './DiscoveryDeck';
import { LikesTab } from './LikesTab';
import { ChatTab } from './ChatTab';
import { ProfileTab, type MyProfile } from './ProfileTab';
import { PlacesTab } from './PlacesTab';
import { findInstitutionByEmail, isAllowedInstitutionEmail } from './institutions.mjs';
import { profileImageUrl } from './shared';
import { subscribeRealtime } from './realtime';

type Tab = 'home' | 'likes' | 'chat' | 'places' | 'profile';

const THEME_STORAGE_KEY = 'campusmate_app_theme';
const SIDEBAR_STORAGE_KEY = 'campusmate_app_sidebar_collapsed';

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

function readInitialSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function AppPage() {
  const [user, setUser] = useState<Principal | null>(currentUser);
  const [blockedNotice, setBlockedNotice] = useState('');
  const [tab, setTab] = useState<Tab>('home');
  const [likesCount, setLikesCount] = useState<number>(0);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readInitialSidebarCollapsed);
  const [darkMode, setDarkMode] = useState<boolean>(readInitialDarkMode);
  const [profileSummary, setProfileSummary] = useState<MyProfile | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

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

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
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
      const likesRes = await rpc<{ pendingCount?: number }>('getIncomingLikeSummary', {}).catch(() => null);
      if (typeof likesRes?.pendingCount === 'number') {
        setLikesCount(likesRes.pendingCount);
      }

      const chatsRes = await rpc<{ conversations?: Array<{ unreadCounts?: Record<string, number> }> }>(
        'listConversations',
        {},
      ).catch(() => null);

      if (Array.isArray(chatsRes?.conversations)) {
        const totalUnread = chatsRes.conversations.reduce((sum, c) => {
          return sum + (c.unreadCounts?.[user.uid] || 0);
        }, 0);
        setUnreadCount(totalUnread);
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

  const sidebarAvatar = useMemo(
    () =>
      profileImageUrl(
        profileSummary?.avatarUri ||
          profileSummary?.photoURL ||
          profileSummary?.avatarUrl ||
          profileSummary?.gallery?.[0],
      ),
    [profileSummary],
  );

  useEffect(() => {
    setAvatarFailed(false);
  }, [sidebarAvatar]);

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

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground font-sans selection:bg-primary/20 selection:text-primary md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="แถบนำทางหลักบนคอมพิวเตอร์"
        className={`hidden md:flex md:sticky md:top-0 md:h-dvh shrink-0 flex-col border-r border-border/80 bg-card/90 backdrop-blur-xl transition-[width] duration-200 ${
          sidebarCollapsed ? 'md:w-[78px]' : 'md:w-64 lg:w-[272px]'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-border/70 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <div className={`flex items-center gap-2.5 min-w-0 ${sidebarCollapsed ? 'justify-center' : ''}`}>
            <img
              src="/brand-icon.png"
              alt="CampusMate"
              width={36}
              height={36}
              className="size-9 shrink-0 rounded-xl shadow-xs ring-1 ring-black/10"
            />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-black tracking-tight text-foreground leading-none">
                  CampusMate
                </p>
                <p className="mt-1 truncate text-[11px] font-semibold text-muted-foreground leading-none">
                  {institution ? institution.shortName : 'ชุมชนนักศึกษา'}
                </p>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="ย่อแถบด้านข้าง"
              title="ย่อแถบด้านข้าง"
              className="grid size-8 shrink-0 place-items-center rounded-xl text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <PanelLeftClose size={18} />
            </button>
          )}
        </div>

        {sidebarCollapsed && (
          <div className="flex justify-center pt-3">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="ขยายแถบด้านข้าง"
              title="ขยายแถบด้านข้าง"
              className="grid size-9 place-items-center rounded-xl text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <PanelLeftOpen size={18} />
            </button>
          </div>
        )}

        {/* Vertical Navigation */}
        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4 scrollbar-subtle" aria-label="เมนูหลัก">
          {!sidebarCollapsed && (
            <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              เมนูหลัก
            </p>
          )}
          {TABS.map(({ key, label, icon: Icon }) => {
            const active = tab === key;
            const badge = key === 'likes' ? likesCount : key === 'chat' ? unreadCount : 0;

            return (
              <button
                key={key}
                type="button"
                title={sidebarCollapsed ? label : undefined}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setTab(key);
                  void refreshBadges();
                }}
                className={`group relative flex w-full items-center rounded-2xl transition-all duration-150 active:scale-[0.99] ${
                  sidebarCollapsed ? 'justify-center px-0 py-3' : 'justify-between gap-3 px-3.5 py-2.5'
                } ${
                  active
                    ? 'bg-primary/12 text-primary font-bold ring-1 ring-primary/15'
                    : 'text-muted-foreground font-semibold hover:bg-muted/70 hover:text-foreground'
                }`}
              >
                <div className={`flex items-center gap-3 min-w-0 ${sidebarCollapsed ? 'justify-center' : ''}`}>
                  <div className="relative shrink-0">
                    <Icon size={20} className={active ? 'stroke-[2.4]' : 'stroke-2'} />
                    {sidebarCollapsed && badge > 0 && (
                      <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[9px] font-bold text-white shadow-xs">
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </div>
                  {!sidebarCollapsed && <span className="truncate text-sm">{label}</span>}
                </div>
                {!sidebarCollapsed && badge > 0 && (
                  <span
                    className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white shadow-2xs ${
                      key === 'likes' ? 'bg-coral' : 'bg-primary'
                    }`}
                  >
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </button>
            );
          })}

          {/* Contextual Incoming Likes Spotlight */}
          {!sidebarCollapsed && likesCount > 0 && tab !== 'likes' && (
            <button
              type="button"
              onClick={() => setTab('likes')}
              className="mt-4 flex w-full flex-col gap-1 rounded-2xl border border-coral/25 bg-coral-soft/70 p-3.5 text-left transition hover:bg-coral-soft active:scale-[0.99]"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-coral">
                  <Heart size={14} className="fill-current" />
                  มีคนถูกใจคุณ!
                </span>
                <span className="rounded-full bg-coral px-2 py-0.5 text-[10px] font-bold text-white">
                  {likesCount}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-foreground/80">
                เปิดดูคนที่ส่งความรู้สึกถึงคุณและเลือกแมตช์ได้เลย
              </p>
            </button>
          )}
        </nav>

        {/* Sidebar Bottom Profile & Controls */}
        <div className="shrink-0 space-y-2 border-t border-border/70 p-3">
          <button
            type="button"
            onClick={() => setTab('profile')}
            title={sidebarCollapsed ? `${displayTitle} (${user.email})` : undefined}
            className={`flex w-full items-center gap-2.5 rounded-2xl border border-border/70 bg-background/70 p-2 text-left transition hover:bg-muted/70 ${
              sidebarCollapsed ? 'justify-center' : ''
            }`}
          >
            <div className="relative shrink-0">
              <div className="size-9 overflow-hidden rounded-full bg-muted">
                {sidebarAvatar && !avatarFailed ? (
                  <img
                    src={sidebarAvatar}
                    alt=""
                    onError={() => setAvatarFailed(true)}
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center text-xs font-black text-muted-foreground">
                    {displayTitle.slice(0, 1).toUpperCase()}
                  </div>
                )}
              </div>
              {profileSummary?.isFaceVerified && (
                <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-primary p-0.5 text-white shadow">
                  <ShieldCheck size={10} />
                </span>
              )}
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-foreground">{displayTitle}</p>
                <p className="truncate text-[10px] text-muted-foreground">
                  {profileSummary?.faculty || user.email}
                </p>
              </div>
            )}
          </button>

          <div className={`flex gap-1.5 ${sidebarCollapsed ? 'flex-col' : 'flex-row'}`}>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={darkMode ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
              title={darkMode ? 'โหมดสว่าง' : 'โหมดมืด'}
              className={`flex items-center justify-center gap-1.5 rounded-xl border border-border/80 bg-background/60 px-2.5 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground ${
                sidebarCollapsed ? 'w-full' : 'flex-1'
              }`}
            >
              {darkMode ? <Sun size={15} /> : <Moon size={15} />}
              {!sidebarCollapsed && <span>{darkMode ? 'สว่าง' : 'มืด'}</span>}
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="ออกจากระบบ"
              title="ออกจากระบบ"
              className={`flex items-center justify-center gap-1.5 rounded-xl border border-border/80 bg-background/60 px-2.5 py-2 text-xs font-semibold text-muted-foreground transition hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive ${
                sidebarCollapsed ? 'w-full' : 'flex-1'
              }`}
            >
              <LogOut size={15} />
              {!sidebarCollapsed && <span>ออก</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Right Content Panel */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Header (< md) */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border/80 bg-card/85 px-4 py-3 backdrop-blur-xl pt-[calc(env(safe-area-inset-top)+8px)] transition-colors md:hidden">
          <div className="flex items-center gap-2.5">
            <img
              src="/brand-icon.png"
              alt="CampusMate"
              width={36}
              height={36}
              className="size-9 rounded-xl shadow-xs ring-1 ring-black/10"
            />
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-foreground leading-none">
                CampusMate
              </h1>
              <span className="text-[11px] font-semibold text-muted-foreground">
                {activeTabMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {tab === 'home' && likesCount > 0 && (
              <button
                type="button"
                onClick={() => setTab('likes')}
                className="flex items-center gap-1.5 rounded-full bg-coral/10 border border-coral/20 px-3 py-1 text-xs font-bold text-coral transition active:scale-95 hover:bg-coral/15"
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

        {/* Desktop Workspace Top Bar (>= md) */}
        <header className="hidden md:flex sticky top-0 z-20 h-16 shrink-0 items-center justify-between gap-4 border-b border-border/70 bg-card/80 px-6 lg:px-8 backdrop-blur-xl">
          <div className="min-w-0">
            <h1 className="text-base font-black tracking-tight text-foreground leading-tight">
              {activeTabMeta.label}
            </h1>
            <p className="truncate text-xs text-muted-foreground">
              {activeTabMeta.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {likesCount > 0 && tab !== 'likes' && (
              <button
                type="button"
                onClick={() => setTab('likes')}
                className="inline-flex items-center gap-1.5 rounded-full border border-coral/25 bg-coral-soft px-3 py-1.5 text-xs font-bold text-coral transition hover:opacity-90 active:scale-95"
              >
                <Heart size={13} className="fill-current" />
                <span>{likesCount} ถูกใจ</span>
              </button>
            )}
            {unreadCount > 0 && tab !== 'chat' && (
              <button
                type="button"
                onClick={() => setTab('chat')}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/15 active:scale-95"
              >
                <MessageCircle size={13} />
                <span>{unreadCount} ข้อความใหม่</span>
              </button>
            )}
            <div className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background/70 px-3 py-1 text-[11px] font-semibold text-muted-foreground">
              <GraduationCap size={13} className="text-primary" />
              <span className="max-w-[200px] truncate">{user.email}</span>
            </div>
          </div>
        </header>

        {/* Main Content Canvas */}
        <main className="flex min-h-0 flex-1 flex-col pb-[calc(env(safe-area-inset-bottom)+88px)] md:pb-0">
          {tab === 'home' && (
            <DiscoveryDeck
              user={user}
              onOpenLikes={() => setTab('likes')}
              onOpenChat={() => setTab('chat')}
              onActionComplete={() => void refreshBadges()}
            />
          )}
          {tab === 'likes' && (
            <LikesTab
              onNavigateToChat={() => {
                void refreshBadges();
                setTab('chat');
              }}
              onLikesChanged={() => void refreshBadges()}
            />
          )}
          {tab === 'chat' && (
            <ChatTab userId={user.uid} onBadgesRefresh={() => void refreshBadges()} />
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

      {/* Mobile Floating Glass Tab Bar (< md) */}
      <nav
        className="fixed inset-x-0 bottom-4 z-40 mx-auto w-[calc(100%-2rem)] max-w-sm pointer-events-none md:hidden"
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
                  setTab(key);
                  void refreshBadges();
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
