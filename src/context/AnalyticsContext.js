import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, View } from 'react-native';
import { usePathname } from 'expo-router';
import AnalyticsManager from '../services/analyticsManager';
import { useAuth } from './AuthContext';
import { rpc } from '../services/rustBackendClient';

const AnalyticsContext = createContext(null);

export function AnalyticsProvider({ children }) {
  const { user } = useAuth();
  const pathname = usePathname();
  const [revision, setRevision] = useState(0);

  // Initialize AnalyticsManager & pull remote config flags (GA4 + Clarity + Statsig)
  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      await AnalyticsManager.init();
      try {
        const res = await rpc('getAppConfig', { id: 'remoteConfig' });
        if (active && res?.config && typeof res.config === 'object') {
          AnalyticsManager.applyRemoteConfig(res.config);
          setRevision((v) => v + 1);
        }
      } catch {}
    };
    void bootstrap();

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        void AnalyticsManager.flushStatsigEvents();
      }
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  // Sync user identity (pseudonymous UID only for privacy)
  useEffect(() => {
    AnalyticsManager.setUser(user?.id || null, {
      verified: Boolean(user?.emailVerified),
    });
    setRevision((v) => v + 1);
  }, [user?.id, user?.emailVerified]);

  // Automatic Screen Tracking + Clarity Performance & Privacy Guard
  useEffect(() => {
    if (pathname) {
      AnalyticsManager.trackScreen(pathname);
    }
  }, [pathname]);

  const track = useCallback((eventName, params) => {
    AnalyticsManager.track(eventName, params);
  }, []);

  const checkGate = useCallback((gateName, fallback = false) => {
    return AnalyticsManager.checkGate(gateName, fallback);
  }, [revision]);

  const getExperiment = useCallback((experimentName) => {
    return AnalyticsManager.getExperiment(experimentName);
  }, [revision]);

  const value = useMemo(
    () => ({
      track,
      checkGate,
      getExperiment,
      pauseClarity: (reason) => AnalyticsManager.pauseClarity(reason),
      resumeClarity: () => AnalyticsManager.resumeClarity(),
      getStatusSnapshot: () => AnalyticsManager.getStatusSnapshot(),
    }),
    [track, checkGate, getExperiment],
  );

  return <AnalyticsContext.Provider value={value}>{children}</AnalyticsContext.Provider>;
}

export function useAnalytics() {
  const ctx = useContext(AnalyticsContext);
  if (ctx) return ctx;
  return {
    track: (eventName, params) => AnalyticsManager.track(eventName, params),
    checkGate: (gateName, fallback = false) => AnalyticsManager.checkGate(gateName, fallback),
    getExperiment: (experimentName) => AnalyticsManager.getExperiment(experimentName),
    pauseClarity: (reason) => AnalyticsManager.pauseClarity(reason),
    resumeClarity: () => AnalyticsManager.resumeClarity(),
    getStatusSnapshot: () => AnalyticsManager.getStatusSnapshot(),
  };
}

export function useFeatureGate(gateName, fallback = false) {
  const { checkGate } = useAnalytics();
  return checkGate(gateName, fallback);
}

export function useExperiment(experimentName) {
  const { getExperiment } = useAnalytics();
  return getExperiment(experimentName);
}

/**
 * Privacy Masking Wrapper for Microsoft Clarity:
 * Wraps sensitive UI sections (password fields, personal IDs, chat inputs, etc.)
 * and pauses/masks Clarity capture while mounted if `strictPause` is true.
 */
export function ClarityMaskView({ children, strictPause = false, style, ...rest }) {
  useEffect(() => {
    if (!strictPause) return undefined;
    AnalyticsManager.pauseClarity('masked_component');
    return () => {
      AnalyticsManager.resumeClarity();
    };
  }, [strictPause]);

  return (
    <View
      accessibilityLabel="clarity-mask"
      nativeID="clarity-mask-sensitive"
      style={style}
      {...rest}
    >
      {children}
    </View>
  );
}
