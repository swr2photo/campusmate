import React, { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Text from './AppText';
import { buildCampusQrScanValue, buildCampusShareLink, generateQrMatrix } from '../utils/qrCode';

function buildRleRows(matrix, size) {
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const runs = [];
    let x = 0;
    while (x < size) {
      if (matrix[y][x] === 1) {
        const start = x;
        while (x < size && matrix[y][x] === 1) x += 1;
        runs.push({ start, len: x - start });
      } else {
        x += 1;
      }
    }
    rows.push(runs);
  }
  return rows;
}

export default function CampusQrCard({
  value,
  code,
  title = 'CAMPUSMATE PASS',
  subtitle = 'สแกนรับ Plus ฟรี 1 วัน',
  badgeText = 'VIP PASS',
  qrSize = 196,
}) {
  const [copiedCode, setCopiedCode] = useState(false);

  const qr = useMemo(() => {
    const scanValue = buildCampusQrScanValue(value) || value;
    try {
      const { size, matrix } = generateQrMatrix(scanValue);
      const cell = Math.max(2, Math.floor(qrSize / (size + 8)));
      return {
        size,
        cell,
        boardSize: cell * size,
        quietPad: cell * 3,
        rows: buildRleRows(matrix, size),
      };
    } catch {
      try {
        const { size, matrix } = generateQrMatrix(value);
        const cell = Math.max(2, Math.floor(qrSize / (size + 8)));
        return {
          size,
          cell,
          boardSize: cell * size,
          quietPad: cell * 3,
          rows: buildRleRows(matrix, size),
        };
      } catch {
        return null;
      }
    }
  }, [value, qrSize]);

  if (!qr) return null;

  const handleCopyCode = async () => {
    try {
      await Clipboard.setStringAsync(code || value);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleShare = async () => {
    try {
      const shareUrl = buildCampusShareLink(value);
      await Share.share({
        title,
        message: `${subtitle}\nรหัส: ${code || ''}\n${shareUrl}`,
        url: shareUrl,
      });
    } catch {
      // Cancelled share
    }
  };

  return (
    <LinearGradient
      colors={['#FFFFFF', '#F8FAFC']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.cardContainer}
    >
      {/* Clean Header without Icon Background Box */}
      <View style={styles.passHeader}>
        <View style={styles.brandCopy}>
          <View style={styles.brandTitleRow}>
            <Ionicons name="sparkles" size={14} color="#4F46E5" />
            <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={styles.passBrandTitle}>
              {title}
            </Text>
          </View>
          <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={styles.passSubtitle}>
            {subtitle}
          </Text>
        </View>

        <View style={styles.vipChip}>
          <Text maxFontSizeMultiplier={1.05} numberOfLines={1} style={styles.vipChipText}>
            {badgeText}
          </Text>
        </View>
      </View>

      {/* Single Clean QR Canvas (No Double Nested Frame) */}
      <View style={[styles.qrVault, { padding: qr.quietPad }]}>
        <View style={{ width: qr.boardSize, height: qr.boardSize, backgroundColor: '#FFFFFF' }}>
          {qr.rows.map((runs, y) => (
            <View
              key={y}
              style={{ width: qr.boardSize, height: qr.cell, position: 'relative' }}
            >
              {runs.map((run) => (
                <View
                  key={run.start}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: run.start * qr.cell,
                    width: run.len * qr.cell,
                    height: qr.cell,
                    backgroundColor: '#0F172A',
                  }}
                />
              ))}
            </View>
          ))}
        </View>
      </View>

      {/* Clean Action Row: Code Copy + Share */}
      <View style={styles.actionsRow}>
        <Pressable
          onPress={handleCopyCode}
          style={({ pressed }) => [
            styles.cardActionBtn,
            styles.copyBtn,
            { opacity: pressed ? 0.78 : 1 },
          ]}
        >
          <Text maxFontSizeMultiplier={1.08} numberOfLines={1} style={styles.embossedCodeValue}>
            {copiedCode ? 'คัดลอกแล้ว' : code || 'คัดลอก'}
          </Text>
          <Ionicons
            name={copiedCode ? 'checkmark-circle' : 'copy-outline'}
            size={15}
            color={copiedCode ? '#059669' : '#4F46E5'}
          />
        </Pressable>

        <Pressable
          onPress={handleShare}
          style={({ pressed }) => [
            styles.cardActionBtn,
            styles.shareBtn,
            { opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Ionicons name="share-social-outline" size={15} color="#FFFFFF" />
          <Text maxFontSizeMultiplier={1.08} numberOfLines={1} style={styles.shareBtnText}>
            แชร์คิวอาร์
          </Text>
        </Pressable>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
  },
  passHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  passBrandTitle: {
    color: '#4F46E5',
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  passSubtitle: {
    color: '#0F172A',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
  },
  vipChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#EEF2FF',
  },
  vipChipText: {
    color: '#4338CA',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '800',
  },
  qrVault: {
    marginTop: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  embossedCodeValue: {
    color: '#0F172A',
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '800',
    letterSpacing: 1.2,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    marginTop: 14,
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  cardActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
  },
  copyBtn: {
    backgroundColor: '#F1F5F9',
  },
  shareBtn: {
    backgroundColor: '#4F46E5',
  },
  shareBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '800',
  },
});
