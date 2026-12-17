import { Pressable } from '../components/NativePressable';
import NativeAnimatedCard from '../components/NativeAnimatedCard';
import { withTimeout } from '../utils/withTimeout';
import {
  noteProfileOpened,
  noteSwipeDismiss,
  rewindEligibleProfileId,
  subscribeRewindEligibility,
} from '../utils/rewindEligibility';
import ProfileSafetyActions from '../components/ProfileSafetyActions';
import ProfileMusicList from '../components/ProfileMusicList';
import ProfileInterestCards from '../components/ProfileInterestCards';
import GreetingComposerSheet from '../components/GreetingComposerSheet';
import { createGreetingDraft, takeGreetingFor } from '../services/greetingMessage.mjs';
import Text from '../components/AppText';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Linking, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  Easing,
  Extrapolation,
  ReduceMotion,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Image from '../components/CachedImage';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { GlassIconButton as AndroidGlassIconButton } from '../components/GlassStackHeader';
import * as Haptics from 'expo-haptics';
import { doc, onSnapshot } from 'firebase/firestore';
import { requireFirebase } from '../services/dbService';
import { secureDiscoveryConfigured, subscribeSecureProfile } from '../services/secureDiscoveryService';
import {
  getPublicProfile,
  isProfileReadyForDiscovery,
  mergeProfileRecords,
  normalizeProfileRecord,
  toSafePublicProfile,
} from '../services/firestoreService';
import { useAppActions, useAppConversations, useAppFeed, useAppProfile } from '../context/AppContext';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import FeatureIcon from '../components/FeatureIcon';
import ProfilePhotoCarousel from '../components/ProfilePhotoCarousel';
import PhotoInfoSwitcher from '../components/discovery/PhotoInfoSwitcher';
import SwipeDecisionActionBar, { SWIPE_COMMIT_THRESHOLD } from '../components/discovery/SwipeDecisionActionBar';
import SpotifyTasteMatchCard from '../components/SpotifyTasteMatchCard';
import SpotifyTopArtistsView from '../components/SpotifyTopArtistsView';
import { calculateMusicTasteMatch } from '../services/spotifyAuthService';
import { getDiscoveryInfoForPhoto, getDiscoveryInfoSections, getDiscoveryInfoSlots, getDiscoverySummary, getProfilePhotos, getProfileUniversityLabel } from '../utils/discoveryPresentation';
import { ProfileDetailsList } from '../components/ProfileDetailsSections';
import { getImageRequestUri, useProfileImagePrefetch } from '../utils/useRemoteImage';
import { formatDistance, formatReadableDate, genderLabel, getActivityLabel } from '../utils/formatters';
import { describeActivityDetails, getActivityCategory } from '../data/activityCategories';
import { radius, spacing, type, useTheme } from '../theme';
import { project } from '../utils/motion';
import AnalyticsManager from '../services/analyticsManager';

function interestTagsBeyondActivities(candidate, activityTags) {
  const shown = new Set((activityTags || []).map((tag) => String(tag).trim().toLowerCase()));
  const activityIds = new Set([
    ...safeStringList(candidate?.activities),
    ...(Array.isArray(candidate?.activity) ? safeStringList(candidate.activity) : [displayText(candidate?.activity)].filter(Boolean)),
  ]);
  return Array.from(new Set([
    ...safeStringList(candidate?.tags),
    ...safeStringList(candidate?.interests),
  ])).filter((tag) => {
    const key = tag.trim().toLowerCase();
    if (!key || activityIds.has(key) || shown.has(key)) return false;
    const category = getActivityCategory(key);
    return !category || !shown.has(category.label.trim().toLowerCase());
  });
}

const { height: screenHeight, width: screenWidth } = Dimensions.get('window');
const actionButtonWidth = 96;
const actionSideInset = 32;

function mergeCandidateProfiles(...lists) {
  const byId = new Map();
  lists.forEach((list) => {
    const items = Array.isArray(list) ? list : [list];
    items.forEach((item) => {
      if (!item?.id) return;
      byId.set(item.id, mergeProfileRecords(byId.get(item.id), item));
    });
  });
  return Array.from(byId.values());
}

function displayText(value) {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  return '';
}

function safeStringList(value) {
  return Array.isArray(value) ? value.map(displayText).filter(Boolean) : [];
}

function hasCorruptMarker(value) {
  return typeof value === 'string' && value.includes('???');
}

function InfoList({ children, styles }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.infoList}>
      {items.map((child, index) => (
        <React.Fragment key={child.key || `info-${index}`}>
          {React.cloneElement(child, { isLast: index === items.length - 1 })}
        </React.Fragment>
      ))}
    </View>
  );
}

function InfoRow({ icon, label, value, colors, styles, isLast = false }) {
  const isMulti = typeof value === 'string' && value.includes('\n');
  return (
    <View style={[styles.infoRow, isLast && styles.infoRowLast, isMulti && { alignItems: 'flex-start' }]}>
      <View style={[styles.infoIcon, isMulti && { marginTop: 0 }]}>
        <FeatureIcon color={colors.accentText} name={icon} size={18} />
      </View>
      <View style={styles.infoCopy}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={[styles.infoValue, isMulti && { lineHeight: 22 }]}>{value || 'ไม่ระบุ'}</Text>
      </View>
    </View>
  );
}

function openSpotifyUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return;
  Linking.openURL(url.trim()).catch(() => {});
}

function PhotoSpotlightBackdrop({ uri }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#121214', overflow: 'hidden' }]}>
      <Image source={{ uri }} contentFit="cover" blurRadius={40} accessible={false} style={StyleSheet.absoluteFill} />
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(14,14,16,0.6)', 'rgba(14,14,16,0.25)', 'rgba(14,14,16,0.6)']}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

export function ProfileCardView({
  candidate,
  cardHeight,
  fullScreen = false,
  onDetailsExpandedChange,
  colors,
  insets,
  isDark,
  isMatched = false,
  isUnderCard = false,
  isViewOnly = false,
  myFavoriteTracks = [],
  myProfile = null,
  styles,
  openDetailsRequest = 0,
  swipeCoral = null,
  swipeX = null,
}) {
  const reducedMotion = useReducedMotion();
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [activePhotoUri, setActivePhotoUri] = useState(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const { width: photoWidth, height: photoHeight } = useWindowDimensions();
  const isCompactHero = isViewOnly || detailsExpanded;
  const spotlight = false;
  const photoInset = 0;
  const photoTop = 0;
  const photoFrameHeight = Math.round(photoWidth * 4 / 3);
  const photoBottomGap = 0;
  const heroHeight = detailsExpanded
    ? photoFrameHeight
    : (cardHeight || Math.round(Math.max(340, photoHeight - (insets?.top || 0) - (insets?.bottom || 0) - 20)));
  const detailsTopInset = fullScreen ? (insets?.top || 0) + 80 : 72;
  const allTags = useMemo(() => {
    if (!candidate) return [];
    return Array.from(new Set([
      ...safeStringList(candidate.tags),
      ...safeStringList(candidate.interests),
    ]));
  }, [candidate]);

  const candidateTracks = useMemo(() => (
    Array.isArray(candidate?.favoriteTracks)
      ? candidate.favoriteTracks.filter((track) => track && typeof track === 'object' && track.id && track.name)
      : []
  ), [candidate]);

  const tasteMatch = useMemo(() => {
    if (!candidate || !myProfile) return null;
    return calculateMusicTasteMatch(myProfile, candidate);
  }, [candidate, myProfile]);

  const activityDisplay = useMemo(() => {
    if (!candidate) return '';
    const activity = Array.isArray(candidate.activity)
      ? safeStringList(candidate.activity)
      : displayText(candidate.activity);
    const activityLabel = displayText(candidate.activityLabel);
    const activities = safeStringList(candidate.activities);
    return displayText(getActivityLabel(activity, activityLabel, activities));
  }, [candidate]);

  const { campus } = useAppFeed();
  const candidateUniversity = getProfileUniversityLabel(candidate, campus);
  const displayName = candidate?.nickname || candidate?.name || 'ผู้ใช้ CampusMate';
  const safeDisplayName = displayText(displayName) || 'ผู้ใช้ CampusMate';
  const shortDisplayName = Array.from(safeDisplayName).length > 8 ? Array.from(safeDisplayName).slice(0, 8).join('') + '...' : safeDisplayName;
  const ageDisplay = displayText(candidate?.age);
  const genderDisplay = displayText(candidate?.gender);
  const facultyDisplay = displayText(candidate?.faculty);
  const yearDisplay = displayText(candidate?.year);
  const skillDisplay = displayText(candidate?.skill);
  const activityDetailRows = useMemo(
    () => describeActivityDetails(candidate?.activityDetails, safeStringList(candidate?.activities)),
    [candidate]
  );
  // The running row already spells out the pace; only fall back to the
  // legacy column when there is no structured detail for it.
  const paceDisplay = activityDetailRows.some((row) => row.id === 'running') ? '' : displayText(candidate?.pace);
  const activityTags = useMemo(() => {
    const candidateToUse = typeof candidate !== 'undefined' ? candidate : null;
    if (!candidateToUse) return [];
    const tags = [];
    const act = Array.isArray(candidateToUse.activity)
      ? safeStringList(candidateToUse.activity)
      : displayText(candidateToUse.activity);
    const actLabel = displayText(candidateToUse.activityLabel);
    const acts = safeStringList(candidateToUse.activities);
    const mainLabels = getActivityLabel(act, actLabel, acts);

    if (mainLabels) {
      tags.push(...mainLabels.split(',').map(s => s.trim()).filter(Boolean));
    }

    if (typeof activityDetailRows !== 'undefined' && Array.isArray(activityDetailRows)) {
      activityDetailRows.forEach(row => {
        if (!tags.includes(row.label)) {
           tags.push(row.label);
        }
        if (Array.isArray(row.lines)) {
          row.lines.forEach(line => {
             if (!tags.includes(line)) tags.push(line);
          });
        }
      });
    }

    if (typeof skillDisplay !== 'undefined' && skillDisplay && !tags.includes(skillDisplay)) tags.push(`ระดับ: ${skillDisplay}`);
    if (typeof paceDisplay !== 'undefined' && paceDisplay && !tags.includes(paceDisplay)) tags.push(`เพซ: ${paceDisplay}`);

    return Array.from(new Set(tags));
  }, [candidate, typeof activityDetailRows !== 'undefined' ? activityDetailRows : [], typeof skillDisplay !== 'undefined' ? skillDisplay : '', typeof paceDisplay !== 'undefined' ? paceDisplay : '']);

  const activityGroups = useMemo(() => {
    const rowsById = new Map(activityDetailRows.map((row) => [row.id, row]));
    const groups = [];
    safeStringList(candidate?.activities).forEach((id) => {
      const category = getActivityCategory(id);
      if (!category) return;
      const row = rowsById.get(id);
      if (row) groups.push({ id, label: category.label, symbol: category.symbol, color: category.color, chips: row.lines });
      else groups.push({ id, label: category.label, symbol: category.symbol, color: category.color, chips: [] });
    });
    if (paceDisplay) groups.push({ id: 'pace', label: 'เพซ', symbol: 'speedometer', color: colors.accentText, chips: [paceDisplay] });
    if (skillDisplay) groups.push({ id: 'skill', label: 'ระดับ', symbol: 'chart.bar.fill', color: colors.accentText, chips: [skillDisplay] });
    return groups;
  }, [activityDetailRows, candidate, colors.accentText, paceDisplay, skillDisplay]);

  const extraInterestTags = useMemo(
    () => interestTagsBeyondActivities(candidate, activityTags),
    [activityTags, candidate],
  );
  const distanceValue = candidate?.distance == null
    ? null
    : (typeof candidate.distance === 'number' ? candidate.distance : Number(candidate.distance));
  const safeDistance = Number.isFinite(distanceValue) ? distanceValue : null;
  const bioDisplay = displayText(candidate?.bio) || 'ยังไม่ได้เขียนคำแนะนำตัว';
  const compatibilityDisplay = getDiscoverySummary(candidate).score;
  const avatarColor = typeof candidate?.avatarColor === 'string' && candidate.avatarColor.trim()
    ? candidate.avatarColor
    : (isDark ? colors.surfaceRaised : '#E9EDF4');
  const hasVisibleDetails = Boolean(
    ageDisplay
    || genderDisplay
    || facultyDisplay
    || yearDisplay
    || activityTags.length
    || safeDistance != null
  );
  const remoteHeroImage = getImageRequestUri(candidate?.avatarUri, candidate?.avatarRevision);
  const scrollRef = useRef(null);
  const pendingDetailsScroll = useRef(null);
  useEffect(() => {
    setDetailsExpanded(false);
    onDetailsExpandedChange?.(false);
    pendingDetailsScroll.current = null;
    setBioExpanded(false);
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }, [candidate?.id]);

  const handleToggleDetails = useCallback(() => {
    const next = !detailsExpanded;
    // Always start from top so the user sees the photo and details naturally from the top
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
    pendingDetailsScroll.current = null;
    setDetailsExpanded(next);
    onDetailsExpandedChange?.(next);
    if (!next) setBioExpanded(false);
  }, [detailsExpanded, onDetailsExpandedChange]);

  const handledDetailsRequest = useRef(openDetailsRequest);
  useEffect(() => {
    if (openDetailsRequest === handledDetailsRequest.current) return;
    handledDetailsRequest.current = openDetailsRequest;
    if (isViewOnly || detailsExpanded) return;
    handleToggleDetails();
  }, [openDetailsRequest]);

  // Animated.ScrollView keeps the card + white shell on the same native transform tree
  // (plain ScrollView + elevation can leave the white card upright while content tilts).
  const Container = isUnderCard ? View : Animated.ScrollView;
  const containerProps = isUnderCard
    ? {
        pointerEvents: 'none',
        style: [
          styles.scrollContent,
          { paddingTop: 0, width: '100%' },
          (fullScreen || isCompactHero) && { maxWidth: '100%', alignSelf: 'stretch' },
        ],
      }
    : {
        ref: scrollRef,
        contentContainerStyle: [
          styles.scrollContent,
          { paddingTop: 0, paddingBottom: (detailsExpanded || isViewOnly) ? 140 : 0 },
          (fullScreen || isCompactHero) && { maxWidth: '100%', alignSelf: 'stretch' },
        ],
        scrollEnabled: detailsExpanded || isViewOnly,
        onContentSizeChange: () => {
          if (pendingDetailsScroll.current === null) return;
          const y = pendingDetailsScroll.current;
          pendingDetailsScroll.current = null;
          scrollRef.current?.scrollTo?.({ y, animated: false });
        },
        nestedScrollEnabled: true,
        showsVerticalScrollIndicator: false,
        style: { width: '100%', height: '100%' },
      };

  const likeGlowStyle = useAnimatedStyle(() => {
    if (!swipeX || isUnderCard || isViewOnly) return { opacity: 0 };
    return {
      opacity: interpolate(swipeX.get(), [12, 48, 110], [0, 0.48, 1], Extrapolation.CLAMP),
    };
  });
  const skipGlowStyle = useAnimatedStyle(() => {
    if (!swipeX || isUnderCard || isViewOnly) return { opacity: 0 };
    return {
      opacity: interpolate(swipeX.get(), [-110, -48, -12], [1, 0.48, 0], Extrapolation.CLAMP),
    };
  });
  const heroCopySwipeStyle = useAnimatedStyle(() => {
    if (!swipeX || isUnderCard || isViewOnly) return { opacity: 1 };
    const absX = Math.abs(swipeX.get());
    return {
      opacity: interpolate(absX, [10, 72], [1, 0.14], Extrapolation.CLAMP),
      transform: [{ translateY: reducedMotion ? 0 : interpolate(absX, [10, 72], [0, 12], Extrapolation.CLAMP) }],
    };
  });
  const underScrimStyle = useAnimatedStyle(() => {
    if (!swipeX || !isUnderCard) return { opacity: 0 };
    return {
      opacity: interpolate(Math.abs(swipeX.get()), [0, 40, 160], [1, 0.45, 0], Extrapolation.CLAMP),
    };
  });

  const photoCount = getProfilePhotos(candidate, getImageRequestUri).length;
  const infoForPhoto = useMemo(() => {
    const slots = getDiscoveryInfoSlots(candidate, candidateUniversity);
    return getDiscoveryInfoForPhoto(slots, photoIndex, photoCount);
  }, [candidate, candidateUniversity, photoIndex, photoCount]);

  const resolvedPhotoWidth = undefined; // The carousel measures the actual card width.

  return (
    <Container {...containerProps}>
      <NativeAnimatedCard
        collapsable={false}
        needsOffscreenAlphaCompositing
        renderToHardwareTextureAndroid
        style={[styles.swipeCard, fullScreen && { borderWidth: 0, elevation: 0, shadowOpacity: 0, borderRadius: 0, backgroundColor: 'transparent' }]}
      >
        <View style={[styles.hero, { height: heroHeight }]}>
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
            <ProfilePhotoCarousel
              profile={candidate}
              width={resolvedPhotoWidth}
              height={heroHeight}
              topInset={fullScreen ? (insets?.top ? insets.top + 6 : 14) : 14}
              footerBlurHeight={Math.min(300, Math.max(200, Math.round(heroHeight * 0.40)))}
              interactive={!isUnderCard}
              swipePhotos={!isUnderCard && (detailsExpanded || isViewOnly)}
              onSelectedPhotoChange={setActivePhotoUri}
              onSelectedIndexChange={setPhotoIndex}
            />
          </View>
          {!detailsExpanded ? (
            <Animated.View
              pointerEvents="box-none"
              style={[
                styles.heroCopy,
                { bottom: (isViewOnly ? 76 : 120) + (fullScreen ? insets?.bottom || 0 : 0) },
                heroCopySwipeStyle,
              ]}
            >
              <View pointerEvents="box-none" style={styles.heroMainRow}>
                <View pointerEvents="box-none" style={styles.heroMainCopy}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={[
                        styles.heroName,
                        { color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.75)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3, flexShrink: 1 },
                      ]}
                    >
                      {shortDisplayName}
                    </Text>
                    {ageDisplay ? (
                      <Text numberOfLines={1} style={[styles.heroName, { color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.75)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3, flexShrink: 0 }]}>
                        {ageDisplay}
                      </Text>
                    ) : null}
                    {candidate?.isFaceVerified === true ? (
                      <FeatureIcon color="#38BDF8" name="checkmark.seal.fill" size={20} />
                    ) : null}
                  </View>
                  <PhotoInfoSwitcher slots={infoForPhoto.slots} group={infoForPhoto.group} />
                </View>
                {!detailsExpanded && !isUnderCard ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="ดูรายละเอียดทั้งหมด"
                    accessibilityState={{ expanded: false }}
                    onPress={handleToggleDetails}
                    style={({ pressed }) => [{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      backgroundColor: '#FFFFFF',
                      alignItems: 'center',
                      justifyContent: 'center',
                      shadowColor: '#000000',
                      shadowOffset: { width: 0, height: 2 },
                      shadowOpacity: 0.20,
                      shadowRadius: 4,
                      elevation: 3,
                    }, pressed && styles.pressed]}
                  >
                    <FeatureIcon name="arrow.up" size={22} color="#111827" />
                  </Pressable>
                ) : null}
              </View>
            </Animated.View>
          ) : null}

          {isViewOnly && !detailsExpanded ? (
            <View pointerEvents="none" style={styles.previewActionBar}>
              <View style={[styles.previewActionBtn, { backgroundColor: colors.card, borderColor: colors.line }]}>
                <FeatureIcon color={colors.ink} name="xmark" size={20} />
              </View>
              <View style={[styles.previewMsgPill, { backgroundColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.38)' }]}>
                <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '500' }}>ส่งข้อความ...</Text>
              </View>
              <View style={[styles.previewActionBtn, { backgroundColor: colors.card, borderColor: colors.line }]}>
                <FeatureIcon color={colors.ink} name="star.fill" size={19} />
              </View>
              <View style={[styles.previewActionBtn, { backgroundColor: colors.card, borderColor: colors.line }]}>
                <FeatureIcon color={colors.ink} name="heart.fill" size={20} />
              </View>
            </View>
          ) : null}
        </View>

        {detailsExpanded ? (
          <ProfileDetailsList
            activityGroups={activityGroups}
            activityTags={activityTags}
            bioExpanded={bioExpanded}
            candidate={candidate}
            candidateTracks={candidateTracks}
            colors={colors}
            compatibilityDisplay={compatibilityDisplay}
            detailsExpanded={detailsExpanded || isViewOnly}
            extraInterests={extraInterestTags}
            isDark={isDark}
            myFavoriteTracks={myFavoriteTracks}
            onToggleBio={() => setBioExpanded((value) => !value)}
            onToggleDetails={handleToggleDetails}
            safeDistance={safeDistance}
            safeDisplayName={safeDisplayName}
            tasteMatch={tasteMatch}
            university={candidateUniversity}
          />
        ) : null}

        {!isUnderCard && !isViewOnly ? (
          <>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.cardSwipeWash,
                fullScreen && { borderRadius: 0 },
                likeGlowStyle,
              ]}
            >
              <LinearGradient
                colors={isMatched
                  ? ['rgba(16,185,129,0)', 'rgba(16,185,129,0.12)', 'rgba(16,185,129,0.34)']
                  : ['rgba(255,59,92,0)', 'rgba(255,59,92,0.14)', 'rgba(255,59,92,0.38)']}
                locations={[0.35, 0.72, 1]}
                start={{ x: 0.25, y: 0 }}
                end={{ x: 0.75, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.cardSwipeWash,
                fullScreen && { borderRadius: 0 },
                skipGlowStyle,
              ]}
            >
              <LinearGradient
                colors={['rgba(239,68,68,0)', 'rgba(239,68,68,0.14)', 'rgba(239,68,68,0.36)']}
                locations={[0.35, 0.72, 1]}
                start={{ x: 0.75, y: 0 }}
                end={{ x: 0.25, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </>
        ) : null}

        {isUnderCard ? (
          <Animated.View
            pointerEvents="none"
            style={[
              { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
              {
                borderRadius: 24,
                overflow: 'hidden',
                zIndex: 20,
              },
              underScrimStyle,
            ]}
          >
            <View
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor: isDark ? 'rgba(12,16,24,0.22)' : 'rgba(255,255,255,0.24)',
                },
              ]}
            />
          </Animated.View>
        ) : null}
      </NativeAnimatedCard>
    </Container>
  );
}

function useRewindEligibleId() {
  const [profileId, setProfileId] = useState(rewindEligibleProfileId);
  useEffect(() => subscribeRewindEligibility(setProfileId), []);
  return profileId;
}

export default function DiscoverProfileScreen({ isViewOnlyParam, profileId, onClose, onToast }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: deckWindowHeight } = useWindowDimensions();
  const [cardViewportHeight, setCardViewportHeight] = useState(deckWindowHeight);
  const styles = getStyles(colors, isDark);
  const swipeCoral = isDark ? colors.coral : colors.danger;
  const {
    acceptedIncomingLikes,
    availableProfiles,
    hasMoreProfiles,
    isLoadingMoreProfiles,
    outgoingLikes,
    pendingIncomingLikes,
    canRewindSkippedProfiles,
    discoveryRecycledProfileIds,
  } = useAppFeed();
  const { conversations } = useAppConversations();
  const { profile: myProfile } = useAppProfile();
  const myFavoriteTracks = Array.isArray(myProfile?.favoriteTracks) ? myProfile.favoriteTracks : [];
  const { dismissProfile, loadMoreProfiles, matchProfile, recycleSkippedProfiles, ensureConversation } = useAppActions();
  const rewindingRef = useRef(false);
  const [processing, setProcessing] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [sessionExcludedIds, setSessionExcludedIds] = useState([]);
  useEffect(() => {
    if (!discoveryRecycledProfileIds?.length) return;
    setSessionExcludedIds(ids => ids.filter(id => !discoveryRecycledProfileIds.includes(id)));
  }, [discoveryRecycledProfileIds]);
  const [rawDirectProfile, setDirectProfile] = useState(null);
  const [profileLookupState, setProfileLookupState] = useState(() => (profileId ? 'loading' : 'idle'));

  const rewindEligibleId = useRewindEligibleId();
  const rewindEntering = useRef(false);
  const rewindHold = useSharedValue(0);
  const handleRewind = useCallback(async () => {
    if (rewindingRef.current) return;
    rewindingRef.current = true;
    rewindEntering.current = true;
    try {
      const result = await recycleSkippedProfiles();
      if (!result?.profile && !result?.busy && !result?.plusRequired) {
        rewindEntering.current = false;
        onToast?.('ไม่มีรายการที่ย้อนกลับได้ในขณะนี้', 'info');
      } else if (result?.profile) {
        setSessionExcludedIds((ids) => ids.filter((id) => id !== result.profile.id));
      }
    } catch (error) {
      rewindEntering.current = false;
      if (error?.details?.reason === 'PLUS_REQUIRED') router.push('/membership');
      else onToast?.(error?.message || 'ย้อนกลับไม่สำเร็จ กรุณาลองอีกครั้ง', 'error');
    } finally {
      rewindingRef.current = false;
    }
  }, [onToast, recycleSkippedProfiles]);

  // Direct profile links follow the same verification requirement as discovery.
  const isDirectAdmin = (rawDirectProfile?.email || '').toLowerCase().trim() === '6710210317@psu.ac.th'
    || rawDirectProfile?.isAdmin === true || rawDirectProfile?.role === 'admin';
  const directProfileHidden = Boolean(rawDirectProfile)
    && !isDirectAdmin
    && rawDirectProfile.isFaceVerified !== true;
  const directProfile = directProfileHidden ? null : rawDirectProfile;
  const reducedMotion = useReducedMotion();
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const actionFocusX = useSharedValue(0);
  const superPulse = useSharedValue(0);
  const cardScale = useSharedValue(1);
  const cardOpacity = useSharedValue(1);
  const flyX = useSharedValue(0);
  const flyOpacity = useSharedValue(1);
  const swipeLock = useSharedValue(0);
  const triggerSwipeDetent = useCallback(() => {
    Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);
  useAnimatedReaction(
    () => {
      const x = translateX.get();
      if (x >= SWIPE_COMMIT_THRESHOLD) return 1;
      if (x <= -SWIPE_COMMIT_THRESHOLD) return -1;
      return 0;
    },
    (zone, prevZone) => {
      if (zone !== 0 && zone !== prevZone && swipeLock.get() === 0) {
        scheduleOnRN(triggerSwipeDetent);
      }
    }
  );
  const decisionStarted = useRef(false);
  const decisionInFlight = useRef(false);
  const greetingDraft = useRef(null);
  const [greetingOpen, setGreetingOpen] = useState(false);
  const candidateCache = useRef(new Map());
  const [exitingCard, setExitingCard] = useState(null);

  useEffect(() => {
    setDirectProfile(null);
    if (!profileId) {
      setDirectProfile(null);
      setProfileLookupState('idle');
      return;
    }
    if (secureDiscoveryConfigured()) {
      setProfileLookupState('loading');
      return subscribeSecureProfile(profileId, (fresh) => {
        setDirectProfile(fresh);
        setProfileLookupState(fresh ? 'ready' : 'not-found');
      }, () => setProfileLookupState('error'));
    }
    let active = true;
    let serverReadComplete = false;
    setProfileLookupState('loading');
    try {
      const { db } = requireFirebase();
      const profileRef = doc(db, 'profiles', profileId);
      void getPublicProfile(profileId).then((freshProfile) => {
        if (!active) return;
        serverReadComplete = true;
        if (freshProfile) {
          setDirectProfile(freshProfile);
          setProfileLookupState('ready');
        } else {
          setProfileLookupState('not-found');
        }
      }).catch((error) => {
        if (active) {
          setProfileLookupState('error');
          console.warn('Fresh profile lookup error:', error);
        }
      });
      const unsub = onSnapshot(profileRef, (snap) => {
        if (!active || (serverReadComplete && snap.metadata?.fromCache)) return;
        if (snap.exists()) {
          setDirectProfile(toSafePublicProfile(snap.id, snap.data()));
          setProfileLookupState('ready');
        } else {
          setDirectProfile(null);
          setProfileLookupState('not-found');
        }
      }, (error) => {
        if (active) {
          setProfileLookupState('error');
          console.warn('Realtime profile lookup error:', error?.message || error);
        }
      });
      return () => {
        active = false;
        unsub();
      };
    } catch (e) {
      setProfileLookupState('error');
      console.warn('Realtime profile lookup error:', e);
    }
  }, [profileId]);

  const isViewOnly = Boolean(isViewOnlyParam);

  // Everyone this user has already decided on: swipes made in this session
  // plus likes that already exist on the server (sent from here, from the
  // Likes tab, or accepted incoming likes). The feed snapshots that hide
  // those people can lag behind the like write by a moment, and without
  // this set a card that was just liked would flash back in.
  const decidedIds = useMemo(() => {
    const ids = new Set(sessionExcludedIds);
    (Array.isArray(outgoingLikes) ? outgoingLikes : []).forEach((like) => {
      if (like?.id && like.status !== 'rejected' && like.status !== 'removed') ids.add(like.id);
    });
    (Array.isArray(acceptedIncomingLikes) ? acceptedIncomingLikes : []).forEach((like) => {
      if (like?.id) ids.add(like.id);
    });
    return ids;
  }, [acceptedIncomingLikes, outgoingLikes, sessionExcludedIds]);

  const candidatePool = useMemo(() => {
    // View-only direct lookups fetch only the requested user from the backend
    // (`getVisibleProfiles([profileId])`) and never process the discovery deck.
    if (isViewOnly) return [];
    const seenIds = new Set();
    const availableList = Array.isArray(availableProfiles) ? availableProfiles : [];
    const pendingLikes = Array.isArray(pendingIncomingLikes) ? pendingIncomingLikes : [];
    return mergeCandidateProfiles(availableList, pendingLikes).filter((item) => {
      const isItemAdmin = (item?.email || '').toLowerCase().trim() === '6710210317@psu.ac.th'
        || item?.isAdmin === true || item?.role === 'admin';
      if (!isItemAdmin && item.isFaceVerified !== true) return false;
      const id = item?.id;
      if (!id || decidedIds.has(id) || seenIds.has(id) || !isProfileReadyForDiscovery(item, { publicProjection: secureDiscoveryConfigured() })) return false;
      seenIds.add(id);
      return true;
    });
  }, [availableProfiles, decidedIds, isViewOnly, pendingIncomingLikes]);

  // Keep the last known pool so a short Firestore refresh cannot leave the
  // card blank while the decision request is still being completed. The cache
  // mirrors the current pool whenever the pool has content, so someone who
  // dropped out of discovery (liked elsewhere, hidden, blocked) is not kept
  // around only to reappear during the next swipe.
  useEffect(() => {
    if (isViewOnly || (!candidatePool.length && !secureDiscoveryConfigured())) return;
    candidateCache.current = new Map(candidatePool.map((item) => [item.id, item]));
  }, [candidatePool, isViewOnly]);

  const candidate = useMemo(() => {
    if (isViewOnly) {
      // Direct single-profile lookup straight from the backend; never revive
      // hidden direct profiles from an old chat or deck snapshot.
      return directProfile;
    }

    const isDecisionExcluded = (id) => decidedIds.has(id);
    const restored = [...candidatePool]
      .filter((item) => Number.isFinite(item.rewindPriority) && !isDecisionExcluded(item.id))
      .sort((a, b) => b.rewindPriority - a.rewindPriority)[0];
    if (restored) return restored;
    const requestedProfile = profileId && candidatePool.find((item) => (
      item.id === profileId && !isDecisionExcluded(item.id)
    ));
    if (directProfile?.id === profileId && !isDecisionExcluded(profileId)) {
      return requestedProfile ? mergeCandidateProfiles(requestedProfile, directProfile)[0] : directProfile;
    }
    if (requestedProfile) return requestedProfile;

    const nextProfile = candidatePool.find((item) => !isDecisionExcluded(item.id));
    if (nextProfile) return nextProfile;

    if (processing && !isViewOnly) {
      const cachedNext = Array.from(candidateCache.current.values())
        .find((item) => !isDecisionExcluded(item.id));
      if (cachedNext) return cachedNext;
    }

    return null;
  }, [candidatePool, conversations, decidedIds, directProfile, isViewOnly, processing, profileId]);

  const nextCandidate = useMemo(() => {
    if (isViewOnly || !candidate) return null;
    const isDecisionExcluded = (id) => decidedIds.has(id) || id === candidate.id;
    return candidatePool.find((item) => !isDecisionExcluded(item.id)) || null;
  }, [candidate, candidatePool, decidedIds, isViewOnly]);

  useProfileImagePrefetch(
    isViewOnly
      ? []
      : candidatePool.filter((item) => item.id !== candidate?.id && !decidedIds.has(item.id))
  );


  useEffect(() => {
    if (isViewOnly || candidate || !hasMoreProfiles || isLoadingMoreProfiles) return undefined;
    void loadMoreProfiles();
    return undefined;
  }, [candidate, hasMoreProfiles, isLoadingMoreProfiles, isViewOnly, loadMoreProfiles]);

  const isCandidateMatched = useMemo(() => {
    if (!candidate) return false;
    const isMutualAccepted = acceptedIncomingLikes?.some((like) => like.id === candidate.id);
    const isOutgoingAccepted = Boolean(candidate.isMatched);
    const hasLiveConvo = conversations?.some(
      (c) => (c.profileId === candidate.id || c.participants?.includes(candidate.id)) && !c.isHidden
    );
    return Boolean((isMutualAccepted || isOutgoingAccepted) && hasLiveConvo);
  }, [candidate, conversations, acceptedIncomingLikes]);

  const allTags = useMemo(() => {
    if (!candidate) return [];
    return Array.from(new Set([
      ...safeStringList(candidate.tags),
      ...safeStringList(candidate.interests),
    ]));
  }, [candidate]);

  const activityDisplay = useMemo(() => {
    if (!candidate) return '';
    const activity = Array.isArray(candidate.activity)
      ? safeStringList(candidate.activity)
      : displayText(candidate.activity);
    const activityLabel = displayText(candidate.activityLabel);
    const activities = safeStringList(candidate.activities);
    return displayText(getActivityLabel(activity, activityLabel, activities));
  }, [candidate]);
  const { campus } = useAppFeed();
  const candidateUniversity = getProfileUniversityLabel(candidate, campus);
  const displayName = candidate?.nickname || candidate?.name || 'ผู้ใช้ CampusMate';
  const safeDisplayName = displayText(displayName) || 'ผู้ใช้ CampusMate';
  const ageDisplay = displayText(candidate?.age);
  const genderDisplay = displayText(candidate?.gender);
  const facultyDisplay = displayText(candidate?.faculty);
  const yearDisplay = displayText(candidate?.year);
  const skillDisplay = displayText(candidate?.skill);
  const activityDetailRows = useMemo(
    () => describeActivityDetails(candidate?.activityDetails, safeStringList(candidate?.activities)),
    [candidate]
  );
  // The running row already spells out the pace; only fall back to the
  // legacy column when there is no structured detail for it.
  const paceDisplay = activityDetailRows.some((row) => row.id === 'running') ? '' : displayText(candidate?.pace);
  const activityTags = useMemo(() => {
    const candidateToUse = typeof candidate !== 'undefined' ? candidate : null;
    if (!candidateToUse) return [];
    const tags = [];
    const act = Array.isArray(candidateToUse.activity)
      ? safeStringList(candidateToUse.activity)
      : displayText(candidateToUse.activity);
    const actLabel = displayText(candidateToUse.activityLabel);
    const acts = safeStringList(candidateToUse.activities);
    const mainLabels = getActivityLabel(act, actLabel, acts);

    if (mainLabels) {
      tags.push(...mainLabels.split(',').map(s => s.trim()).filter(Boolean));
    }

    if (typeof activityDetailRows !== 'undefined' && Array.isArray(activityDetailRows)) {
      activityDetailRows.forEach(row => {
        if (!tags.includes(row.label)) {
           tags.push(row.label);
        }
        if (Array.isArray(row.lines)) {
          row.lines.forEach(line => {
             if (!tags.includes(line)) tags.push(line);
          });
        }
      });
    }

    if (typeof skillDisplay !== 'undefined' && skillDisplay && !tags.includes(skillDisplay)) tags.push(`ระดับ: ${skillDisplay}`);
    if (typeof paceDisplay !== 'undefined' && paceDisplay && !tags.includes(paceDisplay)) tags.push(`เพซ: ${paceDisplay}`);

    return Array.from(new Set(tags));
  }, [candidate, typeof activityDetailRows !== 'undefined' ? activityDetailRows : [], typeof skillDisplay !== 'undefined' ? skillDisplay : '', typeof paceDisplay !== 'undefined' ? paceDisplay : '']);

  const distanceValue = candidate?.distance == null
    ? null
    : (typeof candidate.distance === 'number' ? candidate.distance : Number(candidate.distance));
  const safeDistance = Number.isFinite(distanceValue) ? distanceValue : null;
  const bioDisplay = displayText(candidate?.bio) || 'ยังไม่ได้เขียนคำแนะนำตัว';
  const compatibilityDisplay = candidate?.compatibility == null
    ? ''
    : displayText(candidate.compatibility);
  const avatarColor = typeof candidate?.avatarColor === 'string' && candidate.avatarColor.trim()
    ? candidate.avatarColor
    : (isDark ? colors.surfaceRaised : '#E9EDF4');
  const hasVisibleDetails = Boolean(
    ageDisplay
    || genderDisplay
    || facultyDisplay
    || yearDisplay
    || activityTags.length
    || safeDistance != null
  );
  const remoteHeroImage = getImageRequestUri(candidate?.avatarUri, candidate?.avatarRevision);

  const previousCandidateId = useRef(null);
  useEffect(() => {
    if (candidate?.id === previousCandidateId.current) return;
    previousCandidateId.current = candidate?.id || null;
    decisionStarted.current = false;
    swipeLock.set(0);
    translateX.set(0);
    translateY.set(0);
    cardScale.set(1);
    cardOpacity.set(1);
  }, [candidate?.id, cardOpacity, cardScale, swipeLock, translateX, translateY]);

  const close = useCallback(() => {
    if (onClose) {
      onClose();
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  }, [onClose]);

  const handleDecision = useCallback(async (decision) => {
    if (!candidate || processing || decisionInFlight.current) return;
    decisionInFlight.current = true;

    const candidateId = candidate.id;
    const greetingTake = decision !== 'skip' ? takeGreetingFor(greetingDraft.current, candidateId) : { text: '', rest: greetingDraft.current };
    greetingDraft.current = greetingTake.rest;
    const greeting = greetingTake.text;
    const candidateName = candidate.name || 'เพื่อน';
    const isMatched = isCandidateMatched;

    setProcessing(true);
    setSessionExcludedIds((current) => [...current, candidateId]);
    decisionStarted.current = false;

    // Immediate optimistic notification so user never experiences lag
    if (decision !== 'skip') {
      if (isMatched) {
        onToast?.(`กำลังเปิดห้องแชตกับ ${candidateName}...`, 'info');
      } else {
        onToast?.(`ส่งถูกใจให้ ${candidateName} แล้ว`, 'info');
      }
    }

    try {
      if (decision !== 'skip') {
        AnalyticsManager.track('discovery_swiped', { direction: 'like', campus: 'psu_hatyai', target_user: candidateId });
        if (isMatched) {
          const inviteResult = await withTimeout(() => ensureConversation(candidate));
          if (inviteResult) {
            onToast?.(`คุณและ ${candidateName} แมตช์กันแล้ว! 🎉 กำลังเปิดห้องแชต...`, 'success');
            AnalyticsManager.track('match_created', { partner: candidateId, campus: 'psu_hatyai' });
            router.replace({ pathname: '/chat-room', params: { chatId: inviteResult } });
          }
        } else {
          const result = await matchProfile(candidate, greeting, decision === 'super' ? 'super_like' : 'like');
          if (result?.matched && result?.conversationId) {
            onToast?.(`คุณและ ${candidateName} แมตช์กันแล้ว! 🎉 กำลังเปิดห้องแชต...`, 'success');
            AnalyticsManager.track('match_created', { partner: candidateId, campus: 'psu_hatyai' });
            router.replace({ pathname: '/chat-room', params: { chatId: result.conversationId } });
          }
        }
      } else {
        AnalyticsManager.track('discovery_swiped', { direction: 'pass', campus: 'psu_hatyai', target_user: candidateId });
        await dismissProfile(candidate.id);
      }
    } catch (error) {
      setSessionExcludedIds((current) => current.filter((id) => id !== candidateId));
      onToast?.(`Error: ${error.message}`, 'info');
    } finally {
      decisionInFlight.current = false;
      setProcessing(false);
    }
  }, [candidate, dismissProfile, isCandidateMatched, matchProfile, onToast, processing, ensureConversation]);

  const clearExitingCard = useCallback(() => {
    setExitingCard(null);
  }, []);

  const finishSwipe = useCallback((decision) => {
    if (processing || decisionInFlight.current || decisionStarted.current || !candidate) return;
    decisionStarted.current = true;
    swipeLock.set(1);
    const isLike = decision !== 'skip';
    const isSuper = decision === 'super';
    const flyOutX = isLike ? screenWidth * 1.35 : -screenWidth * 1.35;
    const rawStartX = translateX.get();
    const startX = rawStartX || (isLike ? 64 : -64);
    const outgoing = candidate;
    if (decision === 'skip') noteSwipeDismiss(outgoing.id);

    const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
    if (isSuper) {
      actionFocusX.set(0);
      superPulse.set(1);
      superPulse.set(withDelay(150, withTiming(0, { duration: 240, easing: easeOut })));
    } else {
      superPulse.set(0);
      actionFocusX.set(isLike ? Math.max(rawStartX, 118) : Math.min(rawStartX, -118));
      actionFocusX.set(withDelay(130, withTiming(0, { duration: 220, easing: easeOut })));
    }

    flyX.set(startX);
    flyOpacity.set(1);
    setExitingCard({ candidate: outgoing, decision });

    translateX.set(0);
    translateY.set(0);
    cardScale.set(1);
    cardOpacity.set(1);

    void handleDecision(decision);

    flyX.set(withTiming(flyOutX, { duration: 250, easing: easeOut }));
    flyOpacity.set(withTiming(0, { duration: 210, easing: easeOut }, (finished) => {
      if (finished) scheduleOnRN(clearExitingCard);
    }));
  }, [actionFocusX, candidate, cardOpacity, cardScale, clearExitingCard, flyOpacity, flyX, handleDecision, processing, superPulse, swipeLock, translateX, translateY]);

  const resetSwipe = useCallback(() => {
    decisionStarted.current = false;
    swipeLock.set(0);
    actionFocusX.set(0);
    superPulse.set(0);
    translateX.set(withSpring(0, { duration: 360, dampingRatio: 0.82, reduceMotion: ReduceMotion.System }));
    translateY.set(withSpring(0, { duration: 360, dampingRatio: 0.82, reduceMotion: ReduceMotion.System }));
    cardScale.set(withSpring(1, { duration: 360, dampingRatio: 1, reduceMotion: ReduceMotion.System }));
    cardOpacity.set(withTiming(1, { duration: 120, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
  }, [actionFocusX, cardOpacity, cardScale, superPulse, swipeLock, translateX, translateY]);

  const [openDetailsRequest, setOpenDetailsRequest] = useState(0);
  const panGesture = useMemo(() => Gesture.Pan()
    .enabled(!isViewOnly && !processing && !detailsExpanded)
    .activeOffsetX([-18, 18])
    // Thumbs swipe in an arc; the card does not scroll until details open,
    // so only a clearly vertical drag should cancel the swipe.
    .failOffsetY([-48, 48])
    .onUpdate((event) => {
      if (swipeLock.get()) return;
      translateX.set(event.translationX);
    })
    .onEnd((event) => {
      if (swipeLock.get()) return;
      const projected = translateX.get() + project(event.velocityX);
      if (projected > 100 || (event.translationX > 25 && event.velocityX > 600)) {
        scheduleOnRN(finishSwipe, 'like');
      } else if (projected < -100 || (event.translationX < -25 && event.velocityX < -600)) {
        scheduleOnRN(finishSwipe, 'skip');
      } else {
        translateX.set(withSpring(0, { duration: 360, dampingRatio: 0.82, velocity: event.velocityX, reduceMotion: ReduceMotion.System }));
        translateY.set(withSpring(0, { duration: 360, dampingRatio: 0.82, velocity: event.velocityY, reduceMotion: ReduceMotion.System }));
        cardScale.set(withSpring(1, { duration: 360, dampingRatio: 1, reduceMotion: ReduceMotion.System }));
        cardOpacity.set(withTiming(1, { duration: 120, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
      }
    }), [cardOpacity, cardScale, finishSwipe, isViewOnly, processing, detailsExpanded, swipeLock, translateX, translateY]);

  const requestOpenDetails = useCallback(() => setOpenDetailsRequest((value) => value + 1), []);

  const handleDirectMessage = useCallback(async () => {
    if (!candidate || processing || decisionInFlight.current) return;
    Haptics.selectionAsync?.().catch(() => {});
    if (isCandidateMatched) {
      finishSwipe('like');
    } else {
      setGreetingOpen(true);
    }
  }, [candidate, finishSwipe, isCandidateMatched, onToast, processing, requestOpenDetails]);

  const handleSuperLike = useCallback(async () => {
    if (!candidate || processing || decisionInFlight.current) return;
    Haptics.impactAsync?.(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    onToast?.(`ส่ง Super Like ให้ ${candidate.name || 'เพื่อน'} แล้ว! ⭐`, 'success');
    finishSwipe('super');
  }, [candidate, finishSwipe, onToast, processing]);
  const sendGreeting = useCallback((text, kind) => {
    if (!candidate || processing || decisionInFlight.current) return;
    setGreetingOpen(false);
    greetingDraft.current = createGreetingDraft(candidate.id, text);
    finishSwipe(kind === 'super' ? 'super' : 'like');
  }, [candidate, finishSwipe, processing]);
  const openDetailsGesture = useMemo(() => Gesture.Pan()
    .enabled(!isViewOnly && !processing && !detailsExpanded)
    .activeOffsetY([-28, 28])
    .failOffsetX([-18, 18])
    .onEnd((event) => {
      if (event.translationY < -90 || (event.translationY < -40 && event.velocityY < -600)) {
        scheduleOnRN(requestOpenDetails);
      }
    }), [detailsExpanded, isViewOnly, processing, requestOpenDetails]);
  const cardGesture = useMemo(() => Gesture.Race(panGesture, openDetailsGesture), [openDetailsGesture, panGesture]);

  const topCardStyle = useAnimatedStyle(() => {
    const tx = translateX.get();
    const arcY = reducedMotion ? 0 : Math.min(18, Math.abs(tx) * 0.07);
    const tilt = reducedMotion
      ? 0
      : interpolate(tx, [-screenWidth, 0, screenWidth], [-8.5, 0, 8.5], Extrapolation.CLAMP);
    return {
      opacity: cardOpacity.get(),
      transform: [
        { translateX: tx },
        { translateY: translateY.get() + arcY },
        { rotate: `${tilt}deg` },
        { scale: cardScale.get() },
      ],
    };
  });
  useLayoutEffect(() => {
    if (!candidate?.id || isViewOnly) return undefined;
    noteProfileOpened(candidate.id);
    if (!rewindEntering.current) return undefined;
    rewindEntering.current = false;
    rewindHold.set(1);
    translateX.set(-screenWidth * 0.42);
    cardOpacity.set(0);
    translateX.set(withTiming(0, { duration: 380, easing: Easing.bezier(0.22, 1, 0.36, 1) }));
    cardOpacity.set(withTiming(1, { duration: 260 }));
    rewindHold.set(withTiming(0, { duration: 380 }));
    return undefined;
  }, [candidate?.id, cardOpacity, isViewOnly, rewindHold, translateX]);

  const nextCardStyle = useAnimatedStyle(() => {
    const absX = Math.abs(translateX.get());
    return {
      opacity: (1 - rewindHold.get()) * interpolate(absX, [0, 22, 150], [0, 0.65, 1], Extrapolation.CLAMP),
      transform: [
        { scale: reducedMotion ? 1 : interpolate(absX, [0, 170], [0.95, 1], Extrapolation.CLAMP) },
        { translateY: reducedMotion ? 0 : interpolate(absX, [0, 170], [12, 0], Extrapolation.CLAMP) },
      ],
    };
  });
  const exitingCardStyle = useAnimatedStyle(() => {
    const fx = flyX.get();
    const tilt = reducedMotion
      ? 0
      : interpolate(fx, [-screenWidth, 0, screenWidth], [-9, 0, 9], Extrapolation.CLAMP);
    return {
      opacity: flyOpacity.get(),
      transform: [
        { translateX: fx },
        { translateY: reducedMotion ? 0 : Math.min(24, Math.abs(fx) * 0.05) },
        { rotate: `${tilt}deg` },
      ],
      zIndex: 25,
    };
  });

  const isScreenFocused = useIsFocused();
  if (!candidate) {
    // The "not found" copy only applies to a profile that was opened directly
    // and could not be loaded. Once the user has swiped through the deck, an
    // empty deck is the normal end state, not a missing profile.
    const requestedProfileDecided = Boolean(profileId) && decidedIds.has(profileId);
    const lookingUpRequested = Boolean(profileId) && !requestedProfileDecided;
    const waitingForProfile = (lookingUpRequested && profileLookupState === 'loading')
      || (!lookingUpRequested && !isViewOnly && (isLoadingMoreProfiles || hasMoreProfiles));
    const lookupFailed = lookingUpRequested && profileLookupState === 'error';
    const notFound = lookingUpRequested && !waitingForProfile && !lookupFailed;
    const unavailable = notFound && directProfileHidden;
    const title = waitingForProfile
      ? 'กำลังโหลดโปรไฟล์…'
      : lookupFailed
        ? 'โหลดโปรไฟล์ไม่สำเร็จ'
        : unavailable
          ? 'โปรไฟล์นี้ยังไม่พร้อมให้ดู'
          : notFound
            ? 'ไม่พบโปรไฟล์นี้แล้ว'
            : 'ดูโปรไฟล์ครบแล้ว';
    const body = waitingForProfile
      ? 'กำลังดึงข้อมูลจากระบบ กรุณารอสักครู่'
      : lookupFailed
        ? 'ตรวจสอบการเชื่อมต่อแล้วลองเปิดโปรไฟล์อีกครั้ง'
        : unavailable
          ? 'โปรไฟล์จะแสดงหลังจากเจ้าของยืนยันตัวตนด้วยใบหน้าแล้ว'
          : notFound
          ? 'โปรไฟล์อาจถูกซ่อนหรือลบไปแล้ว'
          : 'ยังไม่มีคนใหม่ที่ตรงกับตัวกรองของคุณ ลองปรับตัวกรองหรือกลับมาดูใหม่ภายหลัง';
    return (
      <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={styles.container}>
        <View style={styles.emptyState}>
          <FeatureIcon
            color={waitingForProfile ? colors.accentText : colors.inkMuted}
            name={waitingForProfile
              ? 'clock.arrow.2.circlepath'
              : notFound || lookupFailed
                ? 'person.crop.circle.badge.questionmark'
                : 'checkmark.seal.fill'}
            size={54}
          />
          <Text style={styles.emptyTitle}>{title}</Text>
          <Text style={styles.emptyText}>{body}</Text>
          {!isViewOnly && canRewindSkippedProfiles && !processing ? (
            <Pressable accessibilityRole="button" accessibilityLabel="ย้อนกลับคนที่ข้าม" onPress={handleRewind} style={styles.backButton}>
              <FeatureIcon color={colors.accentText} name="arrow.counterclockwise" size={18} />
              <Text style={styles.backButtonText}>ย้อนกลับคนที่ข้าม</Text>
            </Pressable>
          ) : null}
            <Pressable onPress={close} style={styles.backButton}>
              <FeatureIcon color={colors.accentText} name="chevron.left" size={18} />
              <Text style={styles.backButtonText}>กลับไปค้นหาเพื่อน</Text>
            </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={[]} onLayout={(event) => { const height = Math.round(event.nativeEvent.layout.height); if (height > 0 && height !== cardViewportHeight) setCardViewportHeight(height); }} style={styles.container}>
      {isScreenFocused ? <StatusBar style="light" /> : null}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(10,15,29,0.72)', 'rgba(10,15,29,0.22)', 'transparent']}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top + 80, zIndex: 10 }}
      />
      <View pointerEvents="box-none" style={[styles.fixedHeader, { height: 48, top: insets.top + 12, backgroundColor: 'transparent', elevation: 24, left: insets.left + 14, right: insets.right + 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        {Platform.OS === 'android' ? (
          <AndroidGlassIconButton accessibilityLabel="ย้อนกลับ" color={colors.ink} icon="chevron.left" onPress={close} size={22} />
        ) : (
          <Pressable accessibilityLabel="ย้อนกลับ" onPress={close} style={styles.headerBackButton}>
            <FeatureIcon color={colors.ink} name="chevron.left" size={22} />
          </Pressable>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {canRewindSkippedProfiles && !isViewOnly ? (
            Platform.OS === 'android' ? (
              <AndroidGlassIconButton
                accessibilityLabel="ย้อนกลับคนที่ข้าม"
                color={colors.amber}
                icon="arrow.counterclockwise"
                onPress={handleRewind}
                size={20}
              />
            ) : (
              <Pressable
                accessibilityLabel="ย้อนกลับคนที่ข้าม"
                onPress={handleRewind}
                style={styles.headerBackButton}
              >
                <FeatureIcon color={colors.amber} name="arrow.counterclockwise" size={20} />
              </Pressable>
            )
          ) : null}
          <ProfileSafetyActions
            key={candidate.id}
            profile={candidate}
            onBlocked={close}
            renderTrigger={Platform.OS === 'android' ? ({ label, disabled, onPress }) => (
              <AndroidGlassIconButton
                accessibilityLabel={label}
                color={colors.ink}
                disabled={disabled}
                icon="ellipsis"
                onPress={onPress}
                size={20}
              />
            ) : undefined}
          />
        </View>
      </View>

      <View collapsable={false} style={styles.cardDeckContainer}>
        {!isViewOnly && nextCandidate ? (
          <NativeAnimatedCard
            key={`next-${nextCandidate.id}`}
            collapsable={false}
            pointerEvents="none"
            style={[styles.stackedUnderCard, nextCardStyle]}
          >
            <ProfileCardView
              fullScreen
              candidate={nextCandidate}
              cardHeight={cardViewportHeight}
              colors={colors}
              insets={insets}
              isDark={isDark}
              isUnderCard={true}
              isViewOnly={false}
              myFavoriteTracks={myFavoriteTracks}
              myProfile={myProfile}
              styles={styles}
              swipeX={translateX}
            />
          </NativeAnimatedCard>
        ) : null}

        <GestureDetector gesture={cardGesture}>
          <Animated.View
            key={candidate.id}
            collapsable={false}
            style={[styles.animatedContent, topCardStyle]}
          >

            <ProfileCardView
              fullScreen
              candidate={candidate}
              onDetailsExpandedChange={setDetailsExpanded}
              openDetailsRequest={openDetailsRequest}
              cardHeight={cardViewportHeight}
              colors={colors}
              insets={insets}
              isDark={isDark}
              isMatched={isCandidateMatched}
              isUnderCard={false}
              isViewOnly={isViewOnly}
              myFavoriteTracks={myFavoriteTracks}
              myProfile={myProfile}
              styles={styles}
              swipeCoral={swipeCoral}
              swipeX={translateX}
            />
          </Animated.View>
        </GestureDetector>

        {exitingCard ? (
          <Animated.View
            pointerEvents="none"
            collapsable={false}
            style={[styles.animatedContent, exitingCardStyle]}
          >
            <ProfileCardView
              fullScreen
              candidate={exitingCard.candidate}
              cardHeight={cardViewportHeight}
              colors={colors}
              insets={insets}
              isDark={isDark}
              isUnderCard={false}
              isViewOnly={true}
              myFavoriteTracks={myFavoriteTracks}
              myProfile={myProfile}
              styles={styles}
            />
          </Animated.View>
        ) : null}
      </View>

      {!isViewOnly ? (
        <SwipeDecisionActionBar
          actionFocusX={actionFocusX}
          bottomInset={18 + insets.bottom}
          colors={colors}
          isDark={isDark}
          isMatched={isCandidateMatched}
          onLike={() => finishSwipe('like')}
          onMessage={handleDirectMessage}
          onSkip={() => finishSwipe('skip')}
          onSuperLike={handleSuperLike}
          processing={processing}
          superPulse={superPulse}
          translateX={translateX}
        />
      ) : null}
      <GreetingComposerSheet visible={greetingOpen} profile={candidate} imageUri={getImageRequestUri(candidate?.avatarUri, candidate?.avatarRevision)} onCancel={() => setGreetingOpen(false)} onSend={sendGreeting} colors={colors} isDark={isDark} />
    </SafeAreaView>
  );
}



export const getStyles = (colors, isDark) => {
  const surfaceRaised = isDark ? colors.surfaceRaised : '#E9EDF4';
  const swipeCoral = isDark ? colors.coral : colors.danger;
  return StyleSheet.create({
  container: { backgroundColor: colors.canvas, flex: 1 },
  cardDeckContainer: { flex: 1, height: '100%', position: 'relative', width: '100%' },
  stackedUnderCard: { bottom: 0, height: '100%', left: 0, position: 'absolute', right: 0, top: 0, width: '100%' },
  animatedContent: { bottom: 0, elevation: 4, height: '100%', left: 0, position: 'absolute', right: 0, top: 0, width: '100%' },
  decisionBadge: { borderRadius: radius.pill, borderWidth: 2, elevation: 6, paddingHorizontal: 16, paddingVertical: 9, position: 'absolute', top: 78, zIndex: 25 },
  swipeCard: { alignSelf: 'center', backgroundColor: colors.card, borderColor: colors.line, borderRadius: 24, borderWidth: 1, overflow: 'hidden', position: 'relative', shadowColor: '#000000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 10, width: '100%' },
  cardSwipeWash: { borderRadius: 24, bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, zIndex: 15 },
  skipBadge: { backgroundColor: 'rgba(255,255,255,0.92)', borderColor: swipeCoral, left: 20, transform: [{ rotate: '-8deg' }] },
  likeBadge: { backgroundColor: colors.primary, borderColor: '#FFFFFF', right: 20, transform: [{ rotate: '8deg' }] },
  skipBadgeText: { color: swipeCoral, fontSize: type.body, fontWeight: '900' },
  likeBadgeText: { color: '#FFFFFF', fontSize: type.body, fontWeight: '900' },
  fixedHeader: { alignItems: 'center', backgroundColor: colors.glass, borderBottomWidth: 0, flexDirection: 'row', height: 68, left: 0, paddingHorizontal: spacing.lg, position: 'absolute', right: 0, top: 0, zIndex: 20 },
  fixedHeaderSurface: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  headerBackButton: { alignItems: 'center', backgroundColor: colors.glass, borderColor: colors.glassBorder, borderRadius: 22, borderWidth: 1, height: 44, justifyContent: 'center', width: 44 },
  headerCopy: { marginLeft: spacing.sm, flex: 1, minWidth: 0 },
  headerTitle: { color: colors.ink, fontSize: type.section, fontWeight: '900' },
  headerSubtitle: { color: colors.inkMuted, fontSize: type.micro, fontWeight: '600', marginTop: 0 },
  scrollContent: { alignSelf: 'center', maxWidth: 820, paddingBottom: 132, paddingHorizontal: 0, paddingTop: 0, width: '100%' },
  hero: { backgroundColor: colors.surfaceRaised, height: screenHeight, overflow: 'hidden', position: 'relative', width: '100%' },
  heroImage: { height: '100%', width: '100%' },
  heroPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  heroPlaceholderText: { color: colors.inkMuted, fontSize: type.body, fontWeight: '800', marginTop: spacing.sm },
  heroOverlay: { backgroundColor: 'rgba(0,0,0,0.12)', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  heroBlur: { bottom: 0, height: 280, left: 0, position: 'absolute', right: 0 },
  heroBlurScrim: { backgroundColor: 'rgba(0,0,0,0.25)', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  heroGradient: { bottom: 0, height: 240, left: 0, position: 'absolute', right: 0 },
  heroCopy: { bottom: 36, left: spacing.xl, position: 'absolute', right: spacing.xl, zIndex: 12 },
  heroMainRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  heroMainCopy: { flex: 1, minWidth: 0 },
  heroName: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 4 },
  heroExpandButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    elevation: 6,
    height: 44,
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
    width: 44,
  },
  previewActionBar: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 15,
  },
  previewActionBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  previewMsgPill: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  body: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -20, paddingBottom: 40, paddingHorizontal: 28, paddingTop: 24, width: '100%' },
  identityRow: { alignItems: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', marginBottom: spacing.md },
  identityCopy: { flex: 1, paddingRight: spacing.sm },
  identityRightRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fullDetailsPillButton: {
    alignItems: 'center',
    borderRadius: radius.pill,
    flexDirection: 'row',
    gap: 6,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  fullDetailsPillText: { fontSize: 13, fontWeight: '800' },
  title: { color: colors.ink, fontSize: 20, fontWeight: '900' },
  subtitle: { color: colors.inkMuted, fontSize: type.caption, marginTop: 4 },
  compatibility: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: radius.pill, minWidth: 68, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  compatibilityValue: { color: colors.accentText, fontSize: 16, fontWeight: '900' },
  compatibilityLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700', marginTop: 1 },
  infoList: { marginBottom: spacing.xs },
  infoRow: { alignItems: 'center', borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', paddingVertical: 8 },
  infoRowLast: { borderBottomWidth: 0 },
  infoIcon: { alignItems: 'center', height: 22, justifyContent: 'center', width: 22 },
  infoCopy: { flex: 1, marginLeft: spacing.md },
  infoLabel: { color: colors.inkSoft, fontSize: type.micro, fontWeight: '700' },
  infoValue: { color: colors.ink, fontSize: type.body, fontWeight: '800', marginTop: 0 },
  privacyNotice: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: 16, flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, padding: spacing.md },
  privacyNoticeText: { color: colors.inkMuted, flex: 1, fontSize: type.caption, lineHeight: 18 },
  bioSection: { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : colors.primarySoft, borderRadius: 18, marginTop: spacing.md, padding: 15 },
  bioTitleRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  sectionTitle: { color: colors.ink, fontSize: type.body, fontWeight: '900' },
  bio: { color: colors.inkMuted, fontSize: type.body, lineHeight: 21, marginTop: spacing.sm },
  tagsTitle: { color: colors.inkSoft, fontSize: type.micro, fontWeight: '800', marginTop: spacing.lg },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm, paddingRight: spacing.md },
  tagChip: { backgroundColor: surfaceRaised, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  tagChipText: { color: colors.ink, fontSize: type.caption, fontWeight: '700' },
  tracksSection: { marginTop: spacing.xs },
  trackList: { gap: spacing.sm, marginTop: spacing.sm },
  trackRow: { alignItems: 'center', backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.line, borderRadius: 14, flexDirection: 'row', gap: spacing.sm, padding: spacing.sm },
  trackArt: { borderRadius: 8, height: 40, width: 40 },
  trackArtPlaceholder: { alignItems: 'center', backgroundColor: colors.primarySoft, justifyContent: 'center' },
  trackMeta: { flex: 1, minWidth: 0 },
  trackName: { color: colors.ink, fontSize: type.caption, fontWeight: '800' },
  trackArtists: { color: colors.inkMuted, fontSize: type.micro, fontWeight: '600', marginTop: 1 },
  floatingActions: {
    alignItems: 'center',
    bottom: 18,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    left: 16,
    right: 16,
    position: 'absolute',
    zIndex: 30,
  },
  actionGroup: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButton: {
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    height: 48,
    justifyContent: 'center',
    width: 48,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 5,
    elevation: 4,
  },
  skipButton: {
    backgroundColor: colors.card,
    borderColor: colors.line,
  },
  superLikeButton: {
    backgroundColor: colors.card,
    borderColor: colors.line,
  },
  likeButton: {
    backgroundColor: colors.card,
    borderColor: colors.line,
  },
  floatingMsgPill: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    flexDirection: 'row',
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
    backgroundColor: isDark ? 'rgba(30,41,59,0.88)' : 'rgba(241,245,249,0.96)',
    borderColor: isDark ? 'rgba(255,255,255,0.15)' : colors.line,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  floatingMsgText: {
    color: isDark ? 'rgba(255,255,255,0.85)' : colors.inkMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  pressed: { opacity: 0.76, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.45 },
  emptyState: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: spacing.xl },
  emptyTitle: { color: colors.ink, fontSize: type.section, fontWeight: '900', marginTop: spacing.lg },
  emptyText: { color: colors.inkMuted, fontSize: type.body, lineHeight: 21, marginTop: spacing.sm, textAlign: 'center' },
  backButton: { alignItems: 'center', flexDirection: 'row', marginTop: spacing.lg, padding: spacing.md },
  backButtonText: { color: colors.accentText, fontSize: type.body, fontWeight: '800', marginLeft: spacing.xs },
  });
};
