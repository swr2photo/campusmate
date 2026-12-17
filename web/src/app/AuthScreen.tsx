import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { GoogleAuthProvider, getRedirectResult, signInWithPopup, signInWithRedirect, signOut as fbSignOut, type UserCredential } from 'firebase/auth';
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  GraduationCap,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { Mascot } from '../components/mascot';
import { auth } from '../lib/firebase';
import { evaluatePasswordRules, getPasswordIssues, PASSWORD_MISMATCH_MESSAGE } from '../lib/password-policy';
import {
  cancelMfa,
  currentUser,
  errorMessage,
  forgotPassword,
  openMfaPopup,
  recoverMfaLogin,
  reloadSession,
  requestMfaAppApproval,
  rpc,
  signIn,
  signInWithGoogle,
  signOut,
  signUp,
  subscribeMfa,
  verifyMfaTotp,
  type MfaPending,
  type Principal,
} from './api';
import {
  REGION_CATEGORIES,
  SELECTABLE_INSTITUTIONS,
  composeInstitutionEmail,
  findInstitutionByEmail,
  findInstitutionById,
  isAllowedInstitutionEmail,
  matchesInstitutionDomain,
  matchesRegionCategory,
  validateInstitutionEmail,
  type SelectableInstitution,
} from './institutions.mjs';

export interface AuthScreenProps {
  pendingUser?: Principal | null;
  blockedNotice?: string;
  onClearBlockedNotice?: () => void;
}

type FeedbackNotice = {
  tone: 'error' | 'info' | 'success';
  text: string;
  switchToUni?: SelectableInstitution;
  switchToSignin?: boolean;
};

const PASSWORD_CHIPS = [
  ['minLength', '8 ตัวขึ้นไป'],
  ['upper', 'A-Z'],
  ['lower', 'a-z'],
  ['digit', '0-9'],
  ['special', 'อักขระพิเศษ'],
] as const;

const VERIFY_RESEND_SECONDS = 60;
const GOOGLE_REDIRECT_INSTITUTION_KEY = 'campusmate.googleRedirectInstitution';
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function AuthScreen({ pendingUser, blockedNotice, onClearBlockedNotice }: AuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [selectedUniId, setSelectedUniId] = useState<string>('psu');
  const selectedUni = useMemo(() => findInstitutionById(selectedUniId), [selectedUniId]);
  const [selectedDomain, setSelectedDomain] = useState<string>(() => findInstitutionById('psu').primaryDomain);

  const [localPart, setLocalPart] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [showUniModal, setShowUniModal] = useState(false);
  const [uniSearch, setUniSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [showDomainMenu, setShowDomainMenu] = useState(false);

  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [notice, setNotice] = useState<FeedbackNotice | null>(null);
  const [mfa, setMfa] = useState<MfaPending | null>(null);
  const [mfaTotpCode, setMfaTotpCode] = useState('');
  const [mfaRecoveryCode, setMfaRecoveryCode] = useState('');
  const [mfaNow, setMfaNow] = useState(() => Date.now());

  // Verification pending state (for unverified institutional accounts)
  const [otpCode, setOtpCode] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [checkVerifyBusy, setCheckVerifyBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [verifyNotice, setVerifyNotice] = useState<{ tone: 'info' | 'success' | 'error'; text: string } | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const domainMenuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const signingUp = mode === 'signup';
  const anyBusy = busy || googleBusy || resetBusy;

  useEffect(() => subscribeMfa(setMfa), []);
  useEffect(() => {
    if (!mfa) {
      setMfaTotpCode('');
      setMfaRecoveryCode('');
      return;
    }
    setMfaNow(Date.now());
    const timer = window.setInterval(() => setMfaNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [!!mfa]);

  // Ensure selectedDomain stays locked inside selectedUni.emailDomains
  useEffect(() => {
    if (!selectedUni.emailDomains.includes(selectedDomain)) {
      setSelectedDomain(selectedUni.primaryDomain);
    }
  }, [selectedUni, selectedDomain]);

  // Countdown timer for email verification resend cooldown
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  // Close domain menu / institution modal on outside click or Escape
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setShowDomainMenu(false);
        setShowUniModal(false);
      }
    }
    function handleMouseDown(event: MouseEvent) {
      if (domainMenuRef.current && !domainMenuRef.current.contains(event.target as Node)) {
        setShowDomainMenu(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, []);

  useEffect(() => {
    if (!showUniModal) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [showUniModal]);

  const cleanLocal = localPart.trim().toLowerCase();
  const fullEmail = useMemo(
    () => composeInstitutionEmail(cleanLocal, selectedDomain),
    [cleanLocal, selectedDomain],
  );

  const filteredInstitutions = useMemo(() => {
    const query = uniSearch.trim().toLowerCase();
    return SELECTABLE_INSTITUTIONS.filter((uni) => {
      if (!matchesRegionCategory(uni, regionFilter)) return false;
      if (!query) return true;
      return (
        uni.nameTh.toLowerCase().includes(query) ||
        uni.shortName.toLowerCase().includes(query) ||
        uni.id.toLowerCase().includes(query) ||
        uni.region.toLowerCase().includes(query) ||
        uni.emailDomains.some((d) => d.toLowerCase().includes(query) || `@${d}`.includes(query))
      );
    });
  }, [uniSearch, regionFilter]);

  function clearFeedback() {
    setNotice(null);
    onClearBlockedNotice?.();
  }

  function handleSelectUniversity(uni: SelectableInstitution) {
    setSelectedUniId(uni.id);
    setSelectedDomain(uni.primaryDomain);
    setShowDomainMenu(false);
    setShowUniModal(false);
    setUniSearch('');
    clearFeedback();
  }

  function handleLocalPartChange(raw: string) {
    clearFeedback();
    const cleaned = raw.replace(/\s+/g, '');
    if (!cleaned.includes('@')) {
      setLocalPart(cleaned);
      return;
    }

    // Never allow typing or pasting an arbitrary @domain; lock strictly to selectedUni
    const atIndex = cleaned.indexOf('@');
    const beforeAt = cleaned.slice(0, atIndex);
    const domainInput = cleaned
      .slice(atIndex + 1)
      .replace(/@.*/g, '')
      .trim()
      .toLowerCase();

    setLocalPart(beforeAt);
    if (!domainInput) {
      setNotice({
        tone: 'info',
        text: `ระบบล็อก @${selectedDomain} ให้แล้ว ใส่เฉพาะรหัสนักศึกษาหรือชื่อบัญชีหน้า @`,
      });
      return;
    }

    const matchingDomain = selectedUni.emailDomains.find(
      (d) => domainInput === d || domainInput.endsWith(`.${d}`),
    );
    if (matchingDomain) {
      setSelectedDomain(matchingDomain);
      return;
    }

    const otherUni = findInstitutionByEmail(`${beforeAt || 'student'}@${domainInput}`);
    if (otherUni) {
      setNotice({
        tone: 'error',
        text: `ระบบล็อกโดเมนเฉพาะ ${selectedUni.shortName} เท่านั้น — ไม่อนุญาต @${domainInput}`,
        switchToUni: otherUni,
      });
    } else {
      setNotice({
        tone: 'error',
        text: `ไม่อนุญาตให้ใช้อีเมล @${domainInput} — ต้องใช้อีเมลสถาบัน ${selectedUni.shortName} (${selectedUni.emailDomains.map((d) => `@${d}`).join(', ')}) เท่านั้น`,
      });
    }
  }

  function switchMode(nextMode: 'signin' | 'signup') {
    setMode(nextMode);
    setConfirmPassword('');
    setShowConfirmPassword(false);
    setShowDomainMenu(false);
    clearFeedback();
  }

  async function completeGoogleSignIn(result: UserCredential, selectedUni: SelectableInstitution) {
    const googleEmail = String(result.user?.email || '').trim().toLowerCase();
      const idToken = GoogleAuthProvider.credentialFromResult(result)?.idToken;
      await fbSignOut(auth).catch(() => {});

      if (!idToken) {
        throw new Error('Google ไม่ได้ส่งข้อมูลยืนยันตัวตนกลับมา กรุณาลองใหม่อีกครั้ง');
      }

      if (!isAllowedInstitutionEmail(googleEmail)) {
        setNotice({
          tone: 'error',
          text: `ไม่อนุญาตให้เข้าใช้งานด้วย ${googleEmail || 'อีเมลทั่วไป'} — กรุณาเลือกบัญชี Google ที่ใช้อีเมลของ ${selectedUni.shortName} เท่านั้น`,
        });
        return;
      }

      if (!matchesInstitutionDomain(googleEmail, selectedUni)) {
        const matched = findInstitutionByEmail(googleEmail);
        setNotice({
          tone: 'error',
          text: `บัญชี ${googleEmail} ไม่ใช่อีเมลของ ${selectedUni.shortName} (ต้องลงท้ายด้วย ${selectedUni.emailDomains.map((d) => `@${d}`).join(' หรือ ')})`,
          switchToUni: matched || undefined,
        });
        return;
      }

      await signInWithGoogle(idToken, selectedUni);
  }

  async function handleGoogleSignIn() {
    if (anyBusy) return;
    setGoogleBusy(true);
    clearFeedback();
    try {
      const result = await signInWithPopup(auth, googleProvider);
      await completeGoogleSignIn(result, selectedUni);
    } catch (failure: unknown) {
      const code = typeof failure === 'object' && failure && 'code' in failure ? String((failure as { code?: unknown }).code) : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        sessionStorage.setItem(GOOGLE_REDIRECT_INSTITUTION_KEY, selectedUni.id);
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      setNotice({ tone: 'error', text: errorMessage(failure) });
    } finally {
      setGoogleBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    getRedirectResult(auth)
      .then((result) => {
        const redirectInstitutionId = sessionStorage.getItem(GOOGLE_REDIRECT_INSTITUTION_KEY);
        sessionStorage.removeItem(GOOGLE_REDIRECT_INSTITUTION_KEY);
        if (!active || !result) return;
        setGoogleBusy(true);
        return completeGoogleSignIn(result, findInstitutionById(redirectInstitutionId || 'psu'));
      })
      .catch((failure: unknown) => {
        if (active) setNotice({ tone: 'error', text: errorMessage(failure) });
      })
      .finally(() => {
        if (active) setGoogleBusy(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleForgotPassword() {
    if (anyBusy) return;
    clearFeedback();
    if (!cleanLocal) {
      setNotice({
        tone: 'error',
        text: 'กรุณากรอกรหัสนักศึกษาหรือชื่อบัญชีหน้า @ ก่อนกดลืมรหัสผ่าน',
      });
      return;
    }
    const emailError = validateInstitutionEmail(fullEmail, selectedUni, 'signin');
    if (emailError) {
      setNotice({ tone: 'error', text: emailError });
      return;
    }

    setResetBusy(true);
    try {
      await forgotPassword(fullEmail, selectedUni);
      setNotice({
        tone: 'success',
        text: `ส่งคำแนะนำการตั้งรหัสผ่านใหม่ไปที่ ${fullEmail} แล้ว (กรุณาตรวจสอบ Inbox และโฟลเดอร์ Junk/Spam)`,
      });
    } catch (failure) {
      setNotice({ tone: 'error', text: errorMessage(failure) });
    } finally {
      setResetBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (anyBusy) return;
    clearFeedback();

    if (!cleanLocal) {
      setNotice({
        tone: 'error',
        text:
          selectedUni.id === 'psu'
            ? 'กรุณากรอกรหัสนักศึกษาหรือชื่อบัญชีหน้า @'
            : `กรุณากรอกชื่อบัญชีอีเมลของ ${selectedUni.shortName}`,
      });
      return;
    }

    const emailError = validateInstitutionEmail(fullEmail, selectedUni, mode);
    if (emailError) {
      setNotice({ tone: 'error', text: emailError });
      return;
    }

    if (!password) {
      setNotice({ tone: 'error', text: 'กรุณากรอกรหัสผ่าน' });
      return;
    }

    if (signingUp) {
      if (!confirmPassword) {
        setNotice({ tone: 'error', text: 'กรุณากรอกยืนยันรหัสผ่านครั้งที่ 2' });
        return;
      }
      const issues = getPasswordIssues(password, {
        email: fullEmail,
        confirmPassword,
      });
      if (issues.length > 0) {
        setNotice({ tone: 'error', text: issues[0] });
        return;
      }
    }

    setBusy(true);
    try {
      if (signingUp) {
        const res = await signUp(fullEmail, password, selectedUni, confirmPassword);
        setResendCooldown(VERIFY_RESEND_SECONDS);
        setVerifyNotice({
          tone: 'success',
          text: `สร้างบัญชี ${res.user.email} สำเร็จแล้ว! กรอกรหัส 6 หลักที่ส่งไปยังอีเมลของคุณเพื่อเข้าใช้งาน`,
        });
      } else {
        const res = await signIn(fullEmail, password, selectedUni);
        if (res && !res.user.emailVerified) {
          setResendCooldown(VERIFY_RESEND_SECONDS);
          if (res.verificationSent === 'reused') {
            setVerifyNotice({
              tone: 'info',
              text: 'อีเมลยืนยันล่าสุดยังใช้ได้อยู่ กรอกรหัส 6 หลักจากอีเมลนั้นได้เลย',
            });
          } else {
            setVerifyNotice({
              tone: 'success',
              text: 'ส่งรหัสยืนยัน 6 หลักไปที่อีเมลของคุณแล้ว กรุณาตรวจสอบ Inbox หรือ Junk/Spam',
            });
          }
        }
      }
    } catch (failure: unknown) {
      const code = typeof failure === 'object' && failure && 'code' in failure ? String((failure as { code?: unknown }).code) : '';
      if (signingUp && code === 'already-exists') {
        setNotice({
          tone: 'info',
          text: errorMessage(failure),
          switchToSignin: true,
        });
      } else {
        setNotice({ tone: 'error', text: errorMessage(failure) });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (verifyBusy || resendBusy || checkVerifyBusy) return;
    const cleanCode = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setVerifyNotice({ tone: 'error', text: 'กรุณากรอกรหัสยืนยัน 6 หลักให้ครบ' });
      return;
    }
    setVerifyBusy(true);
    setVerifyNotice(null);
    try {
      await rpc('verifyEmailCode', { code: cleanCode });
      await reloadSession();
      setOtpCode('');
    } catch (failure) {
      setVerifyNotice({ tone: 'error', text: errorMessage(failure) });
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleCheckEmailLink() {
    if (verifyBusy || resendBusy || checkVerifyBusy) return;
    setCheckVerifyBusy(true);
    setVerifyNotice(null);
    try {
      await reloadSession();
      const updated = currentUser();
      if (!updated?.emailVerified) {
        setVerifyNotice({
          tone: 'info',
          text: 'ยังไม่พบการยืนยัน กรุณากรอกรหัส 6 หลัก หรือคลิกลิงก์ในอีเมลแล้วลองกดอีกครั้ง',
        });
      }
    } catch (failure) {
      setVerifyNotice({ tone: 'error', text: errorMessage(failure) });
    } finally {
      setCheckVerifyBusy(false);
    }
  }

  async function handleResendVerification() {
    if (verifyBusy || resendBusy || checkVerifyBusy || resendCooldown > 0) return;
    setResendBusy(true);
    setVerifyNotice(null);
    try {
      const res = await rpc<{ alreadyVerified?: boolean; sent?: boolean }>(
        'sendBrandedEmailVerification',
        { force: true },
      );
      if (res?.alreadyVerified) {
        await reloadSession();
        return;
      }
      setResendCooldown(VERIFY_RESEND_SECONDS);
      setVerifyNotice({
        tone: 'success',
        text: 'ส่งรหัสยืนยันใหม่เรียบร้อยแล้ว กรุณาใช้อีเมลล่าสุด',
      });
    } catch (failure) {
      setVerifyNotice({ tone: 'error', text: errorMessage(failure) });
    } finally {
      setResendBusy(false);
    }
  }

  async function handleCopyPendingEmail(emailToCopy: string) {
    try {
      await navigator.clipboard.writeText(emailToCopy);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // Clipboard may be blocked in restricted frames
    }
  }

  // 1) MFA multi-method challenge screen
  if (mfa) {
    const hasPasskey = mfa.methods ? Boolean(mfa.methods.passkey) : true;
    const hasTotp = Boolean(mfa.methods?.totp);
    const hasApp = mfa.methods ? Boolean(mfa.methods.appApproval) : true;
    const hasEmailRecovery = Boolean(mfa.methods?.emailRecovery);
    const blocked = mfa.busy || mfa.popupOpen;
    const appPending = mfa.approvalStatus === 'pending';
    const secondsLeft = Math.max(0, Math.ceil((mfa.expiresAt - mfaNow) / 1000));

    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-5 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-foreground">
        <section className="w-full max-w-sm rounded-3xl border border-border/80 bg-card p-6 shadow-2xl backdrop-blur-xl">
          <div className="mb-3 flex justify-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <ShieldCheck size={24} />
            </div>
          </div>
          <h1 className="text-center text-xl font-black">ยืนยันสองชั้น</h1>
          <p className="mt-1.5 text-center text-xs leading-relaxed text-muted-foreground">
            {mfa.email} · เลือกวิธีที่สะดวกเพื่อยืนยันตัวตน
          </p>

          {mfa.error && (
            <p role="alert" className="mt-4 rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
              {mfa.error}
            </p>
          )}
          {appPending && mfa.approvalMessage && (
            <p role="status" className="mt-3 rounded-xl bg-primary/10 px-3 py-2 text-xs font-semibold text-primary">
              {mfa.approvalMessage}
            </p>
          )}
          {mfa.popupOpen && (
            <p role="status" className="mt-3 rounded-xl bg-primary/10 px-3 py-2 text-xs font-semibold text-primary">
              กำลังรอผลจากหน้าต่างยืนยัน หากยังไม่มีหน้าต่างให้กดปุ่มด้านล่าง หรือปิดหน้าต่างก่อนหากต้องการกรอกรหัสในหน้านี้
            </p>
          )}

          {hasPasskey ? (
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                disabled={mfa.busy}
                onClick={() => openMfaPopup()}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-bold text-primary-foreground shadow-md transition active:scale-[0.98] disabled:opacity-50"
              >
                <Fingerprint size={17} />
                {mfa.busy ? 'กำลังยืนยัน…' : mfa.popupOpen ? 'กลับไปหน้ายืนยัน' : 'ยืนยันด้วย passkey'}
              </button>
              <button
                type="button"
                disabled={mfa.busy}
                onClick={() => openMfaPopup('hybrid')}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-border bg-background px-4 py-2.5 text-xs font-bold text-foreground transition hover:bg-muted disabled:opacity-50"
              >
                <QrCode size={15} />
                ใช้มือถือสแกน QR (เครื่องอื่น)
              </button>
            </div>
          ) : (
            <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground">
              บัญชีนี้ใช้การยืนยันผ่านแอป Authenticator หรือการอนุมัติจากแอป CampusMate
            </p>
          )}

          {hasApp && (
            <button
              type="button"
              disabled={blocked}
              onClick={() => void requestMfaAppApproval()}
              className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-full border border-border bg-background px-4 py-2.5 text-xs font-bold text-foreground transition hover:bg-muted disabled:opacity-50"
            >
              <Smartphone size={15} />
              {appPending ? 'ส่งคำขออนุมัติไปที่แอปซ้ำ' : 'อนุมัติผ่านแอป CampusMate'}
            </button>
          )}

          {hasTotp && (
            <details open={!hasPasskey} className="mt-4 border-t border-border pt-3">
              <summary className={`flex cursor-pointer items-center gap-1.5 text-xs font-bold text-foreground ${blocked ? 'opacity-50' : ''}`}>
                <Smartphone size={14} /> ใช้รหัส 6 หลักจากแอป Authenticator
              </summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (blocked) return;
                  const clean = mfaTotpCode;
                  setMfaTotpCode('');
                  void verifyMfaTotp(clean);
                }}
                className="mt-2.5 flex flex-col gap-2"
              >
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={10}
                  value={mfaTotpCode}
                  onChange={(e) => setMfaTotpCode(e.target.value)}
                  disabled={blocked}
                  placeholder="รหัส 6 หลัก (เช่น 123456)"
                  className="w-full rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none focus:border-primary disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={blocked || mfaTotpCode.replace(/\D/g, '').length !== 6}
                  className="rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40"
                >
                  ยืนยันรหัส 6 หลัก
                </button>
              </form>
            </details>
          )}

          <details className="mt-3 border-t border-border pt-3">
            <summary className={`flex cursor-pointer items-center gap-1.5 text-xs font-bold text-muted-foreground ${blocked ? 'opacity-50' : ''}`}>
              <KeyRound size={14} /> ใช้รหัสกู้คืนแทน
            </summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (blocked || !mfaRecoveryCode.trim()) return;
                const clean = mfaRecoveryCode;
                setMfaRecoveryCode('');
                void recoverMfaLogin(clean);
              }}
              className="mt-2.5 flex flex-col gap-2"
            >
              <input
                value={mfaRecoveryCode}
                onChange={(e) => setMfaRecoveryCode(e.target.value)}
                disabled={blocked}
                placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX"
                className="w-full rounded-2xl border border-border bg-background px-3.5 py-2 text-xs outline-none focus:border-primary disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={blocked || !mfaRecoveryCode.trim()}
                className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold text-foreground disabled:opacity-40"
              >
                ยืนยันด้วยรหัสกู้คืน
              </button>
            </form>
          </details>

          {hasEmailRecovery && (
            <button
              type="button"
              disabled={mfa.busy}
              onClick={() => openMfaPopup('email')}
              className="mt-3 w-full text-center text-[11px] font-semibold text-primary hover:underline disabled:opacity-40"
            >
              ไม่มีทั้ง passkey และรหัสกู้คืน? กู้คืนทางอีเมล
            </button>
          )}

          <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3">
            <span role="timer" aria-label="เวลาที่เหลือในการยืนยัน" className="text-[11px] font-medium text-muted-foreground">
              เหลือเวลา {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={cancelMfa}
              className="text-xs font-bold text-muted-foreground hover:text-foreground"
            >
              ยกเลิก
            </button>
          </div>
        </section>
      </div>
    );
  }

  // 2) Email verification screen (blocks unverified accounts from entering /app)
  if (pendingUser && !pendingUser.emailVerified) {
    const pendingUni = findInstitutionByEmail(pendingUser.email);
    const cleanDigits = otpCode.replace(/\D/g, '').slice(0, 6);
    const isMicrosoftMail =
      !pendingUser.email.includes('swu') &&
      !pendingUser.email.includes('ku.th') &&
      !pendingUser.email.includes('bumail');

    return (
      <div className="flex min-h-dvh items-center justify-center bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-[calc(env(safe-area-inset-top)+16px)] text-foreground">
        <section className="w-full max-w-sm rounded-[32px] border border-border/80 bg-card p-6 shadow-2xl backdrop-blur-xl sm:p-7">
          <div className="flex flex-col items-center text-center">
            <div className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <MailCheck size={28} />
            </div>
            <h1 className="text-xl font-black tracking-tight text-foreground">ยืนยันอีเมลนักศึกษา</h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              ใส่รหัส 6 หลักที่เราส่งไปยังอีเมลสถาบันด้านล่าง เพื่อเริ่มใช้งาน CampusMate
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-border bg-muted/60 px-3.5 py-2.5">
            <div className="min-w-0">
              {pendingUni && (
                <div className="flex items-center gap-1 text-[11px] font-bold text-primary">
                  <GraduationCap size={12} />
                  <span className="truncate">{pendingUni.shortName}</span>
                </div>
              )}
              <p className="truncate text-xs font-bold text-foreground">{pendingUser.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyPendingEmail(pendingUser.email)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-foreground transition hover:bg-muted"
            >
              {copiedEmail ? <Check size={12} className="text-green" /> : <Copy size={12} />}
              <span>{copiedEmail ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
            </button>
          </div>

          {verifyNotice && (
            <div
              role={verifyNotice.tone === 'error' ? 'alert' : 'status'}
              className={`mt-3 rounded-2xl px-3.5 py-2.5 text-xs font-medium ${
                verifyNotice.tone === 'error'
                  ? 'bg-destructive/10 text-destructive'
                  : verifyNotice.tone === 'success'
                    ? 'bg-green-soft text-green'
                    : 'bg-secondary text-secondary-foreground'
              }`}
            >
              {verifyNotice.text}
            </div>
          )}

          <form onSubmit={handleVerifyCode} className="mt-4 flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-xs font-bold text-foreground">
              รหัสยืนยัน 6 หลัก
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="000000"
                value={cleanDigits}
                onChange={(e) => {
                  setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (verifyNotice?.tone === 'error') setVerifyNotice(null);
                }}
                className="rounded-2xl border border-border bg-background px-4 py-3 text-center text-lg font-black tracking-[0.45em] text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </label>
            <button
              type="submit"
              disabled={verifyBusy || cleanDigits.length !== 6}
              className="rounded-full bg-primary px-5 py-3 text-sm font-bold text-primary-foreground shadow-md transition active:scale-[0.98] disabled:opacity-50"
            >
              {verifyBusy ? 'กำลังตรวจสอบรหัส…' : 'ยืนยันรหัส 6 หลัก'}
            </button>
          </form>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <a
              href="https://outlook.office.com/mail/"
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center justify-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-bold transition hover:bg-muted/60 ${
                isMicrosoftMail ? 'border-primary/40 bg-primary/5 text-primary' : 'border-border text-foreground'
              }`}
            >
              <span>เปิด Outlook</span>
              <ExternalLink size={12} />
            </a>
            <a
              href="https://mail.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center justify-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-bold transition hover:bg-muted/60 ${
                !isMicrosoftMail ? 'border-primary/40 bg-primary/5 text-primary' : 'border-border text-foreground'
              }`}
            >
              <span>เปิด Gmail</span>
              <ExternalLink size={12} />
            </a>
          </div>

          <p className="mt-3 text-center text-[11px] leading-relaxed text-muted-foreground">
            ผู้ส่ง: <span className="font-semibold text-foreground">noreply@getcampusmate.app</span> · หากไม่พบใน Inbox ให้ตรวจโฟลเดอร์ Junk / Spam
          </p>

          <div className="mt-4 flex flex-col gap-2 border-t border-border/80 pt-4">
            <button
              type="button"
              disabled={checkVerifyBusy || verifyBusy}
              onClick={() => void handleCheckEmailLink()}
              className="w-full rounded-full border border-border bg-background px-4 py-2.5 text-xs font-bold text-foreground transition hover:bg-muted/60 disabled:opacity-50"
            >
              {checkVerifyBusy ? 'กำลังตรวจสอบสถานะ…' : 'ฉันคลิกลิงก์ยืนยันในอีเมลแล้ว'}
            </button>
            <button
              type="button"
              disabled={resendBusy || resendCooldown > 0}
              onClick={() => void handleResendVerification()}
              className="w-full rounded-full px-4 py-2 text-xs font-bold text-primary transition hover:bg-primary/5 disabled:text-muted-foreground"
            >
              {resendBusy
                ? 'กำลังส่งรหัสใหม่…'
                : resendCooldown > 0
                  ? `ส่งรหัสอีกครั้งได้ในอีก ${resendCooldown} วินาที`
                  : 'ส่งรหัสยืนยันอีกครั้ง'}
            </button>
            <button
              type="button"
              onClick={() => {
                setVerifyNotice(null);
                setOtpCode('');
                void signOut();
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-muted-foreground transition hover:text-foreground"
            >
              <LogOut size={13} />
              <span>เปลี่ยนบัญชี / ออกจากระบบ</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  // Live password rules & match state for signup
  const passwordRules = signingUp ? evaluatePasswordRules(password, { email: fullEmail }) : null;
  const passwordExtraWarning =
    signingUp && password && passwordRules
      ? !passwordRules.noSpace
        ? 'ห้ามมีช่องว่างในรหัสผ่าน'
        : !passwordRules.notCommon
          ? 'รหัสผ่านนี้เดาง่ายเกินไป กรุณาตั้งใหม่'
          : !passwordRules.notEmail
            ? 'ห้ามใช้รหัสนักศึกษาหรือส่วนของอีเมลในรหัสผ่าน'
            : !passwordRules.maxLength
              ? 'รหัสผ่านยาวเกิน 128 ตัวอักษร'
              : null
      : null;
  const passwordsMatch = Boolean(confirmPassword) && password === confirmPassword;
  const activeAlert = notice || (blockedNotice ? { tone: 'error' as const, text: blockedNotice } : null);
  const canSubmit = signingUp
    ? Boolean(cleanLocal && password && confirmPassword)
    : Boolean(cleanLocal && password);
  const inputIsPsuNumericSignup = signingUp && selectedUni.id === 'psu' && selectedDomain === 'psu.ac.th';
  const localPlaceholder =
    selectedUni.id === 'psu'
      ? signingUp
        ? '6710210317'
        : 'เช่น 6710210317 หรือ s64xxxxxxx'
      : selectedUni.placeholder;

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-5 py-6 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-[calc(env(safe-area-inset-top)+20px)] text-foreground">
      <div className="w-full max-w-sm lg:grid lg:max-w-5xl lg:grid-cols-[1.05fr_420px] lg:items-center lg:gap-10">
        {/* Desktop Left Showcase Side Panel */}
        <aside className="hidden lg:flex flex-col justify-between gap-6 rounded-[36px] border border-border/80 bg-card/85 p-8 xl:p-10 shadow-xl backdrop-blur-xl">
          <div className="flex items-center justify-between gap-4">
            <a href="/" className="inline-flex items-center gap-3 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <img
                src="/brand-icon.png"
                alt="CampusMate"
                width={42}
                height={42}
                className="size-10.5 rounded-2xl shadow-sm ring-1 ring-black/10"
              />
              <div>
                <p className="text-base font-black tracking-tight text-foreground leading-none">CampusMate</p>
                <p className="mt-1 text-[11px] font-semibold text-muted-foreground leading-none">
                  เว็บแอปพลิเคชันสำหรับนักศึกษา
                </p>
              </div>
            </a>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-[11px] font-bold text-secondary-foreground">
              <Lock size={12} />
              เข้าถึงผ่านอีเมลสถาบัน
            </span>
          </div>

          <div className="flex items-center gap-5 py-2">
            <div className="shrink-0 rounded-3xl bg-primary/8 p-4">
              <Mascot size={78} mood="happy" />
            </div>
            <div>
              <h2 className="text-2xl font-black tracking-tight text-foreground leading-snug">
                หาเพื่อนร่วมกิจกรรม คุยแชต และจัดการโปรไฟล์บนหน้าจอใหญ่
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                ซิงค์โปรไฟล์ คู่แมตช์ และข้อความสนทนาแบบเรียลไทม์ระหว่างแอปมือถือและเบราว์เซอร์บนคอมพิวเตอร์
              </p>
            </div>
          </div>

          <ul className="space-y-3 border-t border-border/70 pt-5">
            <li className="flex items-start gap-3">
              <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <GraduationCap size={16} />
              </div>
              <div>
                <p className="text-xs font-bold text-foreground">ยืนยันตัวตนด้วยอีเมลมหาวิทยาลัย</p>
                <p className="text-[11px] text-muted-foreground">
                  รองรับสถาบันในระบบ ({SELECTABLE_INSTITUTIONS.length} แห่ง) พร้อมตรวจสอบโดเมนอัตโนมัติ
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Lock size={16} />
              </div>
              <div>
                <p className="text-xs font-bold text-foreground">แชตเข้ารหัสต้นทางถึงปลายทาง (E2EE)</p>
                <p className="text-[11px] text-muted-foreground">
                  ห้องแชตแบบแบ่งสองฝั่งบน PC อ่านรายชื่อและตอบข้อความได้พร้อมกัน
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck size={16} />
              </div>
              <div>
                <p className="text-xs font-bold text-foreground">ปลอดภัยด้วย Passkey และ 2FA</p>
                <p className="text-[11px] text-muted-foreground">
                  รองรับ Passkey, แอป Authenticator และรหัสสำรองครบถ้วน
                </p>
              </div>
            </li>
          </ul>
        </aside>

        {/* Auth Form Panel */}
        <section className="w-full rounded-[32px] border border-border/80 bg-card p-6 shadow-2xl backdrop-blur-xl sm:p-7">
          {/* Brand Hero (compact on mobile, refined on PC) */}
          <div className="flex flex-col items-center">
            <img
              src="/brand-icon.png"
              alt="CampusMate"
              width={52}
              height={52}
              className="mb-3 size-13 rounded-2xl shadow-md ring-1 ring-black/10 lg:hidden"
            />
            <h1 className="text-center text-2xl font-black tracking-tight text-foreground">
              {signingUp ? 'สร้างบัญชีนักศึกษา' : 'เข้าสู่ระบบ CampusMate'}
            </h1>
            <p className="mt-1 text-center text-xs font-medium text-muted-foreground">
              ชุมชนนักศึกษาที่ยืนยันด้วยอีเมลสถาบันเท่านั้น
            </p>
          </div>

        {/* Segmented Mode Switcher */}
        <div className="mt-5 grid grid-cols-2 rounded-2xl bg-muted/80 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => switchMode('signin')}
            className={`rounded-xl py-2 transition-all ${
              !signingUp ? 'bg-card font-black text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            เข้าสู่ระบบ
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`rounded-xl py-2 transition-all ${
              signingUp ? 'bg-card font-black text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            สมัครสมาชิก
          </button>
        </div>

        {/* Selectable Institution Banner (Locks @domain) */}
        <div className="mt-4">
          <button
            type="button"
            disabled={anyBusy}
            onClick={() => {
              clearFeedback();
              setShowDomainMenu(false);
              setShowUniModal(true);
            }}
            aria-label={`สถาบันการศึกษา ${selectedUni.nameTh} — แตะเพื่อเปลี่ยน`}
            className="flex w-full items-center gap-3 rounded-2xl border border-border bg-secondary/50 px-3.5 py-2.5 text-left transition hover:border-primary/40 hover:bg-secondary/80 active:scale-[0.99] disabled:opacity-60"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <GraduationCap size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-muted-foreground">สถาบันการศึกษาที่เลือก</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-extrabold text-foreground">{selectedUni.shortName}</span>
                <span className="inline-flex items-center gap-0.5 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                  <Lock size={9} />
                  @{selectedDomain}
                </span>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-bold text-primary">
              <span>เปลี่ยน</span>
              <ChevronRight size={15} />
            </span>
          </button>
        </div>

        {/* Google Single Sign-On Button (Strictly Restricted to Selected Institution) */}
        <button
          type="button"
          disabled={anyBusy}
          onClick={() => void handleGoogleSignIn()}
          className="mt-3.5 flex w-full items-center justify-center gap-2.5 rounded-full border border-border bg-background px-4 py-2.5 text-xs font-bold text-foreground shadow-xs transition hover:bg-muted/50 active:scale-[0.99] disabled:opacity-50"
        >
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span className="truncate">
            {googleBusy
              ? 'กำลังตรวจสอบบัญชี Google…'
              : signingUp
                ? `สมัครด้วย Google (@${selectedDomain})`
                : `เข้าสู่ระบบด้วย Google (@${selectedDomain})`}
          </span>
        </button>

        <div className="relative my-4 flex items-center justify-center">
          <div className="w-full border-t border-border" />
          <span className="absolute bg-card px-2.5 text-[11px] font-semibold text-muted-foreground">
            หรือใช้อีเมลของ {selectedUni.shortName}
          </span>
        </div>

        {/* Locked-Domain Email & Password Form */}
        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          {/* Student ID / Local Part + Locked @Domain Suffix */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="campus-local-input" className="text-xs font-bold text-foreground">
              {selectedUni.id === 'psu'
                ? 'รหัสนักศึกษา / ชื่อบัญชี (ล็อก @psu)'
                : `ชื่อบัญชีนักศึกษา (${selectedUni.shortName})`}
            </label>
            <div className="relative flex items-center rounded-2xl border border-border bg-background transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
              <input
                id="campus-local-input"
                type="text"
                inputMode={inputIsPsuNumericSignup ? 'numeric' : 'email'}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                disabled={anyBusy}
                placeholder={localPlaceholder}
                value={localPart}
                onKeyDown={(event) => {
                  if (event.key === '@') {
                    event.preventDefault();
                    setNotice({
                      tone: 'info',
                      text: `ระบบล็อก @${selectedDomain} ให้แล้ว ใส่เฉพาะรหัสนักศึกษาหรือชื่อบัญชีหน้า @`,
                    });
                  }
                }}
                onChange={(event) => handleLocalPartChange(event.target.value)}
                className="min-w-0 flex-1 bg-transparent py-2.5 pl-3.5 pr-2 text-sm font-medium text-foreground outline-none placeholder:text-muted-foreground/65"
              />
              {/* Locked @domain suffix */}
              <div ref={domainMenuRef} className="relative shrink-0 pr-1.5">
                {selectedUni.emailDomains.length > 1 ? (
                  <>
                    <button
                      type="button"
                      disabled={anyBusy}
                      aria-haspopup="listbox"
                      aria-expanded={showDomainMenu}
                      aria-label={`เลือกโดเมนของ ${selectedUni.shortName} ปัจจุบัน @${selectedDomain}`}
                      onClick={() => setShowDomainMenu((open) => !open)}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-secondary/70 px-2.5 py-1.5 text-xs font-bold text-primary transition hover:bg-secondary"
                    >
                      <Lock size={11} className="shrink-0" />
                      <span>@{selectedDomain}</span>
                      <ChevronDown size={13} className={`shrink-0 transition-transform ${showDomainMenu ? 'rotate-180' : ''}`} />
                    </button>
                    {showDomainMenu && (
                      <div
                        role="listbox"
                        aria-label="เลือกโดเมนของสถาบันที่เลือก"
                        className="absolute right-0 top-[calc(100%+6px)] z-30 min-w-[180px] rounded-2xl border border-border bg-card p-1.5 shadow-xl"
                      >
                        <p className="px-2.5 py-1 text-[10px] font-bold text-muted-foreground">
                          โดเมนของ {selectedUni.shortName}
                        </p>
                        {selectedUni.emailDomains.map((domain) => {
                          const active = domain === selectedDomain;
                          return (
                            <button
                              key={domain}
                              type="button"
                              role="option"
                              aria-selected={active}
                              onClick={() => {
                                setSelectedDomain(domain);
                                setShowDomainMenu(false);
                                clearFeedback();
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition ${
                                active ? 'bg-primary/10 font-bold text-primary' : 'text-foreground hover:bg-muted'
                              }`}
                            >
                              <span>@{domain}</span>
                              {active && <Check size={14} />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <span
                    title={`โดเมนถูกล็อกเฉพาะ ${selectedUni.shortName}`}
                    className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-muted/80 px-2.5 py-1.5 text-xs font-bold text-muted-foreground select-none"
                  >
                    <Lock size={11} className="shrink-0 text-primary" />
                    <span>@{selectedDomain}</span>
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
              <span>{selectedUni.studentIdRule}</span>
              {fullEmail && (
                <span className="font-semibold text-primary">
                  {fullEmail}
                </span>
              )}
            </div>
          </div>

          {/* Password Field */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="campus-password-input" className="text-xs font-bold text-foreground">
              {signingUp ? 'ตั้งรหัสผ่าน' : 'รหัสผ่าน'}
            </label>
            <div className="flex items-center rounded-2xl border border-border bg-background transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
              <KeyRound size={15} className="ml-3.5 shrink-0 text-muted-foreground" />
              <input
                id="campus-password-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={signingUp ? 'new-password' : 'current-password'}
                required
                disabled={anyBusy}
                placeholder={signingUp ? 'อย่างน้อย 8 ตัวอักษร' : 'ใส่รหัสผ่าน'}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  clearFeedback();
                }}
                className="min-w-0 flex-1 bg-transparent px-2.5 py-2.5 text-sm font-normal text-foreground outline-none placeholder:text-muted-foreground/65"
              />
              <button
                type="button"
                aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="mr-2 rounded-xl p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Live Password Rule Chips (Sign Up Only) */}
          {signingUp && passwordRules && (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap gap-1.5">
                {PASSWORD_CHIPS.map(([key, label]) => {
                  const ok = Boolean(password) && passwordRules[key];
                  return (
                    <span
                      key={key}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
                        ok
                          ? 'border-green/30 bg-green-soft text-green'
                          : 'border-border bg-muted/60 text-muted-foreground'
                      }`}
                    >
                      {ok ? <CheckCircle2 size={11} /> : <Circle size={11} />}
                      <span>{label}</span>
                    </span>
                  );
                })}
              </div>
              {passwordExtraWarning && (
                <p className="text-[11px] font-semibold text-destructive">{passwordExtraWarning}</p>
              )}
            </div>
          )}

          {/* Confirm Password Field (Sign Up Only — Double Entry) */}
          {signingUp && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="campus-confirm-password-input" className="text-xs font-bold text-foreground">
                ยืนยันรหัสผ่าน (กรอกครั้งที่ 2)
              </label>
              <div className="flex items-center rounded-2xl border border-border bg-background transition focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                <ShieldCheck size={16} className="ml-3.5 shrink-0 text-muted-foreground" />
                <input
                  id="campus-confirm-password-input"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  disabled={anyBusy}
                  placeholder="กรอกรหัสผ่านอีกครั้ง"
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    clearFeedback();
                  }}
                  className="min-w-0 flex-1 bg-transparent px-2.5 py-2.5 text-sm font-normal text-foreground outline-none placeholder:text-muted-foreground/65"
                />
                <button
                  type="button"
                  aria-label={showConfirmPassword ? 'ซ่อนรหัสผ่านยืนยัน' : 'แสดงรหัสผ่านยืนยัน'}
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="mr-2 rounded-xl p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {confirmPassword && (
                <p
                  className={`flex items-center gap-1 text-[11px] font-semibold ${
                    passwordsMatch ? 'text-green' : 'text-destructive'
                  }`}
                >
                  {passwordsMatch ? <CheckCircle2 size={12} /> : <ShieldAlert size={12} />}
                  <span>{passwordsMatch ? 'รหัสผ่านทั้งสองช่องตรงกัน' : PASSWORD_MISMATCH_MESSAGE}</span>
                </p>
              )}
            </div>
          )}

          {/* Forgot Password Link (Sign In Only) */}
          {!signingUp && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => void handleForgotPassword()}
                className="text-xs font-bold text-primary transition hover:underline disabled:opacity-50"
              >
                {resetBusy ? 'กำลังส่งลิงก์รีเซ็ต…' : 'ลืมรหัสผ่าน?'}
              </button>
            </div>
          )}

          {/* Alert / Notice Banner */}
          {activeAlert && (
            <div
              role={activeAlert.tone === 'error' ? 'alert' : 'status'}
              className={`rounded-2xl px-3.5 py-2.5 text-xs font-medium leading-relaxed ${
                activeAlert.tone === 'error'
                  ? 'bg-destructive/10 text-destructive'
                  : activeAlert.tone === 'success'
                    ? 'bg-green-soft text-green'
                    : 'bg-secondary text-secondary-foreground'
              }`}
            >
              <p>{activeAlert.text}</p>
              {activeAlert.switchToUni && (
                <button
                  type="button"
                  onClick={() => handleSelectUniversity(activeAlert.switchToUni!)}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[11px] font-bold text-primary shadow-xs transition hover:bg-muted"
                >
                  <GraduationCap size={12} />
                  <span>เปลี่ยนสถาบันเป็น {activeAlert.switchToUni.shortName}</span>
                </button>
              )}
              {activeAlert.switchToSignin && (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[11px] font-bold text-primary shadow-xs transition hover:bg-muted"
                >
                  <span>สลับไปหน้าเข้าสู่ระบบ</span>
                  <ChevronRight size={12} />
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={anyBusy || !canSubmit}
            className="mt-1 rounded-full bg-primary px-5 py-3 text-sm font-bold text-primary-foreground shadow-md transition active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? 'กำลังดำเนินการ…' : signingUp ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}
          </button>

          <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
            ไม่อนุญาตอีเมลทั่วไป (เช่น @gmail.com / @hotmail.com) หรืออีเมลนอกสถาบันที่เลือก
          </p>
        </form>
      </section>
      </div>

      {/* Searchable Institution Selector Modal */}
      {showUniModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="institution-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setShowUniModal(false);
          }}
        >
          <div className="flex max-h-[86dvh] w-full max-w-md flex-col rounded-t-[28px] border border-border bg-card shadow-2xl sm:rounded-[28px]">
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 border-b border-border/80 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <GraduationCap size={19} />
                </div>
                <div>
                  <h2 id="institution-modal-title" className="text-base font-black text-foreground">
                    เลือกสถาบันการศึกษา
                  </h2>
                  <p className="text-[11px] font-medium text-muted-foreground">
                    ล็อกโดเมนอีเมลตามสถาบันที่เลือก ({SELECTABLE_INSTITUTIONS.length} แห่ง)
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่างเลือกสถาบัน"
                onClick={() => setShowUniModal(false)}
                className="rounded-full p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <X size={18} />
              </button>
            </div>

            {/* Search Box */}
            <div className="px-5 pt-3.5">
              <div className="flex items-center gap-2 rounded-2xl border border-border bg-background px-3 py-2 focus-within:border-primary">
                <Search size={16} className="shrink-0 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  type="text"
                  autoCapitalize="none"
                  placeholder="ค้นหาชื่อสถาบัน, ชื่อย่อ หรือ @โดเมน"
                  value={uniSearch}
                  onChange={(e) => setUniSearch(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-xs font-medium text-foreground outline-none placeholder:text-muted-foreground/70"
                />
                {uniSearch && (
                  <button
                    type="button"
                    aria-label="ล้างคำค้นหา"
                    onClick={() => setUniSearch('')}
                    className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Region Filter Chips */}
              <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none]">
                {REGION_CATEGORIES.map((cat) => {
                  const active = regionFilter === cat.id;
                  const count = SELECTABLE_INSTITUTIONS.filter((u) => matchesRegionCategory(u, cat.id)).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setRegionFilter(cat.id)}
                      className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {cat.label} ({count})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Institution List */}
            <div className="flex-1 space-y-1.5 overflow-y-auto px-5 pb-5 pt-1">
              {filteredInstitutions.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border py-10 text-center">
                  <Search size={24} className="text-muted-foreground" />
                  <p className="mt-2 text-xs font-bold text-foreground">ไม่พบสถาบันที่ตรงกับคำค้นหา</p>
                  <button
                    type="button"
                    onClick={() => {
                      setUniSearch('');
                      setRegionFilter('all');
                    }}
                    className="mt-3 rounded-full bg-primary/10 px-4 py-1.5 text-xs font-bold text-primary hover:bg-primary/15"
                  >
                    แสดงสถาบันทั้งหมด ({SELECTABLE_INSTITUTIONS.length})
                  </button>
                </div>
              ) : (
                filteredInstitutions.map((uni) => {
                  const active = uni.id === selectedUni.id;
                  return (
                    <button
                      key={uni.id}
                      type="button"
                      onClick={() => handleSelectUniversity(uni)}
                      className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                        active
                          ? 'border-primary bg-primary/8'
                          : 'border-border/80 bg-background hover:bg-muted/50'
                      }`}
                    >
                      <div
                        className={`flex size-8 shrink-0 items-center justify-center rounded-xl ${
                          active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        <Building2 size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-foreground">{uni.nameTh}</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          @{uni.primaryDomain}
                          {uni.emailDomains.length > 1 ? ` (+${uni.emailDomains.length - 1} โดเมน)` : ''} · {uni.region}
                        </p>
                      </div>
                      {active ? (
                        <CheckCircle2 size={18} className="shrink-0 text-primary" />
                      ) : (
                        <ChevronRight size={15} className="shrink-0 text-muted-foreground" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
