// Loaded on demand: AWS's liveness camera brings TensorFlow.js and the
// Rekognition streaming client, which most visits never need.
import { useEffect, useMemo } from 'react';
import { FaceLivenessDetectorCore } from '@aws-amplify/ui-react-liveness';
import livenessCss from '@aws-amplify/ui-react-liveness/styles.css?inline';
import type { LivenessRequest } from './faceVerification';

// The package stylesheet also restyles html, body and every element. Keep
// only the component rules, and only while this camera is on screen.
const GLOBAL_RULES = [
  /(^|\n)html,\s*\[data-amplify-theme\]\s*\{[^}]*\}/g,
  /@supports \(font-variation-settings: normal\) \{\s*html,\s*\[data-amplify-theme\]\s*\{[^}]*\}\s*\}/g,
  /(^|\n)html:focus-within\s*\{[^}]*\}/g,
  /(^|\n)body\s*\{[^}]*\}/g,
  /(^|\n)\*\s*\{[^}]*\}/g,
  /(^|\n)input,\s*button,\s*textarea,\s*select\s*\{[^}]*\}/g,
  /@media \(prefers-reduced-motion: reduce\) \{\s*html:focus-within\s*\{[^}]*\}\s*\}/g,
];
const SCOPED_CSS = GLOBAL_RULES.reduce((css, rule) => css.replace(rule, '\n'), livenessCss as string);

const DISPLAY_TEXT = {
  hintMoveFaceFrontOfCameraText: 'ให้ใบหน้าอยู่หน้ากล้อง',
  hintTooManyFacesText: 'ให้มีเพียงคุณคนเดียวหน้ากล้อง',
  hintFaceDetectedText: 'พบใบหน้าแล้ว',
  hintCanNotIdentifyText: 'ให้ใบหน้าอยู่หน้ากล้อง',
  hintTooCloseText: 'ถอยห่างออกเล็กน้อย',
  hintTooFarText: 'ขยับเข้าใกล้อีกนิด',
  hintConnectingText: 'กำลังเชื่อมต่อ…',
  hintVerifyingText: 'กำลังตรวจ…',
  hintCheckCompleteText: 'ตรวจเสร็จแล้ว',
  hintIlluminationTooBrightText: 'ย้ายไปที่ที่แสงไม่จ้าเกินไป',
  hintIlluminationTooDarkText: 'ย้ายไปที่ที่สว่างขึ้น',
  hintIlluminationNormalText: 'แสงพอดีแล้ว',
  hintHoldFaceForFreshnessText: 'อยู่นิ่ง ๆ สักครู่',
  hintCenterFaceText: 'ให้ใบหน้าอยู่กลางกรอบ',
  hintCenterFaceInstructionText: 'ให้ใบหน้าอยู่ในวงรี แล้วขยับเข้าใกล้ตามกรอบ',
  hintFaceOffCenterText: 'ใบหน้าไม่อยู่กลางวงรี ขยับให้อยู่ตรงกลาง',
  hintMatchIndicatorText: 'ใกล้แล้ว ขยับเข้าใกล้อีกนิด',
  recordingIndicatorText: 'กำลังบันทึก',
  cancelLivenessCheckText: 'ยกเลิกการตรวจ',
  waitingCameraPermissionText: 'กำลังรอสิทธิ์ใช้กล้อง…',
  retryCameraPermissionsText: 'ลองอีกครั้ง',
  cameraNotFoundHeadingText: 'ไม่พบกล้อง',
  cameraNotFoundMessageText: 'กรุณาอนุญาตให้เว็บไซต์ใช้กล้อง แล้วลองใหม่',
  cameraMinSpecificationsHeadingText: 'กล้องไม่รองรับ',
  cameraMinSpecificationsMessageText: 'กล้องต้องรองรับความละเอียดอย่างน้อย 320×240 และ 15 เฟรมต่อวินาที',
  a11yVideoLabelText: 'ภาพจากกล้องสำหรับตรวจใบหน้าจริง',
  photosensitivityWarningHeadingText: 'คำเตือนเรื่องแสงกะพริบ',
  photosensitivityWarningBodyText: 'การตรวจนี้มีแสงสีกะพริบบนหน้าจอ',
  photosensitivityWarningInfoText: 'ระวังหากคุณไวต่อแสงหรือเป็นโรคลมชัก',
  photosensitivityWarningLabelText: 'ข้อมูลแสงกะพริบ',
  goodFitCaptionText: 'พอดีกรอบ',
  goodFitAltText: 'ใบหน้าอยู่พอดีในวงรี',
  tooFarCaptionText: 'ไกลเกินไป',
  tooFarAltText: 'ใบหน้าอยู่ไกลจากกล้องเกินไป',
  startScreenBeginCheckText: 'เริ่มตรวจ',
  errorLabelText: 'เกิดข้อผิดพลาด',
  connectionTimeoutHeaderText: 'เชื่อมต่อไม่สำเร็จ',
  connectionTimeoutMessageText: 'ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
  timeoutHeaderText: 'หมดเวลา',
  timeoutMessageText: 'ใบหน้าไม่อยู่ในวงรีภายในเวลาที่กำหนด',
  faceDistanceHeaderText: 'ใกล้กล้องเกินไป',
  faceDistanceMessageText: 'ถอยห่างจากกล้องก่อนเริ่มตรวจ',
  multipleFacesHeaderText: 'พบหลายใบหน้า',
  multipleFacesMessageText: 'ให้มีเพียงคุณคนเดียวหน้ากล้อง',
  clientHeaderText: 'เกิดข้อผิดพลาดในเบราว์เซอร์',
  clientMessageText: 'กรุณาลองใหม่',
  serverHeaderText: 'ระบบไม่พร้อม',
  serverMessageText: 'กรุณาลองใหม่ภายหลัง',
  landscapeHeaderText: 'ไม่รองรับแนวนอน',
  landscapeMessageText: 'หมุนอุปกรณ์เป็นแนวตั้ง',
  portraitMessageText: 'ถืออุปกรณ์แนวตั้งระหว่างตรวจ',
  tryAgainText: 'ลองอีกครั้ง',
};

export default function FaceLivenessStage({
  request,
  onComplete,
  onCancel,
  onError,
}: {
  request: LivenessRequest;
  onComplete: () => void;
  onCancel: () => void;
  onError: (state: string) => void;
}) {
  useEffect(() => {
    const style = document.createElement('style');
    style.dataset.campusmateLiveness = 'true';
    style.textContent = SCOPED_CSS;
    document.head.appendChild(style);
    return () => style.remove();
  }, []);

  // Credentials stay in memory for this session only and are never logged.
  const config = useMemo(
    () => ({
      credentialProvider: async () => ({
        accessKeyId: request.credentials.accessKeyId,
        secretAccessKey: request.credentials.secretAccessKey,
        sessionToken: request.credentials.sessionToken,
        ...(request.credentials.expiration ? { expiration: new Date(request.credentials.expiration) } : {}),
      }),
    }),
    [request],
  );

  return (
    <div className="campusmate-liveness w-full overflow-hidden rounded-3xl bg-black">
      <FaceLivenessDetectorCore
        sessionId={request.sessionId}
        region={request.region}
        disableStartScreen
        config={config}
        displayText={DISPLAY_TEXT}
        onAnalysisComplete={async () => onComplete()}
        onUserCancel={onCancel}
        onError={(error) => onError(String(error?.state || 'RUNTIME_ERROR'))}
      />
    </div>
  );
}
