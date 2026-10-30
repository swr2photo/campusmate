const cancelled = () => Object.assign(new Error('Liveness cancelled'), { code: 'CANCELLED' });

/** Cancel only this presentation; never forward AbortSignal into a native Record. */
export function createNativeLivenessBridge(native) {
  return {
    isAvailable: () => typeof native?.present === 'function',
    async present({ signal, ...options }) {
      if (signal?.aborted) throw cancelled();
      let rejectAbort;
      const cancellation = new Promise((_, reject) => { rejectAbort = reject; });
      const abort = () => {
        try { native?.cancel?.(options.sessionId); } catch { /* Older binary may lack cancellation. */ }
        rejectAbort(cancelled());
      };
      signal?.addEventListener('abort', abort, { once: true });
      try {
        const presentation = Promise.resolve().then(() => {
          if (signal?.aborted) throw cancelled();
          return native.present(options);
        });
        if (signal?.aborted) abort();
        return await Promise.race([presentation, cancellation]);
      } catch (error) {
        throw Object.assign(new Error('Liveness ended'), { code: signal?.aborted ? 'CANCELLED' : error?.code || 'SERVICE_UNAVAILABLE' });
      } finally {
        signal?.removeEventListener('abort', abort);
      }
    },
  };
}
