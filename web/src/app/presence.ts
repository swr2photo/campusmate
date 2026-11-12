import { useEffect, useState } from 'react';
import { rpc } from './api';
import { subscribeRealtime } from './realtime';
import { presencePresentation } from '../../../src/utils/chatPresence.js';

export type PresenceRecord = {
  visible: boolean;
  isOnline: boolean | null;
  lastActiveAt: number | null;
  expiresAt: number | null;
};

export type PresenceMap = { records: Record<string, PresenceRecord>; offset: number };

export type PresenceView = { label: string; isOnline: boolean; visible: boolean };

export function presenceView(record: PresenceRecord | undefined, offset = 0): PresenceView {
  return presencePresentation(record, Date.now() + offset) as PresenceView;
}

let showOnlineStatus = true;
let beatNow: (() => void) | null = null;

/** Follows the "show online status" preference; turning it off reports offline at once. */
export function setShowOnlineStatus(value: boolean) {
  showOnlineStatus = value;
  beatNow?.();
}

/**
 * Same lease as the phone app: while this tab is visible the server marks the
 * session online for 90 s, renewed every 30 s. Hidden tabs and closed pages
 * report offline for this session only, never for the user's other devices.
 */
export function startPresenceHeartbeat(): () => void {
  let stopped = false;
  let pending: Promise<unknown> = Promise.resolve();
  const send = (active: boolean) => {
    pending = pending
      .catch(() => undefined)
      .then(() => rpc('presenceHeartbeat', { active }))
      .catch(() => undefined);
  };
  const foreground = () => document.visibilityState === 'visible' && navigator.onLine !== false;
  const beat = () => {
    if (!stopped) send(foreground() && showOnlineStatus);
  };
  beatNow = beat;

  void rpc<{ preferences?: { showOnlineStatus?: boolean } }>('getAppPreferences', {})
    .then((result) => {
      showOnlineStatus = result?.preferences?.showOnlineStatus !== false;
    })
    .catch(() => undefined)
    .finally(beat);

  const timer = window.setInterval(() => {
    if (foreground() && showOnlineStatus) beat();
  }, 30_000);
  const offline = () => send(false);
  document.addEventListener('visibilitychange', beat);
  window.addEventListener('online', beat);
  window.addEventListener('offline', offline);
  window.addEventListener('pagehide', offline);
  return () => {
    stopped = true;
    beatNow = null;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', beat);
    window.removeEventListener('online', beat);
    window.removeEventListener('offline', offline);
    window.removeEventListener('pagehide', offline);
    send(false);
  };
}

function usePresence(method: 'getProfilePresence' | 'getChatPresence', field: 'userIds' | 'conversationIds', ids: string[]): PresenceMap {
  const key = JSON.stringify(Array.from(new Set(ids.filter(Boolean))).sort().slice(0, 100));
  const [state, setState] = useState<{ key: string } & PresenceMap>({ key: '', records: {}, offset: 0 });

  useEffect(() => {
    const list = JSON.parse(key) as string[];
    if (!list.length) {
      setState({ key, records: {}, offset: 0 });
      return;
    }
    let active = true;
    let running = false;
    const load = () => {
      if (running || document.visibilityState !== 'visible') return;
      running = true;
      rpc<{ presence?: Record<string, PresenceRecord>; serverTime?: number }>(method, { [field]: list })
        .then((result) => {
          if (!active) return;
          setState({
            key,
            records: result.presence ?? {},
            offset: Number.isFinite(result.serverTime) ? Number(result.serverTime) - Date.now() : 0,
          });
        })
        .catch(() => undefined)
        .finally(() => {
          running = false;
        });
    };
    load();
    const timer = window.setInterval(load, 30_000);
    const stop = subscribeRealtime((signal) => {
      if (['presence', 'preferences', 'blocks', 'resync'].includes(signal.topic)) load();
    });
    document.addEventListener('visibilitychange', load);
    return () => {
      active = false;
      window.clearInterval(timer);
      stop();
      document.removeEventListener('visibilitychange', load);
    };
  }, [key, method, field]);

  return state.key === key ? { records: state.records, offset: state.offset } : { records: {}, offset: 0 };
}

/** Privacy-filtered status for profile cards (both people must allow it). */
export function useProfilePresence(userIds: string[]): PresenceMap {
  return usePresence('getProfilePresence', 'userIds', userIds);
}

/** Status of the other person in each direct chat, keyed by conversation id. */
export function useChatPresence(conversationIds: string[]): PresenceMap {
  return usePresence('getChatPresence', 'conversationIds', conversationIds);
}
