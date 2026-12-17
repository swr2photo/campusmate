import { useEffect, useState } from 'react';
import { RotateCw, ScanFace, X } from 'lucide-react';
import { FaceVerificationDialog } from './FaceVerificationDialog';
import { countdownParts, countdownTargetOrDefault, formatCountdown, type SiteNotice, type WebSystem } from './siteStatus';
import { profileImageUrl } from './shared';

const BANNER_COLLAPSED_KEY = 'campusmate_web_face_banner_collapsed';

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/**
 * Publishes the banner's height as --cm-notice-h on <html>, so the app shell and
 * deck cards (sized from --cm-app-h) fit the screen below it instead of under the tab bar.
 */
function useNoticeHeight() {
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    if (!node) {
      root.style.removeProperty('--cm-notice-h');
      return undefined;
    }
    const update = () => root.style.setProperty('--cm-notice-h', `${node.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--cm-notice-h');
    };
  }, [node]);
  return setNode;
}

/** Countdown to the face-verification switch-over. `needsVerification` shows the verify button. */
export function FaceUpgradeBanner({ system, needsVerification, avatarUri }: { system?: WebSystem; needsVerification: boolean; avatarUri?: string | null }) {
  const now = useNow();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return sessionStorage.getItem(BANNER_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [verifying, setVerifying] = useState(false);
  const noticeRef = useNoticeHeight();
  const target = countdownTargetOrDefault(system);
  if (Date.parse(target) <= now) return null;
  const parts = countdownParts(target, now);

  if (collapsed) {
    return (
      <button ref={noticeRef} type="button" onClick={() => setCollapsed(false)} className="block w-full bg-amber-500/90 px-3 py-1 text-center text-xs font-bold text-white">
        แสดงประกาศอัปเดตระบบ
      </button>
    );
  }

  return (
    <>
      <div ref={noticeRef} role="status" className="flex flex-wrap items-center gap-3 bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-md">
        <p className="flex-1">
          อัปเดตระบบยืนยันตัวตนและปรับปรุงระบบรูปแบบใหม่ — ระบบจะเริ่มบังคับใช้การสแกนใบหน้าแบบสดในอีก: <span className="tabular-nums">{formatCountdown(parts)}</span>
        </p>
        {needsVerification && (
          <button type="button" onClick={() => setVerifying(true)} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-amber-700">
            <ScanFace size={14} /> ยืนยันใบหน้าเลย
          </button>
        )}
        <button
          type="button"
          aria-label="พับแถบประกาศ"
          onClick={() => {
            try {
              sessionStorage.setItem(BANNER_COLLAPSED_KEY, '1');
            } catch {}
            setCollapsed(true);
          }}
          className="rounded-full p-1 hover:bg-white/20"
        >
          <X size={16} />
        </button>
      </div>
      {verifying && (
        <FaceVerificationDialog
          avatarUrl={profileImageUrl(avatarUri ?? undefined)}
          onClose={() => setVerifying(false)}
          onVerified={() => setVerifying(false)}
        />
      )}
    </>
  );
}

export function MaintenanceScreen({ notice, isAdmin, onContinue }: { notice: SiteNotice; isAdmin: boolean; onContinue: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center text-foreground">
      <div className="flex max-w-sm flex-col items-center gap-4">
        <img src="/brand-icon.png" alt="CampusMate" width={56} height={56} className="size-14 rounded-2xl shadow-sm ring-1 ring-black/10" />
        <p className="text-lg font-black">{notice.title || 'กำลังปิดปรับปรุงระบบ'}</p>
        <p className="text-sm text-muted-foreground">{notice.message}</p>
        {notice.endsAt && (
          <p className="text-xs font-semibold text-muted-foreground">
            คาดว่าจะเสร็จ: {new Date(notice.endsAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}
          </p>
        )}
        {isAdmin && (
          <button type="button" onClick={onContinue} className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground">
            <RotateCw size={16} /> เข้าใช้งานต่อในฐานะแอดมิน
          </button>
        )}
      </div>
    </div>
  );
}
