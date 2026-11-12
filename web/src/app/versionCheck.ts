declare const __APP_BUILD_ID__: string;

const listeners = new Set<(hasUpdate: boolean) => void>();
let hasUpdate = false;
let checking = false;

function notify(next: boolean) {
  hasUpdate = next;
  listeners.forEach((listener) => listener(next));
}

export async function checkForNewVersion() {
  if (!import.meta.env.PROD || hasUpdate || checking) return;
  checking = true;
  try {
    const response = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return;
    const value = (await response.json()) as { buildId?: string };
    if (value.buildId && value.buildId !== __APP_BUILD_ID__) notify(true);
  } catch {
    /* Offline or blocked: try again on the next trigger. */
  } finally {
    checking = false;
  }
}

export function subscribeNewVersion(listener: (hasUpdate: boolean) => void) {
  listeners.add(listener);
  listener(hasUpdate);
  return () => {
    listeners.delete(listener);
  };
}

export function startNewVersionWatch() {
  if (!import.meta.env.PROD) return () => undefined;
  const onVisible = () => {
    if (document.visibilityState === 'visible') void checkForNewVersion();
  };
  const onServiceWorkerUpdate = () => void checkForNewVersion();
  document.addEventListener('visibilitychange', onVisible);
  navigator.serviceWorker?.addEventListener('controllerchange', onServiceWorkerUpdate);
  void checkForNewVersion();
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.removeEventListener('controllerchange', onServiceWorkerUpdate);
  };
}