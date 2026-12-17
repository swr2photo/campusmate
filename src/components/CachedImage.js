import React, { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { Image } from 'expo-image';
import Constants from 'expo-constants';
import { clearRemoteImageReferences } from '../utils/useRemoteImage';
import { isCampusMateCdnUrl, isSignedMediaUrlExpired } from '../utils/imagePolicy';
import {
  clearSignedMediaUrlCache,
  ensureSignedMediaUrl,
  refreshSignedMediaUrl,
} from '../services/mediaSigningService';

const lastLoadedSources = new Map();
let cacheGeneration = 0;

// Shared singleton AppState retry hub: 0 native listeners while images are healthy,
// and at most 1 listener total regardless of how many images are mounted.
const failedRetryCallbacks = new Set();
let appStateSubscription = null;

function handleSharedAppStateChange(nextState) {
  if (nextState !== 'active' || failedRetryCallbacks.size === 0) return;
  const callbacks = Array.from(failedRetryCallbacks);
  failedRetryCallbacks.clear();
  if (appStateSubscription) {
    appStateSubscription.remove();
    appStateSubscription = null;
  }
  for (const retry of callbacks) {
    try {
      retry();
    } catch (_) {}
  }
}

function registerFailedRetry(callback) {
  if (typeof callback !== 'function') return;
  failedRetryCallbacks.add(callback);
  if (!appStateSubscription && typeof AppState?.addEventListener === 'function') {
    appStateSubscription = AppState.addEventListener('change', handleSharedAppStateChange);
  }
}

function unregisterFailedRetry(callback) {
  if (!callback) return;
  failedRetryCallbacks.delete(callback);
  if (failedRetryCallbacks.size === 0 && appStateSubscription) {
    appStateSubscription.remove();
    appStateSubscription = null;
  }
}

export function getCachedImageRetryHubStats() {
  return {
    pendingRetries: failedRetryCallbacks.size,
    hasAppStateListener: Boolean(appStateSubscription),
  };
}

function getSourceKey(source) {
  if (source == null) return '';
  if (typeof source === 'number' || typeof source === 'string') return String(source);
  if (typeof source === 'object' && typeof source.uri === 'string') {
    const keys = Object.keys(source);
    if (keys.length === 1) return source.uri;
  }
  return JSON.stringify(source);
}

export async function clearPrivateImageCaches() {
  cacheGeneration += 1;
  lastLoadedSources.clear();
  clearSignedMediaUrlCache();
  await clearRemoteImageReferences();
  await Promise.all([Image.clearMemoryCache(), Image.clearDiskCache()]);
}

// One native cache for avatars, profile cards and bundled place photos.
// Remount only on an actual failure; source identity resets retry state and
// prevents a late failure from the previous recycled row hiding the new photo.
// Automatically refreshes expired Instagram-style signed URLs (`oe`/`oh`) on load or 403.
export default function CachedImage(props) {
  const sourceId = getSourceKey(props.source);
  const transformId = props.mediaTransform ? JSON.stringify(props.mediaTransform) : '';
  const identity = props.imageIdentity || props.recyclingKey;
  return (
    <CachedImageSource
      key={transformId ? `${sourceId}|${transformId}` : sourceId}
      {...props}
      sourceId={sourceId}
      imageIdentity={identity}
    />
  );
}

function CachedImageSource({ sourceId, imageIdentity, mediaTransform, onError, onLoad, ...props }) {
  const generation = useRef(cacheGeneration);
  const [attempt, setAttempt] = useState(0);
  const [signedUri, setSignedUri] = useState(null);
  const refreshedOnce = useRef(false);
  const failed = useRef(false);
  const timer = useRef(null);
  const mounted = useRef(true);
  const retryHandlerRef = useRef(null);
  const stableRetryRef = useRef(null);
  if (!stableRetryRef.current) {
    stableRetryRef.current = () => retryHandlerRef.current?.();
  }

  const rawUri = typeof props.source === 'object' && props.source && typeof props.source.uri === 'string'
    ? props.source.uri
    : null;
  const needsInitialSign = Boolean(
    rawUri
    && isCampusMateCdnUrl(rawUri)
    && (isSignedMediaUrlExpired(rawUri, 60) || Boolean(mediaTransform))
  );

  retryHandlerRef.current = () => {
    if (!mounted.current || !failed.current) return;
    clearTimeout(timer.current);
    failed.current = false;
    if (rawUri && isCampusMateCdnUrl(rawUri)) {
      void refreshSignedMediaUrl(rawUri, mediaTransform).then((resolved) => {
        if (!mounted.current) return;
        if (resolved) setSignedUri(resolved);
        setAttempt((value) => value + 1);
      });
    } else {
      setAttempt((value) => value + 1);
    }
  };

  useEffect(() => {
    mounted.current = true;
    refreshedOnce.current = false;
    setSignedUri(null);
    if (needsInitialSign && rawUri) {
      void ensureSignedMediaUrl(rawUri, mediaTransform).then((resolved) => {
        if (mounted.current && resolved && resolved !== rawUri && generation.current === cacheGeneration) {
          setSignedUri(resolved);
        }
      });
    }
    const retryCallback = stableRetryRef.current;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
      unregisterFailedRetry(retryCallback);
    };
  }, [rawUri, needsInitialSign, mediaTransform]);

  const effectiveSource = signedUri && typeof props.source === 'object' && props.source
    ? { ...props.source, uri: signedUri }
    : props.source;

  const placeholder = imageIdentity && lastLoadedSources.get(imageIdentity);
  const safePlaceholder = placeholder && placeholder.sourceId === sourceId
    ? placeholder.uri
    : undefined;

  return (
    <Image
      cachePolicy="memory-disk"
      transition={0}
      recyclingKey={sourceId}
      placeholder={safePlaceholder}
      {...props}
      source={effectiveSource}
      key={`${attempt}:${signedUri || ''}`}
      onLoad={(event) => {
        if (!mounted.current) return;
        failed.current = false;
        clearTimeout(timer.current);
        unregisterFailedRetry(stableRetryRef.current);
        if (Constants.expoConfig?.extra?.imageCacheDiagnostics === true) {
          // QA evidence only: never log personal URLs or profile/user identifiers.
          const kind = typeof imageIdentity === 'string' && imageIdentity.startsWith('place:') ? imageIdentity : 'image';
          const cache = ['none', 'disk', 'memory'].includes(event?.cacheType) ? event.cacheType : 'unknown';
          console.info(`[ImageCache] ${kind} cache=${cache}`);
        }
        if (imageIdentity && generation.current === cacheGeneration) {
          lastLoadedSources.delete(imageIdentity);
          lastLoadedSources.set(imageIdentity, { sourceId, source: effectiveSource, uri: effectiveSource });
          while (lastLoadedSources.size > 300) lastLoadedSources.delete(lastLoadedSources.keys().next().value);
        }
        onLoad?.(event);
      }}
      onError={(event) => {
        if (!mounted.current) return;
        failed.current = true;
        registerFailedRetry(stableRetryRef.current);
        if (rawUri && isCampusMateCdnUrl(rawUri) && !refreshedOnce.current) {
          refreshedOnce.current = true;
          clearTimeout(timer.current);
          void refreshSignedMediaUrl(rawUri, mediaTransform).then((resolved) => {
            if (!mounted.current) return;
            if (resolved && resolved !== (signedUri || rawUri)) {
              setSignedUri(resolved);
              setAttempt((value) => value + 1);
              return;
            }
            if (attempt < 2) {
              timer.current = setTimeout(() => setAttempt((value) => value + 1), 600 * (attempt + 1));
            }
            onError?.(event);
          });
          return;
        }
        if (attempt < 2) {
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setAttempt((value) => value + 1), 600 * (attempt + 1));
        }
        onError?.(event);
      }}
    />
  );
}
