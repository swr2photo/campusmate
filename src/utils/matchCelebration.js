// Which "จับคู่สำเร็จ" celebration is on screen, and which matches this
// account has already celebrated on this device. Only partner ids go to disk.
// The server stays the source of truth for whether a match exists; this
// store only decides whether to play the moment, at most once per partner.

const KEY_PREFIX = '@campusmate:match-celebrated:v1:';
const MAX_REMEMBERED = 300;
const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 128;

export function createMatchCelebrationStore() {
  const listeners = new Set();
  let account = null;
  let storage = null;
  let generation = 0;
  let remembered = new Set();
  let hydrated = Promise.resolve();
  let current = null;
  let queue = [];
  let writes = Promise.resolve();

  const captureSession = () => ({ account, generation });
  const isCurrentSession = (session) => Boolean(account) && session?.account === account && session?.generation === generation;

  const emit = () => {
    listeners.forEach((listener) => {
      try { listener(); } catch { /* A broken listener must not block the others. */ }
    });
  };

  const persist = () => {
    if (!storage || !account) return;
    const ids = [...remembered].slice(-MAX_REMEMBERED);
    const target = storage;
    const key = KEY_PREFIX + encodeURIComponent(account);
    const value = JSON.stringify(ids);
    // Capture the owner and serialize writes: a slower earlier save must not
    // replace newer history, or write an old account's ids into a new account.
    writes = writes.then(() => target.setItem(key, value)).catch(() => {});
  };

  /** Signed-in account (or null) and where to remember celebrated matches. */
  function setAccount(userId, nextStorage = null) {
    const nextAccount = validId(userId) ? userId : null;
    if (nextAccount === account && nextStorage === storage) return hydrated;
    generation += 1;
    const ownGeneration = generation;
    account = nextAccount;
    storage = nextStorage;
    remembered = new Set();
    if (current || queue.length) {
      current = null;
      queue = [];
      emit();
    }
    if (!account || !storage) {
      hydrated = Promise.resolve();
      return hydrated;
    }
    const target = storage;
    const key = KEY_PREFIX + encodeURIComponent(account);
    hydrated = writes
      .then(() => target.getItem(key))
      .then((raw) => {
        if (ownGeneration !== generation || !raw) return;
        const ids = JSON.parse(raw);
        if (!Array.isArray(ids)) return;
        // Ids celebrated while the read was in flight stay the newest.
        remembered = new Set([...ids.filter(validId), ...remembered].slice(-MAX_REMEMBERED));
      })
      .catch(() => {});
    return hydrated;
  }

  /**
   * Plays the celebration for a match this account has never celebrated.
   * Resolves false when it will not show (already celebrated, an existing
   * match, signed out), so the caller can carry on as before.
   */
  async function present({ partner, onOpenChat, alreadyMatched = false, session = captureSession() } = {}) {
    if (alreadyMatched || !validId(partner?.id) || !isCurrentSession(session) || partner.id === account) return false;
    const ownGeneration = generation;
    await hydrated;
    if (ownGeneration !== generation || remembered.has(partner.id)) return false;
    // Remembered before it plays: a crash or kill mid-animation must not replay it.
    remembered.add(partner.id);
    remembered = new Set([...remembered].slice(-MAX_REMEMBERED));
    persist();
    const entry = {
      id: `${account}:${partner.id}`,
      session,
      partner,
      onOpenChat: typeof onOpenChat === 'function' ? onOpenChat : null,
    };
    if (current) queue = [...queue, entry];
    else current = entry;
    emit();
    return true;
  }

  /** The host calls this once the overlay has left the screen. */
  function finish(entryId, session = current?.session) {
    if (!current || current.id !== entryId || !isCurrentSession(session)) return;
    current = queue[0] || null;
    queue = queue.slice(1);
    emit();
  }

  return {
    setAccount,
    captureSession,
    isCurrentSession,
    present,
    finish,
    getCurrent: () => current,
    hasCelebrated: (partnerId) => remembered.has(partnerId),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const matchCelebrations = createMatchCelebrationStore();

/** See createMatchCelebrationStore().present. */
export function celebrateMatch(options) {
  return matchCelebrations.present(options);
}

// Capture before the network request; check again before falling back to chat.
export const captureMatchSession = () => matchCelebrations.captureSession();
export const isMatchSessionCurrent = (session) => matchCelebrations.isCurrentSession(session);
