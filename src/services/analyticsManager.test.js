import test from 'node:test';
import assert from 'node:assert/strict';

// Test the AnalyticsManager core logic in a Node environment
test('Unified Analytics & Experimentation Stack (GA4 + Clarity + Statsig)', async (t) => {
  // Mock dependencies before importing
  const mockStorage = new Map();
  globalThis.mockAsyncStorage = {
    getItem: async (k) => mockStorage.get(k) || null,
    setItem: async (k, v) => mockStorage.set(k, String(v)),
  };

  const {
    AnalyticsManager,
    DEFAULT_FEATURE_GATES,
    DEFAULT_EXPERIMENTS,
    CLARITY_HEAVY_PERFORMANCE_ROUTES,
    CLARITY_SENSITIVE_PRIVACY_ROUTES,
  } = await import('./analyticsManager.js');

  await t.test('1. Configuration & Initial IDs', () => {
    assert.equal(AnalyticsManager.config.ga4MeasurementId, 'G-L9V90P7FW1');
    assert.equal(AnalyticsManager.config.clarityProjectId, 'cm_psu_clarity_prod');
    assert.equal(AnalyticsManager.config.statsigClientKey, 'client-campusmate-psu-prod');
    assert.equal(AnalyticsManager.config.ga4Enabled, true);
    assert.equal(AnalyticsManager.config.clarityEnabled, true);
    assert.equal(AnalyticsManager.config.statsigEnabled, true);
    assert.equal(AnalyticsManager.pdpaConsentGranted, false);

    // Placeholder IDs from legacy remote config must not overwrite the real property ID
    AnalyticsManager.applyRemoteConfig({ ga4_measurement_id: 'G-CAMPUSMATE01' });
    assert.equal(AnalyticsManager.config.ga4MeasurementId, 'G-L9V90P7FW1');
  });

  await t.test('2. Statsig Feature Gates & Winning A/B Experiment Variants', () => {
    // Gate for smart weather recommendations
    assert.equal(AnalyticsManager.checkGate('gate_smart_weather_recommendations'), true);

    // Winning Variant B (+89% conversion): "✨ ดูว่าใครถูกใจคุณด้วย CampusMate Plus"
    const plusCta = AnalyticsManager.getExperiment('exp_plus_paywall_cta');
    assert.equal(plusCta.variant, 'variant_value');
    assert.match(plusCta.buttonText, /ดูว่าใครถูกใจคุณด้วย CampusMate Plus/);

    // Discovery layout: Modern Liquid Glass + PSU weather
    const discoveryLayout = AnalyticsManager.getExperiment('exp_discovery_card_layout');
    assert.equal(discoveryLayout.variant, 'modern_glass');
    assert.equal(discoveryLayout.showWeatherMatchHint, true);
  });

  await t.test('3. Clarity Performance Guard (Heavy 2.5D Map, Calls, Camera)', () => {
    // Navigate to PSU 2.5D Campus Map
    AnalyticsManager.trackScreen('psu-campus-map', { fps_guard: 'active' });
    assert.equal(AnalyticsManager.clarityPaused, true);
    assert.equal(AnalyticsManager.clarityPausedReason, 'performance_guard');

    // Leaving heavy screen resumes Clarity
    AnalyticsManager.trackScreen('home');
    assert.equal(AnalyticsManager.clarityPaused, false);
    assert.equal(AnalyticsManager.clarityPausedReason, null);
  });

  await t.test('4. Clarity Strict Privacy Masking (E2EE Chat, Credentials, Biometrics)', () => {
    // Navigate to E2EE Chat Room
    AnalyticsManager.trackScreen('chat-room', { encryption: 'E2EE_nacl' });
    assert.equal(AnalyticsManager.clarityPaused, true);
    assert.equal(AnalyticsManager.clarityPausedReason, 'privacy_masking');

    // Leaving chat resumes Clarity
    AnalyticsManager.trackScreen('discover');
    assert.equal(AnalyticsManager.clarityPaused, false);
  });

  await t.test('5. Central AnalyticsManager.track Fanout, PDPA Consent Gate & PII Masking', () => {
    // Before PDPA consent is granted, GA4 dispatch must be blocked
    AnalyticsManager.setPdpaConsent(false);
    AnalyticsManager.track('pre_consent_event', { campus: 'psu_hatyai' });
    assert.equal(AnalyticsManager.recentEvents[0].dispatchedTo.ga4, false);

    // After PDPA consent is granted, GA4 dispatch is enabled while PII remains scrubbed
    AnalyticsManager.setPdpaConsent(true);
    AnalyticsManager.track('chat_message_sent', {
      encryption: 'E2EE_nacl',
      recipient: '6710210317@psu.ac.th',
      password: 'mypassword123',
      otp: '998877',
      campus: 'psu_hatyai',
    });

    const recent = AnalyticsManager.recentEvents[0];
    assert.equal(recent.event, 'chat_message_sent');
    assert.equal(recent.params.encryption, 'E2EE_nacl');
    assert.equal(recent.params.recipient, '[REDACTED]');
    assert.equal(recent.params.password, '[REDACTED]');
    assert.equal(recent.params.otp, '[REDACTED]');
    assert.equal(recent.params.campus, 'psu_hatyai');
    assert.equal(recent.dispatchedTo.ga4, true);
    assert.equal(recent.dispatchedTo.statsig, true);
  });

  await t.test('6. Plus Paywall & Party Join Event Logging', () => {
    AnalyticsManager.track('plus_paywall_viewed', {
      variant: 'variant_value',
      source: 'likes_tab',
      campus: 'psu_hatyai',
    });
    const paywallEvent = AnalyticsManager.recentEvents[0];
    assert.equal(paywallEvent.event, 'plus_paywall_viewed');
    assert.equal(paywallEvent.params.variant, 'variant_value');

    AnalyticsManager.track('party_join_requested', {
      spot_id: 'spot-lib-the-forest-24h',
      variant: 'one_tap',
    });
    const partyEvent = AnalyticsManager.recentEvents[0];
    assert.equal(partyEvent.event, 'party_join_requested');
    assert.equal(partyEvent.params.spot_id, 'spot-lib-the-forest-24h');
  });
});
