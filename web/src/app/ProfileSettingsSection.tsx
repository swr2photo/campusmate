import { useCallback, useEffect, useState } from 'react';
import {
  AtSign,
  Bell,
  ChevronRight,
  Compass,
  ExternalLink,
  Eye,
  FileText,
  Gift,
  Info,
  Loader2,
  Lock,
  Mail,
  MessageSquareWarning,
  Palette,
  RefreshCw,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCog,
  X,
} from 'lucide-react';
import { openPromotionsModal } from './promoApi';
import { AccountSettingsSection } from './AccountSettingsSection';
import { AdminSiteControls } from './AdminSiteControls';
import { AdminTestControls } from './AdminTestControls';
import { BlockedUsersSection } from './BlockedUsersSection';
import { ProfileSecuritySection } from './ProfileSecuritySection';
import { currentUser, errorMessage, notifyPlusChanged, requestPlus, rpc, isPlusRequired } from './api';
import { isSuperAdminEmail } from './testAccess.mjs';
import { isGa4ConsentGranted, setGa4Consent, subscribeGa4Consent } from '../lib/ga4';
import {
  COMMUNITY_INTRO,
  COMMUNITY_SECTIONS,
  LEGAL_CONTACT,
  LEGAL_LAST_UPDATED,
  LEGAL_NOTICE_INTRO,
  LEGAL_NOTICE_SECTIONS,
} from '../../../src/content/legalDocuments.js';

export type ThemeMode = 'system' | 'light' | 'dark';

type AppPreferences = {
  theme: ThemeMode;
  recommendation: 'balanced' | 'recent';
  publicUsername: string;
  showOnlineStatus: boolean;
  notifications: {
    push: boolean;
    email: boolean;
    sms: boolean;
    team: boolean;
  };
};

type SettingsSheet =
  | null
  | 'account-info'
  | 'username'
  | 'discovery'
  | 'notifications'
  | 'appearance'
  | 'safety'
  | 'privacy'
  | 'feedback'
  | 'legal'
  | 'admin-controls';

type ProfileSettingsSectionProps = {
  email: string;
  emailVerified: boolean;
  studentId?: string;
  isDiscoverable: boolean;
  profileIsAdmin?: boolean;
  membershipFeatures?: Record<string, boolean>;
  searchSummary: string;
  onlineStatus: boolean;
  onlineStatusError?: string;
  blockedCount?: number;
  onChangeOnlineStatus: (next: boolean) => void | Promise<void>;
  onOpenSearchEditor: () => void;
  onJumpToSecurity: () => void;
  onThemeChange?: (mode: ThemeMode) => void;
  onDiscoverableChange?: (next: boolean) => void | Promise<void>;
};

const cardClass = 'rounded-[22px] bg-card ring-1 ring-border/50 overflow-hidden';

function readStoredThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem('campusmate_app_theme');
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    // Ignore localStorage error
  }
  return 'system';
}

function SettingRow({
  icon: Icon,
  iconBg,
  title,
  subtitle,
  rightText,
  onClick,
  href,
  isLast = false,
}: {
  icon: typeof Shield;
  iconBg: string;
  title: string;
  subtitle?: string;
  rightText?: string;
  onClick?: () => void;
  href?: string;
  isLast?: boolean;
}) {
  const inner = (
    <>
      <span
        className="grid size-9 shrink-0 place-items-center rounded-xl text-white shadow-xs"
        style={{ backgroundColor: iconBg }}
      >
        <Icon size={17} />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[14.5px] font-bold text-foreground">{title}</span>
        {subtitle && <span className="block truncate text-[12px] text-muted-foreground">{subtitle}</span>}
      </span>
      {rightText && (
        <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
          {rightText}
        </span>
      )}
      {href ? (
        <ExternalLink size={15} className="shrink-0 text-muted-foreground" />
      ) : (
        <ChevronRight size={17} className="shrink-0 text-muted-foreground" />
      )}
    </>
  );

  const rowClass = `flex w-full items-center gap-3 px-4 py-3.5 transition hover:bg-muted/45 ${
    !isLast ? 'border-b border-border/50' : ''
  }`;

  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={rowClass}>
        {inner}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={rowClass}>
      {inner}
    </button>
  );
}

export function ProfileSettingsSection({
  email,
  emailVerified,
  studentId,
  isDiscoverable,
  profileIsAdmin,
  membershipFeatures,
  searchSummary,
  onlineStatus,
  onlineStatusError,
  blockedCount,
  onChangeOnlineStatus,
  onOpenSearchEditor,
  onJumpToSecurity,
  onThemeChange,
  onDiscoverableChange,
}: ProfileSettingsSectionProps) {
  const user = currentUser();
  const [sheet, setSheet] = useState<SettingsSheet>(null);
  const [legalTab, setLegalTab] = useState<'guidelines' | 'legal' | 'about'>('guidelines');

  const [prefs, setPrefs] = useState<AppPreferences>({
    theme: readStoredThemeMode(),
    recommendation: 'balanced',
    publicUsername: '',
    showOnlineStatus: onlineStatus,
    notifications: { push: true, email: true, sms: false, team: true },
  });
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  const [visibilityMode, setVisibilityMode] = useState<'public' | 'incognito'>('public');
  const [usernameDraft, setUsernameDraft] = useState('');
  const [feedbackKind, setFeedbackKind] = useState<'bug' | 'feedback'>('feedback');
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const [saving, setSaving] = useState(false);
  const [switchingAdmin, setSwitchingAdmin] = useState(false);
  const [ga4Consent, setGa4ConsentState] = useState<boolean>(() => isGa4ConsentGranted());
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [sheetSuccess, setSheetSuccess] = useState<string | null>(null);

  useEffect(() => subscribeGa4Consent(() => setGa4ConsentState(isGa4ConsentGranted())), []);

  const loadPreferences = useCallback(async () => {
    try {
      const res = await rpc<{ preferences?: Partial<AppPreferences> }>('getAppPreferences', {});
      const p = res.preferences || {};
      const nextTheme = p.theme === 'light' || p.theme === 'dark' || p.theme === 'system' ? p.theme : readStoredThemeMode();
      setPrefs({
        theme: nextTheme,
        recommendation: p.recommendation === 'recent' ? 'recent' : 'balanced',
        publicUsername: p.publicUsername || '',
        showOnlineStatus: p.showOnlineStatus !== false,
        notifications: {
          push: p.notifications?.push !== false,
          email: p.notifications?.email !== false,
          sms: Boolean(p.notifications?.sms),
          team: p.notifications?.team !== false,
        },
      });
      setUsernameDraft(p.publicUsername || '');
      setPrefsLoaded(true);
    } catch {
      // Non-fatal: keep defaults if offline or unavailable
    }
  }, []);

  useEffect(() => {
    void loadPreferences();
  }, [loadPreferences]);

  useEffect(() => {
    if (sheet === 'discovery') {
      rpc<{ mode?: string }>('getVisibilityState', {})
        .then((res) => {
          setVisibilityMode(res.mode === 'incognito' ? 'incognito' : 'public');
        })
        .catch(() => undefined);
    }
    setSheetError(null);
    setSheetSuccess(null);
  }, [sheet]);

  useEffect(() => {
    if (!sheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) setSheet(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sheet, saving]);

  async function savePrefPatch(patch: Partial<AppPreferences> | { notifications?: Partial<AppPreferences['notifications']> }) {
    setSaving(true);
    setSheetError(null);
    setSheetSuccess(null);
    try {
      const res = await rpc<{ preferences?: Partial<AppPreferences> }>('saveAppPreferences', { settings: patch });
      const p = res.preferences || {};
      setPrefs((prev) => ({
        theme: p.theme ?? prev.theme,
        recommendation: p.recommendation ?? prev.recommendation,
        publicUsername: p.publicUsername ?? prev.publicUsername,
        showOnlineStatus: p.showOnlineStatus ?? prev.showOnlineStatus,
        notifications: { ...prev.notifications, ...(p.notifications || {}) },
      }));
      setSheetSuccess('บันทึกการตั้งค่าเรียบร้อยแล้ว');
    } catch (err) {
      setSheetError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleUsernameSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = usernameDraft.trim().toLowerCase().replace(/^@/, '');
    if (cleaned && !/^[a-z0-9_.]{3,30}$/.test(cleaned)) {
      setSheetError('ชื่อผู้ใช้ต้องยาว 3–30 ตัวอักษร และใช้ได้เฉพาะ a-z, 0-9, _ หรือ .');
      return;
    }
    await savePrefPatch({ publicUsername: cleaned });
    setUsernameDraft(cleaned);
  }

  async function handleVisibilityModeChange(mode: 'public' | 'incognito') {
    if (mode === 'incognito' && membershipFeatures?.incognito === false) {
      setSheetError('ฟีเจอร์โหมดไม่ระบุตัวตนถูกปิดใช้งานชั่วคราวโดยผู้ดูแลระบบ');
      return;
    }
    setSaving(true);
    setSheetError(null);
    try {
      await rpc('setProfileVisibility', { mode });
      setVisibilityMode(mode);
      setSheetSuccess(mode === 'incognito' ? 'เปิดโหมดไม่ระบุตัวตนแล้ว' : 'เปลี่ยนเป็นโหมดสาธารณะแล้ว');
    } catch (err) {
      if (isPlusRequired(err)) {
        setSheet(null);
        requestPlus('โหมดไม่ระบุตัวตน (Incognito)');
      } else {
        setSheetError(errorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleThemeSelect(mode: ThemeMode) {
    onThemeChange?.(mode);
    await savePrefPatch({ theme: mode });
  }

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (feedbackMsg.trim().length < 5) {
      setSheetError('กรุณาอธิบายรายละเอียดอย่างน้อย 5 ตัวอักษร');
      return;
    }
    setSaving(true);
    setSheetError(null);
    setSheetSuccess(null);
    try {
      await rpc('submitAppFeedback', {
        kind: feedbackKind,
        message: feedbackMsg.trim(),
        platform: 'web',
        appVersion: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '3.2.7',
        appBuild: typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'web',
        osVersion: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 32) : 'web',
        screen: 'ProfileSettings',
      });
      setFeedbackMsg('');
      setSheetSuccess('ส่งรายงานให้ทีมงานเรียบร้อยแล้ว ขอบคุณสำหรับคำแนะนำ');
    } catch (err) {
      setSheetError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleAdminMode() {
    const currentlyAdmin = user?.role === 'admin' || profileIsAdmin === true;
    setSwitchingAdmin(true);
    setCacheNotice(null);
    try {
      await rpc('switchAdminMode', { isAdmin: !currentlyAdmin });
      notifyPlusChanged();
      setCacheNotice(!currentlyAdmin ? 'สลับเข้าสู่โหมดผู้ดูแลระบบแล้ว' : 'สลับกลับเป็นโหมดผู้ใช้ทั่วไปแล้ว');
    } catch (err) {
      setCacheNotice(errorMessage(err));
    } finally {
      setSwitchingAdmin(false);
    }
  }

  function handleClearWebCache() {
    try {
      const removed: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (
          key &&
          key.startsWith('campusmate_') &&
          key !== 'campusmate_web_session' &&
          !key.startsWith('campusmate_web_e2ee_identity_')
        ) {
          removed.push(key);
        }
      }
      removed.forEach((k) => localStorage.removeItem(k));
      setCacheNotice(`ล้างแคชเบราว์เซอร์แล้ว (${removed.length} รายการ) · กุญแจแชตยังคงปลอดภัย`);
    } catch {
      setCacheNotice('ล้างแคชเบราว์เซอร์เรียบร้อยแล้ว');
    }
  }

  const canSeeAdminSection =
    user?.role === 'admin' || profileIsAdmin === true || isSuperAdminEmail(email || user?.email || '');
  const currentlyAdmin = user?.role === 'admin' || profileIsAdmin === true;

  const themeLabel =
    prefs.theme === 'dark' ? 'โหมดมืด' : prefs.theme === 'light' ? 'โหมดสว่าง' : 'ตามระบบ';

  return (
    <div className="space-y-5">
      {/* 0. โปรโมชั่นพิเศษ & คิวอาร์แนะนำเพื่อน */}
      <div className="space-y-2">
        <p className="px-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          โปรโมชั่นพิเศษ
        </p>
        <div className={cardClass}>
          <SettingRow
            icon={Gift}
            iconBg="#E11D48"
            title="โปรโมชั่นพิเศษและคิวอาร์แนะนำเพื่อน"
            subtitle="ชวนเพื่อนสแกนรับทดลอง Plus 1 วัน หรือสแกนคิวอาร์โปรโมชั่น"
            rightText="สแกน QR"
            onClick={() => openPromotionsModal()}
            isLast
          />
        </div>
      </div>

      {/* 1. บัญชีของฉัน */}
      <div className="space-y-2">
        <p className="px-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          บัญชีของฉัน
        </p>
        <div className={cardClass}>
          <SettingRow
            icon={Shield}
            iconBg="#2563EB"
            title="บัญชีและความปลอดภัย"
            subtitle={emailVerified ? `ยืนยันอีเมลแล้ว · ${email}` : email}
            rightText={emailVerified ? 'ปลอดภัย' : undefined}
            onClick={() => setSheet('account-info')}
          />
          <SettingRow
            icon={AtSign}
            iconBg="#7C3AED"
            title="ชื่อผู้ใช้"
            subtitle={
              prefs.publicUsername
                ? `@${prefs.publicUsername}`
                : prefsLoaded
                  ? 'ยังไม่ได้ตั้งชื่อผู้ใช้สาธารณะ'
                  : 'กำลังโหลด...'
            }
            onClick={() => setSheet('username')}
            isLast
          />
        </div>
      </div>

      {/* 2. การหาเพื่อน */}
      <div className="space-y-2">
        <p className="px-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          การหาเพื่อน
        </p>
        <div className={cardClass}>
          <SettingRow
            icon={SlidersHorizontal}
            iconBg="#0891B2"
            title="ตั้งค่าการจับคู่"
            subtitle={searchSummary}
            onClick={onOpenSearchEditor}
          />
          <SettingRow
            icon={Compass}
            iconBg="#10B981"
            title="การมองเห็นและการแนะนำ"
            subtitle={`${isDiscoverable ? 'แสดงในหน้าค้นหา' : 'ซ่อนจากการค้นหา'} · ลำดับ${
              prefs.recommendation === 'recent' ? 'คนที่เข้าใช้งานล่าสุด' : 'สมดุล'
            }`}
            onClick={() => setSheet('discovery')}
            isLast
          />
        </div>
      </div>

      {/* 3. แอปของฉัน */}
      <div className="space-y-2">
        <p className="px-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          แอปของฉัน
        </p>
        <div className={cardClass}>
          <SettingRow
            icon={Bell}
            iconBg="#F97316"
            title="การแจ้งเตือน"
            subtitle={`ประกาศทีมงาน${prefs.notifications.team ? 'เปิดอยู่' : 'ปิดอยู่'} · อีเมล${
              prefs.notifications.email ? 'เปิดอยู่' : 'ปิดอยู่'
            }`}
            onClick={() => setSheet('notifications')}
          />
          <SettingRow
            icon={Palette}
            iconBg="#EC4899"
            title="ธีมและการแสดงผล"
            subtitle={`${themeLabel} · สถานะออนไลน์${onlineStatus ? 'เปิดอยู่' : 'ปิดอยู่'}`}
            onClick={() => setSheet('appearance')}
            isLast
          />
        </div>
      </div>

      {/* 4. ความปลอดภัยและความเป็นส่วนตัว */}
      <div className="space-y-2">
        <p className="px-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          ความปลอดภัยและความเป็นส่วนตัว
        </p>
        <div className={cardClass}>
          <SettingRow
            icon={ShieldCheck}
            iconBg="#059669"
            title="ศูนย์ความปลอดภัย"
            subtitle="การยืนยันสองชั้น (2FA), Passkey, บัญชีที่บล็อก และเคล็ดลับปลอดภัย"
            rightText="2FA"
            onClick={() => setSheet('safety')}
          />
          <SettingRow
            icon={Lock}
            iconBg="#4F46E5"
            title="ความเป็นส่วนตัวและนโยบายข้อมูล"
            subtitle="PDPA การสำรองคีย์ E2EE และแคชบนเว็บ"
            onClick={() => setSheet('privacy')}
            isLast
          />
        </div>
      </div>

      {/* 5. ช่วยเหลือและเกี่ยวกับแอป */}
      <div className="space-y-2">
        <p className="px-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          ช่วยเหลือและเกี่ยวกับแอป
        </p>
        <div className={cardClass}>
          <SettingRow
            icon={MessageSquareWarning}
            iconBg="#D97706"
            title="แจ้งปัญหาหรือส่งข้อเสนอแนะ"
            subtitle="ส่งข้อความถึงทีมพัฒนา CampusMate โดยตรง"
            onClick={() => setSheet('feedback')}
          />
          <SettingRow
            icon={Mail}
            iconBg="#0284C7"
            title="ติดต่อทีมงาน"
            subtitle={LEGAL_CONTACT.supportEmail}
            href={`mailto:${LEGAL_CONTACT.supportEmail}?subject=CampusMate%20Support`}
          />
          <SettingRow
            icon={FileText}
            iconBg="#475569"
            title="เงื่อนไขการให้บริการ"
            subtitle="อ่านข้อกำหนดและเงื่อนไขฉบับเต็ม"
            href="/terms.html"
          />
          <SettingRow
            icon={Info}
            iconBg="#64748B"
            title="หลักปฏิบัติชุมชน ข้อกฎหมาย และเกี่ยวกับเรา"
            subtitle={`ปรับปรุงล่าสุด ${LEGAL_LAST_UPDATED}`}
            onClick={() => {
              setLegalTab('guidelines');
              setSheet('legal');
            }}
            isLast
          />
        </div>
      </div>

      {/* 6. ผู้ดูแลระบบ (Conditional) */}
      {canSeeAdminSection && (
        <div className="space-y-2">
          <p className="px-1 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            ผู้ดูแลระบบ
          </p>
          <div className={cardClass}>
            <SettingRow
              icon={UserCog}
              iconBg="#E11D48"
              title={
                switchingAdmin
                  ? 'กำลังสลับบทบาท...'
                  : currentlyAdmin
                    ? 'สลับเป็นผู้ใช้ทั่วไป'
                    : 'สลับเป็นผู้ดูแลระบบ'
              }
              subtitle={currentlyAdmin ? 'กำลังใช้งานสิทธิ์ Admin Mode' : 'เปิดสิทธิ์ตรวจสอบและจัดการระบบ'}
              onClick={() => void handleToggleAdminMode()}
            />
            <SettingRow
              icon={SlidersHorizontal}
              iconBg="#7C3AED"
              title="ตั้งค่าทดสอบและควบคุมระบบเว็บไซต์"
              subtitle="สลับสิทธิ์ Plus ทดสอบ คิวอาร์โปรโมชั่น โหมดปิดปรับปรุง และรีเซ็ตแคช"
              onClick={() => setSheet('admin-controls')}
            />
            <SettingRow
              icon={ExternalLink}
              iconBg="#B91C1C"
              title="เปิดหน้าจัดการระบบ (Admin Console)"
              subtitle="จัดการผู้ใช้งาน รายงาน และสถานะระบบ"
              href="/admin.html"
              isLast
            />
          </div>
        </div>
      )}

      {cacheNotice && (
        <p role="status" className="rounded-2xl bg-primary/10 px-4 py-2.5 text-xs font-semibold text-primary">
          {cacheNotice}
        </p>
      )}

      {/* Sheet / Modal Dialog */}
      {sheet && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setSheet(null);
          }}
        >
          <div className="max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] border border-border/60 bg-background p-5 shadow-2xl sm:rounded-[28px] sm:p-6">
            <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-3.5">
              <h3 className="text-base font-black text-foreground">
                {sheet === 'account-info' && 'บัญชีและความปลอดภัย'}
                {sheet === 'username' && 'ตั้งชื่อผู้ใช้ (@username)'}
                {sheet === 'discovery' && 'การมองเห็นและการแนะนำ'}
                {sheet === 'notifications' && 'การแจ้งเตือน'}
                {sheet === 'appearance' && 'ธีมและการแสดงผล'}
                {sheet === 'safety' && 'ศูนย์ความปลอดภัย'}
                {sheet === 'privacy' && 'ความเป็นส่วนตัวและข้อมูล'}
                {sheet === 'feedback' && 'แจ้งปัญหา / ส่งข้อเสนอแนะ'}
                {sheet === 'legal' && 'เอกสารและข้อมูลเกี่ยวกับแอป'}
                {sheet === 'admin-controls' && 'ตั้งค่าทดสอบและควบคุมระบบเว็บไซต์'}
              </h3>
              <button
                type="button"
                disabled={saving}
                onClick={() => setSheet(null)}
                aria-label="ปิด"
                className="grid size-8 place-items-center rounded-full border border-border/60 text-muted-foreground hover:text-foreground"
              >
                <X size={15} />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {sheetError && (
                <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
                  {sheetError}
                </p>
              )}
              {sheetSuccess && (
                <p role="status" className="rounded-xl bg-emerald-500/12 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  {sheetSuccess}
                </p>
              )}

              {/* Account info */}
              {sheet === 'account-info' && (
                <div className="space-y-3 text-sm">
                  <div className="space-y-2 rounded-2xl border border-border/70 bg-card p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">อีเมลสถาบัน</span>
                      <span className="font-bold text-foreground">{email}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">สถานะยืนยันอีเมล</span>
                      <span className={`font-bold ${emailVerified ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}`}>
                        {emailVerified ? 'ยืนยันแล้ว' : 'ยังไม่ยืนยัน'}
                      </span>
                    </div>
                    {studentId && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">รหัสนักศึกษา</span>
                        <span className="font-bold text-foreground">{studentId}</span>
                      </div>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    จัดการการยืนยันตัวตนสองชั้น (Passkey / Authenticator) และบัญชีที่บล็อกได้ในศูนย์ความปลอดภัย
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSheet('safety');
                      onJumpToSecurity?.();
                    }}
                    className="w-full rounded-2xl bg-primary py-3 text-xs font-extrabold text-primary-foreground"
                  >
                    เปิดศูนย์ความปลอดภัย (ตั้งค่า 2FA)
                  </button>
                </div>
              )}

              {/* Username editor */}
              {sheet === 'username' && (
                <form onSubmit={(e) => void handleUsernameSubmit(e)} className="space-y-3">
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    ตั้งชื่อผู้ใช้ความยาว 3–30 ตัวอักษร (a-z, 0-9, _ หรือ .) หรือเว้นว่างไว้เพื่อลบชื่อผู้ใช้ออก
                  </p>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">
                      @
                    </span>
                    <input
                      type="text"
                      value={usernameDraft}
                      onChange={(e) => setUsernameDraft(e.target.value)}
                      placeholder="username_psu"
                      className="w-full rounded-2xl border border-border bg-card py-2.5 pl-8 pr-4 text-sm font-semibold text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-primary py-3 text-xs font-extrabold text-primary-foreground disabled:opacity-50"
                  >
                    {saving && <Loader2 size={14} className="animate-spin" />}
                    บันทึกชื่อผู้ใช้
                  </button>
                </form>
              )}

              {/* Discovery & recommendation */}
              {sheet === 'discovery' && (
                <div className="space-y-4">
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card p-3.5">
                    <div>
                      <p className="text-sm font-bold text-foreground">แสดงโปรไฟล์ในการค้นหา</p>
                      <p className="text-xs text-muted-foreground">ปิดเมื่อต้องการพักจากการถูกปัดชั่วคราว</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={isDiscoverable}
                      onChange={(e) => void onDiscoverableChange?.(e.target.checked)}
                      className="size-4 accent-primary"
                    />
                  </label>

                  <div className="space-y-2">
                    <p className="text-xs font-extrabold text-foreground">โหมดความเป็นส่วนตัว</p>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'public' as const, label: 'สาธารณะ', desc: 'ทุกคนในรัศมีเห็นโปรไฟล์คุณ' },
                        {
                          id: 'incognito' as const,
                          label: 'ไม่ระบุตัวตน (Plus)',
                          desc:
                            membershipFeatures?.incognito === false
                              ? 'ปิดใช้งานชั่วคราวโดยผู้ดูแลระบบ'
                              : 'แสดงเฉพาะคนที่คุณกดถูกใจ',
                        },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={saving || (opt.id === 'incognito' && membershipFeatures?.incognito === false)}
                          onClick={() => void handleVisibilityModeChange(opt.id)}
                          className={`rounded-2xl border p-3 text-left transition disabled:opacity-55 ${
                            visibilityMode === opt.id
                              ? 'border-primary bg-primary/8'
                              : 'border-border bg-card hover:bg-muted/40'
                          }`}
                        >
                          <p className="flex items-center gap-1 text-xs font-extrabold text-foreground">
                            {opt.id === 'incognito' ? <Sparkles size={12} className="text-amber-500" /> : <Eye size={12} />}
                            {opt.label}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">{opt.desc}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-extrabold text-foreground">ลำดับการแนะนำโปรไฟล์</p>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'balanced' as const, label: 'แนะนำแบบสมดุล', desc: 'ความสนใจและคณะที่ใกล้เคียงกัน' },
                        { id: 'recent' as const, label: 'เพิ่งใช้งานล่าสุด', desc: 'เน้นเพื่อนที่กำลังออนไลน์หรือเพิ่งใช้งาน' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={saving}
                          onClick={() => void savePrefPatch({ recommendation: opt.id })}
                          className={`rounded-2xl border p-3 text-left transition ${
                            prefs.recommendation === opt.id
                              ? 'border-primary bg-primary/8'
                              : 'border-border bg-card hover:bg-muted/40'
                          }`}
                        >
                          <p className="text-xs font-extrabold text-foreground">{opt.label}</p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">{opt.desc}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Notifications */}
              {sheet === 'notifications' && (
                <div className="space-y-2.5">
                  {[
                    {
                      key: 'push' as const,
                      label: 'การแจ้งเตือนแมตช์และข้อความใหม่',
                      desc: 'แจ้งเตือนเมื่อมีคนกดใจ แมตช์ หรือส่งข้อความในแชต',
                    },
                    {
                      key: 'team' as const,
                      label: 'ข่าวสารและประกาศจาก CampusMate',
                      desc: 'ประกาศกิจกรรมในวิทยาเขตและอัปเดตสำคัญ',
                    },
                    {
                      key: 'email' as const,
                      label: 'การแจ้งเตือนทางอีเมลสถาบัน',
                      desc: 'การแจ้งเตือนด้านความปลอดภัยของบัญชีและการยืนยัน OTP',
                    },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card p-3.5"
                    >
                      <div>
                        <p className="text-sm font-bold text-foreground">{item.label}</p>
                        <p className="text-xs text-muted-foreground">{item.desc}</p>
                      </div>
                      <input
                        type="checkbox"
                        disabled={saving}
                        checked={prefs.notifications[item.key]}
                        onChange={(e) =>
                          void savePrefPatch({
                            notifications: {
                              ...prefs.notifications,
                              [item.key]: e.target.checked,
                            },
                          })
                        }
                        className="size-4 accent-primary"
                      />
                    </label>
                  ))}
                </div>
              )}

              {/* Appearance & online status */}
              {sheet === 'appearance' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-extrabold text-foreground">โหมดธีมการแสดงผล</p>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'system' as const, label: 'ตามระบบ' },
                        { id: 'light' as const, label: 'โหมดสว่าง' },
                        { id: 'dark' as const, label: 'โหมดมืด' },
                      ].map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          disabled={saving}
                          onClick={() => void handleThemeSelect(mode.id)}
                          className={`rounded-2xl border py-2.5 text-xs font-extrabold transition ${
                            prefs.theme === mode.id
                              ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                              : 'border-border bg-card text-foreground hover:bg-muted/40'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card p-3.5">
                    <div>
                      <p className="text-sm font-bold text-foreground">แสดงสถานะออนไลน์</p>
                      <p className="text-xs text-muted-foreground">
                        ปิดแล้วคุณจะไม่เห็นสถานะออนไลน์ของผู้อื่นเช่นกัน
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={onlineStatus}
                      onChange={(e) => void onChangeOnlineStatus(e.target.checked)}
                      className="size-4 accent-primary"
                    />
                  </label>
                  {onlineStatusError && <p className="text-xs text-destructive">{onlineStatusError}</p>}
                </div>
              )}

              {/* Safety Center */}
              {sheet === 'safety' && (
                <div className="space-y-4 text-xs leading-relaxed text-muted-foreground">
                  <ProfileSecuritySection />

                  <BlockedUsersSection />

                  <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-4 text-foreground">
                    <p className="font-extrabold text-emerald-700 dark:text-emerald-300">เคล็ดลับการนัดพบที่ปลอดภัย</p>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
                      <li>นัดพบในพื้นที่สาธารณะภายในวิทยาเขตหรือร้านที่มีคนพลุกพล่านเสมอ</li>
                      <li>แจ้งเพื่อนสนิทหรือคนในครอบครัวเกี่ยวกับเวลาและสถานที่นัด</li>
                      <li>ห้ามส่งรหัส OTP รหัสผ่าน หรือโอนเงินให้ผู้อื่นไม่ว่ากรณีใด ๆ</li>
                      <li>หากรู้สึกไม่ปลอดภัย สามารถกดรายงานหรือบล็อกบัญชีได้ทันทีในหน้าแชตและโปรไฟล์</li>
                    </ul>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFeedbackKind('bug');
                        setSheet('feedback');
                      }}
                      className="flex-1 rounded-2xl bg-primary py-2.5 text-xs font-extrabold text-primary-foreground"
                    >
                      แจ้งเหตุ / รายงานปัญหา
                    </button>
                    <a
                      href={`mailto:${LEGAL_CONTACT.supportEmail}?subject=CampusMate%20Safety%20Report`}
                      className="flex-1 rounded-2xl border border-border bg-card py-2.5 text-center text-xs font-extrabold text-foreground hover:bg-muted"
                    >
                      อีเมลติดต่อทีมงาน
                    </a>
                  </div>
                </div>
              )}

              {/* Privacy overview */}
              {sheet === 'privacy' && (
                <div className="space-y-3">
                  <AccountSettingsSection onSignOut={() => undefined} showSignOut={false} />
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card p-3.5">
                    <div>
                      <p className="text-sm font-bold text-foreground">
                        วิเคราะห์การใช้งานเพื่อพัฒนาแอป (Google Analytics 4)
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        ส่งเฉพาะเหตุการณ์การใช้งานแบบไม่ระบุตัวตนตามความยินยอม PDPA (ไม่เก็บอีเมลหรือข้อความแชต และถอนความยินยอมได้ตลอดเวลา)
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={ga4Consent}
                      onChange={(e) => {
                        const granted = e.target.checked;
                        setGa4Consent(granted);
                        setGa4ConsentState(granted);
                        setSheetSuccess(
                          granted
                            ? 'เปิดการส่งสถิติการใช้งาน GA4 ตามความยินยอม PDPA แล้ว'
                            : 'ปิดการส่งสถิติการใช้งาน GA4 เรียบร้อยแล้ว',
                        );
                      }}
                      className="size-4 accent-primary"
                    />
                  </label>
                  <div className="rounded-2xl border border-border/70 bg-card p-4 text-xs leading-relaxed text-muted-foreground">
                    <p className="font-bold text-foreground">ข้อมูลและสิทธิ์ตามกฎหมาย PDPA</p>
                    <p className="mt-1">
                      ข้อความแชตส่วนตัวและแชตกลุ่มของคุณได้รับการเข้ารหัสแบบ End-to-End (E2EE) จากอุปกรณ์ต้นทางถึงผู้รับโดยตรง
                    </p>
                    {typeof blockedCount === 'number' && (
                      <p className="mt-2 font-semibold text-foreground">บัญชีที่คุณบล็อกไว้ในระบบ: {blockedCount} บัญชี</p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={handleClearWebCache}
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-card py-2.5 text-xs font-extrabold text-foreground hover:bg-muted"
                    >
                      <RefreshCw size={13} />
                      ล้างแคชเว็บชั่วคราว
                    </button>
                    <a
                      href="/privacy.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-primary py-2.5 text-xs font-extrabold text-primary-foreground"
                    >
                      <ExternalLink size={13} />
                      อ่านนโยบายความเป็นส่วนตัว
                    </a>
                  </div>
                </div>
              )}

              {/* App Feedback */}
              {sheet === 'feedback' && (
                <form onSubmit={(e) => void handleSubmitFeedback(e)} className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'feedback' as const, label: 'เสนอแนะฟีเจอร์' },
                      { id: 'bug' as const, label: 'แจ้งบั๊ก / ปัญหาการใช้งาน' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFeedbackKind(opt.id)}
                        className={`rounded-2xl border py-2.5 text-xs font-extrabold transition ${
                          feedbackKind === opt.id
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-card text-muted-foreground'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={4}
                    maxLength={2000}
                    value={feedbackMsg}
                    onChange={(e) => setFeedbackMsg(e.target.value)}
                    placeholder="เล่ารายละเอียดของปัญหาที่พบ หรือคำแนะนำที่คุณอยากให้ CampusMate พัฒนาเพิ่มเติม..."
                    className="w-full rounded-2xl border border-border bg-card p-3.5 text-sm text-foreground outline-none focus:border-primary"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-primary py-3 text-xs font-extrabold text-primary-foreground disabled:opacity-50"
                  >
                    {saving && <Loader2 size={14} className="animate-spin" />}
                    ส่งข้อความให้ทีมงาน
                  </button>
                </form>
              )}

              {/* Legal & Guidelines & About */}
              {sheet === 'legal' && (
                <div className="space-y-3">
                  <div className="flex gap-1.5">
                    {[
                      { id: 'guidelines' as const, label: 'หลักปฏิบัติชุมชน' },
                      { id: 'legal' as const, label: 'ข้อกฎหมายและ PDPA' },
                      { id: 'about' as const, label: 'เกี่ยวกับแอป' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setLegalTab(t.id)}
                        className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                          legalTab === t.id
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-card text-muted-foreground ring-1 ring-border'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {legalTab === 'guidelines' && (
                    <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
                      <p className="rounded-xl bg-muted/60 p-3 text-foreground">{COMMUNITY_INTRO}</p>
                      {COMMUNITY_SECTIONS.map((sec: { title: string; content: string }) => (
                        <div key={sec.title} className="space-y-1">
                          <p className="font-bold text-foreground">{sec.title}</p>
                          <p className="whitespace-pre-line">{sec.content}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {legalTab === 'legal' && (
                    <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
                      <p className="rounded-xl bg-muted/60 p-3 text-foreground">{LEGAL_NOTICE_INTRO}</p>
                      {LEGAL_NOTICE_SECTIONS.map((sec: { title: string; content: string }) => (
                        <div key={sec.title} className="space-y-1">
                          <p className="font-bold text-foreground">{sec.title}</p>
                          <p className="whitespace-pre-line">{sec.content}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {legalTab === 'about' && (
                    <div className="space-y-3 rounded-2xl border border-border/70 bg-card p-4 text-xs leading-relaxed text-muted-foreground">
                      <p className="text-sm font-black text-foreground">CampusMate (เวอร์ชันเว็บ)</p>
                      <p>
                        แพลตฟอร์มเชื่อมต่อเพื่อนร่วมมหาวิทยาลัย ค้นหาคนที่มีความสนใจคล้ายกัน นัดพบและหาตี้กิจกรรมในวิทยาเขตอย่างปลอดภัย พร้อมระบบแชตเข้ารหัส End-to-End (E2EE)
                      </p>
                      <div className="space-y-1 pt-1 text-foreground">
                        <p>
                          เวอร์ชันแอป:{' '}
                          <span className="font-bold">
                            {typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '3.2.7'}
                          </span>
                        </p>
                        <p>
                          ติดต่อทีมพัฒนา / DPO:{' '}
                          <a href={`mailto:${LEGAL_CONTACT.dpoEmail}`} className="font-bold text-primary underline">
                            {LEGAL_CONTACT.dpoEmail}
                          </a>
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Admin Controls */}
              {sheet === 'admin-controls' && (
                <div className="space-y-4">
                  {isSuperAdminEmail(email || user?.email || '') && <AdminTestControls />}
                  {currentlyAdmin && <AdminSiteControls />}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
