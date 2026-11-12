import { Pressable } from '../components/NativePressable';
import Text from '../components/AppText';
import { AppTextInput as TextInput } from '../components/AppText';
import PlacePhoto from '../components/PlacePhoto';
import PlaceDetailSheet from '../components/PlaceDetailSheet';
import ActivityCategoryChips from '../components/activities/ActivityCategoryChips';
import ActivitiesEmptyState from '../components/activities/ActivitiesEmptyState';
import { filterActivitySpots } from '../utils/spotSearch.mjs';
import ActivitySectionTitle from '../components/activities/ActivitySectionTitle';
import NearbySpotsCarousel from '../components/activities/NearbySpotsCarousel';
import PlaceListRow, { PLACE_ROW_GAP, rowPosition } from '../components/activities/PlaceListRow';
import PlaceSearchSummary from '../components/activities/PlaceSearchSummary';
import { SPOT_CATEGORIES, countByCategory } from '../components/activities/categories';
import { getSpotCampusLabel } from '../utils/placeDetails';
import { StaggerIn } from '../components/activities/motion';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Image from '../components/CachedImage';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { project, rubberband } from '../utils/motion';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useAppActions, useAppFeed, useAppProfile } from '../context/AppContext';
import PartyFinderSection, { sortAndRefitMeetups } from '../components/PartyFinderSection';
import PartyFinderEntry from '../components/PartyFinderEntry';
import SearchField from '../components/SearchField';
import usePartyFeed from '../hooks/usePartyFeed';
import AnalyticsManager from '../services/analyticsManager';
import { approvePartyRequest, cancelParty, createParty, rejectPartyRequest, requestJoinParty, withdrawPartyRequest } from '../services/partyService';
import { preparePartyApproval } from '../services/groupChatEncryption';
import { useConfirm } from '../context/ConfirmContext';
import CampusMapView from '../components/CampusMapView';
import MeetupComposer from '../components/meetup/MeetupComposer';
import UpcomingAppointmentCard from '../components/meetup/UpcomingAppointmentCard';
import {
  IosLikeCard,
  IosLikeScreen,
  IconButton,
} from '../components/iosLike';
import FeatureIcon from '../components/FeatureIcon';
import { radius, spacing, type, useTheme } from '../theme';
import { useFloatingTabBarInset } from '../components/FloatingGlassTabBar';
import { TourTarget } from '../context/AppTourContext';

// The first few spots get large carousel cards when there are enough to browse.
const FEATURED_MIN = 4;
const FEATURED_COUNT = 5;

const CAMPUS_PHOTOS = [
  require('../assets/images/campus/DSC_5070.jpg'),
  require('../assets/images/campus/DSC_3614.jpg'),
  require('../assets/images/campus/DSC_5071.jpg'),
  require('../assets/images/campus/DSC_8697.jpg'),
];


export default function MeetupScreen({ onToast, partyOnly = false, targetPartyId = null, searchTrigger }) {
  const { colors, isDark } = useTheme();
  // Android Activities tab: clear the floating glass tab bar (0 for /party-finder).
  const tabBarInset = useFloatingTabBarInset();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = (Platform.OS === 'ios' && Boolean(Platform.isPad)) || windowWidth >= 700;
  const router = useRouter();
  const { confirm } = useConfirm();
  const { campus, campusSpots = [], selectedMeetup } = useAppFeed();
  const { profile: myProfile } = useAppProfile();
  const { chooseMeetup, clearMeetup } = useAppActions();
  const { parties: feedParties, loading: partiesLoading, error: partiesError, retryLegacyActivation, loadMore: loadMoreParties, loadMoreRequests, hasMore: hasMoreParties, loadingMore: loadingMoreParties, retry: retryParties } = usePartyFeed(partyOnly ? myProfile : null, campusSpots, null, targetPartyId);
  const [partyClock, setPartyClock] = useState(Date.now());
  useEffect(() => {
    if (!partyOnly) return undefined;
    const timer = setInterval(() => setPartyClock(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [partyOnly]);
  const parties = useMemo(() => sortAndRefitMeetups(feedParties || [], new Date(partyClock)), [feedParties, partyClock]);
  const [busyPartyId, setBusyPartyId] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef(null);

  useEffect(() => {
    if (searchTrigger > 0) {
      listRef.current?.scrollToOffset?.({ offset: 0, animated: true });
      setTimeout(() => {
        searchInputRef.current?.focus?.();
      }, 200);
    }
  }, [searchTrigger]);
  const [detailSpot, setDetailSpot] = useState(null);
  const [mapTargetSpot, setMapTargetSpot] = useState(null);
  const [mapModal, setMapModal] = useState(false);
  const [composerVisible, setComposerVisible] = useState(false);
  const [composerSpot, setComposerSpot] = useState(null);
  const selectedSpot = useMemo(() => {
    if (!selectedMeetup) return null;
    return {
      ...selectedMeetup,
      ...campusSpots.find((spot) => spot.id === selectedMeetup.id),
      schedule: selectedMeetup.schedule,
      scheduledAt: selectedMeetup.scheduledAt,
    };
  }, [campusSpots, selectedMeetup]);
  const placeDetailSpot = useMemo(() => (
    detailSpot && selectedSpot?.id === detailSpot.id
      ? { ...detailSpot, ...selectedSpot }
      : detailSpot
  ), [detailSpot, selectedSpot]);

  const handleJoinParty = useCallback(async (party) => {
    if (!party) return;
    setBusyPartyId(party.id);
    try {
      await requestJoinParty(party.id);
      AnalyticsManager.track('party_join_requested', {
        spot_id: party.spotId || party.location?.spotId || 'spot-lib-the-forest-24h',
        variant: 'one_tap',
      });
      onToast?.('ส่งคำขอเข้าร่วมแล้ว รอเจ้าของตี้อนุมัติ');
    } catch (err) {
      onToast?.('ส่งคำขอเข้าร่วมตี้ไม่สำเร็จ ลองใหม่อีกครั้ง', 'info');
    } finally {
      setBusyPartyId(null);
    }
  }, [onToast]);

  const handleApprove = useCallback(async (party, entry) => {
    setBusyPartyId(party.id);
    try {
      const grants = await preparePartyApproval(party, entry.requesterId);
      await approvePartyRequest(party.id, entry.requesterId, grants);
      onToast?.('อนุมัติแล้ว แชตกลุ่มพร้อมใช้งาน');
    } catch (error) {
      onToast?.(error?.message || 'อนุมัติไม่สำเร็จ กรุณาลองอีกครั้ง', 'info');
    } finally { setBusyPartyId(null); }
  }, [onToast]);

  const handleReject = useCallback(async (party, entry) => {
    setBusyPartyId(party.id);
    try { await rejectPartyRequest(party.id, entry.requesterId); }
    catch { onToast?.('ปฏิเสธคำขอไม่สำเร็จ', 'info'); }
    finally { setBusyPartyId(null); }
  }, [onToast]);

  const handleWithdraw = useCallback(async (party) => {
    setBusyPartyId(party.id);
    try { await withdrawPartyRequest(party.id); }
    catch { onToast?.('ถอนคำขอไม่สำเร็จ', 'info'); }
    finally { setBusyPartyId(null); }
  }, [onToast]);

  const handleCancelParty = useCallback(async (party) => {
    const accepted = await confirm({
      title: 'ยกเลิกตี้', body: 'สมาชิกจะไม่สามารถส่งคำขอเข้าร่วมตี้นี้ได้อีก',
      cancelLabel: 'กลับ', confirmLabel: 'ยกเลิกตี้', icon: 'xmark.circle.fill',
    });
    if (!accepted) return;
    setBusyPartyId(party.id);
    try { await cancelParty(party.id); onToast?.('ยกเลิกตี้แล้ว'); }
    catch (reason) { onToast?.(reason?.message || 'ยกเลิกตี้ไม่สำเร็จ', 'info'); }
    finally { setBusyPartyId(null); }
  }, [confirm, onToast]);
  const visibleSpots = useMemo(() => filterActivitySpots(campusSpots, { query: searchQuery, category: selectedCategory }), [campusSpots, searchQuery, selectedCategory]);
  const categoryCounts = useMemo(() => countByCategory(campusSpots), [campusSpots]);
  // Distances exist only when the profile has a location; without them the
  // carousel must not claim to show what is nearest.
  const hasDistance = visibleSpots.some((spot) => Number.isFinite(spot.distanceKm));
  // While a query is typed the tab becomes a results list: no appointment,
  // party or carousel blocks pushing the matches below the fold.
  const searching = Boolean(searchQuery.trim());
  const featuredSpots = selectedCategory !== 'popular' && !searching && visibleSpots.length >= FEATURED_MIN ? visibleSpots.slice(0, FEATURED_COUNT) : [];
  const listSpots = featuredSpots.length ? visibleSpots.slice(featuredSpots.length) : visibleSpots;
  const placesLabel = campus?.name ? `สถานที่จริงใน${campus.name}` : 'สถานที่จริงในวิทยาเขต';
  const categoryLabel = selectedCategory === 'all' ? '' : SPOT_CATEGORIES.find((item) => item.id === selectedCategory)?.label || '';

  const openMapForSpot = useCallback((spot) => {
    setMapTargetSpot(spot || selectedMeetup || visibleSpots[0] || null);
    setMapModal(true);
  }, [selectedMeetup, visibleSpots]);

  const openScheduleFor = useCallback((spot) => {
    setComposerSpot(spot || null);
    setComposerVisible(true);
  }, []);

  const submitMeetup = useCallback(async ({ spot, schedule }) => {
    const location = spot?.location?.kind === 'google'
      ? { kind: 'google', placeId: spot.location.placeId }
      : { kind: 'pin', latitude: Number(spot.latitude), longitude: Number(spot.longitude), name: spot.name };
    await createParty({ location, schedule, maxPeople: schedule.maxPeople });
    AnalyticsManager.track('party_created', { spot_id: spot.id || 'pin', max_people: schedule.maxPeople });
  }, []);

  const handleQuickChoose = useCallback(async (spot) => {
    try {
      await chooseMeetup(spot);
      onToast?.(`เลือก ${spot.name} เป็นจุดนัดหมายแล้ว`);
    } catch (error) {
      onToast?.('เลือกจุดนัดหมายไม่สำเร็จ ลองใหม่อีกครั้ง', 'info');
    }
  }, [chooseMeetup, onToast]);

  const handleClear = async () => {
    const spotName = selectedMeetup?.name ? ` "${selectedMeetup.name}"` : '';
    const ok = await confirm({
      title: 'ยืนยันยกเลิกจุดนัดหมาย',
      body: `คุณต้องการยกเลิกจุดนัดหมาย${spotName} ใช่หรือไม่?`,
      cancelLabel: 'ไม่ยกเลิก',
      confirmLabel: 'ยืนยันยกเลิก',
      icon: 'mappin.slash.circle.fill',
    });
    if (!ok) return;
    try {
      await clearMeetup();
      onToast?.('ยกเลิกจุดนัดหมายแล้ว', 'info');
    } catch (error) {
      console.error('[Meetup] clearMeetup error:', error);
      onToast?.('ยกเลิกจุดนัดหมายไม่สำเร็จ', 'info');
    }
  };

  const listCount = listSpots.length;
  const renderSpot = useCallback(({ item, index }) => {
    const row = (
      <PlaceListRow
        onPress={setDetailSpot}
        position={isTablet ? 'single' : rowPosition(index, listCount)}
        query={searchQuery}
        selected={selectedMeetup?.id === item.id}
        showUsage={selectedCategory === 'popular'}
        spot={item}
      />
    );
    const width = isTablet ? { width: '48.8%' } : { width: '100%' };
    // Results follow each keystroke, so they appear at once instead of fading in.
    return searching ? <View style={width}>{row}</View> : <StaggerIn index={index} style={width}>{row}</StaggerIn>;
  }, [isTablet, listCount, searchQuery, searching, selectedMeetup?.id, selectedCategory]);

  // Lets the first-run tour scroll the hero / party finder into view.
  const listRef = useRef(null);
  const tourScrollRef = useRef({
    scrollTo: ({ y = 0, animated = true } = {}) => listRef.current?.scrollToOffset?.({ animated, offset: y }),
  });

  const chips = (
    <ActivityCategoryChips
      bleed={spacing.lg}
      categories={SPOT_CATEGORIES}
      counts={categoryCounts}
      onSelect={setSelectedCategory}
      selected={selectedCategory}
    />
  );

  const header = searching ? (
    <View style={styles.searchHeader}>
      <PlaceSearchSummary categoryLabel={categoryLabel} count={visibleSpots.length} query={searchQuery} />
      {chips}
    </View>
  ) : (
    <View style={styles.header}>
      <UpcomingAppointmentCard />
      <StaggerIn index={0}>
        <TourTarget id="meetup.party" scrollRef={tourScrollRef} scrollOffset={24}>
          <PartyFinderEntry onCreateParty={() => openScheduleFor(visibleSpots[0] || campusSpots[0])} />
        </TourTarget>
      </StaggerIn>
      {selectedSpot ? (
        <StaggerIn index={1}>
          <SelectedMeetup meetup={selectedSpot} onClear={handleClear} onPress={() => setDetailSpot(selectedSpot)} />
        </StaggerIn>
      ) : null}

      <View style={styles.headerBlock}>
        <TourTarget id="meetup.spots" scrollRef={tourScrollRef} scrollOffset={30}>
          <ActivitySectionTitle
            subtitle={
              selectedCategory === 'popular'
                ? 'ยอดนัดหมายและตี้จริงใน 30 วัน ไม่รวมรายการที่ยกเลิก'
                : hasDistance ? `${placesLabel} เรียงจากใกล้ไปไกล` : placesLabel
            }
            title="สถานที่"
            trailing={`${visibleSpots.length} แห่ง`}
          />
        </TourTarget>
        {chips}
      </View>

      {featuredSpots.length ? (
        <View style={styles.headerBlock}>
          <ActivitySectionTitle
            title={hasDistance ? 'ใกล้คุณที่สุด' : 'สถานที่แนะนำ'}
            trailing={`${featuredSpots.length} แห่ง`}
          />
          <NearbySpotsCarousel
            bleed={spacing.lg}
            key={selectedCategory}
            onPress={setDetailSpot}
            selectedId={selectedMeetup?.id}
            spots={featuredSpots}
            width={Math.min(windowWidth, 920)}
          />
        </View>
      ) : null}

      {listSpots.length ? (
        <ActivitySectionTitle
          title={
            selectedCategory === 'popular'
              ? 'ยอดนิยมใน 30 วัน'
              : (featuredSpots.length ? 'สถานที่อื่น ๆ' : 'จุดนัดพบแนะนำ')
          }
          trailing={`${listSpots.length} แห่ง${selectedCategory === 'popular' ? ' · ตามยอดนัด' : (hasDistance ? ' · ใกล้สุดก่อน' : '')}`}
        />
      ) : null}
    </View>
  );

  return (
    <IosLikeScreen>
      {!partyOnly ? (
        // Same top actions as the iOS toolbar: appointment history, then a new meetup.
        <Stack.Screen
          options={{
            headerRight: () => (
              <View style={styles.headerActions}>
                <Pressable accessibilityLabel="ประวัติการนัดหมาย" accessibilityRole="button" onPress={() => router.push('/appointments')} style={styles.headerAction}>
                  <FeatureIcon color={colors.ink} name="calendar.badge.clock" size={22} />
                </Pressable>
                <Pressable accessibilityLabel="สร้างนัดหมาย" accessibilityRole="button" onPress={() => openScheduleFor(visibleSpots[0] || campusSpots[0])} style={styles.headerAction}>
                  <FeatureIcon color={colors.ink} name="plus" size={24} />
                </Pressable>
              </View>
            ),
          }}
        />
      ) : null}
      {!partyOnly && (
        <View style={[styles.searchSticky, { backgroundColor: colors.canvas }]}>
          <SearchField
            ref={searchInputRef}
            placeholder="ค้นหาสถานที่หรือกิจกรรม"
            value={searchQuery}
            onChangeText={setSearchQuery}
            onClear={() => setSearchQuery('')}
          />
        </View>
      )}
      {partyOnly ? (
        <TourTarget id="party-finder.list" style={{ flex: 1 }}>
          <PartyFinderSection
            targetPartyId={targetPartyId}
            onLoadMore={loadMoreParties}
            onLoadMoreRequests={loadMoreRequests}
            hasMore={hasMoreParties}
            loadingMore={loadingMoreParties}
            onRetry={retryParties}
            parties={parties}
            loading={partiesLoading && !parties?.length}
            error={partiesError}
            busyPartyId={busyPartyId}
            onCreateParty={() => openScheduleFor(visibleSpots[0] || campusSpots[0])}
            onJoinParty={handleJoinParty}
            onWithdrawRequest={handleWithdraw}
            onApproveRequest={handleApprove}
            onRejectRequest={handleReject}
            onCancelParty={handleCancelParty}
            onRetryActivation={(party) => retryLegacyActivation(party.id)}
            onOpenChat={(party) => router.push({ pathname: '/group-chat', params: { partyId: party.id } })}
            onOpenMap={openMapForSpot}
          />
        </TourTarget>
      ) : <FlatList
        ref={listRef}
        key={isTablet ? 'tablet-spots-grid' : 'phone-spots-list'}
        numColumns={isTablet ? 2 : 1}
        columnWrapperStyle={isTablet ? { gap: spacing.md, justifyContent: 'flex-start' } : undefined}
        contentContainerStyle={[styles.listContent, tabBarInset > 0 && { paddingBottom: tabBarInset + spacing.lg }]}
        contentInsetAdjustmentBehavior="automatic"
        data={listSpots}
        // The category in the key replays the entrance when the filter changes.
        keyExtractor={(item) => `${selectedCategory}:${item.id}`}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={isTablet ? SpotSeparator : RowSeparator}
        ListEmptyComponent={visibleSpots.length ? null : (
          <ActivitiesEmptyState
            onClearSearch={() => setSearchQuery('')}
            onSelectSuggestion={(text) => {
              setSelectedCategory('all');
              setSearchQuery(text);
            }}
            onShowAll={() => {
              setSearchQuery('');
              setSelectedCategory('all');
            }}
            suggestions={campusSpots.slice(0, 3).map(spot => spot.name).filter(Boolean)}
                query={searchQuery}
            searching={Boolean(searchQuery.trim())}
            selectedCategory={selectedCategory}
          />
        )}
        ListHeaderComponent={header}
        initialNumToRender={6}
        removeClippedSubviews={Platform.OS === 'android'}
        renderItem={renderSpot}
        showsVerticalScrollIndicator={false}
        windowSize={7}
      />}

      <PlaceDetailSheet
        onChoose={handleQuickChoose}
        onClose={() => setDetailSpot(null)}
        onOpenMap={openMapForSpot}
        onSchedule={openScheduleFor}
        selected={Boolean(detailSpot && selectedMeetup?.id === detailSpot.id)}
        spot={placeDetailSpot}
        visible={Boolean(detailSpot)}
      />

      <MapModal
        mapTargetSpot={mapTargetSpot}
        onClose={() => setMapModal(false)}
        // When Google Maps cannot draw, the illustrated campus map still can.
        onOpenCampusMap={(spot) => {
          setMapModal(false);
          router.push(spot?.id ? { pathname: '/campus-map', params: { spot: spot.id } } : '/campus-map');
        }}
        onQuickChoose={(spot) => {
          void handleQuickChoose(spot);
          setMapModal(false);
        }}
        onSchedule={(spot) => {
          setMapModal(false);
          openScheduleFor(spot);
        }}
        selectedMeetup={selectedMeetup}
        spots={visibleSpots.length ? visibleSpots : campusSpots}
        visible={mapModal}
      />

      <MeetupComposer
        campus={campus}
        initialSpot={composerSpot}
        onClose={() => setComposerVisible(false)}
        onSubmit={submitMeetup}
        spots={campusSpots}
        visible={composerVisible}
      />

    </IosLikeScreen>
  );
}

function CampusHero({ onOpenMap, selectedMeetup }) {
  const { colors } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const isPad = Platform.OS === 'ios' && Boolean(Platform.isPad);
  const isTablet = isPad || windowWidth >= 700;
  const maxContentWidth = isTablet ? Math.min(windowWidth - 48, 760) : windowWidth;
  const heroWidth = maxContentWidth - (spacing.lg * 2);
  const heroHeight = Math.min(Math.round(heroWidth * 9 / 16), 420);


  
  return (
    <View style={[styles.hero, { backgroundColor: colors.card, width: heroWidth, height: heroHeight, alignSelf: 'center' }]}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ width: heroWidth, height: heroHeight }}
      >
        {CAMPUS_PHOTOS.map((photo, index) => (
          <View key={String(index)} style={{ width: heroWidth, height: heroHeight }}>
            <Image source={photo} style={{ width: heroWidth, height: heroHeight }} contentFit="cover" />
          </View>
        ))}
      </ScrollView>
      <LinearGradient colors={['transparent', 'rgba(8,16,30,0.55)']} style={[styles.heroGradient, { height: Math.min(90, heroHeight * 0.45) }]} />
      <View style={styles.heroCopy}>
        <View style={styles.heroTopRow}>
          <View style={[styles.heroPin, { backgroundColor: colors.coral }]}><FeatureIcon color="#FFFFFF" name="mappin.and.ellipse" size={18} /></View>
          <Pressable accessibilityRole="button" onPress={onOpenMap} style={({ pressed }) => [styles.heroMapButton, { backgroundColor: 'rgba(255,255,255,0.18)', borderColor: 'rgba(255,255,255,0.24)' }, pressed && styles.pressed]}>
            <FeatureIcon color="#FFFFFF" name="map.fill" size={14} />
            <Text style={styles.heroMapText}>เปิดแผนที่</Text>
          </Pressable>
        </View>
        <Text numberOfLines={1} style={styles.heroTitle}>{selectedMeetup?.name || 'มหาวิทยาลัยสงขลานครินทร์'}</Text>
        <Text numberOfLines={2} style={styles.heroSubtitle}>{selectedMeetup ? 'จุดนัดหมายล่าสุดของคุณ · แตะเพื่อดูตำแหน่งบนแผนที่' : 'ดูพิกัดจริงและสถานที่รอบตัวบนแผนที่ ม.อ.'}</Text>
      </View>
    </View>
  );
}

function SelectedMeetup({ meetup, onClear, onPress }) {
  const { colors, isDark } = useTheme();
  const campusLabel = getSpotCampusLabel(meetup);

  return (
    <IosLikeCard
      style={[
        styles.selectedCard,
        {
          backgroundColor: isDark ? 'rgba(32, 201, 151, 0.14)' : colors.mintSoft,
          borderColor: isDark ? 'rgba(32, 201, 151, 0.32)' : 'rgba(32, 201, 151, 0.28)',
        },
      ]}
    >
      <View style={styles.selectedHeader}>
        <Text style={[styles.selectedEyebrow, { color: colors.mint }]}>จุดนัดหมายของคุณ</Text>
        <IconButton
          accessibilityLabel="ยกเลิกจุดนัดหมาย"
          icon="xmark"
          onPress={onClear}
          size={14}
          style={styles.smallIconButton}
          tintColor={colors.inkMuted}
        />
      </View>
      <Pressable
        accessibilityLabel={`ดูรายละเอียด ${meetup.name}`}
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.selectedMainRow, pressed && styles.pressed]}
      >
        <View style={[styles.selectedPhotoWrap, { backgroundColor: colors.surfaceRaised }]}>
          <PlacePhoto
            contentFit="cover"
            recyclingKey={`selected-${meetup.id}`}
            spot={meetup}
            style={StyleSheet.absoluteFill}
            transition={0}
          />
          <View style={[styles.selectedCheckBadge, { backgroundColor: colors.mint }]}>
            <FeatureIcon color="#FFFFFF" name="checkmark" size={11} />
          </View>
        </View>

        <View style={styles.selectedCopy}>
          <Text numberOfLines={2} style={[styles.selectedTitle, { color: colors.ink }]}>{meetup.name}</Text>
          <View style={styles.selectedMetaRow}>
            {campusLabel ? (
              <View style={styles.selectedMetaChip}>
                <FeatureIcon color={colors.primary} name="building.columns.fill" size={11} />
                <Text numberOfLines={1} style={[styles.selectedMetaText, { color: colors.primary }]}>{campusLabel}</Text>
              </View>
            ) : null}
            {meetup.distance ? (
              <View style={styles.selectedMetaChip}>
                <FeatureIcon color={colors.coral} name="location.fill" size={11} />
                <Text style={[styles.selectedMetaText, { color: colors.coral }]}>{meetup.distance}</Text>
              </View>
            ) : null}
            {meetup.scheduledAt ? (
              <View style={styles.selectedMetaChip}>
                <FeatureIcon color={colors.inkMuted} name="clock.fill" size={11} />
                <Text numberOfLines={1} style={[styles.selectedMetaText, { color: colors.inkMuted }]}>{meetup.scheduledAt}</Text>
              </View>
            ) : null}
          </View>
          {meetup.schedule?.date ? (
            <View style={styles.selectedScheduleRow}>
              <Tag icon="calendar" text={meetup.schedule.date} />
              <Tag icon="clock.fill" text={`${meetup.schedule.startTime}–${meetup.schedule.endTime}`} />
            </View>
          ) : null}
          <View style={styles.selectedDetailsHint}>
            <Text style={[styles.selectedMetaText, { color: colors.primary }]}>ดูรายละเอียดสถานที่</Text>
            <FeatureIcon color={colors.primary} name="chevron.right" size={12} />
          </View>
        </View>
      </Pressable>
    </IosLikeCard>
  );
}

function Meta({ accent = false, icon, text }) {
  const { colors } = useTheme();
  return (
    <View style={styles.metaItem}>
      <FeatureIcon color={accent ? colors.coral : colors.inkSoft} name={icon} size={13} />
      <Text numberOfLines={2} style={[styles.metaText, { color: accent ? colors.coral : colors.inkMuted }]}>{text || '—'}</Text>
    </View>
  );
}

function Tag({ icon, text }) {
  const { colors } = useTheme();
  return <View style={[styles.tag, { backgroundColor: colors.primarySoft }]}><FeatureIcon color={colors.primary} name={icon} size={12} /><Text numberOfLines={1} style={[styles.tagText, { color: colors.primary }]}>{text}</Text></View>;
}

function SpotSeparator() {
  return <View style={{ height: spacing.md }} />;
}

// Segmented list rows sit 2dp apart (Material 3 Expressive grouped list).
function RowSeparator() {
  return <View style={{ height: PLACE_ROW_GAP }} />;
}

function MapModal({ mapTargetSpot, onClose, onOpenCampusMap, onQuickChoose, onSchedule, selectedMeetup, spots, visible }) {
  const { colors } = useTheme();
  const translateY = useSharedValue(600);
  const fadeAnim = useSharedValue(0);
  const dragStartY = useSharedValue(0);
  const isClosingRef = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const unlockClose = useCallback(() => {
    isClosingRef.current = false;
  }, []);

  const finishClose = useCallback(() => {
    closeRef.current?.();
    isClosingRef.current = false;
  }, []);

  const closeWithAnimation = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    translateY.set(withSpring(700, { duration: 300, dampingRatio: 0.8 }, (finished) => {
      if (finished) scheduleOnRN(finishClose);
      else scheduleOnRN(unlockClose);
    }));
    fadeAnim.set(withTiming(0, { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
  }, [fadeAnim, finishClose, translateY, unlockClose]);

  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      translateY.set(600);
      fadeAnim.set(0);
      translateY.set(withSpring(0, { duration: 300, dampingRatio: 0.8 }));
      fadeAnim.set(withTiming(1, { duration: 180, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
    }
  }, [fadeAnim, translateY, visible]);

  const panGesture = useMemo(() => Gesture.Pan()
    .onStart(() => {
      cancelAnimation(translateY);
      dragStartY.set(translateY.get());
      scheduleOnRN(unlockClose);
    })
    .onUpdate((event) => {
      const next = dragStartY.get() + event.translationY;
      if (next > 0) translateY.set(next);
      else translateY.set(rubberband(next, 600));
    })
    .onEnd((event) => {
      const projected = translateY.get() + project(event.velocityY);
      if (projected > 70 || event.velocityY > 500) {
        scheduleOnRN(closeWithAnimation);
      } else {
        translateY.set(withSpring(0, { duration: 300, dampingRatio: 0.8, velocity: event.velocityY }));
        fadeAnim.set(withTiming(1, { duration: 180, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        translateY.set(withSpring(0, { duration: 300, dampingRatio: 0.8 }));
        fadeAnim.set(withTiming(1, { duration: 180, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
      }
    }), [closeWithAnimation, dragStartY, fadeAnim, translateY, unlockClose]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: fadeAnim.get() }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.get() }] }));

  // RN Modal keeps its children mounted while hidden, which would leave the
  // map WebView running in the background.
  if (!visible) return null;

  return (
    <Modal animationType="none" transparent visible={visible} onRequestClose={closeWithAnimation}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <View style={styles.modalOverlay}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }, fadeStyle]}>
          <Pressable accessibilityLabel="ปิดแผนที่" onPress={closeWithAnimation} style={StyleSheet.absoluteFill} />
        </Animated.View>
        <Animated.View
          style={[
            styles.mapModalContent,
            {
              backgroundColor: colors.card,
            },
            sheetStyle,
          ]}
        >
          <GestureDetector gesture={panGesture}>
          <View
            accessibilityHint="ลากลงเพื่อปิดแผนที่"
            style={styles.sheetHeaderDraggable}
          >
            <View style={[styles.modalHandle, { backgroundColor: colors.line }]} />
            <View style={styles.modalHeader}>
              <FeatureIcon color={colors.coral} name="map.fill" size={19} />
              <Text numberOfLines={1} style={[styles.modalTitle, { color: colors.ink }]}>แผนที่วิทยาเขต ม.อ. หาดใหญ่</Text>
            </View>
          </View>
          </GestureDetector>
          <View style={styles.mapFrame}>
            <CampusMapView
              spots={spots}
              selectedSpot={mapTargetSpot || selectedMeetup}
              onSelectSpot={onQuickChoose}
              onScheduleSpot={onSchedule}
              onOpenCampusMap={onOpenCampusMap}
              height="100%"
            />
          </View>
        </Animated.View>
      </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Android draws these inside a glass capsule, so no edge compensation there.
  headerActions: { flexDirection: 'row', alignItems: 'center', marginRight: Platform.OS === 'android' ? 0 : -8 },
  headerAction: { alignItems: 'center', justifyContent: 'center', height: 48, width: 48 },
  header: { gap: 20, paddingBottom: spacing.md },
  headerBlock: { gap: 12 },
  searchHeader: { gap: spacing.md, paddingBottom: spacing.md },
  listContent: { paddingBottom: spacing.xxxl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, width: '100%', maxWidth: 920, alignSelf: 'center' },
  hero: { borderRadius: 26, borderCurve: 'continuous', borderWidth: 0, height: 156, marginBottom: spacing.md, overflow: 'hidden', position: 'relative' },
  heroImage: { height: 156 },
  heroGradient: { bottom: 0, height: 130, left: 0, position: 'absolute', right: 0 },
  heroCopy: { bottom: spacing.md, left: spacing.md, position: 'absolute', right: spacing.md },
  heroTopRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  heroPin: { alignItems: 'center', borderRadius: radius.pill, height: 36, justifyContent: 'center', width: 36 },
  heroMapButton: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 5, paddingHorizontal: spacing.md, paddingVertical: 7 },
  heroMapText: { color: '#FFFFFF', fontSize: type.caption2, fontWeight: '800' },
  heroTitle: { color: '#FFFFFF', fontSize: type.headline, fontWeight: '900' },
  heroSubtitle: { color: 'rgba(255,255,255,0.86)', fontSize: type.caption2, lineHeight: 16, marginTop: 3 },
  searchSticky: { alignSelf: 'center', paddingBottom: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.xs, width: '100%', maxWidth: 920, zIndex: 2 },
  searchBar: { alignItems: 'center', borderRadius: radius.lg, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, minHeight: 50, paddingHorizontal: spacing.md },
  searchInput: { flex: 1, fontSize: type.body, minWidth: 0, paddingVertical: 0 },
  clearButton: { elevation: 0, height: 30, shadowOpacity: 0, width: 30 },
  selectedCard: { marginTop: 0, padding: spacing.md },
  selectedMainRow: { alignItems: 'stretch', flexDirection: 'row', gap: 12 },
  selectedPhotoWrap: { borderRadius: radius.md, height: 104, overflow: 'hidden', position: 'relative', width: 94 },
  selectedCheckBadge: { alignItems: 'center', borderRadius: radius.pill, height: 20, justifyContent: 'center', left: 6, position: 'absolute', top: 6, width: 20 },
  selectedHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  selectedCopy: { flex: 1, justifyContent: 'space-between', minWidth: 0 },
  selectedEyebrow: { fontSize: type.caption2, fontWeight: '800' },
  selectedTitle: { fontSize: type.body, fontWeight: '900', marginTop: 1 },
  selectedMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  selectedMetaChip: { alignItems: 'center', flexDirection: 'row', gap: 3 },
  selectedMetaText: { fontSize: type.caption2, fontWeight: '700' },
  selectedScheduleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  selectedDetailsHint: { alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: spacing.sm },
  smallIconButton: { elevation: 0, height: 28, shadowOpacity: 0, width: 28 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  metaItem: { alignItems: 'flex-start', flexDirection: 'row', flexShrink: 1, gap: 6, maxWidth: '100%' },
  metaText: { flexShrink: 1, fontSize: type.caption2, lineHeight: 17 },
  scheduleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  tag: { alignItems: 'center', borderRadius: radius.sm, flexDirection: 'row', gap: 5, maxWidth: '100%', paddingHorizontal: 9, paddingVertical: 5 },
  tagText: { flexShrink: 1, fontSize: type.caption2, fontWeight: '800' },
  actionButton: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flex: 1, flexDirection: 'row', gap: 4, justifyContent: 'center', minHeight: 48, paddingHorizontal: spacing.sm, paddingVertical: 10 },
  actionText: { fontSize: type.caption2, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  mapModalContent: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, height: '88%', paddingHorizontal: spacing.sm, paddingTop: spacing.sm, paddingBottom: spacing.md },
  scheduleKeyboardAvoiding: { flex: 1, justifyContent: 'flex-end', width: '100%' },
  scheduleModalContent: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '92%', padding: spacing.lg },
  modalHandle: { alignSelf: 'center', borderRadius: radius.pill, height: 5, marginBottom: spacing.sm, opacity: 0.5, width: 44 },
  sheetHeaderDraggable: { alignSelf: 'stretch', paddingBottom: spacing.xs },
  modalHeader: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, justifyContent: 'center', marginBottom: spacing.md },
  modalTitle: { fontSize: type.headline, fontWeight: '900', textAlign: 'center' },
  mapFrame: { borderRadius: radius.lg, flex: 1, overflow: 'hidden' },
  modalSpot: { alignItems: 'center', flexDirection: 'row', gap: 5, justifyContent: 'center', marginBottom: spacing.sm },
  modalSpotName: { flexShrink: 1, fontSize: type.caption, fontWeight: '800' },
  modalSpotSelectorScroll: { gap: 8, paddingVertical: 4, paddingBottom: 8 },
  modalSpotChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  modalSpotChipText: { fontSize: 12, fontWeight: '700' },
  pickerLabel: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm, marginTop: spacing.md },
  pickerField: { alignItems: 'center', borderRadius: radius.md, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, minHeight: 62, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  pickerFieldCompact: { flex: 1, minWidth: 0 },
  pickerFieldIcon: { alignItems: 'center', borderRadius: radius.sm, height: 36, justifyContent: 'center', width: 36 },
  pickerFieldCopy: { flex: 1, minWidth: 0 },
  pickerFieldLabel: { fontSize: type.caption2, fontWeight: '700' },
  pickerFieldValue: { fontSize: type.body, fontWeight: '900', marginTop: 2 },
  timePickerRow: { flexDirection: 'row', gap: spacing.sm },
  timeError: { alignItems: 'center', borderRadius: radius.sm, flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  timeErrorText: { flex: 1, fontSize: type.caption2, fontWeight: '800' },
  textInput: { borderRadius: radius.md, borderWidth: 1, fontSize: type.body, minHeight: 46, paddingHorizontal: spacing.md, paddingVertical: 9 },
  textArea: { minHeight: 76 },
  summaryBox: { borderRadius: radius.md, marginTop: spacing.md, padding: spacing.md },
  summaryText: { fontSize: type.caption, fontWeight: '900', textAlign: 'center' },
  modalActions: { gap: spacing.sm, marginTop: spacing.sm },
  cancelModalButton: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, minHeight: 40, justifyContent: 'center' },
  cancelModalText: { fontSize: type.caption, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.76, transform: [{ scale: 0.985 }] },
});
