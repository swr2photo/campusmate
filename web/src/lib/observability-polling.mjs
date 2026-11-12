/** One outstanding request, no background polling, no updates after disposal. */
export function createObservabilityPoller({ load, onData, onError, intervalMs, visibility = globalThis.document, timers = globalThis }) {
  let disposed = false;
  let timer;
  let pending = false;
  const schedule = () => {
    timers.clearTimeout(timer);
    if (!disposed && !visibility?.hidden) timer = timers.setTimeout(tick, intervalMs);
  };
  async function tick() {
    if (disposed || pending || visibility?.hidden) return;
    pending = true;
    try { const data = await load(); if (!disposed) onData(data); }
    catch (error) { if (!disposed) onError(error); }
    finally { pending = false; schedule(); }
  }
  const onVisibility = () => {
    timers.clearTimeout(timer);
    if (!visibility?.hidden) void tick();
  };
  visibility?.addEventListener('visibilitychange', onVisibility);
  void tick();
  return {
    refresh() { timers.clearTimeout(timer); void tick(); },
    dispose() { disposed = true; timers.clearTimeout(timer); visibility?.removeEventListener('visibilitychange', onVisibility); },
  };
}
