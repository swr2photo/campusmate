import { getPasswordIssues } from '../lib/password-policy';
import {
  isAllowedInstitutionEmail,
  matchesInstitutionDomain,
  validateInstitutionEmail,
  type SelectableInstitution,
} from './institutions.mjs';

export type Principal = { uid: string; email: string; emailVerified: boolean; role: string };
export type AuthResult = {
  user: Principal;
  verificationSent?: boolean | 'reused' | 'throttled';
  verificationSentAt?: number | null;
};

type Tokens = { accessToken: string; refreshToken: string; expiresAt: number; user: Principal };
export type MfaMethods = {
  passkey: boolean;
  usablePasskeys?: number;
  totp: boolean;
  appApproval: boolean;
  emailRecovery?: boolean;
};
type MfaChallenge = {
  required?: boolean;
  ticket: string;
  url: string;
  expiresIn: number;
  kind: string;
  methods?: MfaMethods;
};
type TokenResponse = { accessToken: string; refreshToken: string; expiresIn: number; user: Principal; mfa?: MfaChallenge };
export type MfaPending = {
  email: string;
  expiresAt: number;
  busy: boolean;
  popupOpen: boolean;
  error: string;
  methods?: MfaMethods;
  approvalStatus?: '' | 'pending' | 'approved' | 'denied';
  approvalMessage?: string;
};
export type MfaActionPending = {
  kind: 'enroll' | 'add_passkey' | 'disable';
  expiresAt: number;
  busy: boolean;
  popupOpen: boolean;
  error: string;
  methods?: MfaMethods;
  approvalStatus?: '' | 'pending' | 'approved' | 'denied';
  approvalMessage?: string;
};
export type MfaCredentialSummary = {
  id: string;
  label: string;
  rpId: string;
  currentRp: boolean;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
};
export type MfaStatusResponse = {
  enabled: boolean;
  available: boolean;
  credentialCount: number;
  usableCredentialCount: number;
  totpEnabled: boolean;
  activeFactorsCount: number;
  recoveryCodesRemaining: number;
  needsReenrollment: boolean;
  passkeyNeedsReenrollment: boolean;
  credentials: MfaCredentialSummary[];
};
export type TotpSetupResponse = {
  otpauthUrl: string;
  secretBase32: string;
  issuer: string;
  account: string;
  expiresIn: number;
};
type Listener = (user: Principal | null) => void;

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;
  constructor(message: string, code: string, status: number, details?: unknown) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** Server refused a feature that needs CampusMate Plus (`PLUS_REQUIRED`). */
export function isPlusRequired(failure: unknown): failure is ApiError {
  return (
    failure instanceof ApiError &&
    (failure.details as { reason?: unknown } | undefined)?.reason === 'PLUS_REQUIRED'
  );
}

type PlusRequestListener = (request: { feature: string }) => void;
const plusRequestListeners = new Set<PlusRequestListener>();
const plusChangeListeners = new Set<() => void>();

/** Opens the CampusMate Plus modal from any gated control. */
export function subscribePlusRequests(listener: PlusRequestListener) {
  plusRequestListeners.add(listener);
  return () => {
    plusRequestListeners.delete(listener);
  };
}

export function requestPlus(feature: string) {
  plusRequestListeners.forEach((listener) => listener({ feature }));
}

/** Fires after membership is re-verified so gated screens can reload. */
export function subscribePlusChanges(listener: () => void) {
  plusChangeListeners.add(listener);
  return () => {
    plusChangeListeners.delete(listener);
  };
}

export function notifyPlusChanged() {
  plusChangeListeners.forEach((listener) => listener());
}

const KEY = 'campusmate_web_session';
const REFRESH_MARGIN_MS = 60_000;
const TIMEOUT_MS = 25_000;

function backendOrigin(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Rust backend ต้องเป็น HTTPS origin');
  }
  return url.origin;
}

const ORIGIN = backendOrigin(import.meta.env.VITE_RUST_BACKEND_URL || 'https://api.getcampusmate.app');

function readTokens(): Tokens | null {
  try {
    const legacy = sessionStorage.getItem(KEY);
    if (legacy) {
      if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, legacy);
      sessionStorage.removeItem(KEY);
    }
    const value = JSON.parse(localStorage.getItem(KEY) || 'null') as Tokens | null;
    if (!value?.accessToken || !value.refreshToken || !value.user?.uid) return null;
    if (!isAllowedInstitutionEmail(value.user.email)) {
      localStorage.removeItem(KEY);
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

function writeTokens(value: Tokens | null) {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
}

async function call<T>(path: string, options: { body?: unknown; token?: string; method?: 'GET' | 'POST' } = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const method = options.method || 'POST';
  let response: Response;
  try {
    response = await fetch(`${ORIGIN}${path}`, {
      method,
      redirect: 'error',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(method === 'POST' && options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: method === 'POST' && options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw controller.signal.aborted
      ? new ApiError('หมดเวลาเชื่อมต่อกับเซิร์ฟเวอร์', 'deadline-exceeded', 0)
      : new ApiError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ต', 'unavailable', 0);
  } finally {
    clearTimeout(timer);
  }
  let value;
  try {
    value = await response.json();
  } catch {
    throw new ApiError('การตอบกลับจากเซิร์ฟเวอร์ไม่ถูกต้อง', 'internal', response.status);
  }
  if (!response.ok) {
    throw new ApiError(value?.error?.message || 'บริการไม่พร้อมใช้งาน', value?.error?.code || 'internal', response.status, value?.error?.details);
  }
  return value as T;
}

let tokens = readTokens();
const listeners = new Set<Listener>();
let refreshing: Promise<void> | null = null;

function publish(next: Tokens | null) {
  tokens = next;
  writeTokens(next);
  listeners.forEach((listener) => listener(next?.user ?? null));
}

function toTokens(value: TokenResponse): Tokens {
  if (value.mfa) {
    throw new ApiError('ต้องยืนยันสองชั้นก่อนเข้าสู่ระบบ', 'mfa-required', 403);
  }
  if (!value.accessToken || !value.refreshToken || !value.user?.uid) {
    throw new ApiError('การตอบกลับจากเซิร์ฟเวอร์ไม่ถูกต้อง', 'internal', 500);
  }
  if (!isAllowedInstitutionEmail(value.user.email)) {
    throw new ApiError(
      'ไม่อนุญาตให้ใช้อีเมลที่ไม่ได้อยู่ในรายชื่อสถาบันการศึกษาที่รองรับ',
      'campus-email-required',
      403,
    );
  }
  return {
    accessToken: value.accessToken,
    refreshToken: value.refreshToken,
    expiresAt: Date.now() + value.expiresIn * 1000,
    user: value.user,
  };
}

async function assertAllowedTokenResponse(
  value: TokenResponse,
  institution?: SelectableInstitution,
): Promise<Tokens> {
  const email = String(value?.user?.email || '').trim().toLowerCase();
  const allowed = isAllowedInstitutionEmail(email);
  const matchesSelected = !institution || matchesInstitutionDomain(email, institution);
  if (!allowed || !matchesSelected) {
    if (value?.accessToken) {
      await call('/v1/auth/logout', { token: value.accessToken }).catch(() => undefined);
    }
    if (!allowed) {
      throw new ApiError(
        `ไม่อนุญาตให้เข้าใช้งานด้วย ${email || 'อีเมลนี้'} — รองรับเฉพาะอีเมล @สถาบันที่เลือกได้เท่านั้น`,
        'campus-email-required',
        403,
      );
    }
    throw new ApiError(
      `บัญชี ${email} ไม่ใช่อีเมลของ ${institution!.shortName} กรุณาเลือกสถาบันให้ตรงกับบัญชี`,
      'institution-mismatch',
      403,
    );
  }
  return toTokens(value);
}

function refreshSession(): Promise<void> {
  const previous = tokens;
  if (!previous) return Promise.reject(new ApiError('กรุณาเข้าสู่ระบบ', 'unauthenticated', 401));
  if (!refreshing) {
    refreshing = call<TokenResponse>('/v1/auth/refresh', { body: { refreshToken: previous.refreshToken } })
      .then((value) => toTokens(value))
      .then((next) => publish(next))
      .catch((failure: unknown) => {
        if (
          failure instanceof ApiError &&
          (failure.code === 'unauthenticated' || failure.code === 'campus-email-required')
        ) {
          publish(null);
        }
        throw failure;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

async function accessToken(): Promise<string> {
  const current = tokens;
  if (!current) throw new ApiError('กรุณาเข้าสู่ระบบ', 'unauthenticated', 401);
  if (current.expiresAt - REFRESH_MARGIN_MS > Date.now()) return current.accessToken;
  await refreshSession();
  const renewed = tokens;
  if (!renewed) throw new ApiError('กรุณาเข้าสู่ระบบ', 'unauthenticated', 401);
  return renewed.accessToken;
}

export function currentUser() {
  return tokens?.user ?? null;
}

export async function streamAuth(path: string): Promise<{ url: string; token: string }> {
  return { url: `${ORIGIN}${path}`, token: await accessToken() };
}

/** Origin and token for the photo-verification client (`/v1/identity/*`). */
export const BACKEND_ORIGIN = ORIGIN;
export function identityAccessToken(): Promise<string> {
  return accessToken();
}

export function isStreamUnauthorized(failure: unknown): boolean {
  return failure instanceof ApiError && failure.status === 401;
}

export function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function authedCall<T>(path: string, options: { body?: unknown; method?: 'GET' | 'POST' } = {}): Promise<T> {
  const send = (token: string) => call<T>(path, { ...options, token });
  try {
    return await send(await accessToken());
  } catch (failure) {
    if (!(failure instanceof ApiError) || failure.status !== 401 || !tokens) throw failure;
    await refreshSession();
    return send(await accessToken());
  }
}

export async function uploadProfileGalleryPhoto(blob: Blob): Promise<string> {
  const send = async (token: string) => {
    const response = await fetch(`${ORIGIN}/v1/media/gallery`, {
      method: 'PUT',
      redirect: 'error',
      cache: 'no-store',
      headers: { 'Content-Type': 'image/jpeg', Authorization: `Bearer ${token}` },
      body: blob,
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok || typeof value?.url !== 'string') {
      throw new ApiError(value?.error?.message || 'อัปโหลดรูปไม่สำเร็จ', value?.error?.code || 'internal', response.status);
    }
    return value.url as string;
  };
  try {
    return await send(await accessToken());
  } catch (failure) {
    if (!(failure instanceof ApiError) || failure.status !== 401 || !tokens) throw failure;
    await refreshSession();
    return send(await accessToken());
  }
}

export async function rpc<T>(name: string, data: Record<string, unknown> = {}): Promise<T> {
  const send = async (token: string) => (await call<{ result: T }>(`/v1/rpc/${name}`, { body: { data }, token })).result;
  try {
    return await send(await accessToken());
  } catch (failure) {
    if (failure instanceof ApiError && failure.status === 401 && tokens) {
      await refreshSession();
      return send(await accessToken()).catch((retryFailure) => {
        if (isPlusRequired(retryFailure)) requestPlus(String((retryFailure.details as { feature?: unknown }).feature ?? name));
        throw retryFailure;
      });
    }
    if (isPlusRequired(failure)) requestPlus(String((failure.details as { feature?: unknown }).feature ?? name));
    throw failure;
  }
}

export async function listBlockedUserIds() {
  const result = await rpc<{ userIds?: string[] }>('listBlockedUsers', {});
  return result.userIds ?? [];
}

export type BlockedProfile = {
  id: string;
  name?: string | null;
  nickname?: string | null;
  faculty?: string | null;
  avatarUri?: string | null;
  photoURL?: string | null;
  avatarUrl?: string | null;
};

export async function listBlockedProfiles() {
  const result = await rpc<{ profiles?: BlockedProfile[] }>('listBlockedProfiles', {});
  return result.profiles ?? [];
}
export async function unblockUser(targetUserId: string) {
  return rpc<{ blocked: boolean; chatRestored?: boolean }>('unblockUser', { targetUserId });
}
export async function reloadSession() {
  if (tokens) await refreshSession();
}

const HEX = /^[0-9a-f]{64}$/;
type MfaRun = {
  ticket: string;
  proof: string;
  verifier: string;
  state: string;
  uid: string;
  institution?: SelectableInstitution;
  popup: Window | null;
  lastMode: '' | 'hybrid' | 'email';
  methods?: MfaMethods;
  expiresAt: number;
  watch: number | null;
  pollTimer: number | null;
  pollToken: number;
  timer: number;
  resolve: () => void;
  reject: (error: unknown) => void;
};
type ActionRun = {
  kind: 'enroll' | 'add_passkey' | 'disable';
  ticket: string;
  proof: string;
  verifier: string;
  state: string;
  uid: string;
  popup: Window | null;
  lastMode: '' | 'hybrid' | 'email';
  methods?: MfaMethods;
  expiresAt: number;
  watch: number | null;
  pollTimer: number | null;
  pollToken: number;
  timer: number;
  resolve: (result: any) => void;
  reject: (error: unknown) => void;
};
let mfaEpoch = 0;
let actionEpoch = 0;
let mfaRun: MfaRun | null = null;
let actionRun: ActionRun | null = null;
const mfaListeners = new Set<(state: MfaPending | null) => void>();
const actionListeners = new Set<(state: MfaActionPending | null) => void>();
let mfaView: MfaPending | null = null;
let actionView: MfaActionPending | null = null;

function emitMfa(next: MfaPending | null) {
  mfaView = next;
  mfaListeners.forEach((listener) => listener(next));
}

function emitAction(next: MfaActionPending | null) {
  actionView = next;
  actionListeners.forEach((listener) => listener(next));
}

export function subscribeMfa(listener: (state: MfaPending | null) => void) {
  mfaListeners.add(listener);
  listener(mfaView);
  return () => {
    mfaListeners.delete(listener);
  };
}

export function subscribeMfaAction(listener: (state: MfaActionPending | null) => void) {
  actionListeners.add(listener);
  listener(actionView);
  return () => {
    actionListeners.delete(listener);
  };
}

function randomHex() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function defaultWebClientLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Edg\//i.test(ua)) return 'เว็บ CampusMate (Edge)';
  if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return 'เว็บ CampusMate (Chrome)';
  if (/Firefox\//i.test(ua)) return 'เว็บ CampusMate (Firefox)';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return 'เว็บ CampusMate (Safari)';
  return 'เว็บ CampusMate';
}

function stopRunPolling(run: { pollTimer: number | null; pollToken: number }) {
  run.pollToken++;
  if (run.pollTimer !== null) window.clearTimeout(run.pollTimer);
  run.pollTimer = null;
}

function closeRunPopup(run: { popup: Window | null; watch: number | null }) {
  if (run.watch !== null) window.clearInterval(run.watch);
  run.watch = null;
  try {
    if (run.popup && !run.popup.closed) run.popup.close();
  } catch {
    /* Already closed */
  }
  run.popup = null;
}

function encodeMethodHints(methods?: MfaMethods): string | null {
  if (!methods || typeof methods !== 'object') return null;
  const flags: string[] = [];
  if (methods.passkey) flags.push('p');
  if (methods.totp) flags.push('t');
  if (methods.appApproval) flags.push('a');
  if (methods.emailRecovery) flags.push('e');
  return flags.join(',');
}

function closeMfa(error?: unknown) {
  mfaEpoch++;
  const run = mfaRun;
  if (!run) return;
  mfaRun = null;
  window.clearTimeout(run.timer);
  stopRunPolling(run);
  closeRunPopup(run);
  emitMfa(null);
  if (error) run.reject(error);
  else run.resolve();
}

function closeAction(result?: any, error?: unknown) {
  actionEpoch++;
  const run = actionRun;
  if (!run) return;
  actionRun = null;
  window.clearTimeout(run.timer);
  stopRunPolling(run);
  closeRunPopup(run);
  emitAction(null);
  if (error) run.reject(error);
  else run.resolve(result);
}

async function waitForMfa(value: TokenResponse, institution?: SelectableInstitution): Promise<void> {
  const mfaEmail = String(value.user?.email || '').trim().toLowerCase();
  if (!isAllowedInstitutionEmail(mfaEmail)) {
    throw new ApiError(
      `ไม่อนุญาตให้เข้าใช้งานด้วย ${mfaEmail || 'อีเมลนี้'} — รองรับเฉพาะอีเมล @สถาบันที่เลือกได้เท่านั้น`,
      'campus-email-required',
      403,
    );
  }
  if (institution && !matchesInstitutionDomain(mfaEmail, institution)) {
    throw new ApiError(
      `บัญชี ${mfaEmail} ไม่ใช่อีเมลของ ${institution.shortName} กรุณาเลือกสถาบันให้ตรงกับบัญชี`,
      'institution-mismatch',
      403,
    );
  }
  const challenge = value.mfa!;
  const url = new URL(challenge.url);
  if (url.origin !== ORIGIN || url.pathname !== '/v1/mfa/page' || url.search || url.hash || url.username || url.password
    || challenge.kind !== 'login' || !HEX.test(challenge.ticket || '') || !value.user?.uid) {
    throw new ApiError('คำขอยืนยันสองชั้นไม่ถูกต้อง', 'internal', 500);
  }
  if (!globalThis.crypto?.subtle) {
    throw new ApiError('เบราว์เซอร์นี้ไม่รองรับการยืนยันสองชั้น กรุณาใช้ HTTPS และเบราว์เซอร์ที่อัปเดตแล้ว', 'failed-precondition', 400);
  }
  closeMfa(Object.assign(new Error('เริ่มการยืนยันสองชั้นใหม่'), { code: 'cancelled' }));
  const expectedEpoch = ++mfaEpoch;
  const verifier = randomHex();
  const state = randomHex();
  const proof = await sha256Hex(verifier);
  if (mfaEpoch !== expectedEpoch) {
    throw Object.assign(new Error('ยกเลิกการยืนยันสองชั้นแล้ว'), { code: 'auth/cancelled' });
  }
  const duration = Math.min(challenge.expiresIn || 300, 300) * 1000;
  const expiresAt = Date.now() + duration;
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(
      () => closeMfa(new ApiError('คำขอยืนยันสองชั้นหมดอายุ กรุณาเข้าสู่ระบบใหม่', 'deadline-exceeded', 0)),
      duration,
    );
    mfaRun = {
      ticket: challenge.ticket,
      proof,
      verifier,
      state,
      uid: value.user.uid,
      institution,
      popup: null,
      lastMode: '',
      ...(challenge.methods ? { methods: challenge.methods } : {}),
      expiresAt,
      watch: null,
      pollTimer: null,
      pollToken: 0,
      timer,
      resolve,
      reject,
    };
    emitMfa({
      email: value.user.email,
      expiresAt,
      busy: false,
      popupOpen: false,
      error: '',
      ...(challenge.methods ? { methods: challenge.methods } : {}),
      approvalStatus: '',
      approvalMessage: '',
    });
  });
}

function openChallengeWindow<T extends {
  ticket: string;
  proof: string;
  state: string;
  popup: Window | null;
  lastMode: '' | 'hybrid' | 'email';
  methods?: MfaMethods;
  expiresAt: number;
  watch: number | null;
  pollTimer: number | null;
  pollToken: number;
}>(
  run: T,
  kind: string,
  mode: unknown,
  getView: () => ({ busy: boolean; popupOpen: boolean; error: string } | null),
  setView: (patch: { popupOpen?: boolean; error?: string; busy?: boolean; approvalStatus?: '' | 'pending' | 'approved' | 'denied'; approvalMessage?: string }) => void,
  isCurrent: () => boolean,
  blockedMessage: string,
) {
  const currentView = getView();
  if (!currentView || currentView.busy) return;
  const desiredMode: '' | 'hybrid' | 'email' = mode === 'hybrid' ? 'hybrid' : mode === 'email' ? 'email' : '';
  // Stop any parent-side app-approval polling before switching to popup so both windows never race /app-status.
  stopRunPolling(run);
  if (run.popup) {
    try {
      // When called with no explicit mode ("กลับไปหน้ายืนยัน"), focus the open popup instead of destroying its state.
      if (!run.popup.closed && (desiredMode === '' || run.lastMode === desiredMode)) {
        run.popup.focus();
        setView({ approvalStatus: '', approvalMessage: '' });
        return;
      }
    } catch {
      /* Reopen */
    }
    closeRunPopup(run);
  }
  run.lastMode = desiredMode;
  const target = new URL('/v1/mfa/page', ORIGIN);
  const params: Record<string, string> = {
    ticket: run.ticket,
    proof: run.proof,
    state: run.state,
    kind,
    webOrigin: window.location.origin,
  };
  if (desiredMode === 'hybrid' || desiredMode === 'email') params.mode = desiredMode;
  const hints = encodeMethodHints(run.methods);
  if (hints !== null) params.m = hints;
  if (run.expiresAt > Date.now()) params.exp = String(run.expiresAt);
  target.hash = new URLSearchParams(params).toString();
  run.popup = window.open(target.toString(), '_blank', 'popup,width=480,height=740');
  if (!run.popup) {
    setView({ popupOpen: false, approvalStatus: '', approvalMessage: '', error: blockedMessage });
    return;
  }
  setView({ popupOpen: true, approvalStatus: '', approvalMessage: '', error: '' });
  run.watch = window.setInterval(() => {
    try {
      if (!run.popup?.closed) return;
    } catch {
      return;
    }
    if (!isCurrent()) {
      closeRunPopup(run);
      return;
    }
    if (getView()?.busy) return;
    closeRunPopup(run);
    setView({ popupOpen: false, error: 'ปิดหน้าต่างยืนยันแล้ว กดยืนยันอีกครั้งหรือเลือกวิธีอื่น' });
  }, 500);
}

export function openMfaPopup(mode?: unknown) {
  const run = mfaRun;
  if (!run) return;
  openChallengeWindow(
    run,
    'login',
    mode,
    () => mfaView,
    (patch) => { if (mfaView) emitMfa({ ...mfaView, ...patch }); },
    () => mfaRun === run,
    'เบราว์เซอร์บล็อกหน้าต่างยืนยัน กรุณาอนุญาต pop-up หรือเลือกวิธีอื่น',
  );
}

export function openMfaActionPopup(mode?: unknown) {
  const run = actionRun;
  if (!run) return;
  openChallengeWindow(
    run,
    run.kind,
    mode,
    () => actionView,
    (patch) => { if (actionView) emitAction({ ...actionView, ...patch }); },
    () => actionRun === run,
    'เบราว์เซอร์บล็อกหน้าต่างยืนยัน กด "เปิดหน้าต่างยืนยัน" ด้านล่าง',
  );
}

export function cancelMfa() {
  closeMfa(Object.assign(new Error('ยกเลิกการยืนยันสองชั้นแล้ว'), { code: 'auth/cancelled' }));
}

export function cancelMfaAction() {
  closeAction(undefined, Object.assign(new Error('ยกเลิกการดำเนินการแล้ว'), { code: 'auth/cancelled' }));
}

async function completeMfa(run: MfaRun, code: string) {
  stopRunPolling(run);
  const result = await call<TokenResponse>('/v1/mfa/exchange', { body: { code, verifier: run.verifier } });
  if (mfaRun !== run) throw new ApiError('บัญชีหรือคำขอเข้าสู่ระบบเปลี่ยนแล้ว กรุณาเริ่มใหม่', 'account-changed', 409);
  if (result?.user?.uid !== run.uid) throw new Error('ผลยืนยันสองชั้นไม่ตรงกับบัญชีที่เข้าสู่ระบบ');
  const next = await assertAllowedTokenResponse(result, run.institution);
  publish(next);
  closeMfa();
}

async function completeAction(run: ActionRun, code: string) {
  stopRunPolling(run);
  const result = await call<any>('/v1/mfa/exchange', { body: { code, verifier: run.verifier } });
  if (actionRun !== run) throw new ApiError('คำขอดำเนินการเปลี่ยนแล้ว กรุณาลองใหม่', 'account-changed', 409);
  closeAction(result);
}

function startApprovalPolling<T extends { ticket: string; proof: string; pollTimer: number | null; pollToken: number }>(
  run: T,
  isCurrent: () => boolean,
  setView: (patch: { busy?: boolean; error?: string; approvalStatus?: '' | 'pending' | 'approved' | 'denied'; approvalMessage?: string }) => void,
  onApproved: (code: string) => Promise<void>,
  onDenied: () => void,
) {
  stopRunPolling(run);
  const token = run.pollToken;
  let consecutiveFailures = 0;
  let claimedRetries = 0;
  const schedule = () => {
    run.pollTimer = window.setTimeout(async () => {
      if (!isCurrent() || run.pollToken !== token) return;
      try {
        const res = await call<{ status: string; code?: string }>('/v1/mfa/ceremony/app-status', {
          body: { ticket: run.ticket, proofHash: run.proof },
        });
        if (!isCurrent() || run.pollToken !== token) return;
        consecutiveFailures = 0;
        if (res?.status === 'approved' && HEX.test(res.code || '')) {
          setView({
            busy: true,
            approvalStatus: 'approved',
            approvalMessage: 'ยืนยันผ่านแอปสำเร็จ กำลังดำเนินการต่อ…',
            error: '',
          });
          await onApproved(res.code!);
          return;
        }
        if (res?.status === 'already-claimed') {
          claimedRetries++;
          if (claimedRetries >= 5) {
            setView({
              approvalStatus: '',
              approvalMessage: '',
              error: 'คำขอยืนยันนี้ถูกประมวลผลไปแล้ว กรุณาเริ่มเข้าสู่ระบบใหม่',
            });
            stopRunPolling(run);
            return;
          }
          schedule();
          return;
        }
        claimedRetries = 0;
        if (res?.status === 'denied') {
          stopRunPolling(run);
          onDenied();
          return;
        }
        schedule();
      } catch (err: any) {
        if (!isCurrent() || run.pollToken !== token) return;
        consecutiveFailures++;
        if (consecutiveFailures >= 4) {
          setView({
            approvalStatus: '',
            approvalMessage: '',
            error: err?.message || 'ตรวจสอบสถานะจากแอปไม่สำเร็จ กรุณาลองส่งคำขออีกครั้ง',
          });
          stopRunPolling(run);
          return;
        }
        schedule();
      }
    }, 2200);
  };
  schedule();
}

export async function verifyMfaTotp(totpCode: string) {
  const run = mfaRun;
  if (!run || !mfaView || mfaView.busy || mfaView.popupOpen) return;
  const clean = totpCode.replace(/[\s-]+/g, '').trim();
  if (!/^\d{6}$/.test(clean)) {
    emitMfa({ ...mfaView, error: 'กรุณากรอกรหัส 6 หลักจากแอป Authenticator' });
    return;
  }
  stopRunPolling(run);
  emitMfa({ ...mfaView, busy: true, error: '' });
  let exchanged = false;
  try {
    const res = await call<{ code: string }>('/v1/mfa/ceremony/totp', {
      body: { ticket: run.ticket, proofHash: run.proof, totpCode: clean },
    });
    if (mfaRun !== run) return;
    if (!HEX.test(res?.code || '')) throw new Error('ผลยืนยันสองชั้นไม่ถูกต้อง');
    exchanged = true;
    await completeMfa(run, res.code);
  } catch (err: any) {
    if (mfaRun !== run || !mfaView) return;
    if (exchanged) {
      closeMfa(err);
      return;
    }
    emitMfa({ ...mfaView, busy: false, error: err?.message || 'รหัส 6 หลักไม่ถูกต้อง กรุณาลองใหม่' });
  }
}

export async function requestMfaAppApproval(clientLabel?: string) {
  const run = mfaRun;
  if (!run || !mfaView || mfaView.busy || mfaView.popupOpen) return;
  emitMfa({
    ...mfaView,
    approvalStatus: 'pending',
    approvalMessage: 'กำลังส่งคำขอยืนยันไปยังแอป CampusMate บนมือถือของคุณ…',
    error: '',
  });
  try {
    const label = clientLabel || defaultWebClientLabel();
    const res = await call<{ status: string }>('/v1/mfa/ceremony/app-request', {
      body: { ticket: run.ticket, proofHash: run.proof, clientLabel: label },
    });
    if (mfaRun !== run || !mfaView) return;
    if (res?.status === 'approved') {
      const status = await call<{ status: string; code?: string }>('/v1/mfa/ceremony/app-status', {
        body: { ticket: run.ticket, proofHash: run.proof },
      });
      if (mfaRun !== run || !mfaView) return;
      if (status?.status === 'approved' && HEX.test(status.code || '')) {
        emitMfa({ ...mfaView, busy: true, approvalStatus: 'approved', error: '' });
        await completeMfa(run, status.code!);
        return;
      }
    }
    emitMfa({
      ...mfaView,
      approvalStatus: 'pending',
      approvalMessage: 'ส่งคำขอไปยังแอป CampusMate แล้ว เปิดแอปบนมือถือแล้วแตะ "อนุญาต"',
      error: '',
    });
    startApprovalPolling(
      run,
      () => mfaRun === run,
      (patch) => { if (mfaView) emitMfa({ ...mfaView, ...patch }); },
      async (code) => {
        try {
          await completeMfa(run, code);
        } catch (err) {
          if (mfaRun === run) closeMfa(err);
        }
      },
      () => {
        if (mfaRun === run) {
          closeMfa(new ApiError('คำขอยืนยันถูกปฏิเสธจากแอปมือถือ กรุณาเข้าสู่ระบบใหม่', 'permission-denied', 403));
        }
      },
    );
  } catch (err: any) {
    if (mfaRun !== run || !mfaView) return;
    emitMfa({
      ...mfaView,
      approvalStatus: '',
      approvalMessage: '',
      error: err?.message || 'ส่งคำขอไปยังแอปไม่สำเร็จ กรุณาลองใหม่',
    });
  }
}

export async function recoverMfaLogin(recoveryCode: string) {
  const run = mfaRun;
  if (!run || !mfaView || mfaView.busy || mfaView.popupOpen) return;
  const clean = recoveryCode.trim();
  if (!clean) return;
  stopRunPolling(run);
  emitMfa({ ...mfaView, busy: true, error: '' });
  let exchanged = false;
  try {
    const res = await call<{ code: string }>('/v1/mfa/ceremony/recover', {
      body: { ticket: run.ticket, proofHash: run.proof, recoveryCode: clean },
    });
    if (mfaRun !== run) return;
    if (!HEX.test(res?.code || '')) throw new Error('ผลยืนยันสองชั้นไม่ถูกต้อง');
    exchanged = true;
    await completeMfa(run, res.code);
  } catch (err: any) {
    if (mfaRun !== run || !mfaView) return;
    if (exchanged) {
      closeMfa(err);
      return;
    }
    emitMfa({ ...mfaView, busy: false, error: err?.message || 'รหัสกู้คืนไม่ถูกต้องหรือใช้ไปแล้ว' });
  }
}

async function startMfaActionChallenge(
  path: string,
  body: Record<string, unknown>,
  expectedKind: 'enroll' | 'add_passkey' | 'disable',
  mode?: 'hybrid',
): Promise<any> {
  const user = tokens?.user;
  if (!user) throw new ApiError('กรุณาเข้าสู่ระบบ', 'unauthenticated', 401);
  if (!globalThis.crypto?.subtle) {
    throw new ApiError('เบราว์เซอร์นี้ไม่รองรับการยืนยันสองชั้น กรุณาใช้ HTTPS และเบราว์เซอร์ที่อัปเดตแล้ว', 'failed-precondition', 400);
  }
  const challenge = await authedCall<MfaChallenge>(path, { body });
  const url = new URL(challenge?.url);
  if (url.origin !== ORIGIN || url.pathname !== '/v1/mfa/page' || url.search || url.hash || url.username || url.password
    || challenge.kind !== expectedKind || !HEX.test(challenge.ticket || '')) {
    throw new ApiError('คำขอยืนยันสองชั้นไม่ถูกต้อง', 'internal', 500);
  }
  closeAction(undefined, Object.assign(new Error('เริ่มคำสั่งใหม่'), { code: 'cancelled' }));
  const expectedEpoch = ++actionEpoch;
  const duration = Math.min(challenge.expiresIn || 300, 300) * 1000;
  const verifier = randomHex();
  const state = randomHex();
  const proof = await sha256Hex(verifier);
  if (actionEpoch !== expectedEpoch || tokens?.user?.uid !== user.uid) {
    throw Object.assign(new Error('ยกเลิกการดำเนินการแล้ว'), { code: 'auth/cancelled' });
  }
  const expiresAt = Date.now() + duration;
  return new Promise<any>((resolve, reject) => {
    const timer = window.setTimeout(
      () => closeAction(undefined, new ApiError('คำขอยืนยันสองชั้นหมดอายุ กรุณาลองใหม่', 'deadline-exceeded', 0)),
      duration,
    );
    const run: ActionRun = {
      kind: expectedKind,
      ticket: challenge.ticket,
      proof,
      verifier,
      state,
      uid: user.uid,
      popup: null,
      lastMode: '',
      ...(challenge.methods ? { methods: challenge.methods } : {}),
      expiresAt,
      watch: null,
      pollTimer: null,
      pollToken: 0,
      timer,
      resolve,
      reject,
    };
    actionRun = run;
    emitAction({
      kind: expectedKind,
      expiresAt,
      busy: false,
      popupOpen: false,
      error: '',
      ...(challenge.methods ? { methods: challenge.methods } : {}),
      approvalStatus: '',
      approvalMessage: '',
    });
    const shouldAutoOpenPopup = expectedKind !== 'disable' || challenge.methods?.passkey !== false;
    if (shouldAutoOpenPopup) {
      openChallengeWindow(
        run,
        expectedKind,
        mode,
        () => actionView,
        (patch) => { if (actionView) emitAction({ ...actionView, ...patch }); },
        () => actionRun === run,
        'เบราว์เซอร์บล็อกหน้าต่างยืนยัน กด "เปิดหน้าต่างยืนยัน" ด้านล่างเพื่อดำเนินการต่อ',
      );
    }
  });
}

export async function verifyActionTotp(totpCode: string) {
  const run = actionRun;
  if (!run || !actionView || actionView.busy || actionView.popupOpen || run.kind !== 'disable') return;
  const clean = totpCode.replace(/[\s-]+/g, '').trim();
  if (!/^\d{6}$/.test(clean)) {
    emitAction({ ...actionView, error: 'กรุณากรอกรหัส 6 หลักจากแอป Authenticator' });
    return;
  }
  stopRunPolling(run);
  emitAction({ ...actionView, busy: true, error: '' });
  let exchanged = false;
  try {
    const res = await call<{ code: string }>('/v1/mfa/ceremony/totp', {
      body: { ticket: run.ticket, proofHash: run.proof, totpCode: clean },
    });
    if (actionRun !== run) return;
    if (!HEX.test(res?.code || '')) throw new Error('ผลยืนยันสองชั้นไม่ถูกต้อง');
    exchanged = true;
    await completeAction(run, res.code);
  } catch (err: any) {
    if (actionRun !== run || !actionView) return;
    if (exchanged) {
      closeAction(undefined, err);
      return;
    }
    emitAction({ ...actionView, busy: false, error: err?.message || 'รหัส 6 หลักไม่ถูกต้อง กรุณาลองใหม่' });
  }
}

export async function requestActionAppApproval(clientLabel?: string) {
  const run = actionRun;
  if (!run || !actionView || actionView.busy || actionView.popupOpen || run.kind !== 'disable') return;
  emitAction({
    ...actionView,
    approvalStatus: 'pending',
    approvalMessage: 'กำลังส่งคำขอยืนยันไปยังแอป CampusMate บนมือถือของคุณ…',
    error: '',
  });
  try {
    const label = clientLabel || defaultWebClientLabel();
    const res = await call<{ status: string }>('/v1/mfa/ceremony/app-request', {
      body: { ticket: run.ticket, proofHash: run.proof, clientLabel: label },
    });
    if (actionRun !== run || !actionView) return;
    if (res?.status === 'approved') {
      const status = await call<{ status: string; code?: string }>('/v1/mfa/ceremony/app-status', {
        body: { ticket: run.ticket, proofHash: run.proof },
      });
      if (actionRun !== run || !actionView) return;
      if (status?.status === 'approved' && HEX.test(status.code || '')) {
        emitAction({ ...actionView, busy: true, approvalStatus: 'approved', error: '' });
        await completeAction(run, status.code!);
        return;
      }
    }
    emitAction({
      ...actionView,
      approvalStatus: 'pending',
      approvalMessage: 'ส่งคำขอไปยังแอป CampusMate แล้ว เปิดแอปบนมือถือแล้วแตะ "อนุญาต"',
      error: '',
    });
    startApprovalPolling(
      run,
      () => actionRun === run,
      (patch) => { if (actionView) emitAction({ ...actionView, ...patch }); },
      async (code) => {
        try {
          await completeAction(run, code);
        } catch (err) {
          if (actionRun === run) closeAction(undefined, err);
        }
      },
      () => {
        if (actionRun === run) {
          closeAction(undefined, new ApiError('คำขอยืนยันถูกปฏิเสธจากแอปมือถือ กรุณาลองใหม่อีกครั้ง', 'permission-denied', 403));
        }
      },
    );
  } catch (err: any) {
    if (actionRun !== run || !actionView) return;
    emitAction({
      ...actionView,
      approvalStatus: '',
      approvalMessage: '',
      error: err?.message || 'ส่งคำขอไปยังแอปไม่สำเร็จ กรุณาลองใหม่',
    });
  }
}

export async function recoverMfaAction(recoveryCode: string) {
  const run = actionRun;
  if (!run || !actionView || actionView.busy || actionView.popupOpen || run.kind !== 'disable') return;
  const clean = recoveryCode.trim();
  if (!clean) return;
  stopRunPolling(run);
  emitAction({ ...actionView, busy: true, error: '' });
  let exchanged = false;
  try {
    const res = await call<{ code: string }>('/v1/mfa/ceremony/recover', {
      body: { ticket: run.ticket, proofHash: run.proof, recoveryCode: clean },
    });
    if (actionRun !== run) return;
    if (!HEX.test(res?.code || '')) throw new Error('ผลยืนยันสองชั้นไม่ถูกต้อง');
    exchanged = true;
    await completeAction(run, res.code);
  } catch (err: any) {
    if (actionRun !== run || !actionView) return;
    if (exchanged) {
      closeAction(undefined, err);
      return;
    }
    emitAction({ ...actionView, busy: false, error: err?.message || 'รหัสกู้คืนไม่ถูกต้องหรือใช้ไปแล้ว' });
  }
}

export const getMfaStatus = () => authedCall<MfaStatusResponse>('/v1/mfa/status', { method: 'GET' });

export const getEducationCatalog = () =>
  authedCall<{ id: string; name: string; domains: string[]; faculties: string[] }[]>('/v1/education', { method: 'GET' });
export const startMfaEnroll = (opts?: { password?: string; label?: string; mode?: 'hybrid' }) =>
  startMfaActionChallenge('/v1/mfa/enroll', { password: opts?.password || '', ...(opts?.label ? { label: opts.label } : {}) }, 'enroll', opts?.mode);
export const addMfaPasskey = (opts?: { password?: string; label?: string; mode?: 'hybrid' }) =>
  startMfaActionChallenge('/v1/mfa/passkeys/add', { password: opts?.password || '', ...(opts?.label ? { label: opts.label } : {}) }, 'add_passkey', opts?.mode);
export const removeMfaPasskey = (credentialId: string, password = '') =>
  authedCall<{ removed: boolean; credentialId: string }>('/v1/mfa/passkeys/remove', { body: { credentialId, password } });
export const renameMfaPasskey = (credentialId: string, label: string) =>
  authedCall<{ updated: boolean; credentialId: string; label: string }>('/v1/mfa/passkeys/rename', { body: { credentialId, label } });
export const disableMfa = (opts?: { mode?: 'hybrid' }) =>
  startMfaActionChallenge('/v1/mfa/disable', {}, 'disable', opts?.mode);
export const setupTotp = (password = '') =>
  authedCall<TotpSetupResponse>('/v1/mfa/totp/setup', { body: { password } });
export const confirmTotp = (code: string) =>
  authedCall<{ enabled: boolean; totpEnabled: boolean; recoveryCodes: string[] }>('/v1/mfa/totp/confirm', { body: { code } });
export const disableTotp = (password = '') =>
  authedCall<{ enabled: boolean; totpEnabled: boolean }>('/v1/mfa/totp/disable', { body: { password } });
export const regenerateRecoveryCodes = (password = '') =>
  authedCall<{ recoveryCodes: string[] }>('/v1/mfa/recovery-codes', { body: { password } });

window.addEventListener('message', (event: MessageEvent) => {
  const data = event.data;
  if (event.origin !== ORIGIN || !data || typeof data !== 'object') return;
  if (data.type === 'campusmate:mfa-denied') {
    const run = mfaRun;
    if (run && run.popup && event.source === run.popup && data.state === run.state) {
      closeMfa(new ApiError('คำขอยืนยันถูกปฏิเสธจากแอปมือถือ กรุณาเข้าสู่ระบบใหม่', 'permission-denied', 403));
      return;
    }
    const act = actionRun;
    if (act && act.popup && event.source === act.popup && data.state === act.state) {
      closeAction(undefined, new ApiError('คำขอยืนยันถูกปฏิเสธจากแอปมือถือ กรุณาลองใหม่อีกครั้ง', 'permission-denied', 403));
    }
    return;
  }
  if (data.type === 'campusmate:mfa-extend') {
    const extraSec = Number(data.expiresIn);
    if (!Number.isFinite(extraSec) || extraSec <= 0 || extraSec > 900) return;
    const extendMs = extraSec * 1000;
    const run = mfaRun;
    if (run && mfaView && run.popup && event.source === run.popup && data.state === run.state) {
      const nextExpiresAt = Math.max(run.expiresAt, Date.now() + extendMs);
      run.expiresAt = nextExpiresAt;
      window.clearTimeout(run.timer);
      run.timer = window.setTimeout(
        () => closeMfa(new ApiError('คำขอยืนยันสองชั้นหมดอายุ กรุณาเข้าสู่ระบบใหม่', 'deadline-exceeded', 0)),
        Math.max(1000, nextExpiresAt - Date.now()),
      );
      emitMfa({ ...mfaView, expiresAt: nextExpiresAt });
      return;
    }
    const act = actionRun;
    if (act && actionView && act.popup && event.source === act.popup && data.state === act.state) {
      const nextExpiresAt = Math.max(act.expiresAt, Date.now() + extendMs);
      act.expiresAt = nextExpiresAt;
      window.clearTimeout(act.timer);
      act.timer = window.setTimeout(
        () => closeAction(undefined, new ApiError('คำขอยืนยันสองชั้นหมดอายุ กรุณาลองใหม่', 'deadline-exceeded', 0)),
        Math.max(1000, nextExpiresAt - Date.now()),
      );
      emitAction({ ...actionView, expiresAt: nextExpiresAt });
    }
    return;
  }
  if (data.type !== 'campusmate:mfa-result' || !HEX.test(data.code || '')) return;
  const run = mfaRun;
  if (run && !mfaView?.busy && run.popup && event.source === run.popup && data.state === run.state) {
    emitMfa({ ...(mfaView as MfaPending), busy: true, error: '' });
    completeMfa(run, data.code).catch((failure: unknown) => {
      if (mfaRun === run) closeMfa(failure);
    });
    return;
  }
  const act = actionRun;
  if (act && !actionView?.busy && act.popup && event.source === act.popup && data.state === act.state) {
    emitAction({ ...(actionView as MfaActionPending), busy: true, error: '' });
    completeAction(act, data.code).catch((failure: unknown) => {
      if (actionRun === act) closeAction(undefined, failure);
    });
  }
});

function assertPreRequestInstitutionEmail(
  email: string,
  institution: SelectableInstitution | undefined,
  mode: 'signin' | 'signup',
) {
  const cleanEmail = email.trim().toLowerCase();
  if (institution) {
    const issue = validateInstitutionEmail(cleanEmail, institution, mode);
    if (issue) throw new ApiError(issue, 'invalid-institution-email', 400);
  } else if (!isAllowedInstitutionEmail(cleanEmail)) {
    throw new ApiError(
      'ไม่อนุญาตให้เข้าใช้งานด้วยอีเมลที่ไม่ได้อยู่ในรายชื่อสถาบันการศึกษาที่รองรับ',
      'campus-email-required',
      403,
    );
  }
  return cleanEmail;
}

export async function signIn(
  email: string,
  password: string,
  institution?: SelectableInstitution,
): Promise<AuthResult | void> {
  const cleanEmail = assertPreRequestInstitutionEmail(email, institution, 'signin');
  let value: TokenResponse;
  try {
    value = await call<TokenResponse>('/v1/auth/login', { body: { email: cleanEmail, password } });
  } catch (failure) {
    if (failure instanceof ApiError && failure.code === 'unauthenticated') {
      throw new ApiError(
        'อีเมลหรือรหัสผ่านไม่ถูกต้อง (หากเคยเข้าด้วย Google ให้กดปุ่ม Google หรือกด "ลืมรหัสผ่าน?")',
        'unauthenticated',
        401,
      );
    }
    throw failure;
  }
  let next: Tokens;
  if (value.mfa) {
    await waitForMfa(value, institution);
    if (!tokens) return;
    next = tokens;
  } else {
    next = await assertAllowedTokenResponse(value, institution);
    publish(next);
  }

  if (!next.user.emailVerified) {
    let verificationSent: boolean | 'reused' | 'throttled' = false;
    let verificationSentAt: number | null = null;
    try {
      const res = await rpc<{ sent?: boolean; sentAt?: number }>('sendBrandedEmailVerification', { force: false });
      verificationSent = res?.sent === false ? 'reused' : true;
      verificationSentAt = typeof res?.sentAt === 'number' ? res.sentAt : null;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'resource-exhausted') {
        verificationSent = 'throttled';
      }
    }
    return { user: next.user, verificationSent, verificationSentAt };
  }

  return { user: next.user };
}

export async function signInWithGoogle(
  idToken: string,
  institution?: SelectableInstitution,
): Promise<void> {
  const value = await call<TokenResponse>('/v1/auth/google', { body: { idToken } });
  let next: Tokens;
  if (value.mfa) {
    await waitForMfa(value, institution);
    if (!tokens) return;
    next = tokens;
  } else {
    next = await assertAllowedTokenResponse(value, institution);
    publish(next);
  }
}

export async function signUp(
  email: string,
  password: string,
  institution?: SelectableInstitution,
  confirmPassword?: string,
): Promise<AuthResult> {
  const cleanEmail = assertPreRequestInstitutionEmail(email, institution, 'signup');
  const issues = getPasswordIssues(password, {
    email: cleanEmail,
    ...(confirmPassword !== undefined ? { confirmPassword } : {}),
  });
  if (issues.length > 0) {
    throw new ApiError(issues[0], 'weak-password', 400);
  }
  let value: TokenResponse;
  try {
    value = await call<TokenResponse>('/v1/auth/signup', { body: { email: cleanEmail, password } });
  } catch (failure) {
    if (failure instanceof ApiError && failure.code === 'already-exists') {
      throw new ApiError(
        'อีเมลนี้มีบัญชีอยู่แล้ว สามารถสลับไปหน้าเข้าสู่ระบบได้เลย',
        'already-exists',
        409,
      );
    }
    throw failure;
  }
  const next = await assertAllowedTokenResponse(value, institution);
  publish(next);
  return {
    user: next.user,
    verificationSent: true,
    verificationSentAt: Date.now(),
  };
}

export async function forgotPassword(
  email: string,
  institution?: SelectableInstitution,
): Promise<void> {
  const cleanEmail = assertPreRequestInstitutionEmail(email, institution, 'signin');
  await call('/v1/auth/forgot-password', { body: { email: cleanEmail } });
}

export async function signOut() {
  const previous = tokens;
  closeMfa(Object.assign(new Error('ออกจากระบบแล้ว'), { code: 'cancelled' }));
  closeAction(undefined, Object.assign(new Error('ออกจากระบบแล้ว'), { code: 'cancelled' }));
  publish(null);
  if (previous) await call('/v1/auth/logout', { token: previous.accessToken }).catch(() => undefined);
}

export function errorMessage(error: unknown) {
  return error instanceof Error && error.message ? error.message : 'เกิดข้อผิดพลาด กรุณาลองอีกครั้ง';
}