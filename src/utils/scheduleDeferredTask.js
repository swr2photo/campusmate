import { scheduleIdleTask } from './scheduleIdleTask.js';

// Startup subscriptions can wait for an idle frame. Keep cancellation valid
// throughout the idle wait and the optional delay (logout/unmount/retry).
export function scheduleDeferredTask(callback, delayMs = 300) {
  let timer;
  let cancelled = false;
  const idle = scheduleIdleTask(() => {
    if (cancelled) return;
    if (delayMs > 0) {
      timer = setTimeout(() => {
        timer = undefined;
        if (!cancelled) callback();
      }, delayMs);
    } else {
      callback();
    }
  });
  return {
    cancel() {
      cancelled = true;
      idle.cancel();
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}
