import React, { useMemo } from 'react';
import { View } from 'react-native';
import { generateQrMatrix } from '../utils/qrCode';

// Renders an offline QR code using collapsed horizontal dark runs inside standard Views
// so no extra native SVG module or external QR network request is ever required.
export default function QrCodeBox({ value, size = 188 }) {
  const layout = useMemo(() => {
    try {
      const { size: modules, matrix } = generateQrMatrix(value);
      const cell = Math.max(2, Math.floor((size - 16) / (modules + 4)));
      const quiet = cell * 2;
      const boxSize = modules * cell + quiet * 2;
      const rows = matrix.map((row) => {
        const runs = [];
        let start = -1;
        for (let x = 0; x <= modules; x += 1) {
          const dark = x < modules && row[x];
          if (dark && start < 0) start = x;
          else if (!dark && start >= 0) {
            runs.push({ x: start, len: x - start });
            start = -1;
          }
        }
        return runs;
      });
      return { cell, quiet, boxSize, rows };
    } catch {
      return null;
    }
  }, [value, size]);

  if (!layout) return null;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="คิวอาร์โค้ดสำหรับสแกนเพิ่มบัญชีในแอป Authenticator"
      style={{
        width: layout.boxSize,
        height: layout.boxSize,
        padding: layout.quiet,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        alignSelf: 'center',
      }}
    >
      {layout.rows.map((runs, y) => (
        <View key={y} style={{ height: layout.cell, position: 'relative', width: '100%' }}>
          {runs.map((run, idx) => (
            <View
              key={idx}
              style={{
                position: 'absolute',
                left: run.x * layout.cell,
                top: 0,
                width: run.len * layout.cell,
                height: layout.cell,
                backgroundColor: '#0F172A',
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
