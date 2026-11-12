import { useEffect, useState } from 'react';
import { RUST_BACKEND, rpc } from '../services/rust/backend';
import { liveQuery } from '../services/rust/events';
import { isUserOnline } from '../utils/chatPresence';

export { isUserOnline };

/**
 * Subscribes to real-time online presence for a list of profile IDs.
 * Presence respects both users' privacy settings (showOnlineStatus !== false),
 * block status, and server session heartbeat.
 *
 * @param {string[]|string|null} userIds - Profile user IDs to check.
 * @returns {Record<string, { visible: boolean, isOnline: boolean, lastActiveAt: number|null, expiresAt: number|null }>}
 */
export function useProfilePresence(userIds) {
  const list = Array.isArray(userIds) ? userIds : [userIds];
  const idsKey = JSON.stringify(Array.from(new Set(list.filter(Boolean))).sort());
  const [state, setState] = useState({ idsKey: '', records: {}, offset: 0 });

  useEffect(() => {
    if (!RUST_BACKEND || !idsKey || idsKey === '[]') {
      setState({ idsKey, records: {}, offset: 0 });
      return undefined;
    }
    let active = true;
    let inFlight = null;
    const ids = JSON.parse(idsKey);

    const fetchPresence = () => {
      if (inFlight) return inFlight;
      inFlight = rpc('getProfilePresence', { userIds: ids })
        .then((result) => ({
          records: result?.presence || {},
          offset: Number.isFinite(result?.serverTime) ? result.serverTime - Date.now() : 0,
        }))
        .finally(() => { inFlight = null; });
      return inFlight;
    };

    const commit = (result) => {
      if (active) setState({ idsKey, ...result });
    };

    const fail = (error) => {
      const msg = String(error?.message || '');
      if (msg.includes('คำขอมากเกินไป')) return;
      if (active) setState((prev) => (prev.idsKey === idsKey ? prev : { idsKey, records: {}, offset: 0 }));
    };

    const unsubscribe = liveQuery(['presence', 'preferences', 'blocks'], fetchPresence, commit, fail);
    const timer = setInterval(() => { void fetchPresence().then(commit, fail); }, 30000);

    return () => {
      active = false;
      clearInterval(timer);
      unsubscribe();
    };
  }, [idsKey]);

  return state.records;
}

export default useProfilePresence;
