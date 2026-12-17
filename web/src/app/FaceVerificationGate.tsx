import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ScanFace } from 'lucide-react';
import { FaceVerificationDialog } from './FaceVerificationDialog';
import { fetchFaceVerificationStatus, type VerificationStatus } from './faceVerification';
import { isPrivilegedProfileSummary, needsFaceVerification } from './profileSetup';
import { profileImageUrl } from './shared';
import type { MyProfile } from './ProfileTab';

/**
 * Holds the app until the signed-in account has a passing face verification.
 * Accounts verified by the old selfie check (LEGACY) or never verified must scan again.
 */
export function FaceVerificationGate({ profile, children, onProfileChange, onSignOut }: {
  profile: MyProfile;
  children: ReactNode;
  onProfileChange: (profile: MyProfile) => void;
  onSignOut: () => void;
}) {
  const privileged = isPrivilegedProfileSummary(profile);
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (privileged) return undefined;
    let active = true;
    setFailed(false);
    fetchFaceVerificationStatus()
      .then((value: VerificationStatus) => {
        if (active) setStatus(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, privileged]);

  const handleVerified = useCallback((committed: MyProfile | null) => {
    setOpen(false);
    if (committed) onProfileChange(committed);
    setAttempt((n) => n + 1);
  }, [onProfileChange]);

  if (privileged || (status && !needsFaceVerification(profile, status))) return <>{children}</>;

  if (!status) {
    if (failed) {
      return (
        <div className="grid min-h-(--cm-app-h) place-items-center bg-background px-6 text-center text-foreground">
          <div className="flex max-w-xs flex-col items-center gap-4">
            <p className="text-lg font-black">ตรวจสถานะการยืนยันใบหน้าไม่สำเร็จ</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground">
              ลองอีกครั้ง
            </button>
            <button type="button" onClick={onSignOut} className="text-sm font-semibold text-muted-foreground">ออกจากระบบ</button>
          </div>
        </div>
      );
    }
    return <div className="grid min-h-(--cm-app-h) place-items-center bg-background" role="status" aria-label="กำลังตรวจสอบ" />;
  }

  return (
    <div className="grid min-h-(--cm-app-h) place-items-center bg-background px-6 text-center text-foreground">
      <div className="flex max-w-sm flex-col items-center gap-4">
        <span className="grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
          <ScanFace size={26} />
        </span>
        <p className="text-lg font-black">ยืนยันใบหน้าอีกครั้งก่อนใช้งาน</p>
        <p className="text-sm text-muted-foreground">
          {status.status === 'LEGACY'
            ? 'ระบบเปลี่ยนวิธียืนยันใบหน้าแล้ว กรุณายืนยันใหม่เพื่อให้เพื่อนเห็นเครื่องหมายยืนยันบนโปรไฟล์'
            : 'กรุณายืนยันใบหน้าให้ผ่านก่อน จึงจะใช้งานแอปได้'}
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground"
        >
          <ScanFace size={16} /> เริ่มยืนยันใบหน้า
        </button>
        <button type="button" onClick={onSignOut} className="text-sm font-semibold text-muted-foreground">ออกจากระบบ</button>
      </div>
      {open && (
        <FaceVerificationDialog
          avatarUrl={profileImageUrl(profile.avatarUri)}
          onClose={() => setOpen(false)}
          onVerified={handleVerified}
        />
      )}
    </div>
  );
}