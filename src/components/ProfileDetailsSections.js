import React, { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import FeatureIcon from './FeatureIcon';
import ProfileMusicList from './ProfileMusicList';
import ProfileInterestCards from './ProfileInterestCards';
import SpotifyTasteMatchCard from './SpotifyTasteMatchCard';
import SpotifyTopArtistsView from './SpotifyTopArtistsView';
import { getActivityCategory } from '../data/activityCategories';
import { formatStudyYearLabel } from '../utils/studentId';
import { formatDistance } from '../utils/formatters';
import { getUniqueProfileTracks } from '../utils/discoveryPresentation';
import { radius, spacing, type } from '../theme';

/**
 * Neutral black/white palette: dark theme uses white text on black, light theme uses black text on white.
 */
export function getProfileThemePalette(isDark) {
  if (isDark) {
    return {
      sheetBg: '#000000',
      cardBg: 'rgba(255, 255, 255, 0.08)',
      cardBorder: 'rgba(255, 255, 255, 0.16)',
      bioCardBg: 'rgba(255, 255, 255, 0.10)',
      bioCardBorder: 'rgba(255, 255, 255, 0.20)',
      accent: '#FFFFFF',
      accentText: '#FFFFFF',
      accentSoft: 'rgba(255, 255, 255, 0.14)',
      chipBg: 'rgba(255, 255, 255, 0.12)',
      chipBorder: 'rgba(255, 255, 255, 0.20)',
      chipText: '#FFFFFF',
      iconBackdrop: 'rgba(255, 255, 255, 0.12)',
      titleText: '#FFFFFF',
      bodyText: 'rgba(255, 255, 255, 0.88)',
      mutedText: 'rgba(255, 255, 255, 0.60)',
      line: 'rgba(255, 255, 255, 0.16)',
      handleBar: 'rgba(255, 255, 255, 0.32)',
    };
  }

  return {
    sheetBg: '#FFFFFF',
    cardBg: 'rgba(0, 0, 0, 0.04)',
    cardBorder: 'rgba(0, 0, 0, 0.12)',
    bioCardBg: 'rgba(0, 0, 0, 0.05)',
    bioCardBorder: 'rgba(0, 0, 0, 0.14)',
    accent: '#000000',
    accentText: '#000000',
    accentSoft: 'rgba(0, 0, 0, 0.06)',
    chipBg: 'rgba(0, 0, 0, 0.06)',
    chipBorder: 'rgba(0, 0, 0, 0.14)',
    chipText: '#000000',
    iconBackdrop: 'rgba(0, 0, 0, 0.06)',
    titleText: '#000000',
    bodyText: 'rgba(0, 0, 0, 0.88)',
    mutedText: 'rgba(0, 0, 0, 0.55)',
    line: 'rgba(0, 0, 0, 0.10)',
    handleBar: 'rgba(0, 0, 0, 0.18)',
  };
}
/**
 * Single modular info item in the profile overview list.
 */
export function ProfileDetailItem({ icon, label, value, themePalette, colors, isDark, isLast = false }) {
  if (!value) return null;
  const isMulti = typeof value === 'string' && value.includes('\n');
  const accentColor = themePalette?.accent || (isDark ? '#F3F4F6' : colors?.accentText);
  const iconBackdrop = themePalette?.iconBackdrop || (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)');

  return (
    <View style={[styles.infoRow, isLast && styles.infoRowLast, isMulti && { alignItems: 'flex-start' }, themePalette?.line && { borderBottomColor: themePalette.line }]}>
      <View style={[styles.infoIcon, { backgroundColor: iconBackdrop, borderRadius: 14 }, isMulti && { marginTop: 0 }]}>
        <FeatureIcon color={accentColor} name={icon} size={15} />
      </View>
      <View style={styles.infoCopy}>
        <Text style={[styles.infoLabel, { color: themePalette?.mutedText || (isDark ? 'rgba(255,255,255,0.6)' : colors?.inkMuted) }]}>{label}</Text>
        <Text style={[styles.infoValue, { color: themePalette?.titleText || (isDark ? '#FFFFFF' : colors?.ink) }]}>{value}</Text>
      </View>
    </View>
  );
}

/**
 * 1. Profile Header Component: Title, subtitle, compatibility %, and toggle button.
 */
export function ProfileDetailsHeader({
  safeDisplayName,
  compatibilityDisplay,
  detailsExpanded,
  onToggleDetails,
  themePalette,
  colors,
  isDark,
  isFaceVerified,
}) {
  const accent = themePalette?.accent || colors?.primary;
  const titleColor = themePalette?.titleText || (isDark ? '#FFFFFF' : colors?.ink);
  const subtitleColor = themePalette?.mutedText || (isDark ? 'rgba(255,255,255,0.6)' : colors?.inkMuted);
  const compatBg = themePalette?.accentSoft || colors?.primarySoft;
  const compatText = themePalette?.accentText || colors?.accentText;

  return (
    <View style={styles.identityRow}>
      <View style={styles.identityCopy}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Text
            numberOfLines={2}
            style={[
              styles.title,
              safeDisplayName.length > 20 && { fontSize: 17, lineHeight: 22 },
              { color: titleColor, flexShrink: 1 },
            ]}
          >
            {safeDisplayName}
          </Text>
          {isFaceVerified ? (
            <FeatureIcon color="#38BDF8" name="checkmark.seal.fill" size={18} />
          ) : null}
        </View>
      </View>
      <View style={styles.identityRightRow}>
        {compatibilityDisplay !== null ? (
          <View style={[styles.compatibility, { backgroundColor: compatBg }]}>
            <Text style={[styles.compatibilityValue, { color: compatText }]}>{compatibilityDisplay}%</Text>
            <Text style={[styles.compatibilityLabel, { color: subtitleColor }]}>เข้ากันได้</Text>
          </View>
        ) : null}
        <Pressable
          accessibilityLabel={detailsExpanded ? 'ย่อรายละเอียดทั้งหมด' : 'แสดงรายละเอียดเต็ม'}
          accessibilityRole="button"
          accessibilityState={{ expanded: detailsExpanded }}
          onPress={onToggleDetails}
          style={({ pressed }) => [
            styles.fullDetailsPillButton,
            { backgroundColor: detailsExpanded ? (isDark ? 'rgba(255,255,255,0.1)' : colors?.surfaceRaised) : accent },
            pressed && styles.pressed,
          ]}
        >
          <FeatureIcon
            color={detailsExpanded ? titleColor : '#FFFFFF'}
            name={detailsExpanded ? 'chevron.up' : 'chevron.down'}
            size={15}
          />
          <Text
            style={[
              styles.fullDetailsPillText,
              { color: detailsExpanded ? titleColor : '#FFFFFF' },
            ]}
          >
            {detailsExpanded ? 'ย่อรายละเอียด' : 'ดูรายละเอียดทั้งหมด'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Solid translucent chips with white text, readable over a photo.
 * Shared by the discovery card and the full profile overview.
 */
export function CandidateProfileChips({ candidate, style, university, distance }) {
  const interests = [candidate?.interests, candidate?.activities].find((value) => Array.isArray(value) && value.length) || [];
  const activityLabel = interests.map((id) => getActivityCategory(id)?.shortLabel).filter(Boolean).slice(0, 2).join(' · ');
  const track = getUniqueProfileTracks(candidate?.favoriteTracks)[0];
  const chips = [
    university && { icon: 'building.columns.fill', label: university },
    Number.isFinite(distance) && { icon: 'location.circle.fill', label: formatDistance(distance) },
    candidate?.faculty && { icon: 'graduationcap.fill', label: `คณะ${candidate.faculty.replace(/^คณะ/, '')}` },
    candidate?.year && { icon: 'graduationcap.fill', label: formatStudyYearLabel(candidate.year) || candidate.year },
    candidate?.age && { icon: 'person.text.rectangle.fill', label: `${candidate.age} ปี` },
    activityLabel && { icon: 'figure.run', label: activityLabel },
    track && { icon: 'music.note', label: track.name },
  ].filter(Boolean);
  if (!chips.length) return null;
  return (
    <View pointerEvents="none" style={[styles.candidateChipRow, style]}>
      {chips.map((chip) => (
        <View key={chip.label} style={styles.candidateChip}>
          <FeatureIcon color="#FFFFFF" name={chip.icon} size={14} />
          <Text numberOfLines={1} style={styles.candidateChipLabel}>{chip.label}</Text>
        </View>
      ))}
    </View>
  );
}
/**
 * 3. Activities Section Component:
 * Renders activity tag pills in an organized section.
 */
export function ProfileActivitiesSection({ activityTags = [], activityGroups = [], themePalette, colors, isDark }) {
  if (!activityGroups.length && (!activityTags || activityTags.length === 0)) return null;
  const titleColor = themePalette?.titleText || (isDark ? '#FFFFFF' : colors?.ink);
  const chipBg = themePalette?.chipBg || (isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)');
  const chipText = themePalette?.chipText || (isDark ? '#FFFFFF' : colors?.ink);

  return (
    <View
      style={[
        styles.sectionCard,
        {
          backgroundColor: themePalette?.cardBg || (isDark ? '#18181B' : colors?.surface),
          borderColor: themePalette?.cardBorder || (isDark ? 'rgba(255,255,255,0.1)' : colors?.line),
          marginTop: spacing.md,
        },
      ]}
    >
      <View style={styles.sectionHeaderRow}>
        <FeatureIcon color={themePalette?.accent || colors?.accentText} name="figure.run" size={17} />
        <Text style={[styles.sectionCardTitle, { color: titleColor }]}>กิจกรรมที่ชอบ</Text>
      </View>
      {activityGroups.length ? activityGroups.map((group) => (
        <View key={`activity-group-${group.id}`} style={styles.activityGroup}>
          <View style={styles.activityGroupHeader}>
            <FeatureIcon color={themePalette?.accent || colors?.accentText} name={group.symbol} size={14} />
            <Text style={[styles.activityGroupTitle, { color: titleColor }]}>{group.label}</Text>
          </View>
          {group.chips.length ? (
            <View style={styles.tagRow}>
              {group.chips.map((chip, idx) => (
                <View key={`${group.id}-${idx}`} style={[styles.tagChip, { backgroundColor: chipBg }]}>
                  <Text style={[styles.tagChipText, { color: chipText }]}>{chip}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      )) : (
        <View style={styles.tagRow}>
          {activityTags.map((tag, idx) => (
            <View key={`activity-${idx}`} style={[styles.tagChip, { backgroundColor: chipBg }]}>
              <Text style={[styles.tagChipText, { color: chipText }]}>{tag}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/**
 * 4. Bio Section Component:
 * Clean card with bio intro, quote icon, and collapsible text toggle.
 */
export function ProfileBioSection({ bio, expanded, onToggleExpanded, themePalette, colors, isDark }) {
  if (!bio) return null;

  return (
    <View
      style={[
        styles.sectionCard,
        {
          backgroundColor: themePalette?.bioCardBg || (isDark ? '#18181B' : colors?.surface),
          borderColor: themePalette?.bioCardBorder || (isDark ? 'rgba(255,255,255,0.1)' : colors?.line),
          marginTop: spacing.md,
        },
      ]}
    >
      <View style={styles.sectionHeaderRow}>
        <FeatureIcon color={themePalette?.accent || colors?.accentText} name="text.quote" size={17} />
        <Text style={[styles.sectionCardTitle, { color: themePalette?.titleText || (isDark ? '#FFFFFF' : colors?.ink) }]}>แนะนำตัว</Text>
      </View>
      <Text numberOfLines={expanded ? undefined : 3} style={[styles.bioText, { color: themePalette?.bodyText || (isDark ? 'rgba(255,255,255,0.85)' : colors?.inkMuted) }]}>
        {bio}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={onToggleExpanded}
        style={styles.bioToggleBtn}
      >
        <Text style={[styles.bioToggleText, { color: themePalette?.accentText || (isDark ? '#FFFFFF' : colors?.accentText) }]}>
          {expanded ? 'ย่อคำแนะนำตัว' : 'อ่านคำแนะนำตัวทั้งหมด'}
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * 5. Music Section Component:
 * Encapsulates Spotify taste match, top artists, and favorite tracks list.
 */
export function ProfileMusicSection({
  candidate,
  safeDisplayName,
  tasteMatch,
  candidateTracks = [],
  myFavoriteTracks = [],
  themePalette,
}) {
  const hasMusic = tasteMatch?.hasMatch
    || candidateTracks.length > 0
    || (Array.isArray(candidate?.spotifyTopArtists) && candidate.spotifyTopArtists.length > 0);

  if (!hasMusic) return null;

  return (
    <View style={{ marginTop: spacing.md }}>
      {tasteMatch && (tasteMatch.hasMatch || candidateTracks.length > 0 || (Array.isArray(candidate?.spotifyTopArtists) && candidate.spotifyTopArtists.length > 0)) ? (
        <SpotifyTasteMatchCard
          matchResult={tasteMatch}
          peerName={safeDisplayName}
        />
      ) : null}

      {Array.isArray(candidate?.spotifyTopArtists) && candidate.spotifyTopArtists.length > 0 ? (
        <View style={{ marginVertical: 6 }}>
          <SpotifyTopArtistsView
            artists={candidate.spotifyTopArtists}
            title={`ศิลปินที่ ${safeDisplayName} ฟังบ่อย`}
          />
        </View>
      ) : null}

      <ProfileMusicList tracks={candidateTracks} myTracks={myFavoriteTracks} themePalette={themePalette} />
    </View>
  );
}

/**
 * Master Profile Details Component:
 * Stitches together the modular list components for the full profile view.
 */
export function ProfileDetailsList({
  candidate,
  safeDisplayName,
  university,
  compatibilityDisplay,
  detailsExpanded,
  onToggleDetails,
  bioExpanded,
  onToggleBio,
  activityTags = [],
  activityGroups = [],
  extraInterests = [],
  safeDistance,
  tasteMatch,
  candidateTracks = [],
  myFavoriteTracks = [],
  colors,
  isDark,
}) {
  const themePalette = useMemo(() => getProfileThemePalette(isDark), [isDark]);

  const matchReasons = (Array.isArray(candidate?.matchReasons) ? candidate.matchReasons : [])
    .filter((reason) => typeof reason === 'string' && reason.trim() && !reason.startsWith('ว่างตรงกัน'))
    .slice(0, 3);

  const hasDetails = Boolean(
    university
    || candidate?.faculty
    || candidate?.year
    || candidate?.age
    || candidate?.gender
    || safeDistance != null
    || matchReasons.length
    || extraInterests.length
    || activityTags.length
    || candidate?.bio
  );

  return (
    <View style={[styles.body, { backgroundColor: themePalette.sheetBg }]}>
      {/* Top grabber handle indicator */}
      <View style={[styles.sheetHandleBar, { backgroundColor: themePalette.handleBar }]} />
      {/* 1. Header with Name & Expand/Collapse */}
      <ProfileDetailsHeader
        colors={colors}
        compatibilityDisplay={compatibilityDisplay}
        detailsExpanded={detailsExpanded}
        onToggleDetails={onToggleDetails}
        safeDisplayName={safeDisplayName}
        isDark={isDark}
        isFaceVerified={candidate?.isFaceVerified === true}
        themePalette={themePalette}
      />

      {/* 2. Profile chips: faculty, year, age, activities, favourite track */}
      <CandidateProfileChips candidate={candidate} distance={safeDistance} style={styles.overviewChips} university={university} />

      {/* 3. Activities List Component */}
      <ProfileActivitiesSection
        activityGroups={activityGroups}
        activityTags={activityTags}
        colors={colors}
        isDark={isDark}
        themePalette={themePalette}
      />

      {/* 4. Bio Section Component */}
      <ProfileBioSection
        bio={candidate?.bio}
        colors={colors}
        expanded={bioExpanded}
        onToggleExpanded={onToggleBio}
        isDark={isDark}
        themePalette={themePalette}
      />

      {/* 5. Interest Cards Component */}
      <ProfileInterestCards cards={candidate?.interestCards} themePalette={themePalette} />

      {/* 6. Music / Spotify Section Component */}
      <ProfileMusicSection
        candidate={candidate}
        candidateTracks={candidateTracks}
        myFavoriteTracks={myFavoriteTracks}
        safeDisplayName={safeDisplayName}
        tasteMatch={tasteMatch}
        themePalette={themePalette}
      />

      {!hasDetails ? (
        <View style={[styles.privacyNotice, { backgroundColor: themePalette.cardBg, borderColor: themePalette.cardBorder, borderWidth: 1 }]}>
          <FeatureIcon color={themePalette.accent} name="eye.slash.fill" size={18} />
          <Text style={[styles.privacyNoticeText, { color: themePalette.mutedText }]}>ยังไม่มีรายละเอียดเพิ่มเติม</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sheetHandleBar: {
    alignSelf: 'center',
    borderRadius: 3,
    height: 4,
    marginBottom: 14,
    marginTop: -10,
    width: 40,
  },
  body: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    marginTop: 0,
    paddingBottom: 40,
    paddingHorizontal: 20,
    paddingTop: 24,
    width: '100%',
  },
  identityRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  identityCopy: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  identityRightRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  fullDetailsPillButton: {
    alignItems: 'center',
    borderRadius: radius.pill,
    flexDirection: 'row',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  fullDetailsPillText: {
    fontSize: 13,
    fontWeight: '800',
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: type.caption,
    marginTop: 4,
  },
  compatibility: {
    alignItems: 'center',
    borderRadius: radius.pill,
    minWidth: 64,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  compatibilityValue: {
    fontSize: 15,
    fontWeight: '900',
  },
  compatibilityLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  sectionCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  sectionHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  sectionCardTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  infoRow: {
    alignItems: 'center',
    borderBottomColor: 'rgba(150,150,150,0.15)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    paddingVertical: 10,
  },
  infoRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 2,
  },
  infoIcon: {
    alignItems: 'center',
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  infoCopy: {
    flex: 1,
    marginLeft: spacing.md,
  },
  infoLabel: {
    color: '#8E8E93',
    fontSize: 11,
    fontWeight: '700',
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  candidateChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  candidateChip: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 99, flexDirection: 'row', gap: 6, maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 6 },
  candidateChipLabel: { color: '#FFFFFF', flexShrink: 1, fontSize: 13, fontWeight: '600' },
  overviewChips: { paddingHorizontal: 4 },
  tagChip: {
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tagChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  activityGroup: { gap: 6, marginTop: 8 },
  activityGroupHeader: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  activityGroupTitle: { fontSize: 13, fontWeight: '800' },
  bioText: {
    fontSize: 14,
    lineHeight: 21,
    marginTop: 4,
  },
  bioToggleBtn: {
    minHeight: 36,
    justifyContent: 'center',
    marginTop: 4,
  },
  bioToggleText: {
    fontSize: 13,
    fontWeight: '700',
  },
  privacyNotice: {
    alignItems: 'center',
    borderRadius: 16,
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
    padding: spacing.md,
  },
  privacyNoticeText: {
    flex: 1,
    fontSize: type.caption,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.85,
  },
});
