import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, signOut, type User } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { LayoutDashboard, Flag, Users, Settings, History, ShieldCheck, LogOut, RefreshCw, Search, ChevronRight, Mail, CheckCircle2, Bell, PanelLeftClose, PanelLeftOpen, MapPin, Sparkles, Activity, Menu, X, AlertTriangle, User as UserIcon, Gauge, MessageSquareWarning, Apple, QrCode, ChevronDown, type LucideIcon } from 'lucide-react';
import { AdminPromotions } from './admin-promotions';
import { auth } from './lib/firebase';
import { RUST_ADMIN, rustAdmin } from './lib/rust-admin';
import { AdminMfaDialog } from './admin-mfa';
import { AdminSecurityPanel } from './admin-security-panel';
import type { AdminMfaState } from './lib/admin-auth';
import './admin.css';
import {FeatureTesterPicker} from './admin-user-picker';
import {UserDirectory} from './admin-users';
import {AdminUserModal} from './admin-user-modal';
import {AdminNotifications} from './admin-notifications';
import {AdvancedSettings} from './admin-settings';
import { AdminReportDetails } from './admin-report-details';
import { ReportMedia } from './report-media';
import { AdminSpots } from './admin-spots';
import { AdminParties } from './admin-parties';
import { AdminMetrics } from './admin-observability';
import { AdminServiceStatus } from './admin-service-status';
import { AdminFeedback } from './admin-feedback';
import { AdminWaitlist } from './admin-waitlist';
import { AdminEmails } from './admin-emails';
import { AdminIdentityReviews } from './admin-identity-reviews';
import { AdminAnalyticsStack } from './admin-analytics-stack';
import { AdminPlusFeaturesPanel } from './admin-plus-features';
import { AdminAuditLog } from './admin-audit';
import { EChart } from './components/EChart';

type Row = Record<string, any>;
const invoke=httpsCallable(getFunctions(auth.app,'asia-southeast1'),'adminConsole');
const rawApi = async (op: string, data: Row = {}) => {
  if (RUST_ADMIN) {
    try {
      return (await rustAdmin.console(op, data)) as Row;
    } catch (err: any) {
      const msg = String(err?.message || '');
      const code = String(err?.code || '');
      if (msg.includes('คำสั่งไม่รองรับ') || code === 'invalid-argument') {
        try {
          return ((await invoke({ op, ...data })).data) as Row;
        } catch {
          // rethrow original error
        }
      }
      throw err;
    }
  }
  return (await invoke({ op, ...data })).data as Row;
};
const directoryCache = new Map<string, Row>();
const rememberDirectoryRows = (rows: any) => {
  if (!Array.isArray(rows)) return;
  for (const r of rows) {
    if (r?.uid) directoryCache.set(String(r.uid), r);
  }
};
const findInDirectoryCache = (term: string): Row | undefined => {
  const q = term.trim().toLowerCase();
  if (!q) return undefined;
  if (directoryCache.has(term.trim())) return directoryCache.get(term.trim());
  for (const r of directoryCache.values()) {
    if (
      String(r.uid || '').toLowerCase() === q ||
      String(r.email || '').toLowerCase() === q ||
      String(r.studentId || '').toLowerCase() === q ||
      String(r.name || '').toLowerCase() === q
    ) {
      return r;
    }
  }
  return undefined;
};
const buildFallbackAccount = (uid: string, dirRow?: Row, preview?: Row): Row => {
  const acct = preview?.account && !preview.account.missing ? preview.account : {};
  const details = acct.details && typeof acct.details === 'object' ? acct.details : {};
  const email = String(acct.email || dirRow?.email || '');
  const emailVerified = Boolean(acct.emailVerified ?? dirRow?.emailVerified);
  const disabled = Boolean(acct.disabled ?? dirRow?.disabled);
  const isAdmin = Boolean(acct.isAdmin ?? dirRow?.isAdmin);
  const hasProfile = Boolean(acct.name || details.name || dirRow?.name || dirRow?.profileExists);
  return {
    uid,
    email,
    emailVerified,
    disabled,
    isAdmin,
    isSuperAdmin: email === '6710210317@psu.ac.th' || email === 'doralaikon.th@gmail.com',
    createdAt: details.createdAt || dirRow?.createdAt || null,
    lastSignIn: dirRow?.lastSignIn || null,
    name: acct.name || dirRow?.name || '',
    nickname: details.nickname || dirRow?.nickname || '',
    avatarUrl: acct.avatarUrl || dirRow?.avatarUrl || '',
    avatarRevision: 0,
    providers: ['password'],
    profile: { ...details, ...(dirRow?.faculty ? { faculty: dirRow.faculty } : {}), ...(dirRow?.studentId ? { studentId: dirRow.studentId } : {}) },
    profileExists: hasProfile,
    publicProfileExists: hasProfile,
    isFaceVerified: Boolean(dirRow?.isFaceVerified),
    faceVerificationStatus: dirRow?.isFaceVerified ? 'verified' : 'unverified',
    faceMatchScore: dirRow?.faceMatchScore ?? null,
    auditLogs: [],
    faceSessions: [],
    membership: {},
    visibility: { mode: 'public' },
    stats: {
      reportsMade: 0,
      reportsReceived: 0,
      conversations: preview?.conversations ?? 0,
      auditLogsCount: 0,
      faceSessionsCount: 0,
    },
    restriction: { suspended: disabled },
    emails: { verificationStatus: emailVerified ? 'verified' : 'pending' },
  };
};
const api=async(op:string,data:Row={}):Promise<Row>=>{
  if(op==='users'){
    const res=await rawApi(op,data);
    rememberDirectoryRows(res?.rows);
    return res;
  }
  if(op==='user'){
    const term=String(data?.query||'').trim();
    const cached=findInDirectoryCache(term);
    // Prefer email when querying live server if term is a mixed-case UID, since older Rust server lowercases `query` before matching `id=$1`
    const primaryQuery=cached?.email && !term.includes('@') ? String(cached.email) : term;
    try {
      return await rawApi('user',{...data,query:primaryQuery});
    } catch (firstErr: any) {
      if (primaryQuery !== term) {
        try {
          return await rawApi('user',{...data,query:term});
        } catch {}
      }
      // Ensure directory is populated if empty
      let matched = cached;
      if (!matched && directoryCache.size === 0) {
        try {
          let cursor: string | null = null;
          do {
            const page = await rawApi('users', cursor ? { cursor } : {});
            rememberDirectoryRows(page?.rows);
            cursor = page?.cursor || null;
          } while (cursor);
          matched = findInDirectoryCache(term);
        } catch {}
      }
      if (matched?.email) {
        try {
          return await rawApi('user', { ...data, query: String(matched.email).toLowerCase() });
        } catch {}
      }
      const targetUid = matched?.uid || (!term.includes('@') ? term : '');
      if (targetUid) {
        try {
          const preview = await rawApi('previewAccountDeletion', { uid: targetUid });
          if (preview?.account && !preview.account.missing) {
            if (preview.account.email) {
              try {
                return await rawApi('user', { ...data, query: String(preview.account.email).toLowerCase() });
              } catch {}
            }
            return buildFallbackAccount(targetUid, matched, preview);
          }
        } catch {}
        if (matched) {
          return buildFallbackAccount(targetUid, matched);
        }
      }
      throw firstErr;
    }
  }
  return rawApi(op,data);
};
// Audit page avatars: a plain read, without the heavy fallbacks api('user') uses.
const lookupAuditUser=(uid:string)=>{const cached=directoryCache.get(uid);return cached?Promise.resolve(cached):rawApi('user',{query:uid});};
// Native backend: the same sign-in/out calls go to the Rust session.
const signInAdmin=(email:string,password:string)=>RUST_ADMIN?rustAdmin.signIn(email,password):signInWithEmailAndPassword(auth,email,password).then(()=>undefined);
const signOutAdmin=():Promise<void>=>RUST_ADMIN?rustAdmin.signOut():signOut(auth);
// Google sign-in works on both backends: the native one takes the Google ID
// token from the same popup and the Firebase session is dropped right away.
const signInAdminWithGoogle=async()=>{const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});const result=await signInWithPopup(auth,provider);if(!RUST_ADMIN)return;const idToken=GoogleAuthProvider.credentialFromResult(result)?.idToken;await signOut(auth).catch(()=>{});if(!idToken)throw new Error('Google ไม่ได้ส่งข้อมูลยืนยันตัวตนกลับมา กรุณาลองใหม่');await rustAdmin.signInWithGoogle(idToken);};
const date=(value:any)=>value?new Date(value).toLocaleString('th-TH',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'}):'—';
const statuses:Row={pending:'รอตรวจสอบ',reviewing:'กำลังตรวจสอบ',resolved:'ดำเนินการแล้ว',dismissed:'ปิดโดยไม่ดำเนินการ'};
type NavItem = { id: string; label: string; description: string; icon: LucideIcon; keywords?: string };
type NavGroup = { id: string; label: string; items: NavItem[] };
// Menu grouped by job so admins scan 5 headings instead of 15 flat links.
const navGroups: NavGroup[] = [
  { id: 'monitor', label: 'ภาพรวม & ระบบ', items: [
    { id: 'overview', label: 'ภาพรวม', icon: LayoutDashboard, description: 'สรุปงานที่รอดำเนินการ ตัวเลขสำคัญ และทางลัดไปทุกเมนู', keywords: 'dashboard home' },
    { id: 'metrics', label: 'แดชบอร์ด & ประสิทธิภาพ', icon: Activity, description: 'ตรวจสอบค่าใช้จ่ายคลาวด์ งบประมาณ และเวลาตอบสนองของระบบ', keywords: 'cost latency budget' },
    { id: 'status', label: 'สถานะระบบ & ปิดปรับปรุง', icon: Gauge, description: 'ดูสุขภาพระบบแบบสด ปิดปรับปรุง และตั้งการปิดรับผู้ใช้อัตโนมัติเมื่อระบบขัดข้อง', keywords: 'maintenance health uptime' },
  ] },
  { id: 'safety', label: 'ดูแลความปลอดภัย', items: [
    { id: 'reports', label: 'รายงานจากผู้ใช้', icon: Flag, description: 'ตรวจสอบข้อร้องเรียนและบันทึกผลการดำเนินการ', keywords: 'report moderation' },
    { id: 'verifications', label: 'ตรวจทานใบหน้า', icon: ShieldCheck, description: 'ตรวจทานผลยืนยันใบหน้าที่ระบบส่งให้แอดมินตัดสิน', keywords: 'face liveness verify' },
    { id: 'feedback', label: 'บัคและข้อเสนอแนะ', icon: MessageSquareWarning, description: 'บัคและข้อเสนอแนะที่ผู้ใช้ส่งจากแอป พร้อมอุปกรณ์และภาพหน้าจอที่ผู้ใช้เลือกแนบ', keywords: 'bug feedback' },
  ] },
  { id: 'people', label: 'ผู้ใช้ & การสื่อสาร', items: [
    { id: 'users', label: 'ผู้ใช้และบัญชี', icon: Users, description: 'ค้นหาบัญชี ตรวจสถานะการยืนยัน และจัดการผู้ใช้', keywords: 'user account email' },
    { id: 'emails', label: 'ประวัติส่งอีเมล', icon: Mail, description: 'ตรวจการยืนยันบัญชีและเวลาที่ระบบบันทึกการส่งอีเมล', keywords: 'email mail log' },
    { id: 'notifications', label: 'ส่งแจ้งเตือน', icon: Bell, description: 'สร้างประกาศในแอปและส่ง Push ถึงผู้ใช้ที่เลือกหรือทุกคน พร้อมประวัติการส่ง', keywords: 'push notification' },
    { id: 'waitlist', label: 'ลงทะเบียนรอ iOS', icon: Apple, description: 'รายชื่อผู้ลงทะเบียนรอใช้งานแอปบน iOS', keywords: 'ios waitlist testflight' },
  ] },
  { id: 'content', label: 'เนื้อหาในแอป', items: [
    { id: 'spots', label: 'สถานที่และรูปภาพ', icon: MapPin, description: 'ตรวจพิกัดและอัปเดตรูปภาพสถานที่ทั่วมหาวิทยาลัย', keywords: 'spot place map' },
    { id: 'parties', label: 'ระบบตี้ / นัดพบ', icon: Sparkles, description: 'ตรวจสอบและจัดการกิจกรรมนัดพบ (ตี้) ในมหาวิทยาลัย', keywords: 'party meetup' },
    { id: 'promotions', label: 'โปรโมชั่น & QR Plus', icon: QrCode, description: 'สร้างและติดตามโปรโมชั่น รวมถึง QR สำหรับรับสิทธิ์ Plus', keywords: 'promo qr plus coupon' },
  ] },
  { id: 'system', label: 'ตั้งค่า & บันทึก', items: [
    { id: 'settings', label: 'การตั้งค่าระบบ', icon: Settings, description: 'ควบคุมการตั้งค่าที่แอปใช้งานจริง แยกเป็นหมวดให้กระโดดไปได้ทันที', keywords: 'config remote version feature' },
    { id: 'audit', label: 'ประวัติการจัดการ', icon: History, description: 'บันทึกทุกการเปลี่ยนแปลงที่แอดมินทำ พร้อมค่าก่อนและหลัง', keywords: 'audit log history' },
  ] },
];
const nav = navGroups.flatMap(g => g.items);
const navGroupOf = (id: string) => navGroups.find(g => g.items.some(n => n.id === id));
const validPageIds = new Set(nav.map(n => n.id));
const matchesNav = (n: NavItem, q: string) => !q || `${n.label} ${n.description} ${n.id} ${n.keywords || ''}`.toLowerCase().includes(q);
const settingsSections: { id: string; label: string; rustOnly?: boolean }[] = [
  { id: 'settings-security', label: 'ความปลอดภัย 2FA', rustOnly: true },
  { id: 'settings-plus', label: 'แผน Plus' },
  { id: 'settings-analytics', label: 'Analytics' },
  { id: 'settings-version', label: 'เวอร์ชันแอป' },
  { id: 'settings-trial', label: 'ทดลองใช้ Plus' },
  { id: 'settings-features', label: 'ฟีเจอร์ & ผู้ทดสอบ' },
  { id: 'settings-remote', label: 'Remote Config' },
  { id: 'settings-advanced', label: 'ขั้นสูง' },
];
const scrollToSection = (id: string) => {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
};
function NavList({ page, filter, badges, onSelect }: { page: string; filter: string; badges: Record<string, number>; onSelect: (id: string) => void }) {
  const q = filter.trim().toLowerCase();
  const groups = navGroups.map(g => ({ ...g, items: g.items.filter(n => matchesNav(n, q)) })).filter(g => g.items.length);
  return <nav>
    {groups.map(g => <div className="nav-group" key={g.id} role="group" aria-label={g.label}>
      <p className="nav-label">{g.label}</p>
      {g.items.map(n => {
        const badge = badges[n.id] || 0;
        return <button key={n.id} type="button" title={n.label} aria-label={badge ? `${n.label} (${badge} รายการรอ)` : n.label} aria-current={page === n.id ? 'page' : undefined} className={page === n.id ? 'active' : ''} onClick={() => onSelect(n.id)}>
          <n.icon size={18} aria-hidden="true" />
          <span className="nav-text">{n.label}</span>
          {badge > 0 && <span className="nav-badge" aria-hidden="true">{badge > 99 ? '99+' : badge}</span>}
        </button>;
      })}
    </div>)}
    {!groups.length && <p className="nav-empty">ไม่พบเมนูที่ตรงกับ “{filter}”</p>}
  </nav>;
}
const readPageFromUrl = (): string => {
  try {
    const hash = window.location.hash.replace(/^#\/?/, '').split(/[/?&]/)[0].trim();
    if (validPageIds.has(hash)) return hash;
    const saved = localStorage.getItem('campusmate_admin_page') || '';
    if (validPageIds.has(saved)) return saved;
  } catch {}
  return 'overview';
};
function App(){
 const [mfa,setMfa]=useState<AdminMfaState|null>(null);
 useEffect(()=>RUST_ADMIN?rustAdmin.subscribeMfa(setMfa):undefined,[]);
 const [user,setUser]=useState<User|null>(null),[ready,setReady]=useState(false),[admin,setAdmin]=useState(false),[page,setPage]=useState<string>(readPageFromUrl);
 useEffect(()=>{
   try {
     localStorage.setItem('campusmate_admin_page', page);
     const targetHash = `#${page}`;
     if (window.location.hash !== targetHash) {
       window.location.hash = targetHash;
     }
   } catch {}
 },[page]);
 useEffect(()=>{
   const onHashChange = () => {
     const hash = window.location.hash.replace(/^#\/?/, '').split(/[/?&]/)[0].trim();
     if (validPageIds.has(hash)) {
       setPage(prev => (prev === hash ? prev : hash));
     }
   };
   window.addEventListener('hashchange', onHashChange);
   return () => window.removeEventListener('hashchange', onHashChange);
 },[]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [mobileMenuOpen,setMobileMenuOpen]=useState(false);
 const [navFilter,setNavFilter]=useState(''),[accountMenuOpen,setAccountMenuOpen]=useState(false),[lastLoaded,setLastLoaded]=useState<number|null>(null);
 const navSearchRef=useRef<HTMLInputElement>(null),drawerSearchRef=useRef<HTMLInputElement>(null),accountMenuRef=useRef<HTMLDivElement>(null);
 const goTo=(id:string)=>{setPage(id);setMobileMenuOpen(false);setNavFilter('');};
 // Ctrl/Cmd+K or "/" jumps to the menu search from anywhere on the page.
 useEffect(()=>{
   const onKey=(e:KeyboardEvent)=>{
     const target=e.target as HTMLElement|null;
     const typing=!!target&&(target.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(target.tagName));
     if(((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')||(e.key==='/'&&!typing)){
       e.preventDefault();
       if(window.matchMedia('(max-width: 760px)').matches){setMobileMenuOpen(true);setTimeout(()=>drawerSearchRef.current?.focus(),50);}
       else{setCollapsed(false);navSearchRef.current?.focus();setTimeout(()=>navSearchRef.current?.focus(),50);}
     }
   };
   window.addEventListener('keydown',onKey);
   return()=>window.removeEventListener('keydown',onKey);
 },[]);
 useEffect(()=>{
   if(!accountMenuOpen)return;
   const onDown=(e:MouseEvent)=>{if(!accountMenuRef.current?.contains(e.target as Node))setAccountMenuOpen(false);};
   const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setAccountMenuOpen(false);};
   document.addEventListener('mousedown',onDown);document.addEventListener('keydown',onKey);
   return()=>{document.removeEventListener('mousedown',onDown);document.removeEventListener('keydown',onKey);};
 },[accountMenuOpen]);
 // The drawer is phone-only; close it if the window grows to desktop width.
 useEffect(()=>{if(!mobileMenuOpen)return;const mq=window.matchMedia('(min-width: 761px)');const onChange=()=>{if(mq.matches)setMobileMenuOpen(false);};onChange();mq.addEventListener('change',onChange);return()=>mq.removeEventListener('change',onChange);},[mobileMenuOpen]);
 useEffect(()=>{setLastLoaded(null);try{document.querySelector('.desktop-aside nav button.active')?.scrollIntoView({block:'nearest'});}catch{}},[page]);
 useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),4500);return()=>clearTimeout(t);}},[notice]);
 const [overview,setOverview]=useState<Row>({}),[reports,setReports]=useState<Row[]>([]),[cursor,setCursor]=useState<string|null>(null),[filter,setFilter]=useState('all'),[selected,setSelected]=useState<Row|null>(null),[status,setStatus]=useState('reviewing'),[note,setNote]=useState('');
 const [collapsed,setCollapsed]=useState(()=>{try{return localStorage.getItem('campusmate_admin_sidebar')==='collapsed';}catch{return false;}}),[directoryRefresh,setDirectoryRefresh]=useState(0),[notificationUid,setNotificationUid]=useState(''),[notificationRefresh,setNotificationRefresh]=useState(0),[metricsRefresh,setMetricsRefresh]=useState(0),[statusRefresh,setStatusRefresh]=useState(0),[feedbackRefresh,setFeedbackRefresh]=useState(0),[waitlistRefresh,setWaitlistRefresh]=useState(0),[verificationRefresh]=useState(0),[emailRefresh,setEmailRefresh]=useState(0),[promoRefresh,setPromoRefresh]=useState(0);
 useEffect(()=>{try{localStorage.setItem('campusmate_admin_sidebar',collapsed?'collapsed':'expanded');}catch{}},[collapsed]);
 const [detail,setDetail]=useState<Row|null>(null);
 const [query,setQuery]=useState(''),[account,setAccount]=useState<Row|null>(null),[accountNote,setAccountNote]=useState('');
 const [settings,setSettings]=useState<Row|null>(null),[version,setVersion]=useState<Row>({}),[features,setFeatures]=useState<Row>({}),[audit,setAudit]=useState<Row[]>([]),[auditCursor,setAuditCursor]=useState<string|null>(null);
 const [trialDraft,setTrialDraft]=useState<Row>({});
const [isAdminClaim, setIsAdminClaim] = useState(false);
 const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  useEffect(() => RUST_ADMIN ? rustAdmin.subscribe(async principal => {
    setUser(principal ? ({ uid: principal.uid, email: principal.email, emailVerified: principal.emailVerified } as unknown as User) : null);
    setAdmin(false); setIsAdminClaim(false); setIsSuperAdmin(false); setReady(false);
    try {
      if (principal) {
        const superAdmin = principal.email === '6710210317@psu.ac.th' || principal.email === 'doralaikon.th@gmail.com';
        setIsAdminClaim(principal.role === 'admin');
        setIsSuperAdmin(superAdmin);
        setAdmin((principal.role === 'admin' || superAdmin) && principal.emailVerified);
      }
    } finally { setReady(true); }
  }) : onAuthStateChanged(auth, async u => {
    setUser(u);
    setAdmin(false);
    setIsAdminClaim(false);
    setIsSuperAdmin(false);
    setReady(false);
    try {
      if (u) {
        const token = await u.getIdTokenResult(true);
        const superAdmin = u.email === '6710210317@psu.ac.th' || u.email === 'doralaikon.th@gmail.com';
        const hasAdminClaim = Boolean(token?.claims?.admin === true);
        setIsAdminClaim(hasAdminClaim);
        setIsSuperAdmin(superAdmin);
        setAdmin(Boolean((hasAdminClaim || superAdmin) && u.emailVerified));
      }
    } catch {
      setError('ตรวจสิทธิ์ไม่สำเร็จ');
    } finally {
      setReady(true);
    }
  }), []);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e: any) {
      setError(e.message || 'ดำเนินการไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }
  async function load() {
    await run(async () => {
      if (page === 'metrics') setMetricsRefresh(v => v + 1);
      if (page === 'status') setStatusRefresh(v => v + 1);
      if (page === 'feedback') setFeedbackRefresh(v => v + 1);
      if (page === 'waitlist') setWaitlistRefresh(v => v + 1);
      if (page === 'promotions') setPromoRefresh(v => v + 1);
      if (page === 'emails') setEmailRefresh(v => v + 1);
      if (page === 'users') setDirectoryRefresh(v => v + 1);
      if (page === 'users' && account?.uid) setAccount(await api('user', { query: account.uid }));
      if (page === 'notifications') setNotificationRefresh(v => v + 1);
      if (page === 'overview') {
        const o = await api('overview');
        setOverview(o || {});
      }
      if (page === 'reports') {
        const r = await api('reports');
        setReports(Array.isArray(r?.rows) ? r.rows : []);
        setCursor(r?.cursor || null);
        setSelected(null);
      }
      if (page === 'settings') {
        const r = await api('settings');
        setSettings(r || null);
        setVersion(r?.version || {});
        setFeatures(r?.features || {});
        // The trial form used to start empty until a save; seed it from the server.
        setTrialDraft(r?.plusTrial || {});
      }
      if (page === 'audit') {
        const r = await api('audit');
        setAudit(Array.isArray(r?.rows) ? r.rows : []);
        setAuditCursor(r?.cursor || null);
      }
      setLastLoaded(Date.now());
    });
  }
  const handleToggleMyRole = async () => {
    await run(async () => {
      const targetIsAdmin = !isAdminClaim;
      const res = await api('switchMyRole', { isAdmin: targetIsAdmin });
      if (auth.currentUser) {
        await auth.currentUser.getIdToken(true);
      }
      setIsAdminClaim(Boolean(res.isAdmin));
      setNotice(res.isAdmin ? 'สลับเป็นสิทธิ์แอดมินเรียบร้อยแล้ว' : 'สลับเป็นสิทธิ์ผู้ใช้ทั่วไปเรียบร้อยแล้ว');
      if (page === 'overview') {
        const o = await api('overview');
        setOverview(o || {});
      }
    });
  };
  // Overview counts also feed the sidebar badge, so fetch them once on sign-in.
  useEffect(()=>{if(admin&&page!=='overview')void api('overview').then(o=>setOverview(o||{})).catch(()=>{});},[admin]);
  const reportCount=(s:string)=>Array.isArray(overview.counts)?Number(overview.counts.find((r:Row)=>r.status===s)?.count??0):0;
  const navBadges:Record<string,number>={reports:reportCount('pending')};
  const currentNav=nav.find(n=>n.id===page)||nav[0];
  const currentGroup=navGroupOf(page);
  useEffect(()=>{if(admin&&!['users','notifications','spots','parties','metrics','status','feedback','waitlist','promotions','emails'].includes(page))void load();},[admin,page]);
  const field=(key:string,label:string,type='text')=><label key={key}>{label}<input type={type} value={version[key]??''} onChange={e=>setVersion({...version,[key]:type==='number'?Number(e.target.value):e.target.value})}/></label>;
  const toggle=(key:string,label:string)=><label className="toggle" key={key}><span>{label}</span><input type="checkbox" checked={version[key]===true} onChange={e=>setVersion({...version,[key]:e.target.checked})}/></label>;
  if(mfa)return <main className="login"><div className="login-card"><ShieldCheck size={38} aria-hidden="true"/><h1>รอการยืนยันสองชั้น</h1><p className="muted">ยืนยันให้เสร็จก่อนเข้าสู่พื้นที่ผู้ดูแล</p><button onClick={()=>rustAdmin.openMfa()} disabled={mfa.busy}>เปิดหน้าต่างยืนยัน</button></div><AdminMfaDialog state={mfa}/></main>;
  if(!ready)return <main className="login"><div className="login-card"><div role="status" aria-busy="true" className="cm-skeleton-stack"><span className="sr-only">กำลังตรวจสอบสิทธิ์…</span><span className="cm-skeleton" /><span className="cm-skeleton" /></div></div></main>;
  if(!user)return <main className="login"><div className="login-card"><img className="brand-mark" src="/brand-icon.png" alt="" aria-hidden="true"/><p className="eyebrow">CAMPUSMATE ADMIN</p><h1>พื้นที่สำหรับผู้ดูแล</h1><p className="muted">ตรวจสอบรายงานและดูแลระบบ CampusMate</p><form onSubmit={e=>{e.preventDefault();void run(async()=>{await signInAdmin(email,password);});}}><label>อีเมล<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>รหัสผ่าน<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button disabled={busy} className="primary">เข้าสู่ระบบ</button></form><div className="divider">หรือ</div><button disabled={busy} onClick={()=>void run(signInAdminWithGoogle)}>เข้าสู่ระบบด้วย Google</button>{error&&<p role="alert" className="error">{error}</p>}<p className="small muted">เฉพาะบัญชีที่ได้รับสิทธิ์ผู้ดูแลระบบ</p></div></main>;
  if(!admin)return <main className="login"><div className="login-card"><ShieldCheck size={38}/><h1>ยังไม่มีสิทธิ์เข้าถึง</h1><p>{user.email}</p><p className="muted">ต้องเป็นบัญชีที่ยืนยันอีเมลและได้รับสิทธิ์ผู้ดูแลระบบ</p><button onClick={()=>void signOutAdmin()}>ออกจากระบบ</button></div></main>;
  return <div className={'shell '+(collapsed?'sidebar-collapsed':'')}>
    {/* Floating Toast Notification Center */}
    <div className="toast-container" aria-live="polite">
      {busy && (
        <div className="toast toast-busy" role="status">
          <RefreshCw size={16} className="spin" />
          <span>กำลังดำเนินการ…</span>
        </div>
      )}
      {notice && (
        <div className="toast toast-success" role="status">
          <CheckCircle2 size={18} />
          <span className="toast-text">{notice}</span>
          <button className="toast-close" onClick={() => setNotice('')} aria-label="ปิดการแจ้งเตือน">
            <X size={15} />
          </button>
        </div>
      )}
      {error && (
        <div className="toast toast-error" role="alert">
          <AlertTriangle size={18} />
          <span className="toast-text">{error}</span>
          <button className="toast-close" onClick={() => setError('')} aria-label="ปิดการแจ้งเตือน">
            <X size={15} />
          </button>
        </div>
      )}
    </div>

    {/* Mobile Slide-out Drawer */}
    {mobileMenuOpen && (
      <div className="mobile-drawer-backdrop" onClick={() => setMobileMenuOpen(false)}>
        <div className="mobile-drawer" role="dialog" aria-modal="true" aria-label="เมนูแอดมิน" onClick={e => e.stopPropagation()}>
          <div className="mobile-drawer-header">
            <div className="brand" style={{ margin: 0 }}>
              <img className="brand-mark" src="/brand-icon.png" alt="" aria-hidden="true"/>
              <div className="brand-label">
                <strong>CampusMate</strong>
                <span>ADMIN CONSOLE</span>
              </div>
            </div>
            <button className="icon-button" onClick={() => setMobileMenuOpen(false)} aria-label="ปิดเมนู">
              <X size={20} />
            </button>
          </div>
          <div className="nav-search">
            <Search size={15} aria-hidden="true" />
            <input ref={drawerSearchRef} type="search" aria-label="ค้นหาเมนู" placeholder="ค้นหาเมนู…" value={navFilter} onChange={e => setNavFilter(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && navFilter.trim()) { const first = nav.find(n => matchesNav(n, navFilter.trim().toLowerCase())); if (first) goTo(first.id); } }} />
          </div>
          <NavList page={page} filter={navFilter} badges={navBadges} onSelect={goTo} />
          <div className="mobile-drawer-footer">
            <div className="admin-email-pill" title={user.email || ''}>
              <UserIcon size={14} aria-hidden="true" />
              <span>{user.email}</span>
            </div>
            <button type="button" disabled={busy} onClick={handleToggleMyRole}>
              <RefreshCw size={14} className={busy ? 'spin' : ''} />
              {isAdminClaim ? 'สลับเป็นสิทธิ์ผู้ใช้ทั่วไป' : 'สลับกลับเป็นสิทธิ์แอดมิน'}
            </button>
            <button className="danger" onClick={() => void signOutAdmin()}>
              <LogOut size={16} /> ออกจากระบบ
            </button>
          </div>
        </div>
      </div>
    )}

    {/* Desktop Sidebar */}
    <aside className="desktop-aside" aria-label="เมนูแอดมิน">
      <div className="aside-top">
        <div className="brand">
          <img className="brand-mark" src="/brand-icon.png" alt="" aria-hidden="true"/>
          <div className="brand-label">
            <strong>CampusMate</strong>
            <span>ADMIN CONSOLE</span>
          </div>
        </div>
        <button className="sidebar-toggle icon-button" aria-label={collapsed ? 'ขยายแถบเมนู' : 'ย่อแถบเมนู'} title={collapsed ? 'ขยายแถบเมนู' : 'ย่อแถบเมนู'} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      <div className="nav-search">
        <Search size={15} aria-hidden="true" />
        <input ref={navSearchRef} type="search" aria-label="ค้นหาเมนู" placeholder="ค้นหาเมนู…" value={navFilter} onChange={e => setNavFilter(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setNavFilter(''); if (e.key === 'Enter' && navFilter.trim()) { const first = nav.find(n => matchesNav(n, navFilter.trim().toLowerCase())); if (first) goTo(first.id); } }} />
        <kbd>Ctrl K</kbd>
      </div>
      <NavList page={page} filter={navFilter} badges={navBadges} onSelect={goTo} />
      <div className="aside-bottom">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>เชื่อมต่อระบบ CampusMate</span>
      </div>
    </aside>

    {/* Main Workspace */}
    <div className="workspace">
      <header>
        <div className="header-left">
          <button className="mobile-menu-btn" aria-label="เปิดเมนู" onClick={() => setMobileMenuOpen(true)}>
            <Menu size={20} />
          </button>
          <div className="header-breadcrumbs">
            <span className="brand-mobile-tag">CampusMate</span>
            <span className="breadcrumb-separator brand-mobile-tag">/</span>
            {currentGroup && <><span className="breadcrumb-group">{currentGroup.label}</span><span className="breadcrumb-separator breadcrumb-group">/</span></>}
            <span className="breadcrumb-current">{currentNav.label}</span>
          </div>
        </div>
        <div className="header-right">
          <div className="account-menu" ref={accountMenuRef}>
            <button type="button" className="account-trigger" aria-haspopup="menu" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen(v => !v)}>
              <span className="account-avatar" aria-hidden="true">{String(user.email || '?').charAt(0).toUpperCase()}</span>
              <span className="account-trigger-text">
                <strong>{user.email}</strong>
                <small>{isAdminClaim ? 'สิทธิ์แอดมิน' : 'สิทธิ์ผู้ใช้ทั่วไป'}{isSuperAdmin ? ' · ซูเปอร์แอดมิน' : ''}</small>
              </span>
              <ChevronDown size={15} aria-hidden="true" />
            </button>
            {accountMenuOpen && (
              <div className="account-dropdown" role="menu">
                <div className="account-dropdown-head">
                  <strong>{user.email}</strong>
                  <div className="account-badges">
                    <span className={`badge ${isAdminClaim ? 'reviewing' : 'resolved'}`}>{isAdminClaim ? 'สิทธิ์แอดมิน' : 'สิทธิ์ผู้ใช้ทั่วไป'}</span>
                    {isSuperAdmin && <span className="badge super">ซูเปอร์แอดมิน</span>}
                  </div>
                </div>
                <button type="button" role="menuitem" disabled={busy} onClick={() => { setAccountMenuOpen(false); void handleToggleMyRole(); }}>
                  <RefreshCw size={15} className={busy ? 'spin' : ''} />
                  {isAdminClaim ? 'สลับเป็นสิทธิ์ผู้ใช้ทั่วไป' : 'สลับกลับเป็นสิทธิ์แอดมิน'}
                </button>
                <button type="button" role="menuitem" className="account-signout" onClick={() => void signOutAdmin()}>
                  <LogOut size={15} /> ออกจากระบบ
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      {!isAdminClaim && (
        <div className="role-banner" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>คุณกำลังจำลองสิทธิ์เป็น <strong>ผู้ใช้ทั่วไป</strong> บางคำสั่งของแอดมินอาจถูกปฏิเสธ</span>
          <button type="button" disabled={busy} onClick={handleToggleMyRole}>สลับกลับเป็นแอดมิน</button>
        </div>
      )}
      <main className="content">
        <div className="page-heading">
          <div className="page-heading-text">
            <p className="eyebrow">{currentGroup?.label || 'CAMPUSMATE OPERATIONS'}</p>
            <h1>{currentNav.label}</h1>
            <p className="muted">{currentNav.description}</p>
          </div>
          <div className="page-heading-actions">
            {lastLoaded && <span className="last-updated">อัปเดต {new Date(lastLoaded).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })} น.</span>}
            <button disabled={busy} onClick={() => void load()}>
              <RefreshCw size={16} className={busy ? 'spin' : ''} />
              รีเฟรช
            </button>
          </div>
        </div>
  {page==='overview'&&<>
    {(() => {
      const pending = reportCount('pending'), reviewing = reportCount('reviewing');
      const openReports = (s: string) => { setFilter(s); goTo('reports'); };
      const loaded = Array.isArray(overview.counts);
      return <>
        <section className="panel todo-panel" aria-labelledby="todo-heading">
          <div className="panel-heading">
            <div>
              <h2 id="todo-heading">งานที่รอดำเนินการ</h2>
              <p className="muted">เริ่มจากรายการเหล่านี้ก่อน เพื่อให้ผู้ใช้ได้รับการดูแลเร็วที่สุด</p>
            </div>
          </div>
          <div className="todo-list">
            <button type="button" className={'todo-item' + (pending ? ' urgent' : '')} onClick={() => openReports('pending')}>
              <span className="todo-icon"><Flag size={18} aria-hidden="true" /></span>
              <span className="todo-text"><strong>รายงานรอตรวจสอบ</strong><small>{!loaded ? 'กำลังโหลด…' : pending ? 'ยังไม่มีแอดมินเปิดดู' : 'ไม่มีรายการค้าง'}</small></span>
              <span className="todo-count">{loaded ? pending : '—'}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
            <button type="button" className="todo-item" onClick={() => openReports('reviewing')}>
              <span className="todo-icon"><RefreshCw size={18} aria-hidden="true" /></span>
              <span className="todo-text"><strong>รายงานกำลังตรวจสอบ</strong><small>ปิดงานให้ครบพร้อมบันทึกผล</small></span>
              <span className="todo-count">{loaded ? reviewing : '—'}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
            <button type="button" className="todo-item" onClick={() => goTo('verifications')}>
              <span className="todo-icon"><ShieldCheck size={18} aria-hidden="true" /></span>
              <span className="todo-text"><strong>ตรวจทานใบหน้า</strong><small>คำขอยืนยันตัวตนที่ต้องให้แอดมินตัดสิน</small></span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
            <button type="button" className="todo-item" onClick={() => goTo('feedback')}>
              <span className="todo-icon"><MessageSquareWarning size={18} aria-hidden="true" /></span>
              <span className="todo-text"><strong>บัคและข้อเสนอแนะ</strong><small>สิ่งที่ผู้ใช้แจ้งเข้ามาจากในแอป</small></span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </section>
        <div className="stats stats-auto">
          {[
            { label: 'โปรไฟล์ในระบบ', value: overview.userCount, hint: 'ดูรายชื่อผู้ใช้', to: 'users' },
            { label: 'สถานที่ในมหาวิทยาลัย', value: overview.spotCount ?? (loaded ? 31 : undefined), hint: 'จัดการสถานที่', to: 'spots' },
            { label: 'ตี้เปิดรับสมัคร', value: overview.openPartiesCount, hint: 'ดูกิจกรรมนัดพบ', to: 'parties' },
            { label: 'รายงานทั้งหมดที่ปิดแล้ว', value: loaded ? reportCount('resolved') + reportCount('dismissed') : undefined, hint: 'ดูประวัติรายงาน', to: 'reports' },
          ].map(s => (
            <button type="button" className="stat stat-link" key={s.label} onClick={() => { if (s.to === 'reports') setFilter('all'); goTo(s.to); }}>
              <span>{s.label}</span>
              <strong>{s.value ?? '—'}</strong>
              <small>{s.hint} <ChevronRight size={12} aria-hidden="true" /></small>
            </button>
          ))}
        </div>
      </>;
    })()}
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>กราฟภาพรวมระบบและรายงานผู้ใช้</h2>
          <p className="muted">สรุปจำนวนข้อมูลหลักในระบบและสัดส่วนสถานะรายงานความปลอดภัย</p>
        </div>
      </div>
      <div className="chart-grid">
        <div className="chart-card">
          <strong>สถิติข้อมูลหลักในระบบ</strong>
          <EChart
            height={230}
            option={{
              tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'shadow' },
                backgroundColor: 'rgba(15, 23, 42, 0.92)',
                borderColor: '#334155',
                textStyle: { color: '#f8fafc', fontSize: 12 },
              },
              grid: { top: 20, right: 16, bottom: 32, left: 40 },
              xAxis: {
                type: 'category',
                data: ['โปรไฟล์ผู้ใช้', 'สถานที่', 'ตี้เปิดรับสมัคร', 'รายงานรอตรวจ'],
                axisLabel: { color: '#475569', fontSize: 11, interval: 0 },
                axisLine: { lineStyle: { color: '#cbd5e1' } },
              },
              yAxis: {
                type: 'value',
                minInterval: 1,
                axisLabel: { color: '#64748b', fontSize: 11 },
                splitLine: { lineStyle: { color: '#e2e8f0' } },
              },
              series: [
                {
                  name: 'จำนวน',
                  type: 'bar',
                  barMaxWidth: 36,
                  itemStyle: {
                    borderRadius: [6, 6, 0, 0],
                    color: (params: any) => ['#2563eb', '#10b981', '#8b5cf6', '#f59e0b'][params.dataIndex % 4],
                  },
                  label: { show: true, position: 'top', color: '#334155', fontSize: 11, fontWeight: 700 },
                  data: [
                    Number(overview.userCount ?? 0),
                    Number(overview.spotCount ?? 31),
                    Number(overview.openPartiesCount ?? 0),
                    reportCount('pending'),
                  ],
                },
              ],
            }}
          />
        </div>
        <div className="chart-card">
          <strong>สัดส่วนสถานะรายงานจากผู้ใช้</strong>
          <EChart
            height={230}
            option={{
              tooltip: {
                trigger: 'item',
                formatter: '{b}: {c} รายการ ({d}%)',
                backgroundColor: 'rgba(15, 23, 42, 0.92)',
                borderColor: '#334155',
                textStyle: { color: '#f8fafc', fontSize: 12 },
              },
              legend: { bottom: 0, textStyle: { color: '#475569', fontSize: 11 } },
              series: [
                {
                  name: 'สถานะรายงาน',
                  type: 'pie',
                  radius: ['45%', '70%'],
                  center: ['50%', '43%'],
                  itemStyle: { borderRadius: 6, borderColor: '#f8fafc', borderWidth: 2 },
                  label: { show: true, formatter: '{b}: {c}', fontSize: 11, color: '#334155' },
                  data: (['pending', 'reviewing', 'resolved', 'dismissed'] as const).map((st, idx) => ({
                    name: statuses[st],
                    value: reportCount(st),
                    itemStyle: { color: ['#f59e0b', '#3b82f6', '#10b981', '#94a3b8'][idx] },
                  })),
                },
              ],
            }}
          />
        </div>
      </div>
    </section>
    <section className="panel" aria-labelledby="shortcut-heading">
      <h2 id="shortcut-heading">ทางลัดทุกเมนู</h2>
      <p className="muted">จัดกลุ่มตามประเภทงาน กดเพื่อไปยังหน้านั้นได้ทันที (หรือกด Ctrl K เพื่อค้นหาเมนู)</p>
      <div className="shortcut-groups">
        {navGroups.map(g => (
          <div className="shortcut-group" key={g.id}>
            <p className="nav-label">{g.label}</p>
            {g.items.filter(n => n.id !== 'overview').map(n => (
              <button type="button" className="shortcut" key={n.id} onClick={() => goTo(n.id)}>
                <span className="shortcut-icon"><n.icon size={17} aria-hidden="true" /></span>
                <span className="shortcut-text"><strong>{n.label}</strong><small>{n.description}</small></span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  </>}
  {page==='metrics'&&<AdminMetrics refreshKey={metricsRefresh} api={api} busy={busy} onNotice={setNotice} onError={setError}/>}
 {page==='status'&&<AdminServiceStatus api={api} refreshKey={statusRefresh} onNotice={setNotice} onError={setError} onOpenFeedback={()=>setPage('feedback')}/>}
 {page==='feedback'&&<AdminFeedback api={api} busy={busy} refreshKey={feedbackRefresh} onNotice={setNotice} onError={setError} onSelectUser={uid=>{setAccount(null);setAccountNote('');setQuery(uid);setPage('users');void run(async()=>{setAccount(await api('user',{query:uid}));});}}/>}
 {page==='waitlist'&&<AdminWaitlist api={api} busy={busy} refreshKey={waitlistRefresh} onNotice={setNotice} onError={setError}/>}
 {page==='promotions'&&<AdminPromotions api={api} busy={busy} refreshKey={promoRefresh} onNotice={setNotice} onError={setError}/>}
 {page==='verifications'&&<AdminIdentityReviews api={api} busy={busy} refreshKey={verificationRefresh} onNotice={setNotice} onError={setError} onSelectUser={uid=>{setAccount(null);setAccountNote('');setQuery(uid);setPage('users');void run(async()=>{setAccount(await api('user',{query:uid}));});}}/>}
 {page==='emails'&&<AdminEmails api={api} busy={busy} refreshKey={emailRefresh} onNotice={setNotice} onError={setError}/>}
 {page==='spots'&&<AdminSpots api={api} busy={busy} onNotice={setNotice} onError={setError}/>}
 {page==='parties'&&<AdminParties api={api} busy={busy} onNotice={setNotice} onError={setError} onSelectUser={uid=>{setAccount(null);setAccountNote('');setQuery(uid);setPage('users');void run(async()=>{setAccount(await api('user',{query:uid}));});}}/>}
 {page==='reports'&&<div className="reports-layout"><section className="panel"><div className="panel-heading"><h2>รายการรายงาน <span className="count">{reports.length}</span></h2></div><div className="filter-chips" role="group" aria-label="กรองตามสถานะ">{[['all','ทั้งหมด'],...Object.entries(statuses)].map(([k,v])=>{const n=k==='all'?reports.length:reports.filter(r=>r.status===k).length;return <button type="button" key={k} className={'chip'+(filter===k?' active':'')} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{v}<span className="chip-count">{n}</span></button>;})}</div><p className="small muted">โหลดครั้งละ 30 รายการ เรียงตามรหัสรายงาน · ตัวกรองใช้กับรายการที่โหลดแล้ว</p>{reports.length>0&&!reports.some(r=>filter==='all'||r.status===filter)&&<div className="empty compact"><Flag/><h3>ไม่มีรายงานสถานะนี้ในรายการที่โหลด</h3><button type="button" onClick={()=>setFilter('all')}>ดูทั้งหมด</button></div>}{reports.filter(r=>filter==='all'||r.status===filter).map(r=><button className={'report-row '+(selected?.id===r.id?'selected':'')} key={r.id} disabled={busy} onClick={()=>void run(async()=>{setSelected(null);setDetail(null);const d=await api('reportDetail',{id:r.id});setDetail(d);setSelected(d.report);setStatus(d.report.status||'pending');setNote(d.report.reviewNote||'');})}><div className="report-symbol"><Flag size={18}/></div><div><strong>{r.reason||'ไม่ระบุเหตุผล'}</strong><span>{r.details||'ไม่มีรายละเอียดเพิ่มเติม'}</span><small>{date(r.createdAt)}</small></div><span className={'badge '+r.status}>{statuses[r.status]||r.status}</span></button>)}{reports.length===0&&!busy&&<div className="empty"><Flag/><h3>ยังไม่มีรายงาน</h3><p>รายงานจากแอปจะปรากฏที่นี่</p></div>}{cursor&&<button disabled={busy} onClick={()=>void run(async()=>{const r=await api('reports',{cursor});setReports([...reports,...r.rows]);setCursor(r.cursor);})}>โหลดรายการเพิ่มเติม</button>}</section><section className="panel detail">{selected?<><p className="eyebrow">REPORT DETAILS</p><h2>{selected.reason}</h2><dl>{[['รหัสรายงาน',selected.id],['ผู้รายงาน',selected.reporterId],['ผู้ถูกรายงาน',selected.reportedUserId],['ห้องสนทนา',selected.conversationId],['ข้อความ',selected.messageText],['รายละเอียด',selected.details],['สร้างเมื่อ',date(selected.createdAt)],['อัปเดตเมื่อ',date(selected.updatedAt)]].map(([k,v])=><React.Fragment key={k}><dt>{k}</dt><dd>{v||'—'}</dd></React.Fragment>)}</dl>{selected.moderation?.mediaState==='deleted'?<div className="info">ไฟล์สื่อที่แนบในรายงานถูกลบโดยผู้ดูแลแล้ว</div>:<ReportMedia key={selected.id} url={selected.mediaUrl}/>}<label>สถานะ<select value={status} onChange={e=>setStatus(e.target.value)}>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>ผลการตรวจสอบ<textarea maxLength={2000} value={note} onChange={e=>setNote(e.target.value)} placeholder="บันทึกเหตุผลและผลการดำเนินการ"/></label><button className="primary" disabled={busy} onClick={()=>void run(async()=>{await api('review',{id:selected.id,revision:selected.revision,status,note});const r=await api('reports');setReports(r.rows);setCursor(r.cursor);setSelected(null);setNotice('บันทึกผลการตรวจสอบแล้ว');})}>บันทึกผลการตรวจสอบ</button>{detail&&<AdminReportDetails detail={detail} busy={busy} note={note} onAccount={uid=>{setAccount(null);setAccountNote('');setQuery(uid);setPage('users');void run(async()=>{setAccount(await api('user',{query:uid}));});}} onModerate={action=>void run(async()=>{if(!note.trim())throw new Error('กรุณากรอกผลการตรวจสอบเพื่อใช้เป็นข้อความเตือนก่อนดำเนินการ');const result=await api('moderateReport',{id:selected.id,revision:selected.revision,action,note});const d=await api('reportDetail',{id:selected.id});setSelected(d.report);setDetail(d);setStatus(d.report.status);const list=await api('reports');setReports(list.rows);setCursor(list.cursor);if(!result.success)throw new Error('บันทึกคำเตือนแล้ว แต่ลบไฟล์สื่อไม่สำเร็จ กรุณาลองลบสื่ออีกครั้ง');setNotice('ดำเนินการแล้วและบันทึกคำเตือนผู้ใช้ · '+(result.notification?.state==='accepted'?'ระบบ Push รับคำเตือนแล้ว':result.notification?.state==='no-device'?'ไม่มีอุปกรณ์รับ Push ที่ลงทะเบียน':'ส่ง Push ไม่สำเร็จ คำเตือนยังถูกบันทึกในบัญชี'));})}/>}</>:<div className="empty"><Flag/><h3>เลือกรายงานเพื่อดูรายละเอียด</h3><p>ตรวจข้อมูลก่อนบันทึกผลการดำเนินการ</p></div>}</section></div>}
  {page==='users'&&<>
    <UserDirectory api={api} busy={busy} refreshKey={directoryRefresh} onSelect={uid=>void run(async()=>{setAccount(null);setAccountNote('');setQuery(uid);setAccount(await api('user',{query:uid}));})}/>
    <section className="panel">
      <h2>ค้นหาบัญชีผู้ใช้</h2>
      <form className="search-form" onSubmit={e=>{e.preventDefault();void run(async()=>{setAccount(null);setAccountNote('');setAccount(await api('user',{query}));});}}>
        <input aria-label="อีเมลหรือ UID" placeholder="อีเมล หรือ UID ของบัญชี" value={query} onChange={e=>setQuery(e.target.value)} required/>
        <button className="primary" disabled={busy}><Search size={16}/>ค้นหา & เปิดโปรไฟล์</button>
      </form>
    </section>
    {account&&<AdminUserModal account={account} api={api} busy={busy} accountNote={accountNote} setAccountNote={setAccountNote} onClose={()=>setAccount(null)} onUpdateAccount={updated=>{setAccount(updated);if(updated?.uid){const uidStr=String(updated.uid);const existing=directoryCache.get(uidStr)||{};directoryCache.set(uidStr,{...existing,...updated,isFaceVerified:Boolean(updated.isFaceVerified),faceMatchScore:updated.faceMatchScore??existing.faceMatchScore,emailVerified:Boolean(updated.emailVerified),disabled:Boolean(updated.disabled),isAdmin:Boolean(updated.isAdmin),profileExists:Boolean(updated.profileExists||updated.name||updated.profile)});}setDirectoryRefresh(v=>v+1);}} onDeleted={()=>{setAccount(null);setQuery('');setDirectoryRefresh(v=>v+1);setNotice('ลบบัญชีออกจากระบบแล้ว');}} onNotify={uid=>{setNotificationUid(uid);setPage('notifications');}} onNotice={setNotice} onError={setError}/>}
  </>}
 {page==='notifications'&&<AdminNotifications refreshKey={notificationRefresh} api={api} initialUid={notificationUid} onNotice={setNotice}/>}
 {page==='settings'&&<div className="section-jump" role="navigation" aria-label="หมวดการตั้งค่า"><span className="section-jump-label">ไปที่หมวด</span>{settingsSections.filter(s=>!s.rustOnly||RUST_ADMIN).filter(s=>settings||['settings-security','settings-plus'].includes(s.id)).map(s=><button type="button" key={s.id} className="chip" onClick={()=>scrollToSection(s.id)}>{s.label}</button>)}</div>}
 {page==='settings'&&RUST_ADMIN&&<div id="settings-security" className="settings-section"><AdminSecurityPanel busy={busy} onNotice={setNotice} onError={setError}/></div>}
 {page==='settings'&&<div id="settings-plus" className="settings-section"><AdminPlusFeaturesPanel api={api}/></div>}
 {page==='settings'&&!settings&&busy&&<section className="panel"><div role="status" aria-busy="true" className="cm-skeleton-stack"><span className="sr-only">กำลังโหลดการตั้งค่า…</span><span className="cm-skeleton" /><span className="cm-skeleton" /></div></section>}
 {page==='settings'&&settings&&<><div id="settings-analytics" className="settings-section"><AdminAnalyticsStack api={api} busy={busy} onNotice={setNotice} onError={setError}/></div><section id="settings-version" className="panel settings-section"><div className="panel-heading"><div><h2>เวอร์ชันแอปและการแจ้งอัปเดต</h2><p className="muted">มีผลกับแอปที่อ่าน app_config/version</p></div></div><div className="form-grid">{field('latestVersion','เวอร์ชันล่าสุด')}{field('minVersion','เวอร์ชันขั้นต่ำ')}{field('title','หัวข้อแจ้งเตือน')}{field('snoozeHours','พักแจ้งเตือน (ชั่วโมง)','number')}{field('playStoreUrl','ลิงก์เปิดแอป Google Play (market://)')}{field('playStoreWebUrl','ลิงก์ Google Play')}{field('appStoreUrl','ลิงก์ App Store')}</div><label>ข้อความแจ้งเตือน<textarea value={version.message||''} onChange={e=>setVersion({...version,message:e.target.value})}/></label><label>รายละเอียดอัปเดต<textarea value={version.releaseNotes||''} onChange={e=>setVersion({...version,releaseNotes:e.target.value})}/></label><div className="toggles">{toggle('enabled','เปิดแจ้งอัปเดต')}{toggle('playStorePublished','เผยแพร่บน Google Play แล้ว')}{toggle('forceUpdate','บังคับอัปเดต')}</div><button disabled={busy} className="primary" onClick={()=>{if(window.confirm('บันทึกการตั้งค่าเวอร์ชันสำหรับผู้ใช้จริงหรือไม่?'))void run(async()=>{const keys=['enabled','latestVersion','minVersion','forceUpdate','playStorePublished','snoozeHours','title','message','releaseNotes','playStoreUrl','playStoreWebUrl','appStoreUrl'];await api('saveVersion',{version:Object.fromEntries(Object.entries(version).filter(([k])=>keys.includes(k))),revision:settings.revision});const r=await api('settings');setSettings(r);setVersion(r.version);setTrialDraft(r.plusTrial||{});setFeatures(r.features);setNotice('บันทึกการตั้งค่าเวอร์ชันแล้ว');});}}>บันทึกการตั้งค่าเวอร์ชัน</button></section><section id="settings-trial" className="panel settings-section"><h2>ช่วงทดลองใช้ CampusMate Plus 7 วัน</h2><p className="muted">กำหนดช่วงเวลาที่ผู้ใช้กดรับการทดลองใช้ได้ การเรียกเก็บเงินอัตโนมัติหลังครบ 7 วันเป็นของ Google Play / App Store ตาม introductory offer ที่ตั้งไว้ในสโตร์</p><div className="form-grid"><label className="toggle"><span>เปิดช่วงทดลองใช้</span><input type="checkbox" checked={Boolean(trialDraft.enabled)} onChange={e=>setTrialDraft({...trialDraft,enabled:e.target.checked})}/></label><label>เริ่ม<input type="date" value={trialDraft.startsAt?new Date(trialDraft.startsAt).toISOString().slice(0,10):''} onChange={e=>setTrialDraft({...trialDraft,startsAt:e.target.value?new Date(e.target.value+'T00:00:00+07:00').getTime():0})}/></label><label>สิ้นสุด<input type="date" value={trialDraft.endsAt?new Date(trialDraft.endsAt).toISOString().slice(0,10):''} onChange={e=>setTrialDraft({...trialDraft,endsAt:e.target.value?new Date(e.target.value+'T23:59:59+07:00').getTime():0})}/></label></div><button disabled={busy} className="primary" onClick={()=>{if(window.confirm('บันทึกช่วงทดลองใช้สำหรับผู้ใช้จริงหรือไม่?'))void run(async()=>{await api('saveTrialWindow',{window:trialDraft,revision:settings.plusTrialRevision});const r=await api('settings');setSettings(r);setTrialDraft(r.plusTrial||{});setNotice('บันทึกช่วงทดลองใช้แล้ว');});}}>บันทึกช่วงทดลองใช้</button></section><section id="settings-features" className="panel settings-section"><h2>ฟีเจอร์และผู้ทดสอบ</h2><p className="muted">การเปลี่ยนค่าใช้เวลาตามรอบรีเฟรช Remote Config ของแอป เงื่อนไขเฉพาะกลุ่มเดิมยังมีผล</p><div className="two-columns">{[['call','การโทร'],['spotify','Spotify']].map(([key,label])=><div className="feature-card" key={key}><h3>{label}</h3><label className="toggle"><span>เปิดให้ผู้ใช้ทุกคน</span><input type="checkbox" checked={features['enable_feature_'+key]==='true'} onChange={e=>setFeatures({...features,['enable_feature_'+key]:String(e.target.checked)})}/></label><FeatureTesterPicker api={api} feature={key} label={label} features={features} onChange={setFeatures} busy={busy}/></div>)}</div><button disabled={busy} className="primary" onClick={()=>{if(window.confirm('เผยแพร่การตั้งค่าฟีเจอร์สำหรับแอปจริงหรือไม่?'))void run(async()=>{await api('saveFeatures',{features,etag:settings.etag});const r=await api('settings');setSettings(r);setFeatures(r.features);setNotice('เผยแพร่การตั้งค่าฟีเจอร์แล้ว');});}}>เผยแพร่การตั้งค่าฟีเจอร์</button></section><section id="settings-remote" className="panel settings-section"><h2>Remote Config ทั้งหมด</h2><div className="table-scroll"><table><thead><tr><th>พารามิเตอร์</th><th>ค่าปริยาย</th><th>เงื่อนไขเฉพาะกลุ่ม</th></tr></thead><tbody>{((Array.isArray(settings.remoteParameters)?settings.remoteParameters:(settings.remoteParameters&&typeof settings.remoteParameters==='object')?Object.entries(settings.remoteParameters).map(([k,v]:[string,any])=>(v&&typeof v==='object'&&'key' in v?v:{key:k,value:v,description:'',conditional:false})):[])).map((p:Row)=><tr key={p.key}><td>{p.key}<small>{p.description}</small></td><td>{p.value??'ใช้ค่าภายในแอป'}</td><td>{p.conditional?'มี':'ไม่มี'}</td></tr>)}</tbody></table></div><p className="small muted">ค่าที่แอปรองรับเปิดให้แก้ด้านบน ส่วนรหัสลับ SMTP, R2 และบริการสมาชิกจัดการผ่านระบบเซิร์ฟเวอร์</p></section><div id="settings-advanced" className="settings-section" /><AdvancedSettings settings={settings} api={api} busy={busy} onNotice={setNotice} onRefresh={async()=>{const r=await api('settings');setSettings(r);setVersion(r.version);setTrialDraft(r.plusTrial||{});setFeatures(r.features);}}/></>}
 {page==='audit'&&<AdminAuditLog rows={audit} cursor={auditCursor} busy={busy} lookupUser={lookupAuditUser} onNavigate={goTo} onLoadMore={()=>void run(async()=>{const r=await api('audit',{cursor:auditCursor});setAudit([...audit,...(Array.isArray(r?.rows)?r.rows:[])]);setAuditCursor(r?.cursor||null);})} onOpenUser={uid=>{setAccount(null);setAccountNote('');setQuery(uid);setPage('users');void run(async()=>{setAccount(await api('user',{query:uid}));});}}/>}
 <footer>CampusMate Admin · ข้อมูลจริงจากระบบ CampusMate · เวลาแสดงตามประเทศไทย</footer></main></div></div>;
}
interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[CampusMate Admin ErrorBoundary]', error, errorInfo);
  }

  handleClearCacheAndSignOut = async () => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('campusmate_admin_') || key.startsWith('firebase:'))) {
          localStorage.removeItem(key);
        }
      }
      for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
        const key = sessionStorage.key(i);
        if (key && (key.startsWith('campusmate_admin_') || key.startsWith('firebase:'))) {
          sessionStorage.removeItem(key);
        }
      }
      await signOutAdmin();
    } catch {}
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="login">
          <div className="login-card" style={{ maxWidth: 520, textAlign: 'left' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#ef4444', marginBottom: 12 }}>
              <AlertTriangle size={28} />
              <h1 style={{ margin: 0, fontSize: 20, color: '#0f172a' }}>เกิดข้อผิดพลาดในการโหลดแดชบอร์ด</h1>
            </div>
            <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
              ระบบพบข้อผิดพลาดขณะแสดงผลหน้าจอแดชบอร์ด กรุณากดปุ่มด้านล่างเพื่อโหลดใหม่หรือรีเซ็ตเซสชัน
            </p>
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginBottom: 16, maxHeight: 140, overflow: 'auto', fontSize: 12, fontFamily: 'monospace', color: '#dc2626' }}>
              <strong>{this.state.error?.name}: </strong>{this.state.error?.message}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button className="primary" onClick={() => window.location.reload()}>
                <RefreshCw size={15} /> โหลดหน้าเว็บใหม่
              </button>
              <button onClick={this.handleClearCacheAndSignOut}>
                <LogOut size={15} /> ล้างแคช & เข้าสู่ระบบใหม่
              </button>
            </div>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
