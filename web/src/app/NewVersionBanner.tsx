import { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { startNewVersionWatch, subscribeNewVersion } from './versionCheck';

export function NewVersionBanner() {
  const [hasUpdate, setHasUpdate] = useState(false);

  useEffect(() => {
    const stopWatch = startNewVersionWatch();
    const unsubscribe = subscribeNewVersion(setHasUpdate);
    return () => {
      unsubscribe();
      stopWatch();
    };
  }, []);

  if (!hasUpdate) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-[100] mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-card px-4 py-3 text-sm font-semibold text-foreground shadow-lg ring-1 ring-border/60"
    >
      <span className="flex-1">มีอัปเดตเวอร์ชันใหม่</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground"
      >
        <RotateCw size={14} /> รีโหลด
      </button>
    </div>
  );
}