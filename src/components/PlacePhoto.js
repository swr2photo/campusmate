import { Pressable } from './NativePressable';
import Text from './AppText';
import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Image from './CachedImage';
import FeatureIcon from './FeatureIcon';
import { categoryMeta } from './activities/categories';
import { getSpotCampusLabel } from '../utils/placeDetails';
import { useAppFeed } from '../context/AppContext';
import { useTheme } from '../theme';

function hexToRgba(hex, alpha) {
  if (typeof hex !== 'string' || !hex.startsWith('#') || hex.length !== 7) {
    return null;
  }
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function PlacePhoto({
  spot,
  style,
  contentFit = 'cover',
  showCredit = true,
  fullSize = false,
  recyclingKey,
  transition,
}) {
  const { colors, isDark } = useTheme();
  const { campusSpots = [] } = useAppFeed();
  const current = campusSpots.find((entry) => entry.id === spot?.id) || spot;
  const photo = current?.placePhoto;
  const uri = fullSize ? (photo?.url || photo?.thumbnailUrl) : (photo?.thumbnailUrl || photo?.url);
  const mediaTransform = fullSize ? { preset: 'place_full' } : { preset: 'place_thumb' };

  const [failedUri, setFailedUri] = useState(null);
  const [retry, setRetry] = useState(0);
  const [layout, setLayout] = useState({ width: 0, height: 0 });

  useEffect(() => {
    setFailedUri(null);
  }, [uri]);

  const hasPhoto = Boolean(uri && failedUri !== uri);

  if (hasPhoto) {
    return (
      <View style={[styles.container, { backgroundColor: colors.surfaceRaised }, style]}>
        <Image
          key={`${uri}:${retry}`}
          imageIdentity={`place:${current?.id || 'spot'}`}
          source={{ uri }}
          mediaTransform={mediaTransform}
          contentFit={contentFit}
          style={StyleSheet.absoluteFill}
          onLoad={() => setFailedUri(null)}
          onError={() => setFailedUri(uri)}
          recyclingKey={recyclingKey}
          transition={transition}
        />
        {showCredit && photo?.credit ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={`เครดิตภาพ ${photo.credit} ${photo.license || ''}`}
            onPress={() => {
              if (/^https:\/\//.test(photo.sourceUrl || '')) {
                void Linking.openURL(photo.sourceUrl).catch(() => {});
              }
            }}
            style={styles.credit}
          >
            <Text numberOfLines={1} style={styles.creditText}>
              ภาพ: {photo.credit}{photo.license ? ` · ${photo.license}` : ''}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  // Fallback: If no photo is configured or photo failed to load, display category icon
  const meta = categoryMeta(current?.category);
  const campusLabel = getSpotCampusLabel(current);
  const iconName = meta.icon || 'mappin.circle.fill';
  const iconColor = meta.color || colors.primary;

  const flatStyle = StyleSheet.flatten(style);
  const explicitDim = typeof flatStyle?.height === 'number'
    ? flatStyle.height
    : (typeof flatStyle?.width === 'number' ? flatStyle.width : 0);
  const activeDim = Math.min(layout.width || 0, layout.height || 0) || explicitDim || 56;

  let badgeSize = 36;
  let iconSize = 20;

  if (activeDim >= 140) {
    badgeSize = 64;
    iconSize = 32;
  } else if (activeDim >= 70) {
    badgeSize = 48;
    iconSize = 24;
  } else if (activeDim <= 48) {
    badgeSize = 30;
    iconSize = 16;
  }

  const placeholderBg = hexToRgba(meta.color, isDark ? 0.12 : 0.08) || colors.surfaceRaised;
  const badgeBg = hexToRgba(meta.color, isDark ? 0.28 : 0.18) || (isDark ? 'rgba(255,255,255,0.12)' : colors.primarySoft);

  return (
    <View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== layout.width || height !== layout.height) {
          setLayout({ width, height });
        }
      }}
      style={[
        styles.container,
        { backgroundColor: placeholderBg },
        style,
      ]}
    >
      <View
        style={[
          styles.iconBadge,
          {
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            backgroundColor: badgeBg,
          },
        ]}
      >
        <FeatureIcon
          color={iconColor}
          name={iconName}
          size={iconSize}
        />
      </View>
      {activeDim >= 120 && campusLabel ? (
        <View style={[styles.uniBadge, { backgroundColor: isDark ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.85)' }]}>
          <FeatureIcon color={iconColor} name="building.columns.fill" size={11} />
          <Text numberOfLines={1} style={[styles.uniBadgeText, { color: isDark ? '#FFFFFF' : colors.ink }]}>
            {campusLabel}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBadge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  uniBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  uniBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  credit: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 3,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  creditText: { color: '#fff', fontSize: 9 },
});
