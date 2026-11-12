// Produces the profile tab's avatar icon for the iOS native tab bar without
// touching the launch path. Until a small cached PNG exists (or if any step
// fails or stalls) the tab keeps its SF Symbol; the tab bar itself is never
// remounted and never receives a remote or full-size image.
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Image, PixelRatio, StyleSheet, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { useAppProfile } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useLaunchFinished } from './launch/launchState';
import { prefetchRemoteImage } from '../utils/useRemoteImage';
import { scheduleDeferredTask } from '../utils/scheduleDeferredTask';
import { recordStartupPhase } from '../utils/startupDiagnostics';
import {
  TAB_AVATAR_POINTS,
  buildTabAvatarSource,
  clampTabAvatarScale,
  clearTabAvatarFiles,
  getTabAvatarClearGeneration,
  getTabAvatarIdentity,
  persistTabAvatarCapture,
  pickTabAvatarUri,
  prepareTabAvatarJob,
  subscribeTabAvatarClears,
  withTimeout,
} from '../utils/nativeTabAvatar';

// Let the first frames, the tab bar and the home feed settle before any work.
const START_DELAY_MS = 1500;
const JOB_TIMEOUT_MS = 15000;
const CAPTURE_TIMEOUT_MS = 5000;
const CAPTURE_OPTIONS = { format: 'png', result: 'tmpfile', useRenderInContext: true };

// No-op outside the iPhone startup capture (scripts/start-ios-diagnostics.cjs).
const mark = (step) => recordStartupPhase('tab-avatar', { step });

const releaseQuietly = (path) => {
  try { if (typeof path === 'string' && path) releaseCapture(path); } catch { /* best effort */ }
};

// Draws the photo once into an offscreen 26pt circle and snapshots only that
// view (layer renderInContext; no screen capture). Every outcome ends the job.
function TabAvatarRasterizer({ job, onCaptured, onFailed }) {
  const viewRef = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const [laidOut, setLaidOut] = useState(false);

  // One deadline for load + layout + capture, so a stalled step ends the job.
  useEffect(() => {
    const timer = setTimeout(() => onFailed(job), JOB_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [job, onFailed]);

  useEffect(() => {
    if (!loaded || !laidOut) return undefined;
    let active = true;
    let capture = null;
    const frame = requestAnimationFrame(() => {
      mark('capture-start');
      capture = Promise.resolve().then(() => captureRef(viewRef, CAPTURE_OPTIONS));
      withTimeout(capture, CAPTURE_TIMEOUT_MS, 'tab avatar capture')
        .then((path) => {
          mark('captured');
          if (active) onCaptured(job, path);
          else releaseQuietly(path);
        })
        .catch(() => {
          mark('failed');
          // A late snapshot after a timeout is discarded, not leaked.
          capture?.then(releaseQuietly, () => {});
          if (active) onFailed(job);
        });
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [job, laidOut, loaded, onCaptured, onFailed]);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.offscreen}
    >
      <View collapsable={false} onLayout={() => setLaidOut(true)} ref={viewRef} style={styles.circle}>
        <Image
          fadeDuration={0}
          onError={() => { mark('failed'); onFailed(job); }}
          onLoad={() => { mark('image-loaded'); setLoaded(true); }}
          resizeMode="cover"
          source={{ uri: job.input }}
          style={styles.circle}
        />
      </View>
    </View>
  );
}

/**
 * Returns `{ source, rasterizer }`: `source` is null (render the SF Symbol) or
 * a stable `{ uri, width: 26, height: 26, scale }` local PNG for
 * `NativeTabs.Trigger.Icon src`. `rasterizer` is an offscreen element to render
 * next to the tab bar while a new icon is being drawn.
 */
export function useNativeTabAvatar() {
  const { user } = useAuth();
  const { profile } = useAppProfile();
  const launchFinished = useLaunchFinished();
  const uri = pickTabAvatarUri(profile, user);
  const revision = profile?.avatarRevision ?? null;
  const identity = getTabAvatarIdentity({ uid: user?.uid, profileId: profile?.id, uri, revision });
  // A cache clear invalidates the file on disk, so it starts a new attempt.
  const generation = useSyncExternalStore(subscribeTabAvatarClears, getTabAvatarClearGeneration, getTabAvatarClearGeneration);
  const scale = clampTabAvatarScale(PixelRatio.get());
  const [icon, setIcon] = useState(null);
  const [job, setJob] = useState(null);
  const source = identity && icon?.identity === identity && icon.generation === generation ? icon.source : null;
  const hasIcon = source !== null;
  const uid = user?.uid || null;
  const lastUid = useRef(uid);

  // Logout or an account switch removes the previous account's tab avatar.
  // (The initial signed-out render of a cold start is not a transition.)
  useEffect(() => {
    const previous = lastUid.current;
    lastUid.current = uid;
    if (previous && previous !== uid) void clearTabAvatarFiles(FileSystem);
  }, [uid]);

  // One attempt per account/avatar revision while the tabs are mounted; a
  // failure leaves state unchanged, so it cannot turn into a retry loop.
  useEffect(() => {
    if (!identity || !launchFinished || hasIcon) return undefined;
    let cancelled = false;
    const task = scheduleDeferredTask(() => {
      mark('scheduled');
      prepareTabAvatarJob({ identity, uri, revision, scale, fs: FileSystem, prefetch: prefetchRemoteImage })
        .then((result) => {
          if (cancelled) return;
          if (!result) { mark('no-input'); return; }
          if (result.cached) {
            mark('cached');
            const cachedSource = buildTabAvatarSource(result.fileUri, scale);
            if (cachedSource) setIcon({ identity, generation, source: cachedSource });
            return;
          }
          mark('input-ready');
          setJob({ identity, generation, input: result.input, fileUri: result.fileUri });
        })
        .catch(() => { mark('failed'); });
    }, START_DELAY_MS);
    return () => {
      cancelled = true;
      task.cancel();
    };
  }, [generation, hasIcon, identity, launchFinished, revision, scale, uri]);

  useEffect(() => {
    if (source) mark('icon-set');
  }, [source]);

  const finishJob = useCallback((finished) => {
    setJob((current) => (current === finished ? null : current));
  }, []);

  const handleCaptured = useCallback((finished, capturedPath) => {
    persistTabAvatarCapture({ capturedPath, fileUri: finished.fileUri, fs: FileSystem, release: releaseQuietly })
      .then((fileUri) => {
        mark('persisted');
        const nextSource = buildTabAvatarSource(fileUri, scale);
        if (nextSource) setIcon({ identity: finished.identity, generation: finished.generation, source: nextSource });
      })
      .catch(() => { mark('failed'); })
      .finally(() => finishJob(finished));
  }, [finishJob, scale]);

  const rasterizer = job && job.identity === identity && job.generation === generation ? (
    <TabAvatarRasterizer job={job} key={job.fileUri} onCaptured={handleCaptured} onFailed={finishJob} />
  ) : null;

  return { source, rasterizer };
}

const styles = StyleSheet.create({
  offscreen: {
    height: TAB_AVATAR_POINTS,
    left: -10 * TAB_AVATAR_POINTS,
    position: 'absolute',
    top: 0,
    width: TAB_AVATAR_POINTS,
  },
  circle: {
    backgroundColor: 'transparent',
    borderRadius: TAB_AVATAR_POINTS / 2,
    height: TAB_AVATAR_POINTS,
    overflow: 'hidden',
    width: TAB_AVATAR_POINTS,
  },
});
