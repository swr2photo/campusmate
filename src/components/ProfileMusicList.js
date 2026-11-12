import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Text from './AppText';
import CachedImage from './CachedImage';
import FeatureIcon from './FeatureIcon';
import TrackPreviewButton from './TrackPreviewButton';
import { useTheme } from '../theme';
import { getUniqueProfileTracks } from '../utils/discoveryPresentation';

export default function ProfileMusicList({ tracks, myTracks = [], isAdminProfile = false, themePalette }) {
  const { colors } = useTheme();
  const accent = isAdminProfile ? colors.danger : colors.ink;
  const unique = useMemo(() => getUniqueProfileTracks(tracks), [tracks]);
  const shared = new Set(myTracks.map(track => track?.id).filter(Boolean));
  if (!unique.length) return null;
  return <View style={styles.list}>
    {unique.map(track => (
      <MusicRow
        key={track.id}
        accent={accent}
        isAdminProfile={isAdminProfile}
        themePalette={themePalette}
        track={track}
        shared={shared.has(track.id)}
      />
    ))}
  </View>;
}

function MusicRow({ track, shared, accent, isAdminProfile, themePalette }) {
  const { colors } = useTheme();
  const [playback, setPlayback] = useState({ active: false, loading: false, error: '' });
  return <View style={[styles.row, { backgroundColor: colors.card, borderColor: themePalette?.cardBorder || colors.line }]}>
    {themePalette?.cardBg ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: themePalette.cardBg }]} /> : null}
    {track.albumArt ? (
      <CachedImage
        pointerEvents="none"
        source={{ uri: track.albumArt }}
        contentFit="cover"
        blurRadius={28}
        style={styles.rowBackground}
      />
    ) : null}
    <View style={styles.top}>
      <View style={styles.artBox}>
        {track.albumArt ? (
          <CachedImage source={{ uri: track.albumArt }} contentFit="cover" style={styles.art} />
        ) : (
          <View style={styles.artPlaceholder}>
            <FeatureIcon name="music.note" color={accent} size={22} />
          </View>
        )}
      </View>
      <View style={styles.detailBox}>
        <View style={styles.meta}>
          <Text numberOfLines={1} style={{ color: colors.ink, fontSize: 16, fontWeight: '700' }}>{track.name}</Text>
          <Text numberOfLines={1} style={{ color: colors.inkMuted, fontSize: 13 }}>{track.artists || 'ไม่ระบุศิลปิน'}</Text>
          {shared ? <Text numberOfLines={1} style={{ color: accent, fontSize: 13, fontWeight: '700' }}>ชอบเหมือนกัน</Text> : null}
        </View>
      </View>
      <View style={styles.actionBox}>
        <TrackPreviewButton
          track={track}
          size={36}
          backgroundColor={isAdminProfile ? colors.danger : colors.primary}
          color={colors.onPrimary}
          onStatusChange={setPlayback}
        />
      </View>
    </View>
    {playback.error ? (
      <Text accessibilityLiveRegion="polite" style={{ color: colors.danger, fontSize: 13 }}>{playback.error}</Text>
    ) : null}
  </View>;
}

const styles = StyleSheet.create({
  list: { width: '100%', gap: 12 },
  row: {
    borderWidth: 1,
    borderRadius: 18,
    elevation: 2,
    overflow: 'hidden',
    padding: 10,
    gap: 6,
    position: 'relative',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  rowBackground: { ...StyleSheet.absoluteFillObject, opacity: 0.25 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  artBox: {},
  meta: { flex: 1, minWidth: 0, gap: 3 },
  detailBox: { flex: 1, minWidth: 0, paddingHorizontal: 2, paddingVertical: 2 },
  actionBox: { alignItems: 'center', justifyContent: 'center', minHeight: 36, minWidth: 36 },
  art: { height: 52, width: 52, borderRadius: 7 },
  artPlaceholder: { alignItems: 'center', backgroundColor: 'rgba(127,127,127,0.12)', borderRadius: 7, height: 52, justifyContent: 'center', width: 52 },
});
