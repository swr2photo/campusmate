import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  Gift,
  ImageUp,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  SwitchCamera,
  UserCheck,
  X,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { notifyPlusChanged } from './api';
import {
  extractCampusQrCandidate,
  formatThaiDateTime,
  previewCampusQr,
  redeemCampusQr,
  type QrPreviewResult,
  type QrRedeemResult,
} from './promoApi';

export interface CampusQrScannerBodyProps {
  active?: boolean;
  initialToken?: string | null;
  onlyReferral?: boolean;
  onSuccess?: (result: QrRedeemResult) => void;
  onDone?: () => void;
  doneLabel?: string;
}

interface CampusQrScannerModalProps {
  open: boolean;
  onClose: () => void;
  initialToken?: string | null;
  onlyReferral?: boolean;
  title?: string;
  onSuccess?: (result: QrRedeemResult) => void;
}

function decodeCanvasImage(canvas: HTMLCanvasElement): string | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const { width, height } = canvas;
  if (width < 10 || height < 10) return null;
  const imgData = ctx.getImageData(0, 0, width, height);
  const found = jsQR(imgData.data, width, height, { inversionAttempts: 'attemptBoth' });
  return found?.data || null;
}

/** Web in-app exclusive CampusMate QR scanner body (live camera + 1-tap photo upload + inline code input). */
export function CampusQrScannerBody({
  active = true,
  initialToken,
  onlyReferral: _onlyReferral = false,
  onSuccess,
  onDone,
  doneLabel = 'เสร็จสิ้น',
}: CampusQrScannerBodyProps) {
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'error'>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [manualInput, setManualInput] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scannedValue, setScannedValue] = useState<string | null>(null);
  const [preview, setPreview] = useState<QrPreviewResult | null>(null);
  const [redeemResult, setRedeemResult] = useState<QrRedeemResult | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastCandidateRef = useRef<{ value: string; at: number }>({ value: '', at: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const inspectCandidate = useCallback(
    async (rawText: string) => {
      const check = extractCampusQrCandidate(rawText);
      if (!check.valid) {
        setScanError(check.reason || 'QR Code นี้ไม่ใช่คิวอาร์โค้ดของ CampusMate');
        return;
      }
      setScanError(null);
      setLoadingPreview(true);
      try {
        const res = await previewCampusQr(check.value);
        stopCamera();
        setCameraState('idle');
        setScannedValue(check.value);
        setPreview(res);
      } catch (err) {
        setScanError(err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบ QR Code ได้');
      } finally {
        setLoadingPreview(false);
      }
    },
    [stopCamera],
  );

  // Reset scanner state on activation/deactivation and auto-inspect initial deep-link token if present.
  useEffect(() => {
    if (!active) {
      stopCamera();
      setCameraState('idle');
      return;
    }
    setScanError(null);
    setScannedValue(null);
    setPreview(null);
    setRedeemResult(null);
    setManualInput('');
    lastCandidateRef.current = { value: '', at: 0 };

    if (initialToken) {
      setManualInput(initialToken);
      void inspectCandidate(initialToken);
    }
  }, [active, initialToken, inspectCandidate, stopCamera]);

  // Camera stream + real-time jsQR animation loop.
  useEffect(() => {
    if (!active || preview || redeemResult || initialToken) {
      stopCamera();
      return;
    }

    let cancelled = false;
    const startCamera = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraState('error');
        setCameraError('เบราว์เซอร์ไม่รองรับกล้อง สามารถเลือกรูป QR หรือกรอกโค้ดด้านล่างได้');
        return;
      }
      setCameraState('starting');
      setCameraError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        setCameraState('active');

        const scanLoop = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (v && canvas && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            const maxDim = 900;
            const scale = Math.min(1, maxDim / Math.max(v.videoWidth, v.videoHeight));
            const targetW = Math.round(v.videoWidth * scale);
            const targetH = Math.round(v.videoHeight * scale);
            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, targetW, targetH);
              const raw = decodeCanvasImage(canvas);
              if (raw) {
                const now = Date.now();
                const prev = lastCandidateRef.current;
                if (raw !== prev.value || now - prev.at > 2600) {
                  lastCandidateRef.current = { value: raw, at: now };
                  void inspectCandidate(raw);
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanLoop);
        };
        rafRef.current = requestAnimationFrame(scanLoop);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'ยังไม่ได้อนุญาตสิทธิ์กล้อง สามารถเลือกรูป QR หรือกรอกโค้ดด้านล่างแทนได้'
            : 'ไม่สามารถเปิดกล้องได้ เลือกรูป QR หรือกรอกโค้ดด้านล่างแทนได้';
        setCameraState('error');
        setCameraError(msg);
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [active, facingMode, preview, redeemResult, initialToken, inspectCandidate, stopCamera]);

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    setScanError(null);
    setLoadingPreview(true);
    try {
      const bitmapUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('ไม่สามารถเปิดไฟล์ภาพนี้ได้'));
        el.src = bitmapUrl;
      });
      URL.revokeObjectURL(bitmapUrl);

      const canvas = document.createElement('canvas');
      const attempts = [1400, 960, 640, 480];
      let decodedText: string | null = null;

      for (const maxSide of attempts) {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(40, Math.round(img.width * scale));
        const h = Math.max(40, Math.round(img.height * scale));
        for (const pad of [28, 0]) {
          canvas.width = w + pad * 2;
          canvas.height = h + pad * 2;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) continue;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, pad, pad, w, h);
          decodedText = decodeCanvasImage(canvas);
          if (decodedText) break;
        }
        if (decodedText) break;
      }

      if (!decodedText) {
        setScanError('ไม่พบ QR Code ในรูปภาพนี้ กรุณาเลือกภาพที่เห็น QR ชัดเจน');
        setLoadingPreview(false);
        return;
      }
      await inspectCandidate(decodedText);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'ไม่สามารถอ่านรูป QR ได้');
      setLoadingPreview(false);
    }
  };

  const handleConfirmRedeem = async () => {
    if (!scannedValue || redeeming) return;
    setRedeeming(true);
    setScanError(null);
    try {
      const result = await redeemCampusQr(scannedValue);
      setRedeemResult(result);
      notifyPlusChanged();
      onSuccess?.(result);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'ไม่สามารถรับสิทธิ์โปรโมชั่นได้');
    } finally {
      setRedeeming(false);
    }
  };

  const handleResetScan = () => {
    setPreview(null);
    setRedeemResult(null);
    setScannedValue(null);
    setScanError(null);
    lastCandidateRef.current = { value: '', at: 0 };
  };

  return (
    <div className="space-y-3.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          void handleImageUpload(f);
        }}
      />

      {loadingPreview && !preview && !redeemResult ? (
        <div role="status" aria-busy="true" className="space-y-3">
          <span className="sr-only">กำลังตรวจสอบคิวอาร์โค้ด…</span>
          <div className="space-y-3 rounded-3xl border border-border/70 bg-card p-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-6 w-40 rounded-full" />
          </div>
        </div>
      ) : redeemResult ? (
        <div className="space-y-3.5 py-2 text-center">
          <CheckCircle2 size={42} className="mx-auto text-emerald-500" />
          <div>
            <p className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-extrabold text-amber-700 dark:text-amber-300">
              <Sparkles size={12} /> CampusMate Plus +{redeemResult.grantedDays} วัน
            </p>
            <h3 className="mt-2 text-base font-extrabold text-foreground">{redeemResult.title}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              ใช้ได้ถึง{' '}
              <span className="font-bold text-foreground">
                {formatThaiDateTime(redeemResult.newUntilMs)}
              </span>
            </p>
          </div>
          {redeemResult.referrer && (
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-2.5 text-left">
              <img
                src={redeemResult.referrer.photoUrl || '/icon.png'}
                alt={redeemResult.referrer.displayName}
                className="size-10 rounded-full object-cover bg-muted"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-foreground">
                  แนะนำโดย {redeemResult.referrer.displayName}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {redeemResult.referrer.university || 'CampusMate'}
                </p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              handleResetScan();
              onDone?.();
            }}
            className="w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-rose-500 py-3 text-xs font-extrabold text-white shadow-md transition hover:opacity-95"
          >
            {doneLabel}
          </button>
        </div>
      ) : preview ? (
        /* Preview & Confirm Redemption View */
        <div className="space-y-3.5">
          <div className="rounded-3xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-violet-50 to-rose-50 p-4 dark:border-indigo-500/30 dark:from-indigo-950/60 dark:via-slate-900 dark:to-rose-950/40">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
              <Gift size={14} />
              <span>
                {preview.kind === 'referral' ? 'คำเชิญจากเพื่อน' : 'โปรโมชั่นพิเศษ'}
              </span>
            </div>
            <h3 className="mt-1 text-base font-extrabold text-foreground">{preview.title}</h3>
            <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/85 px-3 py-1 text-xs font-black text-rose-600 shadow-xs dark:bg-slate-900/90 dark:text-rose-400">
              <Sparkles size={12} /> ฟรี Plus +{preview.plusDays} วัน
            </p>

            {preview.kind === 'referral' ? (
              <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white/90 p-2.5 dark:bg-slate-950/80">
                <img
                  src={preview.referrer.photoUrl || '/icon.png'}
                  alt={preview.referrer.displayName}
                  className="size-11 rounded-full object-cover bg-muted"
                />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 truncate text-sm font-extrabold text-foreground">
                    {preview.referrer.displayName}
                    {preview.referrer.isFaceVerified && (
                      <UserCheck size={14} className="shrink-0 text-sky-500" />
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[preview.referrer.university, preview.referrer.faculty]
                      .filter(Boolean)
                      .join(' · ') || 'สมาชิก CampusMate'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                {preview.description && <p>{preview.description}</p>}
                {preview.remaining !== null && (
                  <p className="font-semibold text-foreground">
                    คงเหลือ {preview.remaining.toLocaleString('th-TH')} สิทธิ์
                  </p>
                )}
              </div>
            )}
          </div>

          {scanError && (
            <div className="flex items-start gap-2 rounded-2xl bg-destructive/10 p-3 text-xs font-semibold text-destructive">
              <ShieldAlert size={15} className="mt-0.5 shrink-0" />
              <span>{scanError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleResetScan}
              disabled={redeeming}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-card py-2.5 text-xs font-extrabold text-foreground transition hover:bg-muted/60"
            >
              <RefreshCw size={13} /> สแกนใหม่
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmRedeem()}
              disabled={redeeming}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-rose-500 py-2.5 text-xs font-extrabold text-white shadow-md transition hover:opacity-95 disabled:opacity-60"
            >
              {redeeming ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              รับสิทธิ์ทันที
            </button>
          </div>
        </div>
      ) : (
        /* Unified Clean Scanner View: Camera + 1-Tap Photo Upload + Inline Code Input */
        <div className="space-y-3">
          <div className="relative mx-auto h-60 w-full max-w-[340px] overflow-hidden rounded-3xl bg-slate-950 shadow-inner sm:h-64">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            <canvas ref={canvasRef} className="hidden" />

            {/* Clean corner brackets without heavy dark overlay */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative size-44 rounded-3xl border border-white/30">
                <span className="absolute -left-0.5 -top-0.5 size-6 rounded-tl-2xl border-l-4 border-t-4 border-rose-400" />
                <span className="absolute -right-0.5 -top-0.5 size-6 rounded-tr-2xl border-r-4 border-t-4 border-rose-400" />
                <span className="absolute -bottom-0.5 -left-0.5 size-6 rounded-bl-2xl border-b-4 border-l-4 border-indigo-400" />
                <span className="absolute -bottom-0.5 -right-0.5 size-6 rounded-br-2xl border-b-4 border-r-4 border-indigo-400" />
              </div>
            </div>

            {cameraState === 'starting' && (
              <div role="status" aria-busy="true" className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950/85 p-5">
                <span className="sr-only">กำลังเปิดกล้อง…</span>
                <Skeleton className="size-32 rounded-2xl bg-white/10" />
                <Skeleton className="h-3 w-24 rounded-full bg-white/15" />
              </div>
            )}

            {cameraState === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-950/92 p-4 text-center text-white">
                <Camera size={24} className="text-rose-400" />
                <p className="text-xs leading-relaxed text-slate-300">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-slate-900"
                >
                  <ImageUp size={14} /> เลือกรูป QR จากเครื่อง
                </button>
              </div>
            )}

            {/* Floating camera controls */}
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loadingPreview}
                className="inline-flex items-center gap-1.5 rounded-full bg-black/65 px-3.5 py-1.5 text-xs font-extrabold text-white backdrop-blur-md transition hover:bg-black/80"
              >
                <ImageUp size={13} /> เลือกรูป QR
              </button>
              {cameraState === 'active' && (
                <button
                  type="button"
                  onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                  className="inline-flex items-center gap-1 rounded-full bg-black/65 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-md transition hover:bg-black/80"
                >
                  <SwitchCamera size={13} /> สลับกล้อง
                </button>
              )}
            </div>
          </div>

          {/* Compact Inline Code Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void inspectCandidate(manualInput);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="กรอกโค้ดโปรโมชั่นหรือโค้ดเพื่อน..."
              className="min-w-0 flex-1 rounded-2xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-xs font-semibold text-foreground outline-none focus:border-primary dark:border-[#38312B] dark:bg-[#221E1A]"
            />
            <button
              type="submit"
              disabled={loadingPreview || !manualInput.trim()}
              className="shrink-0 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white transition hover:opacity-90 disabled:opacity-45 dark:bg-white dark:text-slate-900"
            >
              ตกลง
            </button>
          </form>

          {scanError && (
            <div className="flex items-start gap-2 rounded-2xl bg-destructive/10 p-3 text-xs font-semibold text-destructive">
              <ShieldAlert size={15} className="mt-0.5 shrink-0" />
              <span>{scanError}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Modal dialog wrapper for the CampusMate QR scanner (used in onboarding & standalone dialogs). */
export function CampusQrScannerModal({
  open,
  onClose,
  initialToken,
  onlyReferral = false,
  title = 'สแกนคิวอาร์โค้ด CampusMate',
  onSuccess,
}: CampusQrScannerModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-4"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-[#F4F5F8] shadow-2xl dark:border-[#342D27] dark:bg-[#171411]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-5 py-4 dark:border-[#2C2621] dark:bg-[#1F1B17]">
          <div className="flex items-center gap-2.5">
            <Sparkles size={20} className="shrink-0 text-primary" />
            <div>
              <h2 className="text-base font-extrabold text-foreground">{title}</h2>
              <p className="text-[11px] font-medium text-muted-foreground">
                รองรับเฉพาะคิวอาร์โค้ดพิเศษของ CampusMate เท่านั้น
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดตัวสแกน QR"
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-5">
          <CampusQrScannerBody
            active={open}
            initialToken={initialToken}
            onlyReferral={onlyReferral}
            onSuccess={onSuccess}
            onDone={onClose}
          />
        </div>
      </div>
    </div>
  );
}
