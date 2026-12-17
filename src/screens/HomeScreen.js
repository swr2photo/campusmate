import { Pressable } from '../components/NativePressable';
import NativeCard from '../components/NativeCard';
import { getDiscoveryInfoForPhoto, getDiscoveryInfoSlots, getDiscoverySummary, getProfilePhotos, getProfileUniversityLabel, getUniqueProfileTracks } from '../utils/discoveryPresentation';
import Text from '../components/AppText';
import { useToast } from '../context/ToastContext';
import { showInAppNotification } from '../components/InAppNotificationBanner';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Image from '../components/CachedImage';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { resendEmailVerification } from '../services/authService';
import {
  MATCHING_ACTIVITY_OPTIONS,
  MATCHING_AGE_MIN,
  MATCHING_DEFAULT_AGE_MAX,
  MATCHING_GENDER_OPTIONS,
  MATCHING_PACE_OPTIONS,
  MATCHING_YEAR_OPTIONS,
  createMatchingOptionState,
  getSelectedMatchingValues,
  matchesActivityDetailFilters,
  normalizeMatchingAge,
  profileHasPhoto,
  pruneActivityDetailFilters,
} from '../data/matchingFilters';
import { useAppActions, useAppConversations, useAppFeed, useAppProfile } from '../context/AppContext';
import { IosLikeScreen } from '../components/iosLike';
import FeatureIcon from '../components/FeatureIcon';
import NativeAdCard, { useNativeAdsEligible } from '../components/NativeAdCard';
import { discoveryAdDue } from '../utils/adPolicy';
import { useEntitlement } from '../context/MembershipContext';
import { FEATURE_ADVANCED_FILTERS, FEATURE_SUPER_LIKE, FEATURE_CAMPUS_PASSPORT } from '../data/plans';
import { allowedMatchingPreferences, recordSecureDiscoveryAction, refreshSecureDiscovery, secureDiscoveryConfigured } from '../services/secureDiscoveryService';
import GreetingComposerSheet from '../components/GreetingComposerSheet';
import { TourTarget } from '../context/AppTourContext';
import { HomeCardSkeleton, SkeletonBox } from '../components/LikesSkeleton';
import { useDiscoveryDeckState } from '../hooks/useDiscoveryDeckState';
import { getImageRequestUri, useProfileImagePrefetch } from '../utils/useRemoteImage';
import ProfilePhotoCarousel from '../components/ProfilePhotoCarousel';
import { formatReadableDate } from '../utils/formatters';
import {
  noteDismissWithoutOpen,
  noteProfileOpened,
  rewindEligibleProfileId,
  subscribeRewindEligibility,
} from '../utils/rewindEligibility';
import { radius, spacing, type, useTheme } from '../theme';
import * as Haptics from 'expo-haptics';
import CampusVibeBanner from '../components/discovery/CampusVibeBanner';
import PhotoInfoSwitcher from '../components/discovery/PhotoInfoSwitcher';
import AnimatedStatusBadge from '../components/status/AnimatedStatusBadge';
import ParticleBurst from '../components/effects/ParticleBurst';
import { captureMatchSession, celebrateMatch, isMatchSessionCurrent } from '../utils/matchCelebration';
import { statusBadgeFor } from '../utils/userStatus';
import { useProfilePresence, isUserOnline } from '../hooks/useProfilePresence';
import { useFloatingTabBarInset } from '../components/FloatingGlassTabBar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useResponsiveSize } from '../hooks/useResponsiveSize';

// Quick activity categories with vector icons (100% Zero-Emoji)
const QUICK_ACTIVITIES = [
  { id: 'all', label: 'ทั้งหมด', symbol: 'sparkles' },
  { id: 'study', label: 'ติวสอบ', symbol: 'book.closed.fill' },
  { id: 'food', label: 'ทานอาหาร', symbol: 'fork.knife' },
  { id: 'gym', label: 'ฟิตเนส', symbol: 'dumbbell.fill' },
  { id: 'chill', label: 'คาเฟ่ & ชิล', symbol: 'cup.and.saucer.fill' },
  { id: 'gaming', label: 'บอร์ดเกม', symbol: 'gamecontroller.fill' },
  { id: 'running', label: 'วิ่ง', symbol: 'figure.run' },
  { id: 'sports', label: 'กีฬา', symbol: 'sportscourt.fill' },
];

const FACULTY_COLORS = ['#5B8DEF', '#E8734A', '#2FA36B', '#B57BEE', '#E85D9A', '#12A5A5', '#D8901B', '#6C63FF'];

// Stable, vivid colour per faculty name for its chip.
function facultyColor(name) {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) hash = (hash * 31 + name.charCodeAt(index)) >>> 0;
  return FACULTY_COLORS[hash % FACULTY_COLORS.length];
}

function stripEmojis(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}]/gu, '')
    .trim();
}

function useRewindEligibleId() {
  const [profileId, setProfileId] = useState(rewindEligibleProfileId);
  useEffect(() => subscribeRewindEligibility(setProfileId), []);
  return profileId;
}

export default function HomeScreen({ onOpenLikes }) {
  const { showToast } = useToast();
  const { colors, isDark } = useTheme();
  const advancedFilters = useEntitlement(FEATURE_ADVANCED_FILTERS);
  const superLike = useEntitlement(FEATURE_SUPER_LIKE);
  // Android: the glass tab bar floats over the scene; keep the last card clear of it.
  const tabBarInset = useFloatingTabBarInset();
  const {
    availableProfiles = [],
    hasMoreProfiles = false,
    isLoadingMoreProfiles = false,
    isResolvingDistances = false,
    isDiscoveryReady = false,
    discoveryError = null,
    matchedProfileIds = [],
    selectedMeetup,

    canRewindSkippedProfiles,
  } = useAppFeed();
  const {
    dismissProfile,
    getMeetupStats,
    loadMoreProfiles,
    matchProfile,
    recycleSkippedProfiles,
    retryDiscovery,
  } = useAppActions();
  const { profile } = useAppProfile();
  const { conversations = [] } = useAppConversations();

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [actionInProgress, setActionInProgress] = useState(false);

  // Free plan: now and then an ad takes one card's place (see discoveryAdDue).
  const { eligible: adsEligible } = useNativeAdsEligible();
  const adClock = useRef({ swipes: 0, lastAdSwipe: 0, lastAdAt: 0 });
  const [adSlotKey, setAdSlotKey] = useState(null);
  const noteSwipe = useCallback(() => {
    const clock = adClock.current;
    clock.swipes += 1;
    const now = Date.now();
    if (adsEligible && discoveryAdDue({ ...clock, now })) {
      clock.lastAdSwipe = clock.swipes;
      clock.lastAdAt = now;
      setAdSlotKey(`deck-ad-${clock.swipes}`);
    }
  }, [adsEligible]);
  const closeAdSlot = useCallback(() => setAdSlotKey(null), []);

  const recycleLock = useRef(false);
  const preferences = allowedMatchingPreferences(profile?.matchingPreferences, advancedFilters.allowed);

  const faculty = preferences.sameFacultyOnly === true ? 'all' : (preferences.faculty || 'all');
  const sameFacultyOnly = preferences.sameFacultyOnly === true;
  const ageMin = normalizeMatchingAge(preferences.ageMin, MATCHING_AGE_MIN);
  const ageMax = Math.max(ageMin, normalizeMatchingAge(preferences.ageMax, MATCHING_DEFAULT_AGE_MAX));
  const years = createMatchingOptionState(MATCHING_YEAR_OPTIONS, preferences.years || []);
  const genders = createMatchingOptionState(MATCHING_GENDER_OPTIONS, preferences.genders || []);
  const activities = createMatchingOptionState(MATCHING_ACTIVITY_OPTIONS, preferences.activities || []);
  const paces = createMatchingOptionState(MATCHING_PACE_OPTIONS, preferences.paces || []);
  const activityDetailFilters = useMemo(
    () => pruneActivityDetailFilters(preferences.activityDetails, preferences.activities || []),
    [preferences.activityDetails, preferences.activities]
  );
  const activeFacultyFilter = sameFacultyOnly ? (profile?.faculty || 'all') : faculty;
  const maxDistance = Number(preferences.maxDistance);
  const requirePhoto = preferences.requirePhoto === true;
  const meetupStats = selectedMeetup && profile ? getMeetupStats(profile) : null;

  const filteredProfiles = useMemo(() => {
    const serverFiltered = secureDiscoveryConfigured();
    const filtered = availableProfiles.filter((candidate) => {
      // Quick Category Filter from Top Carousel (transient UI pill)
      if (selectedCategory !== 'all') {
        const candidateActs = candidate.activities || [candidate.activity].filter(Boolean);
        if (!candidateActs.includes(selectedCategory) && candidate.activity !== selectedCategory) {
          return false;
        }
      }
      // When the backend already applied the user's matching filters against
      // authoritative owner records, do not re-filter privacy-masked public cards.
      if (serverFiltered) return true;

      if (activeFacultyFilter !== 'all' && candidate.faculty !== activeFacultyFilter) return false;
      if (sameFacultyOnly && candidate.faculty !== profile?.faculty) return false;
      const candidateAge = Number(candidate.age);
      if (Number.isFinite(candidateAge) && (candidateAge < ageMin || candidateAge > ageMax)) return false;
      const selectedYears = getSelectedMatchingValues(MATCHING_YEAR_OPTIONS, years);
      if (selectedYears.length && candidate.year && !selectedYears.includes(candidate.year)) return false;
      const selectedGenders = getSelectedMatchingValues(MATCHING_GENDER_OPTIONS, genders);
      if (selectedGenders.length && candidate.gender && !selectedGenders.includes(candidate.gender)) return false;

      const selectedActivities = getSelectedMatchingValues(MATCHING_ACTIVITY_OPTIONS, activities);
      if (selectedActivities.length) {
        const candidateActivities = candidate.activities || [candidate.activity].filter(Boolean);
        if (!selectedActivities.some((item) => candidateActivities.includes(item) || candidate.activity === item)) {
          return false;
        }
      }
      const selectedPaces = getSelectedMatchingValues(MATCHING_PACE_OPTIONS, paces);
      if (selectedPaces.length && candidate.pace && !selectedPaces.includes(candidate.pace)) return false;
      if (!matchesActivityDetailFilters(candidate, activityDetailFilters)) return false;
      if (requirePhoto && !profileHasPhoto(candidate)) return false;
      if (
        Number.isFinite(maxDistance)
        && maxDistance > 0
        && typeof candidate.distance === 'number'
        && candidate.distance > maxDistance
      ) {
        return false;
      }
      return true;
    });
    // Preserve rewind priority first, then follow the exact server-ranked order
    // (boosted -> compatibility score -> daily tie-break) without re-shuffling.
    const restored = [];
    const ranked = [];
    filtered.forEach((item) => {
      if (Number.isFinite(item?.rewindPriority)) restored.push(item);
      else ranked.push(item);
    });
    restored.sort((a, b) => b.rewindPriority - a.rewindPriority);
    return restored.length ? [...restored, ...ranked] : ranked;
  }, [
    activeFacultyFilter,
    activityDetailFilters,
    ageMax,
    ageMin,
    activities,
    availableProfiles,
    genders,
    paces,
    maxDistance,
    profile?.faculty,
    requirePhoto,
    sameFacultyOnly,
    selectedCategory,
    years,
  ]);

  const currentProfile = filteredProfiles[0] || null;
  const currentCandidateId = currentProfile?.id;
  const nextCandidateId = filteredProfiles[1]?.id;
  const presenceRecords = useProfilePresence([currentCandidateId, nextCandidateId]);
  const isCurrentOnline = Boolean(currentCandidateId && isUserOnline(presenceRecords[currentCandidateId]));
  useProfileImagePrefetch(filteredProfiles.slice(1, 4));
  const deck = useDiscoveryDeckState({
    hasCandidate: isDiscoveryReady && Boolean(currentProfile),
    isDiscoveryReady,
    isLoadingMoreProfiles,
    isResolvingDistances,
    discoveryError,
    retryDiscovery,
  });

  useEffect(() => {
    if (!discoveryError) return;
    const rawMsg = discoveryError?.message || 'โหลดโปรไฟล์ไม่สำเร็จ';
    const cleanMsg = rawMsg.replace(/\s*\[\d{3}\]/g, '').trim();
    showInAppNotification({
      title: 'ค้นหาเพื่อน',
      message: cleanMsg,
      tone: 'warning',
      icon: 'exclamationmark.triangle.fill',
    });
  }, [discoveryError]);

  useEffect(() => {
    if (currentProfile || isLoadingMoreProfiles || isResolvingDistances || !hasMoreProfiles) {
      recycleLock.current = false;
      return undefined;
    }
    if (recycleLock.current) return undefined;
    recycleLock.current = true;
    const timer = setTimeout(() => {
      void loadMoreProfiles()?.catch?.((error) => {
        console.warn('[HomeScreen] loadMoreProfiles error:', error?.message || error);
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [currentProfile, hasMoreProfiles, isLoadingMoreProfiles, isResolvingDistances, loadMoreProfiles]);

  const rewindEligibleId = useRewindEligibleId();
  const rewindEntrance = useRef(new Animated.Value(1)).current;
  const rewindPending = useRef(false);

  const restartDeck = useCallback(async () => {
    // The server reauthorizes a pending skip; local history may be stale.
    if (actionInProgress) return;
    setActionInProgress(true);
    rewindPending.current = true;
    try {
      const result = await recycleSkippedProfiles();
      if (!result?.profile && !result?.busy && !result?.plusRequired) {
        rewindPending.current = false;
        showToast('ไม่มีรายการที่ย้อนกลับได้ในขณะนี้', 'info');
      }
    } catch (error) {
      rewindPending.current = false;
      if (error?.details?.reason === 'PLUS_REQUIRED') router.push('/membership');
      else showToast(error?.message || 'ย้อนกลับไม่สำเร็จ กรุณาลองอีกครั้ง', 'error');
    }
    finally { setActionInProgress(false); }
  }, [actionInProgress, recycleSkippedProfiles, showToast]);

  useEffect(() => {
    if (!currentProfile?.id || !rewindPending.current) return undefined;
    rewindPending.current = false;
    rewindEntrance.setValue(0);
    const animation = Animated.timing(rewindEntrance, {
      toValue: 1,
      duration: 360,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [currentProfile?.id, rewindEntrance]);

  const handlePass = useCallback(async () => {
    if (!currentProfile || actionInProgress) return;
    noteDismissWithoutOpen(currentProfile.id);
    setActionInProgress(true);
    try {
      await dismissProfile(currentProfile.id);
      noteSwipe();
    } catch (error) {
      console.warn('[HomeScreen] dismissProfile error:', error?.message || error);
    } finally {
      setActionInProgress(false);
    }
  }, [actionInProgress, currentProfile, dismissProfile, noteSwipe]);

  const [greetingOpen, setGreetingOpen] = useState(false);

  const handleMatch = useCallback(async (greeting = '') => {
    if (!currentProfile || actionInProgress) return;
    const matchSession = captureMatchSession();
    setActionInProgress(true);
    try {
      const result = await matchProfile(currentProfile, greeting);
      if (!isMatchSessionCurrent(matchSession)) return;
      noteSwipe();
      if (result?.queued) showToast('บันทึกถูกใจไว้แล้ว จะส่งเมื่อเชื่อมต่ออินเทอร์เน็ต', 'info');
      if (result?.matched && result?.conversationId) {
        const openChat = () => router.push({ pathname: '/chat-room', params: { chatId: result.conversationId } });
        const celebrated = await celebrateMatch({ partner: currentProfile, alreadyMatched: result.alreadyMatched, onOpenChat: openChat, session: matchSession });
        if (!celebrated && isMatchSessionCurrent(matchSession)) openChat();
      }
    } catch (error) {
      console.warn('[HomeScreen] matchProfile error:', error?.message || error);
      showToast(error?.discoveryActionCommitted ? 'บันทึกถูกใจแล้ว แต่เปิดแชตไม่สำเร็จ ลองเปิดจากหน้าแชตอีกครั้ง' : 'ส่งถูกใจไม่สำเร็จ กรุณาลองอีกครั้ง', 'info');
    } finally {
      setActionInProgress(false);
    }
  }, [actionInProgress, currentProfile, matchProfile, noteSwipe, showToast]);


  const handleSuperLike = useCallback(async (customMessage = '') => {
    if (!currentProfile || actionInProgress) return;
    if (!superLike.guard()) return;
    setActionInProgress(true);
    try {
      const matchSession = captureMatchSession();
      noteSwipe();
      const result = await recordSecureDiscoveryAction(currentProfile.id, 'super_like', customMessage);
      showToast('ส่ง Super Like ให้แล้ว! ⭐', 'success');
      if (result?.matched && result?.conversationId) {
        const openChat = () => router.push({ pathname: '/chat-room', params: { chatId: result.conversationId } });
        const celebrated = await celebrateMatch({ partner: currentProfile, alreadyMatched: result.alreadyMatched, onOpenChat: openChat, session: matchSession });
        if (!celebrated && isMatchSessionCurrent(matchSession)) openChat();
      }
    } catch (error) {
      console.warn('[HomeScreen] superLike error:', error?.message || error);
      showToast(error?.message || 'ส่ง Super Like ไม่สำเร็จ', 'error');
    } finally {
      setActionInProgress(false);
    }
  }, [actionInProgress, currentProfile, noteSwipe, showToast, superLike]);

  const sendGreeting = useCallback((text, kind) => {
    setGreetingOpen(false);
    if (kind === 'super') handleSuperLike(text);
    else handleMatch(text);
  }, [handleMatch, handleSuperLike]);

  const handleDirectChat = useCallback(() => {
    if (!currentProfile || actionInProgress) return;
    const convo = conversations?.find(c => c?.participants?.includes?.(currentProfile.id) || c?.otherUser?.id === currentProfile.id);
    if (isCurrentMatched && convo?.id) {
      router.push({ pathname: '/chat-room', params: { chatId: convo.id } });
    } else {
      setGreetingOpen(true);
    }
  }, [actionInProgress, conversations, currentProfile, isCurrentMatched]);

  const tourScrollRef = useRef(null);

  const handleOpenProfile = useCallback(() => {
    if (!currentProfile) return;
    noteProfileOpened(currentProfile.id);
    router.push({ pathname: '/discover-profile', params: { profileId: currentProfile.id } });
  }, [currentProfile]);

  const isCurrentMatched = Boolean(
    currentProfile?.isMatched || (currentProfile?.id && matchedProfileIds.includes(currentProfile.id))
  );

  const [pullRefreshing, setPullRefreshing] = useState(false);
  const handlePullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      if (typeof refreshSecureDiscovery === 'function') {
        await refreshSecureDiscovery();
      }
      retryDiscovery?.();
    } catch (_) {}
    finally {
      setPullRefreshing(false);
    }
  }, [retryDiscovery]);

  return (
    <IosLikeScreen>
      <ScrollView
        ref={tourScrollRef}
        contentContainerStyle={[styles.content, tabBarInset > 0 && { paddingBottom: tabBarInset + spacing.lg }]}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={(
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={handlePullRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        )}
        showsVerticalScrollIndicator={false}
      >


        {/* 1. Live campus vibe: weather, mascot, people around, map shortcut */}
        <CampusVibeBanner count={availableProfiles.length} hasMore={hasMoreProfiles} />

        {/* Unverified users: their profile stays hidden until face verification. */}


        {/* 2. Activity Filter Carousel */}
        <TourTarget id="home.activities" scrollRef={tourScrollRef}>
          <ActivityFilterStrip
            categories={QUICK_ACTIVITIES}
            onSelect={setSelectedCategory}
            selected={selectedCategory}
          />
        </TourTarget>

        {/* 3. Why this person: one line, so the card itself stays on screen */}
        <TourTarget id="home.dailyPick" scrollRef={tourScrollRef}>
          <DailyPickLine candidate={deck.state === 'card' && !adSlotKey ? currentProfile : null} state={deck.state} />
        </TourTarget>

        {/* 4. Main Profile Card, an occasional ad, or Empty State */}
        {adSlotKey && adsEligible && deck.state === 'card' ? (
          <DiscoveryAdCard key={adSlotKey} onDone={closeAdSlot} />
        ) : deck.state === 'card' ? (
          <>
            <TourTarget id="home.deck" scrollRef={tourScrollRef}>
              <Animated.View style={{
                opacity: rewindEntrance,
                transform: [{
                  translateX: rewindEntrance.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-28, 0],
                  }),
                }],
              }}
              >
                <DiscoverProfileCard
                  key={currentProfile.id}
                  candidate={currentProfile}
                  isMatched={isCurrentMatched}
                  isOnline={isCurrentOnline}
                  nextCandidate={filteredProfiles[1] || null}
                  onPress={handleOpenProfile}
                  tabBarInset={tabBarInset}
                />
              </Animated.View>
            </TourTarget>

            {/* 5. 5-Button Tactile Action Bar */}
            <TourTarget id="home.actions" scrollRef={tourScrollRef} scrollOffset={360}>
              <DiscoveryActionBar
                canRewind={Boolean(canRewindSkippedProfiles)}
                disabled={actionInProgress}
                isMatched={isCurrentMatched}
                onChat={handleDirectChat}
                onMatch={handleMatch}
                onSuperLike={handleSuperLike}
                onPass={handlePass}
                onRestart={restartDeck}
              />
            </TourTarget>
          </>
        ) : deck.state === 'error' ? (
          deck.gate
            ? <EmailGateState gate={deck.gate} onRetry={deck.retry} />
            : <DiscoveryErrorState offline={deck.offline} stalled={deck.stalled} onRetry={deck.retry} />
        ) : deck.state === 'loading' ? (
          <TourTarget id="home.deck" scrollRef={tourScrollRef}>
            <HomeCardSkeleton />
          </TourTarget>
        ) : (
          <TourTarget id="home.deck" scrollRef={tourScrollRef}>
            <EmptyState loading={false} onReset={restartDeck} />
          </TourTarget>
        )}
      </ScrollView>
      <GreetingComposerSheet visible={greetingOpen} profile={currentProfile} imageUri={currentProfile ? getImageRequestUri(currentProfile.avatarUri, currentProfile.avatarRevision) : null} onCancel={() => setGreetingOpen(false)} onSend={sendGreeting} colors={colors} isDark={isDark} />
    </IosLikeScreen>
  );
}

function ActivityFilterStrip({ categories, selected, onSelect }) {
  const { colors, isDark } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filterStripContainer}
    >
      {categories.map((cat) => {
        const active = selected === cat.id;
        return (
          <Pressable
            key={cat.id}
            accessibilityRole="button"
            onPress={() => onSelect(cat.id)}
            style={({ pressed }) => [
              styles.filterChip,
              {
                backgroundColor: active
                  ? colors.primary
                  : (isDark ? colors.surfaceRaised : colors.surface),
                borderColor: active ? colors.primary : colors.line,
              },
              pressed && styles.pressed,
            ]}
          >
            <FeatureIcon
              color={active ? colors.onPrimary : (isDark ? colors.inkSoft : colors.inkMuted)}
              name={cat.symbol}
              size={13}
            />
            <Text
              style={[
                styles.filterChipText,
                { color: active ? colors.onPrimary : colors.ink },
              ]}
            >
              {cat.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function DailyPickLine({ candidate, state }) {
  const { colors, isDark } = useTheme();
  const summary = getDiscoverySummary(candidate);
  const text = candidate
    ? summary.reason
    : state === 'loading' ? 'กำลังค้นหาเพื่อนที่ตรงกับตัวกรอง…'
      : state === 'error' ? 'เชื่อมต่อไม่สำเร็จ ลองโหลดอีกครั้งด้านล่าง'
        : 'ลองเลือกกิจกรรมหรือปรับตัวกรอง';
  return (
    <View style={styles.pickLine}>
      <View style={styles.pickLineIcon}>
        <FeatureIcon color={colors.ink} name="star.fill" size={14} />
      </View>
      <Text numberOfLines={1} style={[styles.pickLineText, { color: colors.inkMuted }]}>
        <Text style={[styles.pickLineTitle, { color: colors.ink }]}>แนะนำให้รู้จัก</Text>
        {text ? `  ·  ${text}` : ''}
      </Text>
      {candidate && summary.score !== null ? (
        <View style={[styles.matchScoreBadge, { backgroundColor: isDark ? 'rgba(59,130,246,0.25)' : '#DBEAFE' }]}>
          <Text style={[styles.matchScoreText, { color: colors.accentText }]}>เข้ากัน {summary.score}%</Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * An ad in place of one card. "ดูโปรไฟล์ถัดไป" is there from the start, and
 * no fill, an error or a slow load moves straight on, so the deck never waits.
 */
function DiscoveryAdCard({ onDone }) {
  const { colors } = useTheme();
  const [loaded, setLoaded] = useState(false);
  const loadedRef = useRef(false);
  const report = useCallback((status) => {
    if (status === 'loaded') {
      loadedRef.current = true;
      setLoaded(true);
    } else if (!loadedRef.current) {
      onDone();
    }
  }, [onDone]);
  useEffect(() => {
    const timer = setTimeout(() => { if (!loadedRef.current) onDone(); }, 5000);
    return () => clearTimeout(timer);
  }, [onDone]);
  return (
    <View style={styles.deckAd}>
      {!loaded ? (
        <View style={[styles.deckAdLoading, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <SkeletonBox width="100%" height="100%" borderRadius={0} />
        </View>
      ) : null}
      <NativeAdCard variant="deck" onStatus={report} />
      <Pressable
        accessibilityLabel="ข้ามโฆษณาและดูโปรไฟล์ถัดไป"
        accessibilityRole="button"
        onPress={onDone}
        style={({ pressed }) => [styles.deckAdNext, { backgroundColor: colors.surfaceRaised || colors.card, borderColor: colors.line }, pressed && styles.pressed]}
      >
        <Text style={[styles.deckAdNextText, { color: colors.ink }]}>ดูโปรไฟล์ถัดไป</Text>
        <FeatureIcon color={colors.ink} name="chevron.right" size={15} />
      </Pressable>
    </View>
  );
}

function DailyPickBanner({ candidate, state, onOpenCandidate }) {
  const { colors, isDark } = useTheme();
  const summary = getDiscoverySummary(candidate);
  return (
    <Pressable nativeCardSurface
      accessibilityLabel={candidate ? 'แนะนำให้รู้จัก แตะเพื่อดูโปรไฟล์' : state === 'loading' ? 'กำลังค้นหาเพื่อน' : state === 'error' ? 'ยังโหลดคำแนะนำไม่ได้' : 'ยังไม่มีคำแนะนำในหมวดนี้'}
      accessibilityRole={candidate ? 'button' : 'text'}
      disabled={!candidate}
      onPress={onOpenCandidate}
      style={({ pressed }) => [
        styles.dailyPickCard,
        {
          backgroundColor: isDark ? 'rgba(30,41,59,0.7)' : '#FFFFFF',
          borderColor: isDark ? 'rgba(59,130,246,0.25)' : 'rgba(37,99,235,0.16)',
        },
        pressed && styles.pressed,
      ]}
    >
      <LinearGradient
        colors={
          isDark
            ? ['rgba(37,99,235,0.18)', 'rgba(30,41,59,0.4)', 'rgba(99,102,241,0.15)']
            : ['rgba(238,244,255,0.95)', 'rgba(248,250,252,0.85)', 'rgba(240,245,255,0.95)']
        }
        end={{ x: 1, y: 0.5 }}
        start={{ x: 0, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.dailyPickBody}>
        {/* Star Icon Badge */}
        <View style={styles.dailyPickStarBadge}>
          <FeatureIcon color={colors.ink} name="star.fill" size={18} />
        </View>

        {/* Center: Info */}
        <View style={styles.dailyPickCenter}>
          <View style={styles.dailyPickTitleRow}>
            <Text numberOfLines={1} style={[styles.dailyPickTitle, { color: colors.ink }]}>
              แนะนำให้รู้จัก
            </Text>
            {candidate && summary.score !== null ? (
              <View style={[styles.matchScoreBadge, { backgroundColor: isDark ? 'rgba(59,130,246,0.25)' : '#DBEAFE' }]}>
                <Text style={[styles.matchScoreText, { color: colors.accentText }]}>เข้ากัน {summary.score}%</Text>
              </View>
            ) : null}
          </View>
          <Text numberOfLines={1} style={[styles.dailyPickDesc, { color: colors.inkMuted }]}>
            {candidate ? summary.reason : state === 'loading' ? 'กำลังค้นหาเพื่อนที่ตรงกับตัวกรอง…' : state === 'error' ? 'เชื่อมต่อไม่สำเร็จ ลองโหลดอีกครั้งด้านล่าง' : 'ลองเลือกกิจกรรมหรือปรับตัวกรอง'}
          </Text>
        </View>

        {/* Right: CTA Button (only when there is someone to open) */}
        {candidate ? (
          <View style={styles.dailyPickActionCol}>
            <View style={styles.dailyPickActionBtn}>
              <Text style={[styles.dailyPickActionText, { color: colors.accentText }]}>ดูทันที</Text>
              <FeatureIcon color={colors.accentText} name="chevron.right" size={14} />
            </View>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function DiscoverProfileCard({ candidate, isMatched, isOnline, nextCandidate, onPress, tabBarInset = 0 }) {
  const { colors, isDark } = useTheme();
  const { campus } = useAppFeed();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { bannerHeight } = useResponsiveSize();
  const [photoWidth, setPhotoWidth] = useState(0);
  const [photoIndex, setPhotoIndex] = useState(0);
  const cardWidth = photoWidth || Math.max(0, windowWidth - spacing.md * 2);
  // 3:4 when it fits; on Android with the floating tab bar, account for the
  // banner, filter strip, action bar and floating bar so Like/Pass stay on screen.
  const androidFitHeight = Platform.OS === 'android' && tabBarInset > 0
    ? Math.max(330, windowHeight - insets.top - tabBarInset - bannerHeight - 274)
    : windowHeight * 0.58;
  const cardHeight = Math.round(Math.min(cardWidth * 4 / 3, Math.max(330, androidFitHeight)));

  const candidateUniversity = getProfileUniversityLabel(candidate, campus);
  const status = statusBadgeFor(candidate);
  const summary = getDiscoverySummary(candidate);
  const photoCount = getProfilePhotos(candidate, getImageRequestUri).length;
  const infoForPhoto = getDiscoveryInfoForPhoto(getDiscoveryInfoSlots(candidate, candidateUniversity), photoIndex, photoCount);

  return (
    <View style={styles.deckStack}>
      {/* The next person's card peeks out below: the deck reads as a stack. */}
      {nextCandidate ? (
        <View
          pointerEvents="none"
          style={[styles.deckPeek, { backgroundColor: nextCandidate.avatarColor || (isDark ? '#18181B' : '#E2E8F0') }]}
        />
      ) : null}
      <NativeCard style={[styles.profileCard, { backgroundColor: candidate.avatarColor || colors.card, height: cardHeight }]}>
        <View
          onLayout={(event) => {
            const next = Math.round(event?.nativeEvent?.layout?.width || 0);
            if (next > 0 && next !== photoWidth) setPhotoWidth(next);
          }}
          style={[styles.cardPhoto, { height: cardHeight }]}
        >
          <ProfilePhotoCarousel
            profile={candidate}
            height={cardHeight}
            width={cardWidth}
            interactive
            onPress={onPress}
            swipePhotos
            tapToChangePhotos={false}
            footerBlurHeight={Math.min(300, Math.max(200, Math.round(cardHeight * 0.40)))}
            onSelectedIndexChange={setPhotoIndex}
          />
        </View>

        {/* Top badges: only real signals (verification, boost, server match score). */}
        <View pointerEvents="none" style={styles.cardTopBadges}>
          <View style={styles.cardTopLeftBadges}>
            {status ? <AnimatedStatusBadge kind={status.kind} text={status.text} /> : null}
            <View style={styles.badgeRow}>
              {candidate.isBoosted ? (
                <View style={[styles.glassBadge, { borderColor: 'rgba(245, 158, 11, 0.7)', backgroundColor: 'rgba(245, 158, 11, 0.25)' }]}>
                  <FeatureIcon color="#FFFFFF" name="bolt.fill" size={11} />
                  <Text style={[styles.glassBadgeText, { color: '#F59E0B', fontWeight: '800' }]}>BOOSTED</Text>
                </View>
              ) : null}
              {(candidate.isPlus || candidate.isVip) ? (
                <View style={[styles.glassBadge, { borderColor: 'rgba(245, 158, 11, 0.7)', backgroundColor: 'rgba(245, 158, 11, 0.2)' }]}>
                  <FeatureIcon color="#FFFFFF" name="crown.fill" size={11} />
                  <Text style={[styles.glassBadgeText, { color: '#F59E0B', fontWeight: '800' }]}>PLUS VIP</Text>
                </View>
              ) : null}
            </View>
          </View>

          {isMatched ? (
            <View style={[styles.glassBadge, styles.matchedBadge]}>
              <FeatureIcon color="#FFFFFF" name="checkmark.circle.fill" size={11} />
              <Text style={[styles.glassBadgeText, { color: '#10B981', fontWeight: '700' }]}>แมตช์แล้ว</Text>
            </View>
          ) : summary.score !== null ? (
            <View style={styles.glassBadge}>
              <FeatureIcon color="#FFFFFF" name="sparkles" size={11} />
              <Text style={styles.glassBadgeText}>เข้ากัน {summary.score}%</Text>
            </View>
          ) : null}
        </View>

        {/* Bottom Details Overlay */}
        <Pressable
          accessibilityHint="แตะเพื่อเปิดโปรไฟล์"
          accessibilityLabel={`ดูรายละเอียดโปรไฟล์ของ ${candidate.name || 'เพื่อน'}`}
          accessibilityRole="button"
          onPress={onPress}
          style={styles.cardBottomOverlay}
        >
          <View pointerEvents="box-none" style={styles.heroHeaderRow}>
            <View pointerEvents="none" style={styles.heroHeaderCopy}>
              <View style={styles.nameRow}>
                {isOnline ? (
                  <View
                    accessibilityLabel="ออนไลน์"
                    accessible
                    style={styles.onlineDot}
                  />
                ) : null}
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={[
                    styles.heroName,
                    (candidate.name || '').length > 20 && { fontSize: 18, lineHeight: 24 },
                    (candidate.name || '').length > 14 && (candidate.name || '').length <= 20 && { fontSize: 20, lineHeight: 26 },
                  ]}
                >
                  {stripEmojis(candidate.name)}{candidate.age ? ` ${candidate.age}` : ''}
                </Text>
                {candidate.isFaceVerified ? (
                  <FeatureIcon
                    accessibilityLabel="ยืนยันใบหน้าแล้ว"
                    color="#38BDF8"
                    name="checkmark.seal.fill"
                    size={20}
                  />
                ) : null}
              </View>
            </View>

            <View pointerEvents="none" style={styles.heroExpandBtn}>
              <FeatureIcon color="#111827" name="arrow.up" size={20} />
            </View>
          </View>

          <PhotoInfoSwitcher slots={infoForPhoto.slots} group={infoForPhoto.group} />
        </Pressable>
      </NativeCard>
    </View>
  );
}

function DiscoveryActionBar({ canRewind, disabled, isMatched, onRestart, onPass, onSuperLike, onMatch, onChat }) {
  const { colors, isDark } = useTheme();
  const [heartBurst, setHeartBurst] = useState(0);
  const [starBurst, setStarBurst] = useState(0);
  const [helloBurst, setHelloBurst] = useState(0);
  const like = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setHeartBurst((value) => value + 1);
    onMatch?.();
  };
  const superLike = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    setStarBurst((value) => value + 1);
    onSuperLike?.();
  };
  const greet = () => {
    Haptics.selectionAsync().catch(() => {});
    setHelloBurst((value) => value + 1);
    onChat?.();
  };
  return (
    <View style={styles.actionBar}>
      {/* 1. Undo / Rewind */}
      {canRewind ? (
        <Pressable
          accessibilityLabel="ย้อนกลับไปยังคนที่กดไม่เลือกไว้"
          accessibilityRole="button"
          disabled={disabled}
          onPress={onRestart}
          style={({ pressed }) => [
            styles.actionBtnSmall,
            {
              backgroundColor: isDark ? 'rgba(30,41,59,0.7)' : colors.surface,
              borderColor: isDark ? 'rgba(100,116,139,0.3)' : colors.line,
            },
            pressed && styles.pressed,
          ]}
        >
          <FeatureIcon color={colors.inkMuted || '#64748B'} name="arrow.counterclockwise" size={17} />
        </Pressable>
      ) : null}

      {/* 2. ปุ่มข้าม (✕) */}
      <Pressable
        accessibilityLabel="ข้ามคนนี้"
        accessibilityRole="button"
        disabled={disabled}
        onPress={onPass}
        style={({ pressed }) => [
          styles.actionBtnCircle,
          {
            backgroundColor: colors.card,
            borderColor: colors.line,
          },
          pressed && styles.pressed,
        ]}
      >
        <FeatureIcon color={colors.ink} name="xmark" size={24} />
      </Pressable>

      {/* 3. แถบส่งข้อความ (ส่งข้อความ...) */}
      <Pressable
        accessibilityLabel={isMatched ? "เปิดห้องแชต" : "ส่งข้อความทักทาย"}
        accessibilityRole="button"
        disabled={disabled}
        onPress={greet}
        style={({ pressed }) => [
          styles.actionMsgPill,
          {
            backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(241,245,249,0.95)',
            borderColor: isDark ? 'rgba(255,255,255,0.12)' : colors.line,
          },
          pressed && styles.pressed,
        ]}
      >
        <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.actionMsgText, { color: isDark ? 'rgba(255,255,255,0.75)' : colors.inkMuted }]}>
          {isMatched ? "ไปที่ห้องแชต..." : "ส่งข้อความ..."}
        </Text>
      </Pressable>

      {/* 4. ปุ่ม Super Like (★) */}
      <Pressable
        accessibilityLabel="ส่ง Super Like"
        accessibilityRole="button"
        disabled={disabled}
        onPress={superLike}
        style={({ pressed }) => [
          styles.actionBtnCircle,
          {
            backgroundColor: colors.card,
            borderColor: colors.line,
          },
          pressed && styles.pressed,
        ]}
      >
        <FeatureIcon color={colors.ink} name="star.fill" size={22} />
        <ParticleBurst burstKey={starBurst} icon="star.fill" color={colors.ink} distance={44} />
      </Pressable>

      {/* 5. ปุ่มถูกใจ (♥) */}
      <Pressable
        accessibilityLabel="ถูกใจและขอเชื่อมต่อเป็นเพื่อน"
        accessibilityRole="button"
        disabled={disabled}
        onPress={like}
        style={({ pressed }) => [
          styles.actionBtnCircle,
          {
            backgroundColor: colors.card,
            borderColor: colors.line,
          },
          pressed && styles.pressed,
        ]}
      >
        <FeatureIcon color={colors.ink} name="heart.fill" size={24} />
        <ParticleBurst burstKey={heartBurst} icon="heart.fill" color={colors.ink} distance={48} />
      </Pressable>
    </View>
  );
}

function MeetupBanner({ meetup, stats }) {
  const { colors, isDark } = useTheme();
  const meetupColor = colors.primaryDark;
  const meetupSoft = colors.primarySoft;
  const meetupBorder = isDark ? 'rgba(112,178,255,0.28)' : 'rgba(35,123,231,0.16)';
  return (
    <View style={[styles.meetupBanner, { backgroundColor: meetupSoft }]}>
      <Pressable accessibilityRole="button" onPress={() => router.navigate('/meetup')} style={({ pressed }) => [styles.meetupBannerMain, pressed && styles.pressed]}>
        <View style={styles.meetupIcon}>
          <FeatureIcon color={colors.ink} name="mappin.and.ellipse" size={16} />
        </View>
        <View style={styles.meetupCopy}>
          <View style={styles.meetupTitleRow}>
            <Text numberOfLines={1} style={[styles.meetupEyebrow, { color: colors.ink }]}>จุดนัดพบ</Text>
            <Text style={[styles.meetupStatus, { color: stats?.isFull ? colors.danger : meetupColor }]}>
              {stats ? (stats.isFull ? 'เต็มแล้ว' : `ร่วม ${stats.acceptedCount}/${stats.maxPeople}`) : 'พร้อม'}
            </Text>
          </View>
          <Text numberOfLines={1} style={[styles.meetupName, { color: colors.ink }]}>{meetup.name}</Text>
          <Text numberOfLines={1} style={[styles.meetupMeta, { color: colors.inkMuted }]}>
            {meetup.schedule?.date ? formatReadableDate(meetup.schedule.date) : 'แตะเพื่อจัดการจุดนัดพบ'}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="จัดการจุดนัดพบ"
        onPress={() => router.navigate('/meetup')}
        style={({ pressed }) => [styles.meetupManage, { backgroundColor: meetupColor }, pressed && styles.pressed]}
      >
        <Text style={[styles.meetupManageText, { color: colors.onPrimary }]}>จัดการ</Text>
      </Pressable>
    </View>
  );
}

function DiscoveryErrorState({ offline = false, stalled = false, onRetry }) {
  const { colors } = useTheme();
  const title = offline ? 'ไม่ได้เชื่อมต่ออินเทอร์เน็ต' : stalled ? 'โหลดโปรไฟล์นานกว่าปกติ' : 'โหลดโปรไฟล์ไม่สำเร็จ';
  const body = offline
    ? 'ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง โปรไฟล์จะโหลดเองเมื่อกลับมาออนไลน์'
    : 'อาจเป็นเพราะสัญญาณไม่เสถียร ลองอีกครั้งหรือปรับตัวกรองการจับคู่';
  return (
    <View accessibilityRole="alert" style={[styles.emptyState, { backgroundColor: colors.surfaceRaised }]}>
      <View style={styles.emptyIcon}>
        <FeatureIcon color={colors.ink} name={offline ? 'wifi.slash' : 'exclamationmark.triangle'} size={30} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.ink }]}>{title}</Text>
      <Text style={[styles.emptyText, { color: colors.inkMuted }]}>{body}</Text>
      <View style={styles.emptyActionRow}>
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={({ pressed }) => [styles.resetButton, { backgroundColor: colors.primary }, pressed && styles.pressed]}
        >
          <FeatureIcon color={colors.onPrimary} name="arrow.triangle.2.circlepath" size={16} />
          <Text style={[styles.resetButtonText, { color: colors.onPrimary }]}>ลองอีกครั้ง</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/matching-filters')}
          style={({ pressed }) => [styles.filterConfigButton, { borderColor: colors.line, backgroundColor: colors.surface }, pressed && styles.pressed]}
        >
          <FeatureIcon color={colors.ink} name="slider.horizontal.3" size={16} />
          <Text style={[styles.filterConfigButtonText, { color: colors.ink }]}>ปรับตัวกรอง</Text>
        </Pressable>
      </View>
    </View>
  );
}

// Discovery (and face verification) open once the account's campus email is
// confirmed; say so instead of "no profiles" or a network error.
function EmailGateState({ gate, onRetry }) {
  const { colors } = useTheme();
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState('');
  const campus = gate === 'CAMPUS_EMAIL_REQUIRED';
  const resend = async () => {
    if (sending) return;
    setSending(true);
    try {
      const sent = await resendEmailVerification();
      setNote(sent?.alreadyVerified ? 'อีเมลยืนยันแล้ว กด "ยืนยันแล้ว" เพื่อเริ่มหาเพื่อน' : 'ส่งอีเมลแล้ว เปิดลิงก์ในอีเมล แล้วกลับมากด "ยืนยันแล้ว"');
    } catch (error) {
      setNote(error?.message || 'ส่งอีเมลไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setSending(false);
    }
  };
  return (
    <View accessibilityRole="alert" style={[styles.emptyState, { backgroundColor: colors.surfaceRaised }]}>
      <View style={styles.emptyIcon}>
        <FeatureIcon color={colors.ink} name="envelope.fill" size={30} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.ink }]}>{campus ? 'ยืนยันอีเมลมหาวิทยาลัยก่อนนะ' : 'ยืนยันอีเมลก่อนเริ่มหาเพื่อน'}</Text>
      <Text style={[styles.emptyText, { color: colors.inkMuted }]}>
        {campus
          ? 'หาเพื่อนและยืนยันใบหน้าได้เมื่อยืนยันอีเมล @psu.ac.th แล้ว'
          : 'เปิดลิงก์ในอีเมลที่เราส่งให้ แล้วกลับมากด "ยืนยันแล้ว" จากนั้นจะหาเพื่อนและยืนยันใบหน้าได้'}
      </Text>
      {note ? <Text accessibilityLiveRegion="polite" style={[styles.emptyText, { color: colors.ink }]}>{note}</Text> : null}
      <View style={styles.emptyActionRow}>
        <Pressable
          accessibilityRole="button"
          onPress={campus ? () => router.push('/verify-campus-email') : onRetry}
          style={({ pressed }) => [styles.resetButton, { backgroundColor: colors.primary }, pressed && styles.pressed]}
        >
          <FeatureIcon color={colors.onPrimary} name={campus ? 'envelope.fill' : 'checkmark.circle.fill'} size={16} />
          <Text style={[styles.resetButtonText, { color: colors.onPrimary }]}>{campus ? 'ยืนยันอีเมล' : 'ยืนยันแล้ว'}</Text>
        </Pressable>
        {!campus ? (
          <Pressable
            accessibilityRole="button"
            disabled={sending}
            onPress={resend}
            style={({ pressed }) => [styles.filterConfigButton, { borderColor: colors.line, backgroundColor: colors.surface }, pressed && styles.pressed]}
          >
            <FeatureIcon color={colors.ink} name="paperplane.fill" size={16} />
            <Text style={[styles.filterConfigButtonText, { color: colors.ink }]}>{sending ? 'กำลังส่ง…' : 'ส่งอีเมลอีกครั้ง'}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function EmptyState({ loading = false, onReset }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.emptyState, { backgroundColor: colors.surfaceRaised }]}>
      <View style={styles.emptyIcon}>
        {loading ? (
          <SkeletonBox width={28} height={28} borderRadius={14} />
        ) : (
          <FeatureIcon color={colors.ink} name="person.2.slash" size={30} />
        )}
      </View>
      <Text style={[styles.emptyTitle, { color: colors.ink }]}>
        {loading ? 'กำลังค้นหาเพื่อนที่ตรงกัน…' : 'ยังไม่มีโปรไฟล์ที่ตรงกันในหมวดนี้'}
      </Text>
      <Text style={[styles.emptyText, { color: colors.inkMuted }]}>
        {loading
          ? 'กำลังโหลดโปรไฟล์และตรวจสอบระยะทาง โปรไฟล์จะแสดงเองเมื่อพร้อม'
          : 'ลองเปลี่ยนหมวดหมู่กิจกรรม หรือปรับตัวกรองการค้นหา'}
      </Text>
      {!loading ? (
        <View style={styles.emptyActionRow}>
          <Pressable
            accessibilityRole="button"
            onPress={onReset}
            style={({ pressed }) => [styles.resetButton, { backgroundColor: colors.primary }, pressed && styles.pressed]}
          >
            <FeatureIcon color={colors.onPrimary} name="arrow.triangle.2.circlepath" size={16} />
            <Text style={[styles.resetButtonText, { color: colors.onPrimary }]}>ย้อนกลับ</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/matching-filters')}
            style={({ pressed }) => [styles.filterConfigButton, { borderColor: colors.line, backgroundColor: colors.surface }, pressed && styles.pressed]}
          >
            <FeatureIcon color={colors.ink} name="slider.horizontal.3" size={16} />
            <Text style={[styles.filterConfigButtonText, { color: colors.ink }]}>ปรับตัวกรอง</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  pickLine: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28, paddingHorizontal: 2 },
  pickLineIcon: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  pickLineText: { flex: 1, minWidth: 0, fontSize: 13 },
  pickLineTitle: { fontSize: 13, fontWeight: '800' },
  deckStack: { paddingBottom: 10 },
  deckPeek: { position: 'absolute', left: 18, right: 18, bottom: 0, height: 48, borderRadius: 26, opacity: 0.55 },
  deckAd: { gap: 12 },
  deckAdLoading: { height: 380, borderRadius: 28, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  deckAdNext: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 50, borderRadius: 25, borderWidth: StyleSheet.hairlineWidth },
  deckAdNextText: { fontSize: 15, fontWeight: '800' },
  content: {
    alignSelf: 'center',
    gap: 14,
    maxWidth: 620,
    paddingBottom: spacing.xxxl,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    width: '100%',
  },
  pressed: {
    opacity: 0.76,
  },
  cardPressed: {
    opacity: 0.95,
    transform: [{ scale: 0.995 }],
  },

  // 1. Campus Bar
  campusBar: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 26,
    borderWidth: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  campusInfo: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minWidth: 0,
  },
  campusBadgeIcon: {
    alignItems: 'center',
    borderRadius: 26,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  campusTexts: {
    flex: 1,
  },
  campusTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  campusSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  campusLikesChip: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: radius.pill,
    borderWidth: 0,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  campusLikesText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // 2. Activity Filter Strip
  filterStripContainer: {
    gap: 8,
    paddingVertical: 2,
  },
  filterChip: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },

  // 
  // 3. Daily Pick Card (Collegiate Spotlight Banner)
  dailyPickCard: {
    borderCurve: 'continuous',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  dailyPickBody: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dailyPickStarBadge: {
    alignItems: 'center',
    borderRadius: radius.pill,
    height: 36,
    justifyContent: 'center',
    width: 36,
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
  },
  dailyPickCenter: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  dailyPickTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dailyPickTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  matchScoreBadge: {
    borderRadius: radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  matchScoreText: {
    fontSize: 10,
    fontWeight: '700',
  },
  dailyPickDesc: {
    fontSize: 11,
    lineHeight: 15,
  },
  dailyPickTimerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    marginTop: 1,
  },
  dailyPickTimeText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 10,
    fontWeight: '500',
  },
  dailyPickActionCol: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 4,
  },
  dailyPickActionBtn: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 2,
  },
  dailyPickActionText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // 4. Hero Profile Card
  profileCard: {
    borderCurve: 'continuous',
    borderRadius: 26,
    borderWidth: 0,
    overflow: 'hidden',
    position: 'relative',
    width: '100%',
  },
  cardPhoto: {
    height: '100%',
    width: '100%',
  },
  profilePlaceholder: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    width: '100%',
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  identityChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  identityChip: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 9, paddingVertical: 3, backgroundColor: 'rgba(20, 20, 24, 0.68)' },
  identityChipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', flexShrink: 1 },
  miniPlayer: { marginTop: 10 },
  cardTopBadges: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    left: 12,
    position: 'absolute',
    right: 12,
    top: 12,
    zIndex: 10,
  },
  cardTopLeftBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  glassBadge: {
    alignItems: 'center',
    backgroundColor: 'rgba(20, 20, 24, 0.72)',
    borderColor: 'rgba(255,255,255,0.18)',
    borderRadius: radius.pill,
    borderWidth: 0,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  glassBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  matchedBadge: {
    backgroundColor: 'rgba(16,185,129,0.2)',
    borderColor: 'rgba(16,185,129,0.4)',
  },
  cardBottomOverlay: {
    bottom: 0,
    gap: 6,
    justifyContent: 'flex-end',
    left: 0,
    paddingBottom: 16,
    paddingHorizontal: 16,
    paddingTop: 48,
    position: 'absolute',
    right: 0,
    zIndex: 10,
  },
  heroHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  heroHeaderCopy: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  heroExpandBtn: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    elevation: 5,
    height: 40,
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    width: 40,
  },
  nameRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  onlineDot: {
    backgroundColor: '#10B981',
    borderColor: '#FFFFFF',
    borderRadius: radius.pill,
    borderWidth: 1.5,
    height: 11,
    width: 11,
  },
  heroName: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    flexShrink: 1,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  heroFaculty: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 13,
    fontWeight: '500',
  },
  heroBio: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 2,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  tagPill: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: radius.pill,
    borderWidth: 0,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  tagText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  trackPill: {
    alignItems: 'center',
    backgroundColor: 'rgba(16,185,129,0.18)',
    borderColor: 'rgba(16,185,129,0.3)',
    borderRadius: radius.pill,
    borderWidth: 0,
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  trackText: {
    color: '#E8F8F1',
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
  },

  // 5. Tactile Action Bar
  actionBar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    width: '100%',
  },
  actionBtnSmall: {
    alignItems: 'center',
    borderRadius: 21,
    borderWidth: 1,
    height: 42,
    justifyContent: 'center',
    width: 42,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  actionBtnCircle: {
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    height: 48,
    justifyContent: 'center',
    width: 48,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  actionMsgPill: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    flexDirection: 'row',
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  actionMsgText: {
    fontSize: 13,
    fontWeight: '600',
  },
  actionBtnMedium: {
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    height: 50,
    justifyContent: 'center',
    width: 50,
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },
  actionBtnLarge: {
    alignItems: 'center',
    borderRadius: radius.pill,
    height: 50,
    justifyContent: 'center',
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
    width: 50,
  },

  // Meetup Banner
  meetupBanner: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 26,
    borderWidth: 0,
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  meetupBannerMain: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minWidth: 0,
  },
  meetupIcon: {
    alignItems: 'center',
    borderRadius: radius.pill,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  meetupCopy: { flex: 1 },
  meetupTitleRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  meetupEyebrow: { fontSize: type.caption2, fontWeight: '600' },
  meetupStatus: { fontSize: 12, fontWeight: '600' },
  meetupName: { fontSize: type.bodySmall, fontWeight: '600', marginTop: 1 },
  meetupMeta: { fontSize: type.caption2, marginTop: 1 },
  meetupManage: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: radius.pill,
    justifyContent: 'center',
    minHeight: 32,
    paddingHorizontal: 10,
  },
  meetupManageText: { fontSize: type.caption2, fontWeight: '600' },

  // Empty State
  emptyState: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 26,
    borderWidth: 0,
    paddingHorizontal: 22,
    paddingVertical: 36,
  },
  emptyIcon: {
    alignItems: 'center',
    borderRadius: radius.pill,
    height: 58,
    justifyContent: 'center',
    width: 58,
  },
  emptyTitle: {
    fontSize: type.headline,
    fontWeight: '700',
    marginTop: spacing.md,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: type.caption,
    lineHeight: 20,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  emptyActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: spacing.lg,
    width: '100%',
  },
  resetButton: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 26,
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: spacing.md,
  },
  resetButtonText: {
    fontSize: type.bodySmall,
    fontWeight: '600',
  },
  filterConfigButton: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 26,
    borderWidth: 0,
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: spacing.md,
  },
  filterConfigButtonText: {
    fontSize: type.bodySmall,
    fontWeight: '600',
  },
});
