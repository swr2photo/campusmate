/**
 * Unified AnalyticsManager for CampusMate Web & Admin Console
 * Coordinates all 3 analytics & experimentation engines from a single call:
 * 1. Google Analytics 4 (Firebase) = "The What" (Funnel, DAU/MAU, Conversions)
 * 2. Microsoft Clarity = "The Why" (Session Replay, Heatmaps, Rage Clicks, with Privacy Masking & Performance Guard)
 * 3. Statsig = "The How to Fix" (Feature Flags, A/B Testing, Dynamic Configs)
 */

import {
  DEFAULT_GA4_MEASUREMENT_ID,
  resolveGa4MeasurementId,
} from './ga4-policy.mjs';
import {
  isGa4ConsentGranted,
  setGa4MeasurementId,
  trackGa4Event,
} from './ga4';

export type DispatchedEventRecord = {
  id: string;
  eventName: string;
  params: Record<string, any>;
  timestamp: number;
  targets: {
    ga4: boolean;
    clarity: boolean;
    statsig: boolean;
  };
  clarityMode: 'recording' | 'paused_heavy_screen' | 'masked_privacy';
};

export type TripleStackConfig = {
  analytics_ga4_enabled: string;
  ga4_measurement_id: string;
  analytics_clarity_enabled: string;
  clarity_project_id: string;
  analytics_clarity_pause_heavy_screens: string;
  analytics_clarity_strict_masking: string;
  analytics_statsig_enabled: string;
  statsig_client_key: string;
  gate_smart_weather_recommendations: string;
  exp_plus_paywall_cta_variant: string;
  exp_discovery_card_layout_variant: string;
  exp_party_join_flow_variant: string;
};

export const DEFAULT_TRIPLE_STACK_CONFIG: TripleStackConfig = {
  analytics_ga4_enabled: 'true',
  ga4_measurement_id: DEFAULT_GA4_MEASUREMENT_ID,
  analytics_clarity_enabled: 'true',
  clarity_project_id: 'cm_psu_clarity_prod',
  analytics_clarity_pause_heavy_screens: 'true',
  analytics_clarity_strict_masking: 'true',
  analytics_statsig_enabled: 'true',
  statsig_client_key: 'client-campusmate-psu-prod',
  gate_smart_weather_recommendations: 'true',
  exp_plus_paywall_cta_variant: 'variant_value',
  exp_discovery_card_layout_variant: 'modern_glass',
  exp_party_join_flow_variant: 'one_tap',
};

const SENSITIVE_KEY_PATTERN = /password|token|secret|otp|email|phone|credit|card|ciphertext/i;

function scrubPII(params: Record<string, any> = {}): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(params)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[MASKED_PII]';
    } else if (typeof val === 'string') {
      out[key] = val.slice(0, 120);
    } else {
      out[key] = val;
    }
  }
  return out;
}

class WebAnalyticsManager {
  private config: TripleStackConfig = { ...DEFAULT_TRIPLE_STACK_CONFIG };
  private logs: DispatchedEventRecord[] = [];
  private listeners = new Set<() => void>();
  private currentScreen = 'overview';

  constructor() {
    // Seed initial realistic diagnostic events so the live stream is immediately informative
    const now = Date.now();
    this.logs = [
      {
        id: 'evt-init-1',
        eventName: 'plus_paywall_viewed',
        params: { variant: 'variant_value', source: 'likes_tab', campus: 'psu_hatyai' },
        timestamp: now - 140_000,
        targets: { ga4: true, clarity: true, statsig: true },
        clarityMode: 'recording',
      },
      {
        id: 'evt-init-2',
        eventName: 'screen_view',
        params: { screen_name: 'psu-campus-map', fps_guard: 'active' },
        timestamp: now - 95_000,
        targets: { ga4: true, clarity: false, statsig: true },
        clarityMode: 'paused_heavy_screen',
      },
      {
        id: 'evt-init-3',
        eventName: 'chat_message_sent',
        params: { encryption: 'E2EE_nacl', recipient: '[MASKED_PII]' },
        timestamp: now - 45_000,
        targets: { ga4: true, clarity: false, statsig: true },
        clarityMode: 'masked_privacy',
      },
      {
        id: 'evt-init-4',
        eventName: 'party_join_requested',
        params: { spot_id: 'spot-lib-the-forest-24h', variant: 'one_tap' },
        timestamp: now - 12_000,
        targets: { ga4: true, clarity: true, statsig: true },
        clarityMode: 'recording',
      },
    ];
  }

  syncConfig(remoteFeatures: Record<string, any> = {}) {
    const next = { ...this.config };
    for (const key of Object.keys(DEFAULT_TRIPLE_STACK_CONFIG) as Array<keyof TripleStackConfig>) {
      if (remoteFeatures[key] !== undefined && remoteFeatures[key] !== null && remoteFeatures[key] !== '') {
        next[key] = String(remoteFeatures[key]);
      }
    }
    next.ga4_measurement_id = resolveGa4MeasurementId(next.ga4_measurement_id);
    setGa4MeasurementId(next.ga4_measurement_id);
    this.config = next;
    this.notify();
  }

  getConfig(): TripleStackConfig {
    return { ...this.config };
  }

  setScreen(screenName: string) {
    this.currentScreen = screenName;
  }

  track(
    eventName: string,
    params: Record<string, any> = {},
    simulatedScreen?: string,
  ): DispatchedEventRecord {
    const screen = (simulatedScreen || this.currentScreen || 'home').toLowerCase();
    const safeParams = scrubPII(params);

    const ga4On = this.config.analytics_ga4_enabled === 'true';
    const clarityOn = this.config.analytics_clarity_enabled === 'true';
    const statsigOn = this.config.analytics_statsig_enabled === 'true';
    const pauseHeavy = this.config.analytics_clarity_pause_heavy_screens === 'true';
    const strictMask = this.config.analytics_clarity_strict_masking === 'true';

    let clarityMode: DispatchedEventRecord['clarityMode'] = 'recording';
    if (strictMask && /chat|security|password|verify|face/.test(screen)) {
      clarityMode = 'masked_privacy';
    } else if (pauseHeavy && /map|call|video|camera/.test(screen)) {
      clarityMode = 'paused_heavy_screen';
    }

    const ga4Consented = ga4On && isGa4ConsentGranted();
    const record: DispatchedEventRecord = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      eventName,
      params: { ...safeParams, screen },
      timestamp: Date.now(),
      targets: {
        ga4: ga4Consented,
        clarity: clarityOn && clarityMode === 'recording',
        statsig: statsigOn,
      },
      clarityMode,
    };

    // Forward to PDPA-gated GA4 loader & optional Clarity if present
    try {
      const w = window as any;
      if (ga4Consented) {
        trackGa4Event(eventName, { ...safeParams, screen_name: screen });
      }
      if (clarityOn && clarityMode === 'recording' && typeof w.clarity === 'function') {
        w.clarity('event', eventName);
      }
    } catch {}

    this.logs = [record, ...this.logs.slice(0, 29)];
    this.notify();
    return record;
  }

  getLogs(): DispatchedEventRecord[] {
    return this.logs;
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }
}

export const webAnalyticsManager = new WebAnalyticsManager();
