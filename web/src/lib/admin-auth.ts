export type Principal = { uid: string; email: string; emailVerified: boolean; role: string };
type Session = { accessToken: string; refreshToken: string; expiresAt: number; user: Principal };
export type AdminMfaState = { email: string; expiresAt: number; busy: boolean; popupOpen: boolean; error: string };
type Options = { origin: string; storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  fetch?: typeof fetch; browser?: Window; crypto?: Crypto; now?: () => number };
const KEY = 'campusmate_admin_rust_session', HEX = /^[0-9a-f]{64}$/;
const changed = () => Object.assign(Error('บัญชีหรือคำขอเข้าสู่ระบบเปลี่ยนแล้ว กรุณาเริ่มใหม่'), { code: 'account-changed' });
const cancelled = () => Object.assign(Error('ยกเลิกการยืนยันสองชั้นแล้ว'), { code: 'auth/cancelled' });
const principalValid = (value: any): value is Principal => typeof value?.uid === 'string' && value.uid.length > 0 && value.uid.length <= 128
  && typeof value.email === 'string' && typeof value.emailVerified === 'boolean' && typeof value.role === 'string';
export function adminOrigin(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error('Rust backend ต้องเป็น HTTPS origin');
  return url.origin;
}

// Only verified sessions enter tab storage. A pending MFA ticket, verifier and
// one-use exchange code stay in this closure and never reach storage or the DOM.
export function createAdminAuth(options: Options) {
  const origin = adminOrigin(options.origin), transport = options.fetch || globalThis.fetch;
  const browser = options.browser || globalThis.window, crypto = options.crypto || globalThis.crypto, now = options.now || Date.now;
  const storage = options.storage;
  let epoch = 0, session: Session | null = null;
  let refreshing: { epoch: number; promise: Promise<void> } | null = null;
  const listeners = new Set<(user: Principal | null) => void>(), mfaListeners = new Set<(state: AdminMfaState | null) => void>();
  type Pending = { epoch: number; uid: string; ticket: string; verifier: string; state: string; proof: string;
    view: AdminMfaState; popup: Window | null; timer: ReturnType<typeof setTimeout>; watch: ReturnType<typeof setInterval> | null;
    resolve: () => void; reject: (error: unknown) => void };
  let pending: Pending | null = null;
  const guard = (expected: number) => { if (epoch !== expected) throw changed(); };
  const emit = () => listeners.forEach(listener => { try { listener(session?.user ?? null); } catch { /* Isolate observers. */ } });
  const emitMfa = () => mfaListeners.forEach(listener => { try { listener(pending ? { ...pending.view } : null); } catch { /* Isolate observers. */ } });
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

  async function call(path: string, body?: unknown, token?: string) {
    if (!/^\/v1\/[a-zA-Z0-9/_-]+$/.test(path)) throw Error('API path ไม่ถูกต้อง');
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await transport(`${origin}${path}`, { method: 'POST', redirect: 'error', cache: 'no-store', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body ?? {}) });
      if (response.redirected || (response.url && new URL(response.url).origin !== origin)) throw Error('Backend redirect ถูกปฏิเสธ');
      const text = await response.text(); if (text.length > 2_000_000) throw Error('Backend response ใหญ่เกินไป');
      let value; try { value = JSON.parse(text); } catch { throw Error('Backend response ไม่ถูกต้อง'); }
      if (!response.ok) throw Object.assign(Error(value?.error?.message || 'บริการไม่พร้อมใช้งาน'), { code: value?.error?.code || 'internal', status: response.status, details: value?.error?.details });
      return value;
    } finally { clearTimeout(timer); }
  }
  function accept(value: any, expected: number) {
    guard(expected);
    if (!tokensValid(value)) throw Error('เซสชันจากเซิร์ฟเวอร์ไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่');
    persist({ accessToken: value.accessToken, refreshToken: value.refreshToken, expiresAt: now() + value.expiresIn * 1000, user: value.user });
  }
  function closePopup(item: Pending) {
    if (item.watch) clearInterval(item.watch); item.watch = null;
    try { item.popup?.close(); } catch { /* It may already be closed. */ }
    item.popup = null; item.view.popupOpen = false;
  }
  function cleanup(item: Pending) { clearTimeout(item.timer); closePopup(item); }
  function finishPending(item: Pending, error?: unknown) {
    if (pending !== item) return;
    pending = null; cleanup(item); emitMfa();
    if (error) item.reject(error); else item.resolve();
  }
  const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
  async function waitForMfa(value: any, expected: number) {
    const challenge = value?.mfa, url = new URL(challenge?.url);
    if (url.origin !== origin || url.pathname !== '/v1/mfa/page' || url.search || url.hash || url.username || url.password
      || challenge.kind !== 'login' || !HEX.test(challenge.ticket || '') || !principalValid(value.user)) throw Error('คำขอยืนยันสองชั้นไม่ถูกต้อง');
    if (!crypto?.subtle || !browser) throw Error('เบราว์เซอร์นี้ไม่รองรับการยืนยันสองชั้น กรุณาใช้ HTTPS และเบราว์เซอร์ที่อัปเดตแล้ว');
    const verifier = random(), state = random();
    const proof = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))), byte => byte.toString(16).padStart(2, '0')).join('');
    guard(expected);
    const duration = Number.isFinite(challenge.expiresIn) && challenge.expiresIn > 0 ? Math.min(challenge.expiresIn, 300) * 1000 : 300000;
    return new Promise<void>((resolve, reject) => {
      const item: Pending = { epoch: expected, uid: value.user.uid, ticket: challenge.ticket, verifier, state, proof,
        view: { email: value.user.email, expiresAt: now() + duration, busy: false, popupOpen: false, error: '' }, popup: null, watch: null,
        timer: setTimeout(() => finishPending(item, Object.assign(Error('คำขอยืนยันสองชั้นหมดอายุ กรุณาเข้าสู่ระบบใหม่'), { code: 'deadline-exceeded' })), duration), resolve, reject };
      pending = item; emitMfa();
    });
  }
  async function exchange(item: Pending, code: string) {
    guard(item.epoch);
    const result = await call('/v1/mfa/exchange', { code, verifier: item.verifier });
    guard(item.epoch);
    if (pending !== item) throw changed();
    if (result?.user?.uid !== item.uid) throw Error('ผลยืนยันสองชั้นไม่ตรงกับบัญชีที่เข้าสู่ระบบ');
    accept(result, item.epoch); finishPending(item);
  }
  async function receive(event: MessageEvent) {
    const item = pending, data = event.data;
    if (!item || item.view.busy || event.origin !== origin || !item.popup || event.source !== item.popup
      || data?.type !== 'campusmate:mfa-result' || data.state !== item.state || !HEX.test(data.code || '')) return;
    item.view.busy = true; item.view.error = ''; emitMfa();
    try { await exchange(item, data.code); } catch (error) { finishPending(item, error); }
  }
  browser?.addEventListener('message', receive);

  async function signIn(path: string, body: unknown) {
    const expected = ++epoch;
    if (pending) finishPending(pending, cancelled());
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
  return {
    origin,
    get version() { return epoch; },
    subscribe(listener: (user: Principal | null) => void) { listeners.add(listener); listener(session?.user ?? null); return () => { listeners.delete(listener); }; },
    subscribeMfa(listener: (state: AdminMfaState | null) => void) { mfaListeners.add(listener); listener(pending ? { ...pending.view } : null); return () => { mfaListeners.delete(listener); }; },
    signIn: (email: string, password: string) => signIn('/v1/auth/login', { email, password }),
    signInWithGoogle: (idToken: string) => signIn('/v1/auth/google', { idToken }),
    async signOut() {
      epoch++; const previous = session; refreshing = null;
      if (pending) finishPending(pending, cancelled()); persist(null);
      if (previous) await call('/v1/auth/logout', {}, previous.accessToken).catch(() => {});
    },
    cancelMfa() { if (pending) { epoch++; finishPending(pending, cancelled()); } },
    openMfa() {
      const item = pending; if (!item || item.view.busy) return;
      guard(item.epoch);
      if (item.popup) { try { if (!item.popup.closed) { item.popup.focus(); return; } } catch { /* Reopen below. */ } closePopup(item); }
      const url = new URL('/v1/mfa/page', origin);
      url.hash = new URLSearchParams({ ticket: item.ticket, proof: item.proof, state: item.state, kind: 'login', webOrigin: browser.location.origin }).toString();
      item.popup = browser.open(url.toString(), '_blank', 'popup,width=480,height=740');
      if (!item.popup) { item.view.error = 'เบราว์เซอร์บล็อกหน้าต่างยืนยัน กรุณาอนุญาต pop-up หรือใช้รหัสกู้คืน'; emitMfa(); return; }
      item.view.popupOpen = true; item.view.error = ''; emitMfa();
      item.watch = setInterval(() => {
        try { if (!item.popup?.closed) return; } catch { return; }
        if (pending !== item) { cleanup(item); return; }
        if (item.view.busy) return;
        closePopup(item); item.view.error = 'ปิดหน้าต่างยืนยันแล้ว กดยืนยันอีกครั้งหรือใช้รหัสกู้คืน'; emitMfa();
      }, 500);
    },
    async recoverMfa(recoveryCode: string) {
      const item = pending; if (!item || item.view.busy || item.view.popupOpen) return;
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
    request: (path: string, body?: unknown) => withToken(token => call(path, body, token)),
    withToken,
    dispose() { epoch++; if (pending) finishPending(pending, cancelled()); browser?.removeEventListener('message', receive); listeners.clear(); mfaListeners.clear(); },
  };
}
