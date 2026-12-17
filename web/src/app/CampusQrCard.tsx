import { useMemo, useState } from 'react';
import { Check, Copy, Download, Share2, Sparkles } from 'lucide-react';
import { generateQrMatrix } from '../lib/qr';
import { buildCampusQrScanValue, buildCampusShareLink } from './promoApi';

interface CampusQrCardProps {
  value: string;
  code?: string;
  title: string;
  subtitle?: string;
  badgeText?: string;
  qrSize?: number;
  compact?: boolean;
  downloadFileName?: string;
}

/** Renders an exclusive branded CampusMate QR code with unobstructed quiet zone + PNG export. */
export function CampusQrCard({
  value,
  code,
  title,
  subtitle,
  badgeText = 'CampusMate Official QR',
  qrSize = 216,
  compact = false,
  downloadFileName,
}: CampusQrCardProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const qr = useMemo(() => {
    const scanValue = buildCampusQrScanValue(value) || value;
    const render = (text: string) => {
      const { size, matrix } = generateQrMatrix(text);
      const parts: string[] = [];
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          if (matrix[y][x]) {
            parts.push(`M${x},${y}h1v1h-1z`);
          }
        }
      }
      return { size, matrix, path: parts.join(''), quiet: size + 8 };
    };
    try {
      return render(scanValue);
    } catch {
      try {
        return render(value);
      } catch {
        return null;
      }
    }
  }, [value]);

  const handleCopyCode = async () => {
    const target = code || value;
    try {
      await navigator.clipboard.writeText(target);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleShareOrCopyLink = async () => {
    const shareUrl = buildCampusShareLink(value);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title,
          text: subtitle || `${title} — สแกนหรือเปิดใน CampusMate`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleDownloadPng = () => {
    if (!qr || typeof document === 'undefined') return;
    const width = 720;
    const height = 920;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Gradient branded poster background
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#4f46e5');
    grad.addColorStop(0.55, '#7c3aed');
    grad.addColorStop(1, '#e11d48');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Inner white poster card
    const padX = 48;
    const cardW = width - padX * 2;
    const cardY = 48;
    const cardH = height - 96;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(padX, cardY, cardW, cardH, 36);
    ctx.fill();

    // Header pill
    ctx.fillStyle = '#eef2ff';
    ctx.beginPath();
    ctx.roundRect(width / 2 - 155, cardY + 34, 310, 40, 20);
    ctx.fill();
    ctx.fillStyle = '#4338ca';
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(badgeText, width / 2, cardY + 60);

    // Title
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(title.slice(0, 34), width / 2, cardY + 124);

    if (subtitle) {
      ctx.fillStyle = '#475569';
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(subtitle.slice(0, 48), width / 2, cardY + 160);
    }

    // Crisp QR matrix with generous 4-module white quiet zone
    const qrDrawArea = 440;
    const cell = Math.floor(qrDrawArea / qr.quiet);
    const totalPx = cell * qr.quiet;
    const originX = Math.floor((width - totalPx) / 2);
    const originY = cardY + 195;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(originX, originY, totalPx, totalPx);

    ctx.fillStyle = '#0f172a';
    for (let y = 0; y < qr.size; y += 1) {
      for (let x = 0; x < qr.size; x += 1) {
        if (qr.matrix[y][x]) {
          ctx.fillRect(originX + (x + 4) * cell, originY + (y + 4) * cell, cell, cell);
        }
      }
    }

    // Footer code & hint
    if (code) {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(width / 2 - 170, originY + totalPx + 24, 340, 56, 16);
      ctx.fill();
      ctx.fillStyle = '#312e81';
      ctx.font = '800 26px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(code, width / 2, originY + totalPx + 61);
    }

    ctx.fillStyle = '#64748b';
    ctx.font = '600 17px system-ui, -apple-system, sans-serif';
    ctx.fillText('สแกนด้วยกล้องมือถือหรือในแอป CampusMate เพื่อรับสิทธิ์', width / 2, cardY + cardH - 36);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${downloadFileName || code || 'campusmate-qr'}.png`;
    a.click();
  };

  if (!qr) return null;

  return (
    <div
      className={`rounded-3xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 px-4 py-4 text-center text-slate-900 shadow-sm sm:px-5 ${
        compact ? 'w-full' : 'mx-auto w-full max-w-sm'
      }`}
    >
      {/* Clean Pass Header without Icon Background Box */}
      <div className="flex items-start justify-between gap-2 text-left">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Sparkles size={14} className="shrink-0 text-indigo-600" />
            <p className="truncate text-[11px] font-extrabold tracking-widest text-indigo-600 uppercase">
              {title || 'CAMPUSMATE PASS'}
            </p>
          </div>
          {subtitle && (
            <p className="mt-0.5 truncate text-sm font-extrabold text-slate-900">{subtitle}</p>
          )}
        </div>

        <span className="inline-flex shrink-0 items-center rounded-full bg-indigo-50 px-2.5 py-1 text-[10.5px] font-extrabold text-indigo-700">
          {badgeText}
        </span>
      </div>

      {/* Single Clean QR Canvas (No Double Nested Frame) */}
      <div className="mt-3.5 inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-3">
        <svg
          width={qrSize}
          height={qrSize}
          viewBox={`-4 -4 ${qr.quiet} ${qr.quiet}`}
          role="img"
          aria-label={title}
          shapeRendering="crispEdges"
        >
          <rect x={-4} y={-4} width={qr.quiet} height={qr.quiet} fill="#ffffff" />
          <path d={qr.path} fill="#0f172a" />
        </svg>
      </div>

      {/* Clean Action Dock */}
      <div className="mt-3.5 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-100 px-2.5 py-2.5 text-xs font-extrabold text-slate-900 transition hover:bg-slate-200"
        >
          {copiedCode ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} className="text-indigo-600" />}
          <span className="truncate font-mono">{copiedCode ? 'คัดลอกแล้ว' : code || 'คัดลอก'}</span>
        </button>
        <button
          type="button"
          onClick={() => void handleShareOrCopyLink()}
          className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-100 px-2.5 py-2.5 text-xs font-bold text-slate-900 transition hover:bg-slate-200"
        >
          {copiedLink ? <Check size={14} className="text-emerald-600" /> : <Share2 size={14} className="text-indigo-600" />}
          <span>{copiedLink ? 'คัดลอกแล้ว' : 'แชร์คิวอาร์'}</span>
        </button>
        <button
          type="button"
          onClick={handleDownloadPng}
          className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-500"
        >
          <Download size={14} />
          <span>บันทึก PNG</span>
        </button>
      </div>
    </div>
  );
}
