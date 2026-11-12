import { Skeleton } from '@/components/ui/skeleton';
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Image, LockKeyhole, RefreshCw, X } from 'lucide-react';
import { reportMediaSource } from './report-media-policy.mjs';

export function ReportMedia({ url, variant = 'report' }: { url: unknown; variant?: 'report' | 'gallery' }) {
  const source = reportMediaSource(url);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const gallery = variant === 'gallery';
  const imageLabel = gallery ? 'รูปภาพในแกลเลอรีโปรไฟล์' : 'รูปภาพที่แนบในรายงาน';

  useEffect(() => {
    if (!expanded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [expanded]);

  if (source.state === 'absent') return null;
  if (source.state === 'encrypted') {
    return (
      <section className="report-media-info">
        <LockKeyhole size={21} />
        <div>
          <strong>รูปภาพนี้เข้ารหัสไว้</strong>
          <p>รายงานแนบไฟล์แชตที่เข้ารหัส (.enc) เว็บแอดมินไม่มีกุญแจถอดรหัส จึงยังแสดงรูปนี้ไม่ได้</p>
          <p>ต้องให้ผู้รายงานส่งสำเนารูปที่เปิดดูได้เป็นหลักฐานเพิ่มเติม</p>
        </div>
      </section>
    );
  }
  if (source.state !== 'image') {
    return (
      <section className="report-media-info">
        <Image size={21} />
        <div>
          <strong>{source.state === 'not-image' ? 'ไฟล์นี้ไม่ใช่รูปภาพ' : 'ไม่สามารถแสดงรูปจากแหล่งนี้ได้'}</strong>
          <p>{gallery ? 'ลิงก์รูปในโปรไฟล์นี้มาจากแหล่งที่ระบบไม่รองรับ' : 'ตัวแสดงรูปนี้รองรับไฟล์รูปจากพื้นที่เก็บสื่อของ CampusMate ต้องแนบหลักฐานที่เปิดดูได้เพิ่มเติม'}</p>
        </div>
      </section>
    );
  }

  const retry = () => {
    setAttempt(attempt + 1);
    setFailed(false);
    setLoaded(false);
  };

  return (
    <section className="report-media">
      {!gallery && <h3>{imageLabel}</h3>}
      {failed ? (
        <div className="report-media-info">
          <Image size={21} />
          <div>
            <strong>โหลดรูปภาพไม่สำเร็จ</strong>
            <p>ไฟล์อาจถูกลบ ลิงก์หมดอายุ หรือปลายทางไม่ใช่ไฟล์รูปที่เปิดดูได้</p>
            <button onClick={retry}><RefreshCw size={15} />ลองโหลดอีกครั้ง</button>
          </div>
        </div>
      ) : (
        <>
          {!loaded && <Skeleton className="h-48 w-full rounded-xl" />}
          <button
            className="report-image-button"
            aria-label={`ขยาย${imageLabel}`}
            disabled={!loaded}
            onClick={() => setExpanded(true)}
          >
            <img
              key={attempt}
              src={source.url}
              alt={imageLabel}
              referrerPolicy="no-referrer"
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
            />
          </button>
          {loaded && <p className="small muted">คลิกรูปเพื่อขยาย</p>}
        </>
      )}
      {expanded && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="report-image-dialog"
          aria-label={imageLabel}
          onClick={() => setExpanded(false)}
        >
          <div className="report-image-dialog-content" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              autoFocus
              className="report-image-close-btn"
              onClick={() => setExpanded(false)}
              aria-label="ปิดรูปภาพ"
            >
              <X size={18} /> ปิดรูปภาพ
            </button>
            <img
              src={source.url}
              alt={`${imageLabel} ขนาดเต็ม`}
              referrerPolicy="no-referrer"
            />
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
