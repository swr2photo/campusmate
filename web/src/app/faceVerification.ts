// Photo verification for the web app. The protocol, its message table and
// the gesture runner are the phone app's own modules, so the web follows the
// same server contract: the browser only captures camera frames and streams
// video to AWS; the badge is decided by the Rust server's /complete call.
import * as identityProtocol from '../../../src/services/firebaseIdentityProtocol.mjs';
import * as livenessBridge from '../../../src/services/nativeLivenessBridge.mjs';
import * as photoProtocol from '../../../src/services/photoVerificationProtocol.mjs';
import * as gestureRunner from '../../../src/utils/faceGestureRunner.mjs';
import * as gestureDetector from '../../../src/utils/faceGestureDetector.mjs';
import { BACKEND_ORIGIN, currentUser, identityAccessToken, rpc } from './api';

export const FACE_CONSENT_VERSION: string = import.meta.env.VITE_FACE_CONSENT_VERSION || 'face-consent-2026-10';
export const PHOTO_BADGE = 'PHOTO_VERIFIED';
export const GESTURE_FRAME_EDGE = 640;
export const GESTURE_FRAME_BASE64_LIMIT = 300 * 1024;

export type StreamingCredentials = {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  expiration?: string;
};

export type LivenessRequest = {
  sessionId: string;
  region: string;
  challenge: string;
  credentials: StreamingCredentials;
};

export type GestureReply = {
  passed: boolean;
  complete: boolean;
  nextStep: number | null;
  nextGesture: string | null;
  reason: string | null;
  retriesLeft: number | null;
  hint: string | null;
  progress: number;
};

export type GestureSubmit = (step: number, frame: string | string[], options?: { probe?: boolean }) => Promise<GestureReply>;

export type GestureRequest = {
  gestures: string[];
  expiresAt: string | null;
  submit: GestureSubmit;
};

export type Decision = {
  verificationId: string | null;
  status: string;
  badge: string | null;
  verifiedAt: string | null;
  reason: string | null;
  message: string;
  badgeSynced?: boolean;
};

export type VerificationStatus = {
  status: 'UNVERIFIED' | 'VERIFIED' | 'LEGACY' | 'REVIEW_REQUIRED' | 'REVOKED';
  badge: string | null;
  verifiedAt: string | null;
  needsReverification: boolean;
  legacyGraceUntil: string | null;
  reviewPending: boolean;
  alternativeRequest: 'OPEN' | null;
};

export type RunOptions = {
  consent: boolean;
  noFlash?: boolean;
  candidateAvatarUri?: string | null;
  onStage?: (stage: 'creating' | 'gestures' | 'capturing' | 'checking') => void;
  performGestures?: (request: GestureRequest) => Promise<{ completed: boolean }>;
  signal?: AbortSignal;
};

type ActionResult = { ok: boolean; reason?: string; message?: string; requestId?: string | null };

export type PhotoVerificationFlow = {
  status(): Promise<VerificationStatus>;
  run(options: RunOptions): Promise<Decision>;
  appeal(verificationId: string, note?: string): Promise<ActionResult>;
  requestAlternative(input: { reason: string; note?: string }): Promise<ActionResult>;
  syncBadge(): Promise<boolean>;
};

type GestureRunnerState = { step: number; passed: number; progress: number; hint: string | null; phase: string };

export type GestureRunner = {
  getState(): GestureRunnerState;
  setActive(active: boolean): void;
  cameraReady(): void;
  fail(code: string): void;
  cancel(): void;
  dispose(): void;
};

type CreateGestureRunner = (options: {
  gestures: string[];
  nativeTracking: boolean;
  capture: (frameId?: number, options?: { signal?: AbortSignal }) => Promise<{ base64: string }>;
  submit: GestureSubmit;
  onChange: (state: GestureRunnerState) => void;
  onDone: () => void;
  onFail: (code: string) => void;
  onCancel: () => void;
}) => GestureRunner;

type LivenessNative = {
  present(options: LivenessRequest): Promise<{ streamCompleted: boolean }>;
  cancel(sessionId?: string): void;
};

type CreatePhotoVerification = (options: {
  client: { request(path: string, options?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<unknown> };
  bridge: { isAvailable(): boolean; present(options: LivenessRequest & { signal?: AbortSignal }): Promise<{ streamCompleted: boolean }> };
  consentVersion: string;
  syncBadge?: () => Promise<{ badge: string | null }>;
}) => PhotoVerificationFlow;

type CreateIdentityClient = (options: {
  origin: string;
  fetch: typeof fetch;
  getIdToken: () => Promise<string>;
  getUserId: () => string | null;
  timeoutMs?: number;
}) => { request(path: string, options?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<unknown> };

type CreateBridge = (native: LivenessNative) => {
  isAvailable(): boolean;
  present(options: LivenessRequest & { signal?: AbortSignal }): Promise<{ streamCompleted: boolean }>;
};

export const createGestureRunner = gestureRunner.createGestureRunner as unknown as CreateGestureRunner;
export const ringTicks = gestureDetector.ringTicks as unknown as (input: {
  total: number;
  steps: number;
  passed: number;
  progress: number;
}) => ('done' | 'active' | 'idle')[];
const createPhotoVerification = photoProtocol.createPhotoVerification as unknown as CreatePhotoVerification;
const createIdentityClient = identityProtocol.createFirebaseIdentityClient as unknown as CreateIdentityClient;
const createBridge = livenessBridge.createNativeLivenessBridge as unknown as CreateBridge;
const baseMessageFor = photoProtocol.messageFor as unknown as (code: string) => string;

/** The caller's verification state from the server. Opens no camera. */
export function fetchFaceVerificationStatus(): Promise<VerificationStatus> {
  return createWebPhotoVerification({
    present: () => Promise.reject(new Error('NATIVE_UNAVAILABLE')),
    cancel: () => undefined,
  }).status();
}

/** Wording for a browser on a laptop or phone instead of the phone app. */
const WEB_MESSAGES: Record<string, string> = {
  NATIVE_UNAVAILABLE: 'เบราว์เซอร์นี้ยังตรวจใบหน้าไม่ได้ ลองเปิดด้วย Chrome, Edge หรือ Safari รุ่นล่าสุด หรือยืนยันในแอปมือถือ',
  CAMERA_UNAVAILABLE: 'เปิดกล้องไม่ได้ กรุณาอนุญาตให้เว็บไซต์ใช้กล้องในเบราว์เซอร์ แล้วลองใหม่',
  REFERENCE_UNAVAILABLE: 'กรุณาเพิ่มรูปโปรไฟล์หลักก่อนยืนยันใบหน้า',
  DEVICE_MEMORY_LOW: 'อุปกรณ์มีหน่วยความจำไม่พอสำหรับสแกน กรุณาปิดแท็บหรือแอปอื่นแล้วเริ่มใหม่',
  HOLD_STILL: 'อยู่นิ่ง ๆ แล้วทำอีกครั้ง',
  TOO_FAR: 'ขยับเข้าใกล้กล้องอีกนิด',
  TOO_CLOSE: 'ถอยห่างจากกล้องเล็กน้อย',
  LIVENESS_PREVIEW_ONLY: 'ตรวจท่าทางครบแล้ว แต่ยังตรวจใบหน้าต่อไม่ได้ กรุณาลองใหม่ภายหลัง',
  ADMIN_BYPASS: 'บัญชีผู้ดูแลระบบไม่ต้องยืนยันใบหน้า',
};

export function faceMessage(code: string | null | undefined): string {
  if (!code) return baseMessageFor('');
  return WEB_MESSAGES[code] || baseMessageFor(code);
}

/** Camera, WebAssembly (AWS face detector) and a secure origin are all required. */
export function browserSupportsFaceCheck(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext === true &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof WebAssembly === 'object'
  );
}

type ProfileWithBadge = { isFaceVerified?: boolean; avatarUri?: string } | null | undefined;

/**
 * One verification flow bound to a UI that renders the AWS liveness camera.
 * `presentLiveness` resolves `{ streamCompleted: true }` when AWS finished
 * analysing the video; that is not a decision, only a cue to ask the server.
 */
export function createWebPhotoVerification(native: LivenessNative): PhotoVerificationFlow {
  const client = createIdentityClient({
    origin: BACKEND_ORIGIN,
    fetch: (input, init) => fetch(input, init),
    getIdToken: identityAccessToken,
    getUserId: () => currentUser()?.uid ?? null,
    timeoutMs: 20_000,
  });
  const bridge = createBridge(native);
  return createPhotoVerification({
    client,
    bridge: {
      isAvailable: () => browserSupportsFaceCheck() && bridge.isAvailable(),
      present: (options) => bridge.present(options),
    },
    consentVersion: FACE_CONSENT_VERSION,
    // Reads the server's own view of the badge; never sets it.
    syncBadge: async () => {
      const result = await rpc<{ profile?: ProfileWithBadge }>('getMyProfile', {});
      return { badge: result?.profile?.isFaceVerified === true ? PHOTO_BADGE : null };
    },
  });
}

function samePhoto(a?: string | null, b?: string | null) {
  if (!a || !b) return false;
  const strip = (value: string) => value.split('?')[0].split('#')[0];
  return strip(a) === strip(b);
}

/**
 * After a VERIFIED decision the server may take a moment to publish the
 * candidate as the main photo. Poll the profile like the phone app does.
 */
export async function waitForCommittedPhoto<T extends ProfileWithBadge>(expectedAvatarUri?: string | null): Promise<T | null> {
  let committed: T | null = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      committed = ((await rpc<{ profile?: T }>('getMyProfile', {}))?.profile ?? null) as T | null;
    } catch {
      committed = null;
    }
    const photoReady = !expectedAvatarUri || samePhoto(committed?.avatarUri, expectedAvatarUri);
    if (committed?.isFaceVerified === true && photoReady) return committed;
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
  }
  return committed;
}

/** One still from the camera as base64 JPEG (no data: prefix), unmirrored. */
export function captureVideoFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): { base64: string } {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height || video.readyState < 2) {
    throw Object.assign(new Error('Camera not ready'), { code: 'CAMERA_INACTIVE' });
  }
  const scale = Math.min(1, GESTURE_FRAME_EDGE / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw Object.assign(new Error('Canvas unavailable'), { code: 'CAPTURE_FAILED' });
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.6);
  const base64 = url.slice(url.indexOf(',') + 1);
  if (!base64 || base64.length > GESTURE_FRAME_BASE64_LIMIT) {
    throw Object.assign(new Error('Frame too large'), { code: 'FRAME_UNUSABLE' });
  }
  return { base64 };
}
