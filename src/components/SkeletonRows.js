import React from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '../theme';
import { SkeletonBox } from './LikesSkeleton';

export function SkeletonRows({ count = 5, avatarSize = 48, label = 'กำลังโหลด' }) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={styles.rows}>
      {Array.from({ length: count }).map((_, index) => (
        <View key={index} style={styles.row}>
          <SkeletonBox width={avatarSize} height={avatarSize} borderRadius={avatarSize / 2} />
          <View style={styles.copy}>
            <SkeletonBox width={index % 2 ? '55%' : '70%'} height={16} borderRadius={5} />
            <SkeletonBox width="85%" height={13} borderRadius={4} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function SkeletonTiles({ columns = 3, count = 9, gap = 2, label = 'กำลังโหลด' }) {
  const size = `${(100 - gap * (columns - 1)) / columns}%`;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={[styles.tiles, { gap }]}>
      {Array.from({ length: count }).map((_, index) => (
        <View key={index} style={{ width: size, aspectRatio: 1 }}>
          <SkeletonBox width="100%" height="100%" borderRadius={radius.sm} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: {
    gap: spacing.md,
    padding: spacing.md,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
  },
  copy: {
    flex: 1,
    gap: 8,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});