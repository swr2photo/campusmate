import { useMemo } from 'react';
import { generateQrSvgPath } from '../lib/qr';

export function QrCodeSvg({ value, size = 188, label = 'QR Code สำหรับแอป Authenticator' }: { value: string; size?: number; label?: string }) {
  const svg = useMemo(() => {
    try {
      return generateQrSvgPath(value);
    } catch {
      return null;
    }
  }, [value]);

  if (!svg) return null;

  return (
    <div
      style={{
        display: 'inline-flex',
        padding: 12,
        background: '#ffffff',
        borderRadius: 16,
        border: '1px solid #e2e8f0',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`-4 -4 ${svg.quietSize} ${svg.quietSize}`}
        role="img"
        aria-label={label}
        shapeRendering="crispEdges"
      >
        <rect x={-4} y={-4} width={svg.quietSize} height={svg.quietSize} fill="#ffffff" />
        <path d={svg.path} fill="#0f172a" />
      </svg>
    </div>
  );
}
