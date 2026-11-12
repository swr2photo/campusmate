import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, Check, EyeOff, Smile, X } from 'lucide-react';
import {
  captureVideoFrame,
  createGestureRunner,
  faceMessage,
  ringTicks,
  type GestureRequest,
  type GestureRunner,
} from './faceVerification';

// The browser has no on-device face tracking, so it samples camera frames a
// few times a second and the server says what to adjust after each batch,
// exactly like the phone app's fallback camera.
const COPY: Record<string, { title: string; detail: string; icon: typeof Smile }> = {
  CENTER: { title: 'มองตรงมาที่กล้อง', detail: 'ให้ใบหน้าอยู่กลางวงกลม ลืมตาตามปกติ', icon: Smile },
  BLINK: { title: 'กะพริบตาช้า ๆ', detail: 'หลับตาประมาณ 1 วินาที แล้วลืมตา', icon: EyeOff },
  TURN_LEFT: { title: 'หันหน้าไปทางซ้าย', detail: 'หันไปทางซ้ายจนวงแหวนขึ้นสีเขียว แล้วหันกลับ', icon: ArrowLeft },
  TURN_RIGHT: { title: 'หันหน้าไปทางขวา', detail: 'หันไปทางขวาจนวงแหวนขึ้นสีเขียว แล้วหันกลับ', icon: ArrowRight },
  NOD_DOWN: { title: 'ก้มหน้าลงเล็กน้อย', detail: 'ก้มหน้าลงจนวงแหวนขึ้นสีเขียว แล้วเงยกลับ', icon: ArrowDown },
};

const TICKS = 60;

type RunnerState = ReturnType<GestureRunner['getState']>;

export function FaceGestureStage({
  request,
  onDone,
  onFail,
  onCancel,
}: {
  request: GestureRequest;
  onDone: () => void;
  onFail: (code: string) => void;
  onCancel: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runnerRef = useRef<GestureRunner | null>(null);
  const callbacks = useRef({ onDone, onFail, onCancel });
  callbacks.current = { onDone, onFail, onCancel };
  const [state, setState] = useState<RunnerState>({ step: 0, passed: 0, progress: 0, hint: null, phase: 'tracking' });
  const [cameraOn, setCameraOn] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let disposed = false;
    const canvas = document.createElement('canvas');
    canvasRef.current = canvas;
    const stopCamera = () => {
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      const video = videoRef.current;
      if (video) video.srcObject = null;
    };

    const runner = createGestureRunner({
      gestures: request.gestures,
      nativeTracking: false,
      capture: async (_frameId, options) => {
        if (options?.signal?.aborted) throw Object.assign(new Error('Cancelled'), { code: 'CANCELLED' });
        const video = videoRef.current;
        if (!video) throw Object.assign(new Error('Camera gone'), { code: 'CAMERA_INACTIVE' });
        return captureVideoFrame(video, canvas);
      },
      submit: request.submit,
      onChange: (next) => {
        if (!disposed) setState(next);
      },
      // Release this camera before the AWS check opens its own.
      onDone: () => {
        stopCamera();
        callbacks.current.onDone();
      },
      onFail: (code) => {
        stopCamera();
        callbacks.current.onFail(code);
      },
      onCancel: () => {
        stopCamera();
        callbacks.current.onCancel();
      },
    });
    runnerRef.current = runner;
    setState(runner.getState());
    runner.setActive(document.visibilityState === 'visible');

    const onVisibility = () => runner.setActive(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);

    const deadline = Date.parse(request.expiresAt || '');
    const timer = setTimeout(
      () => runner.fail('SESSION_EXPIRED'),
      Number.isFinite(deadline) ? Math.max(0, deadline - Date.now()) : 120_000,
    );

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then(async (media) => {
        if (disposed) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        const video = videoRef.current;
        if (!video) throw new Error('No video element');
        video.srcObject = media;
        await video.play().catch(() => undefined);
        if (disposed) return;
        const ready = () => {
          if (disposed) return;
          setCameraOn(true);
          runner.cameraReady();
        };
        if (video.readyState >= 2) ready();
        else video.addEventListener('loadeddata', ready, { once: true });
      })
      .catch(() => {
        if (!disposed) runner.fail('CAMERA_UNAVAILABLE');
      });

    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      runner.dispose();
      if (runnerRef.current === runner) runnerRef.current = null;
      stopCamera();
    };
  }, [request]);

  const gesture = request.gestures[state.step] || 'CENTER';
  const copy = COPY[gesture] || COPY.CENTER;
  const Icon = copy.icon;
  const passedAll = state.phase === 'done';
  const justPassed = state.phase === 'passed' || passedAll;
  const ticks = ringTicks({ total: TICKS, steps: request.gestures.length, passed: state.passed, progress: state.progress });
  const hint = state.hint ? faceMessage(state.hint) : null;

  return (
    <div className="flex flex-col items-center gap-5 text-center text-white">
      <div className="flex w-full items-center justify-between">
        <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">
          ท่าที่ {Math.min(state.step + 1, request.gestures.length)} จาก {request.gestures.length}
        </span>
        <button
          type="button"
          onClick={() => runnerRef.current?.cancel()}
          className="grid size-10 place-items-center rounded-full bg-white/10 transition hover:bg-white/20"
          aria-label="ยกเลิกการยืนยันใบหน้า"
        >
          <X size={18} />
        </button>
      </div>

      <div className="relative size-[min(76vw,300px)]">
        <svg viewBox="0 0 200 200" className="absolute inset-0 size-full" aria-hidden="true">
          {ticks.map((tick, index) => {
            const angle = (index / TICKS) * Math.PI * 2 - Math.PI / 2;
            const inner = 90;
            const outer = tick === 'idle' ? 96 : 99;
            return (
              <line
                key={index}
                x1={100 + Math.cos(angle) * inner}
                y1={100 + Math.sin(angle) * inner}
                x2={100 + Math.cos(angle) * outer}
                y2={100 + Math.sin(angle) * outer}
                stroke={tick === 'done' ? '#34C759' : tick === 'active' ? '#FFFFFF' : 'rgba(255,255,255,0.18)'}
                strokeWidth={2.4}
                strokeLinecap="round"
              />
            );
          })}
        </svg>
        <div className="absolute inset-[9%] overflow-hidden rounded-full bg-black ring-1 ring-white/15">
          {/* Mirrored preview only; frames sent to the server are not mirrored. */}
          <video ref={videoRef} playsInline muted autoPlay className="size-full -scale-x-100 object-cover" />
          {!cameraOn && (
            <span className="absolute inset-0 grid place-items-center text-sm text-white/80">
              <Skeleton className="absolute inset-0 rounded-none bg-white/10" />
              <span className="sr-only">กำลังเปิดกล้อง…</span>
            </span>
          )}
          {justPassed && (
            <span className="absolute inset-0 grid place-items-center bg-[#34C759]/25">
              <span className="grid size-16 place-items-center rounded-full bg-[#34C759] text-white shadow-lg">
                <Check size={34} strokeWidth={3} />
              </span>
            </span>
          )}
        </div>
      </div>

      <div className="min-h-[92px] space-y-1.5" aria-live="polite">
        <p className="flex items-center justify-center gap-2 text-xl font-black">
          <Icon size={22} />
          {passedAll ? 'ทำท่าทางครบแล้ว' : copy.title}
        </p>
        <p className="text-sm text-white/75">{passedAll ? 'กำลังเริ่มตรวจใบหน้าจริงต่อ…' : copy.detail}</p>
        {hint && !justPassed && <p className="text-sm font-bold text-[#FFD60A]">{hint}</p>}
      </div>
      <p className="text-xs text-white/55">
        ผ่านแล้ว {state.passed} จาก {request.gestures.length} ท่า · ภาพท่าทางไม่ถูกเก็บไว้
      </p>
    </div>
  );
}
