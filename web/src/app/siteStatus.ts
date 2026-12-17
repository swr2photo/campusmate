import { BACKEND_ORIGIN, rpc } from './api';

export type SiteNotice = {
  kind: string;
  title?: string;
  message?: string;
  endsAt?: string | null;
};

export type WebSystem = {
  countdownTargetIso?: string;
  clientResetVersion?: number;
};

export type SiteStatus = {
  notice: SiteNotice | null;
  bypassed?: SiteNotice | null;
  webSystem?: WebSystem;
};

export type AdminSystemState = {
  maintenance: Record<string, any>;
  revision: string;
  webSystem: WebSystem;
  webSystemRevision: string;
};

export const DEFAULT_COUNTDOWN_ISO = '2026-11-20T23:59:59Z';
const RESET_VERSION_KEY = 'campusmate_web_reset_version';

export async function fetchSiteStatus(): Promise<SiteStatus> {
  const response = await fetch(`${BACKEND_ORIGIN}/v1/rpc/getServiceStatus`, {
    method: 'POST',
    cache: 'no-store',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: {} }),
  });
  if (!response.ok) throw new Error('getServiceStatus failed');
  const value = (await response.json()) as { result?: SiteStatus };
  return value.result ?? { notice: null };
}

export function countdownParts(targetIso: string, now: number) {
  const totalSeconds = Math.floor(Math.max(0, Date.parse(targetIso) - now) / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

export function formatCountdown(parts: ReturnType<typeof countdownParts>) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${parts.days} วัน : ${pad(parts.hours)} ชม. : ${pad(parts.minutes)} นาที : ${pad(parts.seconds)} วินาที`;
}

export function countdownTargetOrDefault(system?: WebSystem) {
  const iso = system?.countdownTargetIso;
  return iso && !Number.isNaN(Date.parse(iso)) ? iso : DEFAULT_COUNTDOWN_ISO;
}

export function formatBangkok(iso: string) {
  return new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });
}

export function toBangkokInput(iso?: string | null) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() + 7 * 3600_000).toISOString().slice(0, 16);
}

export function fromBangkokInput(value: string) {
  return value ? `${value}:00+07:00` : '';
}

export async function clearClientCaches() {
  if ('caches' in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  }
  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
  }
  sessionStorage.clear();
}

/** The first visit records the current version without reloading; later bumps clear caches once and reload. */
export function applyClientResetIfNeeded(system?: WebSystem) {
  const target = system?.clientResetVersion ?? 0;
  const stored = localStorage.getItem(RESET_VERSION_KEY);
  if (stored === null) {
    localStorage.setItem(RESET_VERSION_KEY, String(target));
    return;
  }
  if (target <= Number(stored)) return;
  localStorage.setItem(RESET_VERSION_KEY, String(target));
  void clearClientCaches().finally(() => window.location.reload());
}

export async function loadAdminSystemState(): Promise<AdminSystemState> {
  const result = await rpc<Record<string, any>>('adminConsole', { op: 'serviceStatus' });
  return {
    maintenance: result.maintenance ?? {},
    revision: result.revision,
    webSystem: result.webSystem ?? {},
    webSystemRevision: result.webSystemRevision,
  };
}

/** Saves the maintenance switch, keeping the allowlists and auto-protect from the stored value. */
export function saveMaintenance(state: AdminSystemState, patch: { enabled: boolean; title: string; message: string; endsAt: string }) {
  const current = state.maintenance;
  return rpc('adminConsole', {
    op: 'saveMaintenance',
    revision: state.revision,
    maintenance: {
      enabled: patch.enabled,
      autoProtect: Boolean(current.autoProtect),
      title: patch.title,
      message: patch.message,
      endsAt: patch.endsAt,
      allowedUids: Array.isArray(current.allowedUids) ? current.allowedUids : [],
      allowedEmails: Array.isArray(current.allowedEmails) ? current.allowedEmails : [],
    },
  });
}

export function saveWebSystem(state: AdminSystemState, webSystem: { countdownTargetIso?: string; bumpClientReset?: boolean }) {
  return rpc('adminConsole', { op: 'saveWebSystem', revision: state.webSystemRevision, webSystem });
}
