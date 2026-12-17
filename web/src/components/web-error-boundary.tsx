import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';
import { BrandMark } from './brand-shell';
import { Button } from './ui/button';

interface State {
  hasError: boolean;
  errorName: string;
  errorMessage: string;
  isChunkError: boolean;
}

function isChunkLoadFailure(error: unknown): boolean {
  const message = String((error as { message?: string })?.message || error || '');
  const name = String((error as { name?: string })?.name || '');
  return (
    name === 'ChunkLoadError' ||
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk \d+ failed/i.test(
      message,
    )
  );
}

async function hardReload() {
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('campusmate-')).map((k) => window.caches.delete(k)));
    }
  } catch {
    // Ignore cache storage errors in restricted browsing modes
  }
  window.location.reload();
}

export class WebErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = {
    hasError: false,
    errorName: '',
    errorMessage: '',
    isChunkError: false,
  };

  static getDerivedStateFromError(error: unknown): State {
    const err = error as { name?: string; message?: string };
    const rawMsg = String(err?.message || '').trim();
    return {
      hasError: true,
      errorName: String(err?.name || 'Error').slice(0, 60),
      errorMessage: rawMsg.slice(0, 240),
      isChunkError: isChunkLoadFailure(error),
    };
  }

  componentDidCatch(error: unknown, errorInfo: ErrorInfo) {
    console.error('[CampusMate WebErrorBoundary]', error, errorInfo);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const { isChunkError, errorName, errorMessage } = this.state;

    return (
      <div className="relative grid min-h-svh place-items-center overflow-hidden bg-background px-5 py-12 text-foreground">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(36rem_16rem_at_50%_-4rem,color-mix(in_oklab,var(--primary)_20%,transparent),transparent)]"
        />
        <main className="relative w-full max-w-md rounded-3xl border border-border/80 bg-card p-7 shadow-sm sm:p-8">
          <div className="flex items-center justify-between gap-3">
            <a href="/" className="inline-flex items-center gap-2.5">
              <BrandMark size={34} />
              <span className="text-sm font-bold tracking-tight">CampusMate</span>
            </a>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/12 px-3 py-1 text-xs font-semibold text-destructive">
              <AlertTriangle className="size-3.5" aria-hidden />
              {isChunkError ? 'อัปเดตเวอร์ชัน' : 'ข้อผิดพลาดหน้าเว็บ'}
            </span>
          </div>

          <div className="mt-6">
            <h1 className="text-2xl font-bold tracking-tight">
              {isChunkError ? 'ระบบเพิ่งอัปเดตเวอร์ชันใหม่' : 'ไม่สามารถแสดงผลหน้านี้ได้ชั่วคราว'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {isChunkError
                ? 'ไฟล์ของหน้าเว็บมีการอัปเดตล่าสุด กรุณากดโหลดหน้าใหม่เพื่อรับเวอร์ชันปัจจุบัน'
                : 'เกิดข้อผิดพลาดที่ไม่คาดคิดขณะแสดงผลหน้านี้ ข้อมูลบัญชีของคุณยังปลอดภัย สามารถโหลดหน้าใหม่หรือกลับหน้าหลักได้ทันที'}
            </p>
          </div>

          <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
            <Button type="button" size="lg" className="w-full" onClick={() => void hardReload()}>
              <RotateCw className="size-4" aria-hidden />
              โหลดหน้าใหม่
            </Button>
            <Button asChild variant="outline" size="lg" className="w-full">
              <a href="/">
                <Home className="size-4" aria-hidden />
                กลับหน้าหลัก
              </a>
            </Button>
          </div>

          {errorMessage ? (
            <details className="mt-6 rounded-xl border border-border/70 bg-muted/50 px-3.5 py-2.5 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-semibold select-none">รายละเอียดทางเทคนิค</summary>
              <p className="mt-2 break-words font-mono text-[11px] leading-relaxed text-foreground/80">
                {errorName}: {errorMessage}
              </p>
            </details>
          ) : null}
        </main>
      </div>
    );
  }
}
