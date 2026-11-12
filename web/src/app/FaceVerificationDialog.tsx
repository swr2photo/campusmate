import { Skeleton } from '@/components/ui/skeleton';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BadgeCheck,
  Camera,
  CircleAlert,
  EyeOff,
  ScanFace,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { FaceGestureStage } from './FaceGestureStage';
import { LoadBoundary } from './LoadBoundary';
import {
  browserSupportsFaceCheck,
  createWebPhotoVerification,
  faceMessage,
  waitForCommittedPhoto,
  type Decision,
  type GestureRequest,
  type LivenessRequest,
} from './faceVerification';
import type { MyProfile } from './ProfileTab';
import { rpc } from './api';

const FaceLivenessStage = lazy(() => import('./FaceLivenessStage'));

const STEPS: [typeof Sun, string, string][] = [
  [Sun, 'จัดหน้าให้อยู่ในกรอบ', 'อยู่ในที่สว่าง มองตรงที่กล้อง'],
  [ScanFace, 'ตรวจว่าเป็นคนจริง', 'ด้วย Amazon Rekognition'],
  [BadgeCheck, 'เทียบกับรูปหลัก', 'เว็บไม่เห็นคะแนนใด ๆ'],
  [Trash2, 'ลบภาพเมื่อได้ผล', 'หรือภายใน 14 วัน'],
];

const ALTERNATIVES: [string, string][] = [
  ['PHOTOSENSITIVITY', 'ไวต่อแสงและตรวจแบบไม่มีแสงกะพริบไม่ได้'],
  ['CAMERA_UNAVAILABLE', 'อุปกรณ์ไม่มีกล้องหน้าที่ใช้งานได้'],
  ['ACCESSIBILITY', 'ข้อจำกัดด้านการเข้าถึงอื่น'],
  ['OTHER', 'เหตุผลอื่น'],
];

// Reasons where a person may reasonably believe the check got it wrong.
const APPEALABLE = ['FACE_NOT_MATCHED', 'LIVENESS_NOT_CONFIRMED', 'REFERENCE_IMAGE_MISSING'];

// What AWS's camera reported, in words a person can act on. The session is
// spent either way, so the next try starts a new one.
const LIVENESS_ERRORS: Record<string, string> = {
  FACE_DISTANCE_ERROR: 'ใบหน้าอยู่ใกล้กล้องเกินไปตอนเริ่ม ถอยห่างเล็กน้อยแล้วเริ่มใหม่',
  MULTIPLE_FACES_ERROR: 'พบหลายใบหน้า ให้มีเพียงคุณคนเดียวหน้ากล้อง แล้วเริ่มใหม่',
  TIMEOUT: 'ใบหน้าไม่อยู่ในวงรีภายในเวลาที่กำหนด กรุณาเริ่มใหม่',
  FRESHNESS_TIMEOUT: 'ใบหน้าไม่อยู่ในวงรีภายในเวลาที่กำหนด กรุณาเริ่มใหม่',
  MOBILE_LANDSCAPE_ERROR: 'กรุณาถืออุปกรณ์แนวตั้ง แล้วเริ่มใหม่',
  CAMERA_ACCESS_ERROR: 'เปิดกล้องไม่ได้ กรุณาอนุญาตให้เว็บไซต์ใช้กล้องในเบราว์เซอร์ แล้วลองใหม่',
  DEFAULT_CAMERA_NOT_FOUND_ERROR: 'ไม่พบกล้อง กรุณาเชื่อมต่อกล้องหรือลองบนอุปกรณ์อื่น',
  CAMERA_FRAMERATE_ERROR: 'กล้องนี้เร็วไม่พอสำหรับการตรวจ (ต้องได้อย่างน้อย 15 เฟรมต่อวินาที)',
  CONNECTION_TIMEOUT: 'เชื่อมต่อระบบตรวจไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
  LOAD_FAILED: 'โหลดกล้องตรวจใบหน้าไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
};
const CAMERA_ERRORS = ['CAMERA_ACCESS_ERROR', 'DEFAULT_CAMERA_NOT_FOUND_ERROR', 'CAMERA_FRAMERATE_ERROR'];

type Step = 'consent' | 'running' | 'result' | 'alternative' | 'sent';
type Stage = 'creating' | 'gestures' | 'capturing' | 'checking';
type Pending<T> = { request: T; resolve: (value: { completed?: boolean; streamCompleted?: boolean }) => void; reject: (error: Error) => void };

const STAGE_TEXT: Record<Stage, string> = {
  creating: 'กำลังเตรียมการตรวจ…',
  gestures: 'ทำท่าทางตามหน้าจอ',
  capturing: 'กำลังเปิดกล้องตรวจใบหน้าจริง…',
  checking: 'กำลังเทียบกับรูปโปรไฟล์หลัก…',
};

const coded = (code: string) => Object.assign(new Error(code), { code });

export function FaceVerificationDialog({
  avatarUrl,
  candidateAvatarUri = null,
  onClose,
  onVerified,
}: {
  /** The photo the check compares against, shown to the person. */
  avatarUrl?: string;
  /** A freshly uploaded photo the server publishes only if the check passes. */
  candidateAvatarUri?: string | null;
  onClose: () => void;
  onVerified: (profile: MyProfile | null) => void;
}) {
  const [step, setStep] = useState<Step>('consent');
  const [consent, setConsent] = useState(false);
  const [noFlash, setNoFlash] = useState(false);
  const [stage, setStage] = useState<Stage>('creating');
  const [gestures, setGestures] = useState<Pending<GestureRequest> | null>(null);
  const [liveness, setLiveness] = useState<Pending<LivenessRequest> | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [appealSent, setAppealSent] = useState(false);
  const [reviewPending, setReviewPending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const livenessErrorRef = useRef<string | null>(null);
  const livenessRef = useRef<Pending<LivenessRequest> | null>(null);
  livenessRef.current = liveness;
  const supported = useMemo(browserSupportsFaceCheck, []);

  const flow = useMemo(
    () =>
      createWebPhotoVerification({
        present: (request) =>
          new Promise((resolve, reject) => {
            livenessErrorRef.current = null;
            setLiveness({ request, resolve: (value) => resolve({ streamCompleted: value.streamCompleted === true }), reject });
          }),
        cancel: () => {
          livenessRef.current?.reject(coded('CANCELLED'));
          setLiveness(null);
        },
      }),
    [],
  );

  useEffect(() => {
    let active = true;
    flow
      .status()
      .then((status) => {
        if (active) setReviewPending(status.reviewPending);
      })
      .catch(() => {});
    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, [flow]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && step !== 'running') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, step]);

  const start = useCallback(async () => {
    if (!consent || busy) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setDecision(null);
    setMessage('');
    setAppealSent(false);
    setStage('creating');
    setStep('running');
    const result = await flow.run({
      consent: true,
      noFlash,
      candidateAvatarUri,
      signal: controller.signal,
      onStage: (next) => setStage(next),
      performGestures: (request) =>
        new Promise((resolve, reject) => {
          setGestures({ request, resolve: (value) => resolve({ completed: value.completed === true }), reject });
        }),
    });
    setGestures(null);
    setLiveness(null);
    if (controller.signal.aborted) return;
    if (result.status === 'NOT_REQUIRED') {
      // Admin mode: the server skipped the check and published any chosen photo.
      // Close at once and refresh the profile instead of showing a result.
      const profile = await rpc<{ profile?: MyProfile }>('getMyProfile', {}).then((value) => value.profile ?? null).catch(() => null);
      if (controller.signal.aborted) return;
      setBusy(false);
      onVerified(profile);
      onClose();
      return;
    }
    const awsError = livenessErrorRef.current;
    if (result.reason === 'CANCELLED' && !awsError) {
      // Closing AWS's camera is not a failed attempt; offer the start again.
      setBusy(false);
      setStep('consent');
      return;
    }
    let shown =
      (awsError && LIVENESS_ERRORS[awsError]) ||
      (result.reason ? faceMessage(result.reason) : result.message || faceMessage(result.status));
    if (result.status === 'VERIFIED') {
      const committed = await waitForCommittedPhoto<MyProfile>(candidateAvatarUri);
      if (controller.signal.aborted) return;
      onVerified(committed);
      shown = 'ยืนยันใบหน้าสำเร็จ เพื่อน ๆ จะเห็นเครื่องหมายยืนยันบนโปรไฟล์ของคุณ';
    }
    setDecision(result);
    setMessage(shown);
    setBusy(false);
    setStep('result');
  }, [busy, candidateAvatarUri, consent, flow, noFlash, onVerified]);

  const cancelRun = () => {
    abortRef.current?.abort();
    gestures?.resolve({ completed: false });
    liveness?.reject(coded('CANCELLED'));
    setGestures(null);
    setLiveness(null);
    setBusy(false);
    setStep('consent');
  };

  async function sendAppeal() {
    if (!decision?.verificationId || busy) return;
    setBusy(true);
    const result = await flow.appeal(decision.verificationId);
    setBusy(false);
    if (result.ok) setAppealSent(true);
    else setMessage(result.message || faceMessage(result.reason));
  }

  async function sendAlternative() {
    if (!reason || busy) return;
    setBusy(true);
    const result = await flow.requestAlternative({ reason, note });
    setBusy(false);
    if (result.ok) setStep('sent');
    else setMessage(result.message || faceMessage(result.reason));
  }

  const verified = decision?.status === 'VERIFIED';
  const review = decision?.status === 'REVIEW_REQUIRED';
  const bypassed = decision?.status === 'NOT_REQUIRED';
  const dark = step === 'running';
  const canAppeal = Boolean(decision?.verificationId && decision.reason && APPEALABLE.includes(decision.reason));

  const panel = (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="face-verify-title"
    >
      <div
        className={`flex max-h-dvh w-full flex-col overflow-y-auto px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-5 shadow-2xl sm:max-h-[92dvh] sm:max-w-lg sm:rounded-[28px] sm:pb-6 ${
          dark ? 'min-h-dvh bg-[#0E0F12] sm:min-h-0' : 'rounded-t-[28px] bg-card text-foreground'
        }`}
      >
        {step !== 'running' && (
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="face-verify-title" className="text-xl font-black tracking-tight">
                ยืนยันใบหน้า
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">ให้เพื่อนมั่นใจว่ารูปหลักเป็นคุณจริง ๆ</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground transition hover:text-foreground"
              aria-label="ปิด"
            >
              <X size={18} />
            </button>
          </div>
        )}

        {step === 'consent' && (
          <div className="space-y-4">
            {avatarUrl && (
              <div className="flex items-center gap-3 rounded-2xl bg-muted/60 p-3">
                <img src={avatarUrl} alt="รูปโปรไฟล์หลักที่จะใช้เทียบ" className="size-14 rounded-xl object-cover" />
                <p className="text-sm text-muted-foreground">
                  {candidateAvatarUri ? 'รูปนี้จะเป็นรูปหลักเมื่อยืนยันผ่าน' : 'ใบหน้าจะถูกเทียบกับรูปหลักนี้'}
                </p>
              </div>
            )}
            {reviewPending && (
              <p className="rounded-2xl bg-amber-500/10 p-3 text-sm font-semibold text-amber-700 dark:text-amber-300">
                มีรายการที่รอเจ้าหน้าที่ตรวจอยู่ ผลจะแสดงเมื่อพิจารณาเสร็จ
              </p>
            )}
            {!supported && (
              <p className="flex gap-2 rounded-2xl bg-destructive/10 p-3 text-sm font-semibold text-destructive">
                <CircleAlert size={18} className="shrink-0" />
                {faceMessage('NATIVE_UNAVAILABLE')}
              </p>
            )}
            <ul className="grid grid-cols-2 gap-2">
              {STEPS.map(([Icon, title, caption]) => (
                <li key={title} className="flex gap-2.5 rounded-2xl bg-muted/60 p-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Icon size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-bold leading-tight">{title}</span>
                    <span className="block text-xs text-muted-foreground">{caption}</span>
                  </span>
                </li>
              ))}
            </ul>

            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-muted/60 p-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-600">
                <EyeOff size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold">ตรวจแบบไม่มีแสงกะพริบ</span>
                <span className="block text-xs text-muted-foreground">
                  {noFlash
                    ? 'เจ้าหน้าที่จะช่วยดูผลก่อนให้เครื่องหมาย'
                    : 'การตรวจปกติมีแสงสีกะพริบบนหน้าจอ ระวังหากคุณไวต่อแสงหรือเป็นโรคลมชัก'}
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={noFlash}
                onChange={(event) => setNoFlash(event.target.checked)}
                className="mt-1 size-5 accent-primary"
                aria-label="ตรวจแบบไม่มีแสงกะพริบ"
              />
            </label>

            <details className="rounded-2xl border border-border p-3 text-xs leading-relaxed text-muted-foreground">
              <summary className="cursor-pointer text-[13px] font-bold text-foreground">รายละเอียดข้อตกลงการยืนยันรูป</summary>
              <p className="mt-2">
                คุณยินยอมให้ใช้ภาพใบหน้าและวิดีโอจากกล้องเพื่อเทียบกับรูปโปรไฟล์หลักและตรวจว่าเป็นคนจริง
                โดยส่งไปยัง Amazon Rekognition เพื่อประมวลผล
              </p>
              <p className="mt-2">
                ภาพท่าทางไม่ถูกเก็บไว้ ภาพจากการตรวจคนจริงถูกลบเมื่อได้ผล หรือเก็บไว้ไม่เกิน 14 วันหากต้องให้เจ้าหน้าที่ทบทวน
                คุณขอลบข้อมูลการยืนยันได้
              </p>
              <p className="mt-2">
                เครื่องหมายนี้ยืนยันรูปโปรไฟล์เท่านั้น ไม่ใช่การยืนยันตัวตนตามกฎหมายหรือสถานะนักศึกษา การยืนยันไม่บังคับ
                คุณเลือกไว้ภายหลังหรือขอวิธีอื่นได้
              </p>
            </details>

            <label
              className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 transition ${
                consent ? 'border-primary bg-primary/5' : 'border-transparent bg-muted/60'
              }`}
            >
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
                className="size-5 accent-primary"
              />
              <span className="text-sm font-semibold">ฉันยินยอมให้ใช้ภาพใบหน้าเพื่อยืนยันรูปโปรไฟล์</span>
            </label>

            {message && <p className="text-sm font-semibold text-destructive">{message}</p>}

            <button
              type="button"
              disabled={!consent || !supported}
              onClick={() => void start()}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-primary py-3.5 text-[15px] font-bold text-primary-foreground shadow-sm transition hover:brightness-105 active:scale-[0.99] disabled:opacity-45"
            >
              <Camera size={18} />
              {noFlash ? 'เริ่มตรวจแบบไม่มีแสงกะพริบ' : 'เริ่มตรวจ'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMessage('');
                setStep('alternative');
              }}
              className="w-full text-center text-sm font-semibold text-muted-foreground underline-offset-4 hover:underline"
            >
              ใช้กล้องตรวจไม่ได้? ขอวิธีอื่น
            </button>
          </div>
        )}

        {step === 'running' && (
          <div className="flex flex-1 flex-col justify-center gap-4 text-white">
            <h2 id="face-verify-title" className="sr-only">
              กำลังยืนยันใบหน้า
            </h2>
            {gestures ? (
              <FaceGestureStage
                request={gestures.request}
                onDone={() => {
                  // Clear the finished stage so the AWS camera can take over.
                  setGestures(null);
                  gestures.resolve({ completed: true });
                }}
                onFail={(code) => {
                  setGestures(null);
                  gestures.reject(coded(code));
                }}
                onCancel={cancelRun}
              />
            ) : liveness ? (
              <LoadBoundary
                key={liveness.request.sessionId}
                fallback={null}
                onError={() => {
                  livenessErrorRef.current = 'LOAD_FAILED';
                  setLiveness(null);
                  liveness.reject(coded('SERVICE_UNAVAILABLE'));
                }}
              >
              <Suspense
                fallback={
                  <p className="flex items-center justify-center gap-2 py-16 text-sm text-white/80">
                    <Skeleton className="h-4 w-44 rounded-full" /><span className="sr-only">กำลังโหลดกล้องตรวจใบหน้า…</span>
                  </p>
                }
              >
                <FaceLivenessStage
                  request={liveness.request}
                  onComplete={() => {
                    setLiveness(null);
                    liveness.resolve({ streamCompleted: true });
                  }}
                  onCancel={() => {
                    setLiveness(null);
                    liveness.reject(coded('CANCELLED'));
                  }}
                  onError={(state) => {
                    livenessErrorRef.current = state;
                    setLiveness(null);
                    liveness.reject(coded(CAMERA_ERRORS.includes(state) ? 'CAMERA_UNAVAILABLE' : 'SERVICE_UNAVAILABLE'));
                  }}
                />
              </Suspense>
              </LoadBoundary>
            ) : (
              <div className="flex flex-col items-center gap-4 py-16 text-center">
                <Skeleton className="size-full rounded-none bg-white/10" />
                <p className="text-base font-bold">{STAGE_TEXT[stage]}</p>
                <button
                  type="button"
                  onClick={cancelRun}
                  className="rounded-full bg-white/10 px-5 py-2 text-sm font-bold transition hover:bg-white/20"
                >
                  ยกเลิก
                </button>
              </div>
            )}
          </div>
        )}

        {step === 'result' && (
          <div className="space-y-4 text-center">
            <span
              className={`mx-auto grid size-16 place-items-center rounded-full ${
                verified ? 'bg-[#34C759]/15 text-[#34C759]' : review ? 'bg-amber-500/15 text-amber-600' : 'bg-destructive/10 text-destructive'
              }`}
            >
              {verified ? <ShieldCheck size={32} /> : <CircleAlert size={32} />}
            </span>
            <p className="text-base font-bold" role="status">
              {appealSent ? 'ส่งให้เจ้าหน้าที่ทบทวนแล้ว ผลจะแสดงเมื่อพิจารณาเสร็จ' : message}
            </p>
            {!verified && !review && !bypassed && (
              <ul className="space-y-2 rounded-2xl bg-muted/60 p-4 text-left text-sm">
                <li>• อยู่ในที่สว่าง ให้แสงส่องที่หน้า</li>
                <li>• ถอดแว่นกันแดด หมวก หรือหน้ากากก่อน</li>
                <li>• วางกล้องระดับสายตา แล้วมองกล้องตรง ๆ</li>
              </ul>
            )}
            <div className="flex flex-col gap-2">
              {verified || review || bypassed ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full rounded-full bg-primary py-3.5 text-[15px] font-bold text-primary-foreground"
                >
                  เสร็จสิ้น
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('consent');
                      void start();
                    }}
                    disabled={busy}
                    className="w-full rounded-full bg-primary py-3.5 text-[15px] font-bold text-primary-foreground disabled:opacity-50"
                  >
                    ลองอีกครั้ง
                  </button>
                  {canAppeal && !appealSent && (
                    <button
                      type="button"
                      onClick={() => void sendAppeal()}
                      disabled={busy}
                      className="w-full rounded-full bg-muted py-3 text-sm font-bold disabled:opacity-50"
                    >
                      ขอให้เจ้าหน้าที่ตรวจสอบ
                    </button>
                  )}
                  <button type="button" onClick={onClose} className="py-2 text-sm font-semibold text-muted-foreground">
                    ไว้ทีหลัง
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {step === 'alternative' && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">บอกเหตุผลที่ใช้กล้องตรวจไม่ได้ เจ้าหน้าที่จะติดต่อกลับทางแอป</p>
            <div className="space-y-1.5" role="radiogroup" aria-label="เหตุผล">
              {ALTERNATIVES.map(([value, label]) => (
                <label key={value} className="flex cursor-pointer items-center gap-3 rounded-2xl bg-muted/60 p-3">
                  <input
                    type="radio"
                    name="face-alternative"
                    value={value}
                    checked={reason === value}
                    onChange={() => setReason(value)}
                    className="size-4 accent-primary"
                  />
                  <span className="text-sm">{label}</span>
                </label>
              ))}
            </div>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value.slice(0, 500))}
              placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ)"
              rows={3}
              className="w-full rounded-2xl border border-border bg-background p-3 text-sm outline-none focus:border-primary"
              aria-label="รายละเอียดเพิ่มเติม"
            />
            <p className="text-xs text-muted-foreground">คำขอนี้ไม่ได้ให้เครื่องหมายยืนยันโดยอัตโนมัติ</p>
            {message && <p className="text-sm font-semibold text-destructive">{message}</p>}
            <button
              type="button"
              disabled={!reason || busy}
              onClick={() => void sendAlternative()}
              className="w-full rounded-full bg-primary py-3.5 text-[15px] font-bold text-primary-foreground disabled:opacity-45"
            >
              {busy ? 'กำลังส่ง…' : 'ส่งคำขอ'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMessage('');
                setStep('consent');
              }}
              className="w-full py-2 text-sm font-semibold text-muted-foreground"
            >
              กลับไปตรวจด้วยกล้อง
            </button>
          </div>
        )}

        {step === 'sent' && (
          <div className="space-y-4 text-center">
            <span className="mx-auto grid size-16 place-items-center rounded-full bg-primary/10 text-primary">
              <ShieldCheck size={30} />
            </span>
            <p className="text-base font-bold">ส่งคำขอแล้ว เจ้าหน้าที่จะพิจารณาและแจ้งผลในแอป</p>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-full bg-primary py-3.5 text-[15px] font-bold text-primary-foreground"
            >
              ปิด
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(panel, document.body);
}
