import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { getBundleOrigin } from 'expo/internal/bundle-origin';
import { sanitizeEvent } from './startup-log-protocol.cjs';

const KEY = '__campusmateStartupDiagnostics';
export function recordStartupPhase(phase, meta, error) {
  try { globalThis[KEY]?.record(phase, meta, error); } catch { /* Logging cannot break startup. */ }
}

export function installStartupDiagnostics() {
  if (!__DEV__ || Platform.OS !== 'ios') return;
  const captureId = process.env.EXPO_PUBLIC_STARTUP_CAPTURE_ID;
  if (!/^[a-f0-9]{24}$/.test(captureId || '')) return;
  let origin;
  try { origin = getBundleOrigin(); } catch { return; }
  if (!origin) return;
  if (globalThis[KEY]?.captureId === captureId) return;
  globalThis[KEY]?.dispose();
  const started = Date.now(), queue = [];
  let alive = true, sending = false, flushTimer, timeout, heartbeat, frame, appState = AppState.currentState || 'unknown';
  let controller;
  function flush() {
    if (!alive || sending || !queue.length) return;
    sending = true;
    const events = queue.splice(0, 20);
    controller = new AbortController();
    const cancel = setTimeout(() => controller?.abort(), 2000);
    fetch(`${origin}/_campusmate/startup-diagnostics`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-campusmate-startup-session': captureId },
      body: JSON.stringify({ events }), signal: controller.signal,
    }).catch(() => {}).finally(() => {
      clearTimeout(cancel); sending = false;
      if (alive && queue.length) flushTimer = setTimeout(flush, 0);
    });
  }
  function record(phase, meta, error) {
    if (!alive) return;
    const event = sanitizeEvent({ phase, error, elapsedMs: Date.now() - started, meta: {
      ...meta, workletsJS: globalThis._WORKLETS_VERSION_JS, workletsCPP: globalThis._WORKLETS_VERSION_CPP,
      reanimatedJS: globalThis._REANIMATED_VERSION_JS, reanimatedCPP: globalThis._REANIMATED_VERSION_CPP,
    } });
    if (!event) return;
    if (queue.length >= 60) queue.shift();
    queue.push(event);
    clearTimeout(flushTimer); flushTimer = setTimeout(flush, 0);
  }
  const errorUtils = globalThis.ErrorUtils;
  const previous = errorUtils?.getGlobalHandler?.();
  const handler = (error, fatal) => {
    try { record('js-error', {}, { name: error?.name, message: error?.message, stack: error?.stack }); flush(); }
    catch { /* Preserve the application's original error handler. */ }
    finally { previous?.(error, fatal); }
  };
  if (typeof previous === 'function') errorUtils?.setGlobalHandler?.(handler);
  const listener = AppState.addEventListener('change', state => { appState = state; record('app-state', { appState }); });
  let tick = Date.now();
  heartbeat = setInterval(() => {
    const now = Date.now();
    record('heartbeat', { appState, lagMs: now - tick - 1000, framePending: frame !== undefined });
    tick = now;
    if (appState === 'active' && frame === undefined) {
      const requestAt = Date.now();
      frame = requestAnimationFrame(() => { frame = undefined; record('frame', { lagMs: Date.now() - requestAt }); });
    }
  }, 1000);
  function dispose() {
    if (!alive) return;
    alive = false; clearInterval(heartbeat); clearTimeout(timeout); clearTimeout(flushTimer);
    if (frame !== undefined) cancelAnimationFrame(frame);
    controller?.abort(); listener.remove();
    if (previous && errorUtils?.getGlobalHandler?.() === handler) errorUtils.setGlobalHandler(previous);
  }
  globalThis[KEY] = { captureId, record, dispose };
  record('bundle-loaded', { sdk: Constants.expoConfig?.sdkVersion, expoGo: Constants.expoVersion || Constants.nativeAppVersion, os: String(Platform.Version), appState });
  timeout = setTimeout(() => { record('capture-ended', {}); flush(); setTimeout(dispose, 2100); }, 90000);
}
