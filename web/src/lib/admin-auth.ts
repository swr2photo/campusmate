export type Principal = { uid: string; email: string; emailVerified: boolean; role: string };
type Session = { accessToken: string; refreshToken: string; expiresAt: number; user: Principal };
export type MfaMethods = {
  passkey: boolean;
  usablePasskeys?: number;
  totp: boolean;
  appApproval: boolean;
  emailRecovery?: boolean;
};
export type AdminMfaState = {
  email: string;
  expiresAt: number;
  busy: boolean;
  popupOpen: boolean;
  error: string;
  methods?: MfaMethods;
  approvalStatus?: '' | 'pending' | 'approved' | 'denied';
  approvalMessage?: string;
};
export type AdminMfaActionState = {
  kind: 'enroll' | 'add_passkey' | 'disable';
  expiresAt: number;
  busy: boolean;
  popupOpen: boolean;
  error: string;
  methods?: MfaMethods;
  approvalStatus?: '' | 'pending' | 'approved' | 'denied';
  approvalMessage?: string;
};
type Options = {
  origin: string;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  fetch?: typeof fetch;
  browser?: Window;
  crypto?: Crypto;
  now?: () => number;
};
const KEY = 'campusmate_admin_rust_session', HEX = /^[0-9a-f]{64}$/;
const changed = () => Object.assign(Error('บัญชีหรือคำขอเข้าสู่ระบบเปลี่ยนแล้ว กรุณาเริ่มใหม่'), { code: 'account-changed' });
const cancelled = () => Object.assign(Error('ยกเลิกการยืนยันสองชั้นแล้ว'), { code: 'auth/cancelled' });
const principalValid = (value: any): value is Principal =>
  typeof value?.uid === 'string' && value.uid.length > 0 && value.uid.length <= 128
  && typeof value.email === 'string' && typeof value.emailVerified === 'boolean' && typeof value.role === 'string';
export function adminOrigin(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw Error('Rust backend ต้องเป็น HTTPS origin');
  }
  return url.origin;
}

function defaultClientLabel(browser?: Window): string {
  const ua = typeof (browser as any)?.navigator?.userAgent === 'string' ? (browser as any).navigator.userAgent : '';
  if (/Edg\//i.test(ua)) return 'เว็บแอดมิน CampusMate (Edge)';
  if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return 'เว็บแอดมิน CampusMate (Chrome)';
  if (/Firefox\//i.test(ua)) return 'เว็บแอดมิน CampusMate (Firefox)';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return 'เว็บแอดมิน CampusMate (Safari)';
  return 'เว็บแอดมิน CampusMate';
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

// Only verified sessions enter tab storage. A pending MFA ticket, verifier and
// one-use exchange code stay in this closure and never reach storage or the DOM.
export function createAdminAuth(options: Options) {
  const origin = adminOrigin(options.origin), transport = options.fetch || globalThis.fetch;
  const browser = options.browser || globalThis.window, crypto = options.crypto || globalThis.crypto, now = options.now || Date.now;
  const storage = options.storage;
  let epoch = 0, session: Session | null = null;
  let refreshing: { epoch: number; promise: Promise<void> } | null = null;
  const listeners = new Set<(user: Principal | null) => void>();
  const mfaListeners = new Set<(state: AdminMfaState | null) => void>();
  const actionListeners = new Set<(state: AdminMfaActionState | null) => void>();
  type Pending = {
    epoch: number;
    uid: string;
    ticket: string;
    verifier: string;
    state: string;
    proof: string;
    view: AdminMfaState;
    popup: Window | null;
    lastMode: '' | 'hybrid';
    timer: ReturnType<typeof setTimeout>;
    watch: ReturnType<typeof setInterval> | null;
    pollTimer: ReturnType<typeof setTimeout> | null;
    pollToken: number;
    resolve: () => void;
    reject: (error: unknown) => void;
  };
  type ActionPending = {
    epoch: number;
    uid: string;
    kind: 'enroll' | 'add_passkey' | 'disable';
    ticket: string;
    verifier: string;
    state: string;
    proof: string;
    view: AdminMfaActionState;
    popup: Window | null;
    lastMode: '' | 'hybrid';
    timer: ReturnType<typeof setTimeout>;
    watch: ReturnType<typeof setInterval> | null;
    pollTimer: ReturnType<typeof setTimeout> | null;
    pollToken: number;
    resolve: (result: any) => void;
    reject: (error: unknown) => void;
  };
  let pending: Pending | null = null;
  let actionPending: ActionPending | null = null;
  const guard = (expected: number) => { if (epoch !== expected) throw changed(); };
  const emit = () => listeners.forEach(listener => { try { listener(session?.user ?? null); } catch { /* Isolate observers. */ } });
  const emitMfa = () => mfaListeners.forEach(listener => { try { listener(pending ? { ...pending.view } : null); } catch { /* Isolate observers. */ } });
  const emitAction = () => actionListeners.forEach(listener => { try { listener(actionPending ? { ...actionPending.view } : null); } catch { /* Isolate observers. */ } });
  function persist(value: Session | null) {
    session = value;
    try { if (value) storage?.setItem(KEY, JSON.stringify(value)); else storage?.removeItem(KEY); } catch { /* Memory-only fallback. */ }
    emit();
  }
  function tokensValid(value: any) {
    return value?.mfa?.required !== true && HEX.test(value?.accessToken || '') && HEX.test(value?.refreshToken || '')
      && principalValid(value.user) && Number.isFinite(value.expiresIn) && value.expiresIn > 0 && value.expiresIn <= 3600;
  }
  try {
    const raw = storage?.getItem(KEY), value = raw ? JSON.parse(raw) : null;
    if (value && HEX.test(value.accessToken || '') && HEX.test(value.refreshToken || '') && principalValid(value.user)
      && Number.isFinite(value.expiresAt) && value.expiresAt > 0 && value.expiresAt <= now() + 3600_000) session = value;
    else storage?.removeItem(KEY);
  } catch { try { storage?.removeItem(KEY); } catch { /* Unavailable storage. */ } }

  async function call(path: string, body?: unknown, token?: string, method: 'GET' | 'POST' = 'POST') {
    if (!/^\/v1\/[a-zA-Z0-9/_-]+$/.test(path)) throw Error('API path ไม่ถูกต้อง');
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await transport(`${origin}${path}`, {
        method,
        redirect: 'error',
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
      });
      if (response.redirected || (response.url && new URL(response.url).origin !== origin)) throw Error('Backend redirect ถูกปฏิเสธ');
      const text = await response.text(); if (text.length > 2_000_000) throw Error('Backend response ใหญ่เกินไป');
      let value; try { value = JSON.parse(text); } catch { throw Error('Backend response ไม่ถูกต้อง'); }
      if (!response.ok) {
        throw Object.assign(Error(value?.error?.message || 'บริการไม่พร้อมใช้งาน'), {
          code: value?.error?.code || 'internal',
          status: response.status,
          details: value?.error?.details,
        });
      }
      return value;
    } finally { clearTimeout(timer); }
  }
  function accept(value: any, expected: number) {
    guard(expected);
    if (!tokensValid(value)) throw Error('เซสชันจากเซิร์ฟเวอร์ไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่');
    persist({ accessToken: value.accessToken, refreshToken: value.refreshToken, expiresAt: now() + value.expiresIn * 1000, user: value.user });
  }
  function stopPolling(item: { pollTimer: ReturnType<typeof setTimeout> | null; pollToken: number }) {
    item.pollToken++;
    if (item.pollTimer) clearTimeout(item.pollTimer);
    item.pollTimer = null;
  }
  function closePopup(item: { popup: Window | null; watch: ReturnType<typeof setInterval> | null; view: { popupOpen: boolean } }) {
    if (item.watch) clearInterval(item.watch); item.watch = null;
    try { item.popup?.close(); } catch { /* It may already be closed. */ }
    item.popup = null; item.view.popupOpen = false;
  }
  function cleanup(item: { timer: ReturnType<typeof setTimeout>; pollTimer: ReturnType<typeof setTimeout> | null; pollToken: number; popup: Window | null; watch: ReturnType<typeof setInterval> | null; view: { popupOpen: boolean } }) {
    clearTimeout(item.timer);
    stopPolling(item);
    closePopup(item);
  }
  function finishPending(item: Pending, error?: unknown) {
    if (pending !== item) return;
    pending = null; cleanup(item); emitMfa();
    if (error) item.reject(error); else item.resolve();
  }
  function finishAction(item: ActionPending, result?: any, error?: unknown) {
    if (actionPending !== item) return;
    actionPending = null; cleanup(item); emitAction();
    if (error) item.reject(error); else item.resolve(result);
  }
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
  async function waitForMfa(value: any, expected: number) {
    const challenge = value?.mfa, url = new URL(challenge?.url);
    if (url.origin !== origin || url.pathname !== '/v1/mfa/page' || url.search || url.hash || url.username || url.password
      || challenge.kind !== 'login' || !HEX.test(challenge.ticket || '') || !principalValid(value.user)) {
      throw Error('คำขอยืนยันสองชั้นไม่ถูกต้อง');
    }
    if (!crypto?.subtle || !browser) throw Error('เบราว์เซอร์นี้ไม่รองรับการยืนยันสองชั้น กรุณาใช้ HTTPS และเบราว์เซอร์ที่อัปเดตแล้ว');
    const verifier = random(), state = random();
    const proof = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))), byte => byte.toString(16).padStart(2, '0')).join('');
    guard(expected);
    const duration = Number.isFinite(challenge.expiresIn) && challenge.expiresIn > 0 ? Math.min(challenge.expiresIn, 300) * 1000 : 300000;
    const methods: MfaMethods | undefined = challenge.methods && typeof challenge.methods === 'object' ? challenge.methods : undefined;
    return new Promise<void>((resolve, reject) => {
      const item: Pending = {
        epoch: expected, uid: value.user.uid, ticket: challenge.ticket, verifier, state, proof,
        view: {
          email: value.user.email,
          expiresAt: now() + duration,
          busy: false,
          popupOpen: false,
          error: '',
          ...(methods ? { methods } : {}),
          approvalStatus: '',
          approvalMessage: '',
        },
        popup: null, lastMode: '', watch: null, pollTimer: null, pollToken: 0,
        timer: setTimeout(() => finishPending(item, Object.assign(Error('คำขอยืนยันสองชั้นหมดอายุ กรุณาเข้าสู่ระบบใหม่'), { code: 'deadline-exceeded' })), duration),
        resolve, reject,
      };
      pending = item; emitMfa();
    });
  }
  async function exchange(item: Pending, code: string) {
    stopPolling(item);
    guard(item.epoch);
    const result = await call('/v1/mfa/exchange', { code, verifier: item.verifier });
    guard(item.epoch);
    if (pending !== item) throw changed();
    if (result?.user?.uid !== item.uid) throw Error('ผลยืนยันสองชั้นไม่ตรงกับบัญชีที่เข้าสู่ระบบ');
    accept(result, item.epoch); finishPending(item);
  }
  async function exchangeAction(item: ActionPending, code: string) {
    stopPolling(item);
    guard(item.epoch);
    const result = await call('/v1/mfa/exchange', { code, verifier: item.verifier });
    guard(item.epoch);
    if (actionPending !== item) throw changed();
    finishAction(item, result);
  }
  async function receive(event: MessageEvent) {
    const data = event.data;
    if (event.origin !== origin || !data || typeof data !== 'object') return;
    if (data.type === 'campusmate:mfa-denied') {
      const item = pending;
      if (item && item.popup && event.source === item.popup && data.state === item.state) {
        finishPending(item, Object.assign(Error('คำขอยืนยันถูกปฏิเสธจากแอปมือถือ กรุณาเริ่มเข้าสู่ระบบใหม่'), { code: 'permission-denied' }));
        return;
      }
      const act = actionPending;
      if (act && act.popup && event.source === act.popup && data.state === act.state) {
        finishAction(act, undefined, Object.assign(Error('คำขอยืนยันถูกปฏิเสธจากแอปมือถือ กรุณาลองใหม่อีกครั้ง'), { code: 'permission-denied' }));
      }
      return;
    }
    if (data.type !== 'campusmate:mfa-result' || !HEX.test(data.code || '')) return;
    const item = pending;
    if (item && !item.view.busy && item.popup && event.source === item.popup && data.state === item.state) {
      item.view.busy = true; item.view.error = ''; stopPolling(item); emitMfa();
      try { await exchange(item, data.code); } catch (error) { finishPending(item, error); }
      return;
    }
    const act = actionPending;
    if (act && !act.view.busy && act.popup && event.source === act.popup && data.state === act.state) {
      act.view.busy = true; act.view.error = ''; stopPolling(act); emitAction();
      try { await exchangeAction(act, data.code); } catch (error) { finishAction(act, undefined, error); }
    }
  }
  browser?.addEventListener('message', receive);

  async function signIn(path: string, body: unknown) {
    const expected = ++epoch;
    if (pending) finishPending(pending, cancelled());
    if (actionPending) finishAction(actionPending, undefined, cancelled());
    refreshing = null; persist(null);
    const value = await call(path, body); guard(expected);
    if (value?.mfa?.required === true) await waitForMfa(value, expected); else accept(value, expected);
  }
  async function refresh() {
    const expected = epoch, previous = session;
    if (!previous) throw Object.assign(Error('กรุณาเข้าสู่ระบบ'), { code: 'unauthenticated' });
    if (refreshing?.epoch === expected) return refreshing.promise;
    const promise = (async () => {
      try {
        const value = await call('/v1/auth/refresh', { refreshToken: previous.refreshToken }); guard(expected);
        if (value?.user?.uid !== previous.user.uid) throw changed();
        accept(value, expected);
      } catch (error) { if (epoch === expected) { epoch++; persist(null); } throw error; }
    })();
    refreshing = { epoch: expected, promise };
    try { await promise; } finally { if (refreshing?.promise === promise) refreshing = null; }
  }
  async function withToken<T>(action: (token: string) => Promise<T>): Promise<T> {
    const expected = epoch;
    if (!session) throw Object.assign(Error('กรุณาเข้าสู่ระบบ'), { code: 'unauthenticated' });
    if (session.expiresAt <= now() + 30000) await refresh(); guard(expected);
    const attemptedToken = session!.accessToken;
    try { const value = await action(attemptedToken); guard(expected); return value; }
    catch (error: any) {
      guard(expected); if (error?.status !== 401) throw error;
      if (session!.accessToken === attemptedToken) await refresh(); guard(expected);
      const value = await action(session!.accessToken); guard(expected); return value;
    }
  }
  function openChallengePopup(
    item: {
      epoch: number;
      ticket: string;
      proof: string;
      state: string;
      popup: Window | null;
      lastMode: '' | 'hybrid';
      watch: ReturnType<typeof setInterval> | null;
      timer: ReturnType<typeof setTimeout>;
      pollTimer: ReturnType<typeof setTimeout> | null;
      pollToken: number;
      view: {
        busy: boolean;
        popupOpen: boolean;
        error: string;
        expiresAt: number;
        methods?: MfaMethods;
        approvalStatus?: '' | 'pending' | 'approved' | 'denied';
        approvalMessage?: string;
      };
    },
    kind: string,
    mode: 'hybrid' | undefined,
    isActive: () => boolean,
    onEmit: () => void,
    fallbackMsg: string,
  ) {
    if (item.view.busy) return;
    guard(item.epoch);
    const desiredMode: '' | 'hybrid' = mode === 'hybrid' ? 'hybrid' : '';
    stopPolling(item);
    item.view.approvalStatus = '';
    item.view.approvalMessage = '';
    if (item.popup) {
      try {
        if (!item.popup.closed && (desiredMode === '' || item.lastMode === desiredMode)) {
          item.popup.focus();
          onEmit();
          return;
        }
      } catch { /* Reopen below. */ }
      closePopup(item);
    }
    item.lastMode = desiredMode;
    const url = new URL('/v1/mfa/page', origin);
    const params: Record<string, string> = {
      ticket: item.ticket,
      proof: item.proof,
      state: item.state,
      kind,
      webOrigin: browser.location.origin,
    };
    if (desiredMode === 'hybrid') params.mode = 'hybrid';
    const hints = encodeMethodHints(item.view.methods);
    if (hints !== null) params.m = hints;
    if (item.view.expiresAt > now()) params.exp = String(item.view.expiresAt);
    url.hash = new URLSearchParams(params).toString();
    item.popup = browser.open(url.toString(), '_blank', 'popup,width=480,height=740');
    if (!item.popup) { item.view.error = fallbackMsg; onEmit(); return; }
    item.view.popupOpen = true; item.view.error = ''; onEmit();
    item.watch = setInterval(() => {
      try { if (!item.popup?.closed) return; } catch { return; }
      if (!isActive()) { cleanup(item); return; }
      if (item.view.busy) return;
      closePopup(item);
      item.view.error = 'ปิดหน้าต่างยืนยันแล้ว กดยืนยันอีกครั้งหรือเลือกวิธีอื่น';
      onEmit();
    }, 500);
  }
  function startAppPoll(
    item: {
      epoch: number;
      ticket: string;
      proof: string;
      view: { busy: boolean; error: string; approvalStatus?: '' | 'pending' | 'approved' | 'denied'; approvalMessage?: string };
      pollTimer: ReturnType<typeof setTimeout> | null;
      pollToken: number;
    },
    isActive: () => boolean,
    onEmit: () => void,
    onApproved: (code: string) => Promise<void>,
    onDenied: () => void,
  ) {
    stopPolling(item);
    const token = item.pollToken;
    let consecutiveFailures = 0;
    let claimedRetries = 0;
    const scheduleNext = () => {
      item.pollTimer = setTimeout(async () => {
        if (!isActive() || item.pollToken !== token || epoch !== item.epoch) return;
        try {
          const status = await call('/v1/mfa/ceremony/app-status', { ticket: item.ticket, proofHash: item.proof });
          if (!isActive() || item.pollToken !== token || epoch !== item.epoch) return;
          consecutiveFailures = 0;
          if (status?.status === 'approved' && HEX.test(status.code || '')) {
            item.view.busy = true;
            item.view.approvalStatus = 'approved';
            item.view.approvalMessage = 'ยืนยันผ่านแอปสำเร็จ กำลังเข้าสู่ระบบ…';
            item.view.error = '';
            onEmit();
            await onApproved(status.code);
            return;
          }
          if (status?.status === 'already-claimed') {
            claimedRetries++;
            if (claimedRetries >= 5) {
              item.view.approvalStatus = '';
              item.view.approvalMessage = '';
              item.view.error = 'คำขอยืนยันนี้ถูกประมวลผลไปแล้ว กรุณาเริ่มเข้าสู่ระบบใหม่';
              stopPolling(item);
              onEmit();
              return;
            }
            scheduleNext();
            return;
          }
          claimedRetries = 0;
          if (status?.status === 'denied') {
            stopPolling(item);
            onDenied();
            return;
          }
          scheduleNext();
        } catch (err: any) {
          if (!isActive() || item.pollToken !== token || epoch !== item.epoch) return;
          consecutiveFailures++;
          if (consecutiveFailures >= 4) {
            item.view.approvalStatus = '';
            item.view.approvalMessage = '';
            item.view.error = err?.message || 'ตรวจสอบสถานะจากแอปไม่สำเร็จ กรุณาลองกดส่งคำขออีกครั้ง';
            stopPolling(item);
            onEmit();
            return;
          }
          scheduleNext();
        }
      }, 2200);
    };
    scheduleNext();
  }
  async function startMfaActionChallenge(
    path: string,
    body: Record<string, unknown>,
    expectedKind: 'enroll' | 'add_passkey' | 'disable',
    mode?: 'hybrid',
  ): Promise<any> {
    const current = session;
    const expected = epoch;
    if (!current) throw Object.assign(Error('กรุณาเข้าสู่ระบบ'), { code: 'unauthenticated' });
    if (!crypto?.subtle || !browser) throw Error('เบราว์เซอร์นี้ไม่รองรับการยืนยันสองชั้น กรุณาใช้ HTTPS และเบราว์เซอร์ที่อัปเดตแล้ว');
    const challenge = await withToken(token => call(path, body, token, 'POST'));
    guard(expected);
    const url = new URL(challenge?.url);
    if (url.origin !== origin || url.pathname !== '/v1/mfa/page' || url.search || url.hash || url.username || url.password
      || challenge.kind !== expectedKind || !HEX.test(challenge.ticket || '')) {
      throw Error('คำขอยืนยันสองชั้นไม่ถูกต้อง');
    }
    const verifier = random(), state = random();
    const proof = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))), byte => byte.toString(16).padStart(2, '0')).join('');
    guard(expected);
    if (actionPending) finishAction(actionPending, undefined, cancelled());
    const duration = Number.isFinite(challenge.expiresIn) && challenge.expiresIn > 0 ? Math.min(challenge.expiresIn, 300) * 1000 : 300000;
    const methods: MfaMethods | undefined = challenge.methods && typeof challenge.methods === 'object' ? challenge.methods : undefined;
    return new Promise<any>((resolve, reject) => {
      const act: ActionPending = {
        epoch: expected,
        uid: current.user.uid,
        kind: expectedKind,
        ticket: challenge.ticket,
        verifier,
        state,
        proof,
        view: {
          kind: expectedKind,
          expiresAt: now() + duration,
          busy: false,
          popupOpen: false,
          error: '',
          ...(methods ? { methods } : {}),
          approvalStatus: '',
          approvalMessage: '',
        },
        popup: null,
        lastMode: '',
        watch: null,
        pollTimer: null,
        pollToken: 0,
        timer: setTimeout(() => finishAction(act, undefined, Object.assign(Error('คำขอยืนยันสองชั้นหมดอายุ กรุณาลองใหม่'), { code: 'deadline-exceeded' })), duration),
        resolve,
        reject,
      };
      actionPending = act;
      emitAction();
      const shouldAutoOpenPopup = expectedKind !== 'disable' || methods?.passkey !== false;
      if (shouldAutoOpenPopup) {
        openChallengePopup(
          act,
          expectedKind,
          mode,
          () => actionPending === act,
          emitAction,
          'เบราว์เซอร์บล็อกหน้าต่างยืนยัน กดปุ่ม "เปิดหน้าต่างยืนยัน" ด้านล่างเพื่อดำเนินการต่อ',
        );
      }
    });
  }

  return {
    origin,
    get version() { return epoch; },
    subscribe(listener: (user: Principal | null) => void) { listeners.add(listener); listener(session?.user ?? null); return () => { listeners.delete(listener); }; },
    subscribeMfa(listener: (state: AdminMfaState | null) => void) { mfaListeners.add(listener); listener(pending ? { ...pending.view } : null); return () => { mfaListeners.delete(listener); }; },
    subscribeMfaAction(listener: (state: AdminMfaActionState | null) => void) { actionListeners.add(listener); listener(actionPending ? { ...actionPending.view } : null); return () => { actionListeners.delete(listener); }; },
    signIn: (email: string, password: string) => signIn('/v1/auth/login', { email, password }),
    signInWithGoogle: (idToken: string) => signIn('/v1/auth/google', { idToken }),
    async signOut() {
      epoch++; const previous = session; refreshing = null;
      if (pending) finishPending(pending, cancelled());
      if (actionPending) finishAction(actionPending, undefined, cancelled());
      persist(null);
      if (previous) await call('/v1/auth/logout', {}, previous.accessToken).catch(() => {});
    },
    cancelMfa() { if (pending) { epoch++; finishPending(pending, cancelled()); } },
    cancelMfaAction() { if (actionPending) finishAction(actionPending, undefined, cancelled()); },
    openMfa(mode?: 'hybrid') {
      const item = pending; if (!item) return;
      openChallengePopup(
        item,
        'login',
        mode,
        () => pending === item,
        emitMfa,
        'เบราว์เซอร์บล็อกหน้าต่างยืนยัน กรุณาอนุญาต pop-up หรือใช้รหัสกู้คืน',
      );
    },
    openMfaActionPopup(mode?: 'hybrid') {
      const act = actionPending; if (!act) return;
      openChallengePopup(
        act,
        act.kind,
        mode,
        () => actionPending === act,
        emitAction,
        'เบราว์เซอร์บล็อกหน้าต่างยืนยัน กรุณาอนุญาต pop-up หรือกดเปิดอีกครั้ง',
      );
    },
    async verifyTotp(totpCode: string) {
      const item = pending; if (!item || item.view.busy || item.view.popupOpen) return;
      const clean = totpCode.replace(/[\s-]+/g, '').trim();
      if (!/^\d{6}$/.test(clean)) {
        item.view.error = 'กรุณากรอกรหัส 6 หลักจากแอป Authenticator';
        emitMfa();
        return;
      }
      stopPolling(item);
      item.view.busy = true; item.view.error = ''; emitMfa();
      let exchanged = false;
      try {
        const result = await call('/v1/mfa/ceremony/totp', { ticket: item.ticket, proofHash: item.proof, totpCode: clean });
        guard(item.epoch); if (pending !== item) throw changed();
        if (!HEX.test(result?.code || '')) throw Error('ผลยืนยันสองชั้นไม่ถูกต้อง');
        exchanged = true; await exchange(item, result.code);
      } catch (error: any) {
        if (pending !== item) return;
        if (exchanged || epoch !== item.epoch) { finishPending(item, error); return; }
        item.view.busy = false; item.view.error = error?.message || 'รหัส 6 หลักไม่ถูกต้อง กรุณาลองใหม่'; emitMfa();
      }
    },
    async verifyActionTotp(totpCode: string) {
      const act = actionPending; if (!act || act.view.busy || act.view.popupOpen || act.kind !== 'disable') return;
      const clean = totpCode.replace(/[\s-]+/g, '').trim();
      if (!/^\d{6}$/.test(clean)) {
        act.view.error = 'กรุณากรอกรหัส 6 หลักจากแอป Authenticator';
        emitAction();
        return;
      }
      stopPolling(act);
      act.view.busy = true; act.view.error = ''; emitAction();
      let exchanged = false;
      try {
        const result = await call('/v1/mfa/ceremony/totp', { ticket: act.ticket, proofHash: act.proof, totpCode: clean });
        guard(act.epoch); if (actionPending !== act) throw changed();
        if (!HEX.test(result?.code || '')) throw Error('ผลยืนยันสองชั้นไม่ถูกต้อง');
        exchanged = true; await exchangeAction(act, result.code);
      } catch (error: any) {
        if (actionPending !== act) return;
        if (exchanged || epoch !== act.epoch) { finishAction(act, undefined, error); return; }
        act.view.busy = false; act.view.error = error?.message || 'รหัส 6 หลักไม่ถูกต้อง กรุณาลองใหม่'; emitAction();
      }
    },
    async requestAppApproval(clientLabel?: string) {
      const item = pending; if (!item || item.view.busy || item.view.popupOpen) return;
      item.view.error = '';
      item.view.approvalStatus = 'pending';
      item.view.approvalMessage = 'กำลังส่งคำขอยืนยันไปยังแอป CampusMate บนมือถือของคุณ…';
      emitMfa();
      try {
        const label = clientLabel || defaultClientLabel(browser);
        const res = await call('/v1/mfa/ceremony/app-request', { ticket: item.ticket, proofHash: item.proof, clientLabel: label });
        guard(item.epoch); if (pending !== item) throw changed();
        if (res?.status === 'approved') {
          const status = await call('/v1/mfa/ceremony/app-status', { ticket: item.ticket, proofHash: item.proof });
          if (pending !== item) throw changed();
          if (status?.status === 'approved' && HEX.test(status.code || '')) {
            item.view.busy = true; item.view.approvalStatus = 'approved'; emitMfa();
            await exchange(item, status.code);
            return;
          }
        }
        item.view.approvalStatus = 'pending';
        item.view.approvalMessage = 'ส่งคำขอไปยังแอป CampusMate แล้ว เปิดแอปบนมือถือแล้วแตะ "อนุญาต"';
        emitMfa();
        startAppPoll(
          item,
          () => pending === item,
          emitMfa,
          async code => {
            try { await exchange(item, code); } catch (err) { finishPending(item, err); }
          },
          () => {
            finishPending(item, Object.assign(Error('คำขอยืนยันถูกปฏิเสธจากแอปมือถือ กรุณาเริ่มเข้าสู่ระบบใหม่'), { code: 'permission-denied' }));
          },
        );
      } catch (error: any) {
        if (pending !== item) return;
        item.view.approvalStatus = '';
        item.view.approvalMessage = '';
        item.view.error = error?.message || 'ส่งคำขอไปยังแอปไม่สำเร็จ กรุณาลองใหม่';
        emitMfa();
      }
    },
    async requestActionAppApproval(clientLabel?: string) {
      const act = actionPending; if (!act || act.view.busy || act.view.popupOpen || act.kind !== 'disable') return;
      act.view.error = '';
      act.view.approvalStatus = 'pending';
      act.view.approvalMessage = 'กำลังส่งคำขอยืนยันไปยังแอป CampusMate บนมือถือของคุณ…';
      emitAction();
      try {
        const label = clientLabel || defaultClientLabel(browser);
        const res = await call('/v1/mfa/ceremony/app-request', { ticket: act.ticket, proofHash: act.proof, clientLabel: label });
        guard(act.epoch); if (actionPending !== act) throw changed();
        if (res?.status === 'approved') {
          const status = await call('/v1/mfa/ceremony/app-status', { ticket: act.ticket, proofHash: act.proof });
          if (actionPending !== act) throw changed();
          if (status?.status === 'approved' && HEX.test(status.code || '')) {
            act.view.busy = true; act.view.approvalStatus = 'approved'; emitAction();
            await exchangeAction(act, status.code);
            return;
          }
        }
        act.view.approvalStatus = 'pending';
        act.view.approvalMessage = 'ส่งคำขอไปยังแอป CampusMate แล้ว เปิดแอปบนมือถือแล้วแตะ "อนุญาต"';
        emitAction();
        startAppPoll(
          act,
          () => actionPending === act,
          emitAction,
          async code => {
            try { await exchangeAction(act, code); } catch (err) { finishAction(act, undefined, err); }
          },
          () => {
            finishAction(act, undefined, Object.assign(Error('คำขอยืนยันถูกปฏิเสธจากแอปมือถือ กรุณาลองใหม่อีกครั้ง'), { code: 'permission-denied' }));
          },
        );
      } catch (error: any) {
        if (actionPending !== act) return;
        act.view.approvalStatus = '';
        act.view.approvalMessage = '';
        act.view.error = error?.message || 'ส่งคำขอไปยังแอปไม่สำเร็จ กรุณาลองใหม่';
        emitAction();
      }
    },
    async recoverMfa(recoveryCode: string) {
      const item = pending; if (!item || item.view.busy || item.view.popupOpen) return;
      stopPolling(item);
      item.view.busy = true; item.view.error = ''; emitMfa();
      let exchanged = false;
      try {
        const result = await call('/v1/mfa/ceremony/recover', { ticket: item.ticket, proofHash: item.proof, recoveryCode: recoveryCode.trim() });
        guard(item.epoch); if (pending !== item) throw changed();
        if (!HEX.test(result?.code || '')) throw Error('ผลยืนยันสองชั้นไม่ถูกต้อง');
        exchanged = true; await exchange(item, result.code);
      } catch (error: any) {
        if (pending !== item) return;
        if (exchanged || epoch !== item.epoch) { finishPending(item, error); return; }
        item.view.busy = false; item.view.error = error?.message || 'รหัสกู้คืนไม่ถูกต้องหรือใช้ไปแล้ว'; emitMfa();
      }
    },
    async recoverMfaAction(recoveryCode: string) {
      const act = actionPending; if (!act || act.view.busy || act.view.popupOpen || act.kind !== 'disable') return;
      stopPolling(act);
      act.view.busy = true; act.view.error = ''; emitAction();
      let exchanged = false;
      try {
        const result = await call('/v1/mfa/ceremony/recover', { ticket: act.ticket, proofHash: act.proof, recoveryCode: recoveryCode.trim() });
        guard(act.epoch); if (actionPending !== act) throw changed();
        if (!HEX.test(result?.code || '')) throw Error('ผลยืนยันสองชั้นไม่ถูกต้อง');
        exchanged = true; await exchangeAction(act, result.code);
      } catch (error: any) {
        if (actionPending !== act) return;
        if (exchanged || epoch !== act.epoch) { finishAction(act, undefined, error); return; }
        act.view.busy = false; act.view.error = error?.message || 'รหัสกู้คืนไม่ถูกต้องหรือใช้ไปแล้ว'; emitAction();
      }
    },
    request: (path: string, body?: unknown) => withToken(token => call(path, body, token, 'POST')),
    get: (path: string) => withToken(token => call(path, undefined, token, 'GET')),
    startMfaEnroll: (opts?: { password?: string; label?: string; mode?: 'hybrid' }) =>
      startMfaActionChallenge('/v1/mfa/enroll', { password: opts?.password || '', ...(opts?.label ? { label: opts.label } : {}) }, 'enroll', opts?.mode),
    addMfaPasskey: (opts?: { password?: string; label?: string; mode?: 'hybrid' }) =>
      startMfaActionChallenge('/v1/mfa/passkeys/add', { password: opts?.password || '', ...(opts?.label ? { label: opts.label } : {}) }, 'add_passkey', opts?.mode),
    disableMfa: (opts?: { mode?: 'hybrid' }) =>
      startMfaActionChallenge('/v1/mfa/disable', {}, 'disable', opts?.mode),
    withToken,
    dispose() {
      epoch++;
      if (pending) finishPending(pending, cancelled());
      if (actionPending) finishAction(actionPending, undefined, cancelled());
      browser?.removeEventListener('message', receive);
      listeners.clear();
      mfaListeners.clear();
      actionListeners.clear();
    },
  };
}
