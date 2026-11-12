import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { Image } from 'expo-image';
import Text from '../AppText';
import FeatureIcon from '../FeatureIcon';
import SpotifyMiniPlayer from './SpotifyMiniPlayer';

const UNIFIED_ICON_COLOR = '#FFFFFF';
const UNIFIED_BORDER_COLOR = 'transparent';
const UNIFIED_CHIP_BG = 'rgba(0, 0, 0, 0.35)';

const INFO_CHIP_TONES = {
  faculty: { color: UNIFIED_ICON_COLOR, border: UNIFIED_BORDER_COLOR, icon: 'graduationcap.fill' },
  university: { color: UNIFIED_ICON_COLOR, border: UNIFIED_BORDER_COLOR, icon: 'building.columns.fill' },
  year: { color: UNIFIED_ICON_COLOR, border: UNIFIED_BORDER_COLOR, icon: 'clock.fill' },
  distance: { color: UNIFIED_ICON_COLOR, border: UNIFIED_BORDER_COLOR, icon: 'mappin.and.ellipse' },
  activity: { color: UNIFIED_ICON_COLOR, border: UNIFIED_BORDER_COLOR, icon: 'figure.run' },
  interest: { color: UNIFIED_ICON_COLOR, border: UNIFIED_BORDER_COLOR, icon: 'heart.fill' },
};

const defaultStyles = {
  container: { gap: 8, marginTop: 6 },
  about: { color: 'rgba(255,255,255,0.92)', fontSize: 13, lineHeight: 18, textShadowColor: 'rgba(0, 0, 0, 0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  coverRow: { flexDirection: 'row', gap: 6 },
  cover: { borderRadius: 10, height: 52, width: 52 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: UNIFIED_CHIP_BG },
  chipText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600', flexShrink: 1 },
  cardTitle: { color: 'rgba(255,255,255,0.92)', fontSize: 12, fontWeight: '800', textShadowColor: 'rgba(0, 0, 0, 0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  music: { marginTop: 4 },
};

// Shows the info group for the photo on screen; it fades and lifts in on each photo change.
export default function PhotoInfoSwitcher({ slots, group, styles = defaultStyles }) {
  const reveal = useRef(new Animated.Value(1)).current;
  const isFirstGroup = useRef(true);
  useEffect(() => {
    if (isFirstGroup.current) { isFirstGroup.current = false; return; }
    reveal.setValue(0);
    Animated.timing(reveal, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [group, reveal]);
  const motion = { opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] };
  return (
    <Animated.View style={[styles.container, motion]}>
      {slots.map(slot => {
        if (slot.key === 'music') return <SpotifyMiniPlayer key={slot.key} track={slot.track} style={styles.music} />;
        if (slot.key === 'about') return <Text key={slot.key} numberOfLines={2} style={styles.about}>{slot.text}</Text>;
        return (
          <React.Fragment key={slot.key}>
            {slot.title ? <Text numberOfLines={1} style={styles.cardTitle}>{slot.title}</Text> : null}
            {slot.covers?.length ? (
              <View style={styles.coverRow}>
                {slot.covers.map(cover => (
                  <Image key={cover.id} accessibilityLabel={cover.title} cachePolicy="memory-disk" contentFit="cover" source={{ uri: cover.imageUrl }} style={styles.cover} transition={0} />
                ))}
              </View>
            ) : null}
            <View style={styles.chipRow}>
              {slot.chips.map(chip => {
                const tone = INFO_CHIP_TONES[chip.tone] || { color: UNIFIED_ICON_COLOR, border: UNIFIED_BORDER_COLOR, icon: 'tag.fill' };
                return (
                  <View key={`${chip.tone}-${chip.text}`} style={[styles.chip, { borderColor: tone.border }]}>
                    <FeatureIcon color={tone.color} name={tone.icon} size={10} />
                    <Text numberOfLines={1} style={styles.chipText}>{chip.text}</Text>
                  </View>
                );
              })}
            </View>
          </React.Fragment>
        );
      })}
    </Animated.View>
  );
}