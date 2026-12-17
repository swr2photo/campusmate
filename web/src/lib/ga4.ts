/**
 * PDPA-gated Google Analytics 4 loader for CampusMate Web.
 *
 * - Never downloads gtag.js or creates `_ga*` cookies before PDPA consent.
 * - Uses Consent Mode v2 with ad storage / ad personalization permanently denied.
 * - Supports immediate consent withdrawal via `window['ga-disable-<ID>'] = true`.
 * - Works cleanly under strict CSP (no inline scripts required).
 */

import {
  DEFAULT_GA4_MEASUREMENT_ID,
  GA4_CONSENT_STORAGE_KEY,
  resolveGa4MeasurementId,
  sanitizeGa4Params,
  shouldEnableGa4ForProfile,
  type StoredGa4Consent,
} from './ga4-policy.mjs';

export type Ga4ConsentState = 'granted' | 'denied' | 'unset';

type GtagWindow = {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  [key: string]: unknown;
};

function getGtagWindow(): GtagWindow | null {
  return typeof window !== 'undefined' ? (window as unknown as GtagWindow) : null;
}

let activeMeasurementId = resolveGa4MeasurementId(
  import.meta.env.VITE_GA4_MEASUREMENT_ID || DEFAULT_GA4_MEASUREMENT_ID,
);
let scriptInjectedForId: string | null = null;
let configuredForId: string | null = null;
const consentListeners = new Set<() => void>();

function readStoredConsent(): StoredGa4Consent {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GA4_CONSENT_STORAGE_KEY);
    if (raw === 'granted' || raw === 'denied') return raw;
  } catch {
    // Ignore restricted storage environments.
  }
  return null;
}

function writeStoredConsent(value: 'granted' | 'denied') {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GA4_CONSENT_STORAGE_KEY, value);
  } catch {
    // Ignore restricted storage environments.
  }
}

function notifyConsentListeners() {
  consentListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore listener errors.
    }
  });
}

function ensureGtagStub(): GtagWindow['gtag'] | null {
  const w = getGtagWindow();
  if (!w) return null;
  if (!Array.isArray(w.dataLayer)) {
    w.dataLayer = [];
  }
  if (typeof w.gtag !== 'function') {
    w.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer?.push(arguments);
    };
  }
  return w.gtag;
}

function ensureGtagLoaded(measurementId: string) {
  const w = getGtagWindow();
  if (!w || typeof document === 'undefined') return;
  w[`ga-disable-${measurementId}`] = false;

  const gtag = ensureGtagStub();
  if (!gtag) return;

  if (configuredForId !== measurementId) {
    gtag('consent', 'default', {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      wait_for_update: 500,
    });
    gtag('consent', 'update', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    gtag('js', new Date());
    gtag('config', measurementId, {
      anonymize_ip: true,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      send_page_view: false,
    });
    configuredForId = measurementId;
  } else {
    gtag('consent', 'update', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
  }

  if (scriptInjectedForId === measurementId) return;
  const existing = document.querySelector<HTMLScriptElement>(
    `script[data-campusmate-ga4="${measurementId}"]`,
  );
  if (existing) {
    scriptInjectedForId = measurementId;
    return;
  }

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  script.dataset.campusmateGa4 = measurementId;
  document.head.appendChild(script);
  scriptInjectedForId = measurementId;
}

export function getGa4MeasurementId(): string {
  return activeMeasurementId;
}

export function setGa4MeasurementId(candidate?: string): string {
  activeMeasurementId = resolveGa4MeasurementId(candidate);
  if (isGa4ConsentGranted()) {
    ensureGtagLoaded(activeMeasurementId);
  }
  return activeMeasurementId;
}

export function getGa4ConsentState(): Ga4ConsentState {
  return readStoredConsent() ?? 'unset';
}

export function isGa4ConsentGranted(): boolean {
  return readStoredConsent() === 'granted';
}

export function subscribeGa4Consent(listener: () => void): () => void {
  consentListeners.add(listener);
  return () => {
    consentListeners.delete(listener);
  };
}

/**
 * Explicitly grants or withdraws PDPA consent for GA4 on web.
 */
export function setGa4Consent(granted: boolean): boolean {
  writeStoredConsent(granted ? 'granted' : 'denied');
  const w = getGtagWindow();
  if (w) {
    if (granted) {
      ensureGtagLoaded(activeMeasurementId);
    } else {
      w[`ga-disable-${activeMeasurementId}`] = true;
      if (typeof w.gtag === 'function') {
        w.gtag('consent', 'update', {
          analytics_storage: 'denied',
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
        });
      }
    }
  }
  notifyConsentListeners();
  return granted;
}

/**
 * On /app, activates GA4 once the authenticated profile carries PDPA acceptance,
 * while strictly respecting any explicit withdrawal (`denied`) in Settings.
 */
export function syncGa4ConsentFromProfile(hasProfilePdpaConsent: boolean): boolean {
  const storedConsent = readStoredConsent();
  const shouldEnable = shouldEnableGa4ForProfile({ storedConsent, hasProfilePdpaConsent });
  if (shouldEnable) {
    if (storedConsent !== 'granted') {
      writeStoredConsent('granted');
      notifyConsentListeners();
    }
    ensureGtagLoaded(activeMeasurementId);
  }
  return shouldEnable;
}

/**
 * Re-initializes gtag.js if this browser already granted PDPA consent previously.
 * Safe no-op (zero network requests, zero cookies) for unconsented visitors.
 */
export function initGa4IfConsented(): boolean {
  if (!isGa4ConsentGranted()) return false;
  ensureGtagLoaded(activeMeasurementId);
  return true;
}

export function trackGa4Event(
  eventName: string,
  params: Record<string, unknown> = {},
): boolean {
  if (!eventName || !isGa4ConsentGranted()) return false;
  ensureGtagLoaded(activeMeasurementId);
  const w = getGtagWindow();
  if (!w || typeof w.gtag !== 'function') return false;
  const safeName = String(eventName).replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
  if (!safeName) return false;
  w.gtag('event', safeName, sanitizeGa4Params(params));
  return true;
}

export function trackGa4PageView(pagePath?: string, pageTitle?: string): boolean {
  if (typeof window === 'undefined' || !isGa4ConsentGranted()) return false;
  return trackGa4Event('page_view', {
    page_path: pagePath || window.location.pathname,
    page_title: pageTitle || document.title,
  });
}
