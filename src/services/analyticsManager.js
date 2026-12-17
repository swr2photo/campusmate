const getPlatform = () => {
  try {
    return require('react-native').Platform || { OS: 'ios' };
  } catch {
    return { OS: 'ios' };
  }
};

const getAsyncStorage = () => {
  try {
    const mod = require('@react-native-async-storage/async-storage');
    return mod?.default || mod || globalThis.mockAsyncStorage;
  } catch {
    return globalThis.mockAsyncStorage || null;
  }
};

const getOptionalNativeModule = (name) => {
  try {
    return require('expo').requireOptionalNativeModule?.(name) || null;
  } catch {
    return null;
  }
};

const STORAGE_KEY_ASSIGNMENTS = '@campusmate/analytics_statsig_cache_v1';
const STORAGE_KEY_QUEUE = '@campusmate/analytics_event_queue_v1';
const STORAGE_KEY_PDPA_CONSENT = '@campusmate/pdpa_analytics_consent_v1';
export const DEFAULT_GA4_MEASUREMENT_ID = 'G-L9V90P7FW1';
const PLACEHOLDER_GA4_IDS = new Set(['G-CAMPUSMATE01', 'G-XXXXXXXXXX']);

function resolveGa4MeasurementId(candidate) {
  const cleaned = String(candidate || '').trim().toUpperCase();
  if (cleaned && !PLACEHOLDER_GA4_IDS.has(cleaned) && /^G-[A-Z0-9]{6,20}$/.test(cleaned)) {
    return cleaned;
  }
  return DEFAULT_GA4_MEASUREMENT_ID;
}

/**
 * Screens where Microsoft Clarity screen recording MUST be paused to protect
 * 60-120fps GPU/CPU performance (2.5D animated map, WebRTC video calls, camera).
 */
export const CLARITY_HEAVY_PERFORMANCE_ROUTES = [
  'map',
  'psu-campus-map',
  'call',
  'video',
  'camera',
];

/**
 * Screens where Microsoft Clarity MUST mask/pause recording to protect
 * user privacy (E2EE chats, password/security settings, face verification).
 */
export const CLARITY_SENSITIVE_PRIVACY_ROUTES = [
  'chat-room',
  'group-chat',
  'account-security',
  'verify-campus-email',
  'face-verification',
  'login',
  'reset',
];

/**
 * Default Feature Gates & A/B Experiments managed via Statsig + Remote Config.
 */
export const DEFAULT_FEATURE_GATES = {
  enable_ga4_analytics: true,
  enable_clarity_replay: true,
  enable_clarity_auto_pause_heavy_screens: true,
  enable_clarity_strict_privacy_masking: true,
  enable_statsig_experiments: true,
  enable_feature_call: true,
  enable_feature_spotify: true,
  gate_smart_weather_recommendations: true,
};

export const DEFAULT_EXPERIMENTS = {
  exp_plus_paywall_cta: {
    variant: 'variant_value', // Variant B (winner +89%): "✨ ดูว่าใครถูกใจคุณด้วย CampusMate Plus"
    buttonText: '✨ ดูว่าใครถูกใจคุณด้วย CampusMate Plus',
    highlightBadge: 'ยอดนิยมใน ม.อ.',
  },
  exp_discovery_card_layout: {
    variant: 'modern_glass', // Modern Liquid Glass + ป้ายสภาพอากาศ ม.อ.
    showWeatherMatchHint: true,
    showDistancePill: true,
  },
  exp_party_join_flow: {
    variant: 'one_tap', // 'standard' | 'one_tap'
    showHostVerifiedBadge: true,
  },
};

function sanitizeMetadata(params = {}) {
  if (!params || typeof params !== 'object') return {};
  const clean = {};
  const sensitiveKeys = /password|token|secret|otp|ciphertext|privatekey|email|phone|ssn|recipient/i;
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (const [k, v] of Object.entries(params)) {
    if (sensitiveKeys.test(k) || (typeof v === 'string' && emailPattern.test(v.trim()))) {
      clean[k] = '[REDACTED]';
      continue;
    }
    if (typeof v === 'string') {
      clean[k] = v.slice(0, 120);
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      clean[k] = v;
    }
  }
  return clean;
}

/**
 *Deterministic 0..99 bucket hash for A/B testing when offline or before Statsig responds.
 */
function computeUserBucket(userId = 'anonymous', experimentKey = '') {
  const str = `${userId}:${experimentKey}`;
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % 100;
}

class AnalyticsManagerService {
  constructor() {
    this.initialized = false;
    this.userId = null;
    this.userProperties = {};
    this.currentRoute = '';
    this.clarityPaused = false;
    this.clarityPausedReason = null;
    this.pdpaConsentGranted = false;

    // Provider configs (can be updated dynamically from Remote Config / Admin Console)
    this.config = {
      ga4Enabled: true,
      ga4MeasurementId: resolveGa4MeasurementId(process.env.EXPO_PUBLIC_GA4_MEASUREMENT_ID),
      clarityEnabled: true,
      clarityProjectId: process.env.EXPO_PUBLIC_CLARITY_PROJECT_ID || 'cm_psu_clarity_prod',
      clarityAutoPauseHeavy: true,
      clarityStrictMasking: true,
      statsigEnabled: true,
      statsigClientKey: process.env.EXPO_PUBLIC_STATSIG_CLIENT_KEY || 'client-campusmate-psu-prod',
    };

    this.gates = { ...DEFAULT_FEATURE_GATES };
    this.experiments = { ...DEFAULT_EXPERIMENTS };
    this.eventBuffer = [];
    this.recentEvents = []; // Ring buffer of last 40 events for diagnostics
    this.nativeFirebaseAnalytics = null;
    this.nativeClarity = null;
  }

  async init(initialRemoteConfig = {}) {
    if (this.initialized) {
      this.applyRemoteConfig(initialRemoteConfig);
      return;
    }
    this.initialized = true;

    // 1. Load cached Statsig gates & PDPA analytics consent from AsyncStorage
    try {
      const storage = getAsyncStorage();
      const rawCache = await storage?.getItem?.(STORAGE_KEY_ASSIGNMENTS);
      if (rawCache) {
        const parsed = JSON.parse(rawCache);
        if (parsed?.gates) this.gates = { ...this.gates, ...parsed.gates };
        if (parsed?.experiments) this.experiments = { ...this.experiments, ...parsed.experiments };
      }
      const rawConsent = await storage?.getItem?.(STORAGE_KEY_PDPA_CONSENT);
      if (rawConsent === 'granted') {
        this.pdpaConsentGranted = true;
      } else if (rawConsent === 'denied') {
        this.pdpaConsentGranted = false;
      }
    } catch {}

    // 2. Apply any server remoteConfig flags
    this.applyRemoteConfig(initialRemoteConfig);

    // 3. Probe optional native modules safely (never crashes if not linked in dev client)
    try {
      const rnfAnalytics = getOptionalNativeModule('RNFBAnalyticsModule');
      if (rnfAnalytics) {
        this.nativeFirebaseAnalytics = rnfAnalytics;
        rnfAnalytics.setAnalyticsCollectionEnabled?.(this.pdpaConsentGranted);
      }
    } catch {}

    try {
      const clarityMod = getOptionalNativeModule('Clarity');
      if (clarityMod && this.config.clarityEnabled && this.config.clarityProjectId) {
        this.nativeClarity = clarityMod;
        clarityMod.initialize?.(this.config.clarityProjectId, {
          logLevel: 'None',
          allowMeteredNetworkUsage: false,
          enableWebViewCapture: false, // Privacy: never capture embedded auth/payment webviews
        });
      }
    } catch {}
  }

  /**
   * Synchronizes settings published from Admin Console (#settings -> remoteConfig)
   */
  applyRemoteConfig(remoteParams = {}) {
    if (!remoteParams || typeof remoteParams !== 'object') return;

    const boolParam = (key, fallback) => {
      if (!(key in remoteParams)) return fallback;
      const val = String(remoteParams[key]).toLowerCase();
      return val === 'true' || val === '1';
    };

    this.config.ga4Enabled = boolParam('analytics_ga4_enabled', this.config.ga4Enabled);
    this.config.clarityEnabled = boolParam('analytics_clarity_enabled', this.config.clarityEnabled);
    this.config.clarityAutoPauseHeavy = boolParam(
      'analytics_clarity_pause_heavy_screens',
      this.config.clarityAutoPauseHeavy,
    );
    this.config.clarityStrictMasking = boolParam(
      'analytics_clarity_strict_masking',
      this.config.clarityStrictMasking,
    );
    this.config.statsigEnabled = boolParam('analytics_statsig_enabled', this.config.statsigEnabled);

    if (remoteParams.clarity_project_id) {
      this.config.clarityProjectId = String(remoteParams.clarity_project_id).trim();
    }
    if (remoteParams.statsig_client_key) {
      this.config.statsigClientKey = String(remoteParams.statsig_client_key).trim();
    }
    if (remoteParams.ga4_measurement_id) {
      this.config.ga4MeasurementId = resolveGa4MeasurementId(remoteParams.ga4_measurement_id);
    }

    // Update Feature Gates from remoteParams
    for (const gateKey of Object.keys(DEFAULT_FEATURE_GATES)) {
      if (gateKey in remoteParams) {
        this.gates[gateKey] = boolParam(gateKey, this.gates[gateKey]);
      }
    }

    // Update A/B Experiment overrides if configured by Admin
    if (remoteParams.exp_plus_paywall_cta_variant) {
      const v = String(remoteParams.exp_plus_paywall_cta_variant);
      this.experiments.exp_plus_paywall_cta = {
        ...this.experiments.exp_plus_paywall_cta,
        variant: v,
        buttonText:
          v === 'variant_urgent'
            ? '⚡ ปลดล็อก Plus ทันที (สิทธิ์นักศึกษา ม.อ.)'
            : v === 'variant_value'
              ? '✨ ดูว่าใครถูกใจคุณด้วย CampusMate Plus'
              : 'อัปเกรดเป็น CampusMate Plus',
      };
    }

    if (remoteParams.exp_discovery_card_layout_variant) {
      const v = String(remoteParams.exp_discovery_card_layout_variant);
      this.experiments.exp_discovery_card_layout = {
        ...this.experiments.exp_discovery_card_layout,
        variant: v,
      };
    }

    void this.persistAssignments();
  }

  async persistAssignments() {
    try {
      const storage = getAsyncStorage();
      await storage?.setItem?.(
        STORAGE_KEY_ASSIGNMENTS,
        JSON.stringify({ gates: this.gates, experiments: this.experiments, updatedAt: Date.now() }),
      );
    } catch {}
  }

  /**
   * Controls GA4 / Firebase Analytics collection strictly according to PDPA consent.
   */
  setPdpaConsent(granted) {
    this.pdpaConsentGranted = Boolean(granted);
    try {
      const storage = getAsyncStorage();
      void storage?.setItem?.(
        STORAGE_KEY_PDPA_CONSENT,
        this.pdpaConsentGranted ? 'granted' : 'denied',
      );
    } catch {}
    if (this.nativeFirebaseAnalytics) {
      try {
        this.nativeFirebaseAnalytics.setAnalyticsCollectionEnabled?.(this.pdpaConsentGranted);
        if (this.pdpaConsentGranted && this.userId) {
          this.nativeFirebaseAnalytics.setUserId?.(this.userId);
          if (Object.keys(this.userProperties).length > 0) {
            this.nativeFirebaseAnalytics.setUserProperties?.(this.userProperties);
          }
        }
      } catch {}
    }
  }

  /**
   * Sets the current authenticated user across GA4, Clarity, and Statsig.
   * Uses opaque UID only (never sends raw email or real name to 3rd party trackers).
   */
  setUser(userId, properties = {}) {
    this.userId = userId ? String(userId) : null;
    this.userProperties = sanitizeMetadata(properties);

    // 1. Google Analytics (Firebase) — strictly gated by PDPA consent
    if (this.config.ga4Enabled && this.pdpaConsentGranted && this.nativeFirebaseAnalytics) {
      try {
        this.nativeFirebaseAnalytics.setUserId?.(this.userId);
        if (Object.keys(this.userProperties).length > 0) {
          this.nativeFirebaseAnalytics.setUserProperties?.(this.userProperties);
        }
      } catch {}
    }

    // 2. Microsoft Clarity (Pseudonymous UID only for privacy)
    if (this.config.clarityEnabled && this.nativeClarity && this.userId) {
      try {
        this.nativeClarity.setCustomUserId?.(this.userId);
        if (this.userProperties.faculty) {
          this.nativeClarity.setCustomTag?.('faculty', String(this.userProperties.faculty));
        }
      } catch {}
    }

    // 3. Statsig deterministic A/B assignment update
    if (this.userId) {
      const bucket = computeUserBucket(this.userId, 'exp_plus_paywall_cta');
      if (!this.experiments.exp_plus_paywall_cta?.adminLocked) {
        const variant = bucket < 34 ? 'control' : bucket < 67 ? 'variant_urgent' : 'variant_value';
        this.experiments.exp_plus_paywall_cta = {
          ...this.experiments.exp_plus_paywall_cta,
          variant,
          buttonText:
            variant === 'variant_urgent'
              ? '⚡ ปลดล็อก Plus ทันที (สิทธิ์นักศึกษา ม.อ.)'
              : variant === 'variant_value'
                ? '✨ ดูว่าใครถูกใจคุณด้วย CampusMate Plus'
                : 'อัปเกรดเป็น CampusMate Plus',
        };
      }
      void this.fetchStatsigDefinitions();
    }
  }

  /**
   * Fetches live Feature Gates & Experiments from Statsig HTTP API if client key is configured.
   */
  async fetchStatsigDefinitions() {
    if (!this.config.statsigEnabled || !this.config.statsigClientKey) return;
    try {
      const response = await fetch('https://statsigapi.net/v1/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'STATSIG-API-KEY': this.config.statsigClientKey,
          'STATSIG-CLIENT-TIME': String(Date.now()),
        },
        body: JSON.stringify({
          user: {
            userID: this.userId || 'anonymous',
            custom: this.userProperties,
            appVersion: '1.0.0',
            platform: getPlatform().OS,
          },
        }),
      });
      if (response.ok) {
        const data = await response.json();
        if (data?.feature_gates && typeof data.feature_gates === 'object') {
          for (const [k, v] of Object.entries(data.feature_gates)) {
            if (typeof v?.value === 'boolean') {
              this.gates[k] = v.value;
            }
          }
        }
        await this.persistAssignments();
      }
    } catch {}
  }

  /**
   * Central Screen Tracking + Automatic Microsoft Clarity Privacy & Performance Guard.
   */
  trackScreen(routeName = '', params = {}) {
    const normalized = String(routeName || '').replace(/^\/+/, '').toLowerCase() || 'home';
    if (this.currentRoute === normalized) return;
    this.currentRoute = normalized;

    const isHeavyScreen =
      this.config.clarityAutoPauseHeavy &&
      CLARITY_HEAVY_PERFORMANCE_ROUTES.some((r) => normalized.includes(r));

    const isSensitiveScreen =
      this.config.clarityStrictMasking &&
      CLARITY_SENSITIVE_PRIVACY_ROUTES.some((r) => normalized.includes(r));

    // Manage Microsoft Clarity recording state based on screen type
    if (isSensitiveScreen) {
      this.pauseClarity('privacy_masking');
    } else if (isHeavyScreen) {
      this.pauseClarity('performance_guard');
    } else {
      this.resumeClarity();
    }

    if (this.config.clarityEnabled && this.nativeClarity && !this.clarityPaused) {
      try {
        this.nativeClarity.setCurrentScreenName?.(normalized);
      } catch {}
    }

    this.track('screen_view', {
      screen_name: normalized,
      clarity_paused: this.clarityPaused,
      clarity_pause_reason: this.clarityPausedReason || 'none',
      ...sanitizeMetadata(params),
    });
  }

  pauseClarity(reason = 'manual') {
    if (this.clarityPaused) return;
    this.clarityPaused = true;
    this.clarityPausedReason = reason;
    try {
      this.nativeClarity?.pause?.();
    } catch {}
  }

  resumeClarity() {
    if (!this.clarityPaused) return;
    this.clarityPaused = false;
    this.clarityPausedReason = null;
    if (this.config.clarityEnabled) {
      try {
        this.nativeClarity?.resume?.();
      } catch {}
    }
  }

  /**
   * Central Event Dispatcher: Call once, fan out to GA4 (The What), Clarity (The Why), and Statsig (The How).
   */
  track(eventName, params = {}) {
    if (!eventName) return;
    const safeName = String(eventName).replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
    const safeParams = sanitizeMetadata(params);
    const timestamp = Date.now();

    const ga4Allowed = Boolean(this.config.ga4Enabled && this.pdpaConsentGranted);
    const record = {
      event: safeName,
      params: safeParams,
      screen: this.currentRoute || 'app',
      userId: this.userId || 'anonymous',
      timestamp,
      dispatchedTo: {
        ga4: ga4Allowed,
        clarity: Boolean(this.config.clarityEnabled && !this.clarityPaused),
        statsig: Boolean(this.config.statsigEnabled),
      },
    };

    this.recentEvents = [record, ...this.recentEvents.slice(0, 39)];

    // 1. Dispatch to Google Analytics (Firebase GA4 — "The What", PDPA-gated)
    if (ga4Allowed) {
      try {
        this.nativeFirebaseAnalytics?.logEvent?.(safeName, safeParams);
      } catch {}
    }

    // 2. Dispatch to Microsoft Clarity ("The Why" — Custom Action / Rage Click Context)
    if (this.config.clarityEnabled && !this.clarityPaused) {
      try {
        this.nativeClarity?.sendCustomEvent?.(safeName);
        if (safeParams.action || safeParams.category) {
          this.nativeClarity?.setCustomTag?.(
            'last_action',
            String(safeParams.action || safeParams.category),
          );
        }
      } catch {}
    }

    // 3. Dispatch to Statsig ("The How to Fix" — Experiment Conversion & Metrics)
    if (this.config.statsigEnabled) {
      this.eventBuffer.push({
        eventName: safeName,
        user: { userID: this.userId || 'anonymous' },
        value: safeParams.value ?? null,
        metadata: safeParams,
        time: timestamp,
      });
      if (this.eventBuffer.length >= 10) {
        void this.flushStatsigEvents();
      }
    }
  }

  async flushStatsigEvents() {
    if (!this.eventBuffer.length) return;
    const batch = this.eventBuffer.splice(0, 25);
    if (!this.config.statsigEnabled || !this.config.statsigClientKey) return;
    try {
      await fetch('https://statsigapi.net/v1/log_event', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'STATSIG-API-KEY': this.config.statsigClientKey,
          'STATSIG-CLIENT-TIME': String(Date.now()),
        },
        body: JSON.stringify({ events: batch }),
      });
    } catch {}
  }

  /**
   * Statsig Feature Gate check (0ms synchronous read).
   */
  checkGate(gateName, fallback = false) {
    if (!this.config.statsigEnabled) return fallback;
    if (gateName in this.gates) {
      return Boolean(this.gates[gateName]);
    }
    return fallback;
  }

  /**
   * Statsig A/B Experiment getter (0ms synchronous read + automatic exposure logging).
   */
  getExperiment(experimentName) {
    const exp = this.experiments[experimentName] || DEFAULT_EXPERIMENTS[experimentName] || { variant: 'control' };
    if (this.config.statsigEnabled) {
      this.track('experiment_exposure', {
        experiment_name: experimentName,
        variant: exp.variant || 'control',
      });
    }
    return exp;
  }

  getStatusSnapshot() {
    return {
      initialized: this.initialized,
      pdpaConsentGranted: this.pdpaConsentGranted,
      currentRoute: this.currentRoute,
      clarityPaused: this.clarityPaused,
      clarityPausedReason: this.clarityPausedReason,
      config: { ...this.config },
      gates: { ...this.gates },
      experiments: { ...this.experiments },
      recentEvents: this.recentEvents.slice(0, 15),
    };
  }
}

export const AnalyticsManager = new AnalyticsManagerService();
export default AnalyticsManager;
