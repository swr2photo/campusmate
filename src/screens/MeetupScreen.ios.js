import { Pressable } from '../components/NativePressable';
import { useNativePalette } from '../theme';
import RNText from '../components/AppText';
import PlaceDetailSheet from '../components/PlaceDetailSheet';
import ActivityCategoryChips from '../components/activities/ActivityCategoryChips';
import ActivitiesEmptyState from '../components/activities/ActivitiesEmptyState';
import { filterActivitySpots } from '../utils/spotSearch.mjs';
import ActivitySectionTitle from '../components/activities/ActivitySectionTitle';
import NearbySpotsCarousel from '../components/activities/NearbySpotsCarousel';
import PlaceListRow, { PLACE_ROW_GAP, rowPosition } from '../components/activities/PlaceListRow';
import PlaceSearchSummary from '../components/activities/PlaceSearchSummary';
import { SPOT_CATEGORIES, countByCategory } from '../components/activities/categories';
import { StaggerIn } from '../components/activities/motion';
import { Modal, Platform, useColorScheme, View, ScrollView as RNScrollView, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import CampusMapView from '../components/CampusMapView';
import MeetupComposer from '../components/meetup/MeetupComposer';
import UpcomingAppointmentCard from '../components/meetup/UpcomingAppointmentCard';
import { Stack, useRouter } from 'expo-router';
import { useAppActions, useAppFeed, useAppProfile } from '../context/AppContext';
import PartyFinderSection, { sortAndRefitMeetups } from '../components/PartyFinderSection';
import PartyFinderEntry from '../components/PartyFinderEntry';
import { TourTarget } from '../context/AppTourContext';
import usePartyFeed from '../hooks/usePartyFeed';
import AnalyticsManager from '../services/analyticsManager';
import { approvePartyRequest, cancelParty, createParty, rejectPartyRequest, requestJoinParty, withdrawPartyRequest } from '../services/partyService';
import { preparePartyApproval } from '../services/groupChatEncryption';
import { useConfirm } from '../context/ConfirmContext';
import { useIsTabPreview } from '../context/TabPreviewContext';

// The first few spots get large carousel cards when there are enough to browse.
const FEATURED_MIN = 4;
const FEATURED_COUNT = 5;

const usePalette = useNativePalette;


export default function MeetupScreen({ onToast, partyOnly = false, targetPartyId = null, searchTrigger }) {
  const router = useRouter();
  const isTabPreview = useIsTabPreview();
  const tourScrollRef = useRef(null);
  const palette = usePalette();
  const { confirm } = useConfirm();
  const colorScheme = useColorScheme();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = (Platform.OS === 'ios' && Boolean(Platform.isPad)) || windowWidth >= 700;
  const [measuredWidth, setMeasuredWidth] = useState(null);
  const layoutWidth = Math.min(measuredWidth || windowWidth, windowWidth, isTablet ? 1040 : 920);
  const bannerWidth = layoutWidth - 40;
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
  const [query, setQuery] = useState('');
  const searchBarRef = useRef(null);
  const setSearchQuery = useCallback(value => { setQuery(value); searchBarRef.current?.setText(value); }, []);

  useEffect(() => {
    if (searchTrigger > 0) {
      tourScrollRef.current?.scrollTo?.({ y: 0, animated: true });
      setTimeout(() => {
        searchBarRef.current?.focus?.();
      }, 200);
    }
  }, [searchTrigger]);
  const [showPartySearch, setShowPartySearch] = useState(false);
  const filteredParties = useMemo(() => {
    if (!query.trim()) return parties;
    const q = query.trim().toLowerCase();
    return parties.filter((p) => {
      const locationName = p.location?.name || '';
      const creatorName = p.creator?.name || '';
      const note = p.schedule?.note || '';
      return (
        locationName.toLowerCase().includes(q) ||
        creatorName.toLowerCase().includes(q) ||
        note.toLowerCase().includes(q)
      );
    });
  }, [parties, query]);
  const [detailSpot, setDetailSpot] = useState(null);
  const resolvedDetailSpot = detailSpot ? {
    ...detailSpot,
    ...(selectedMeetup?.id === detailSpot.id ? selectedMeetup : {}),
    ...campusSpots.find((spot) => spot.id === detailSpot.id),
    ...(selectedMeetup?.id === detailSpot.id ? { schedule: selectedMeetup.schedule, scheduledAt: selectedMeetup.scheduledAt } : {}),
  } : null;

  const [showMapModal, setShowMapModal] = useState(false);
  const [isMapMounted, setIsMapMounted] = useState(false);
  const [mapTargetSpot, setMapTargetSpot] = useState(null);
  const [composerVisible, setComposerVisible] = useState(false);
  const [composerSpot, setComposerSpot] = useState(null);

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
    } catch (error) { onToast?.(error?.message || 'อนุมัติไม่สำเร็จ', 'info'); }
    finally { setBusyPartyId(null); }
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

  const visibleSpots = useMemo(() => filterActivitySpots(campusSpots, { query: query, category: selectedCategory }), [campusSpots, query, selectedCategory]);
  const contentPadding = isTablet ? 24 : 20;
  const categoryCounts = useMemo(() => countByCategory(campusSpots), [campusSpots]);
  // Distances exist only when the profile has a location; without them the
  // carousel must not claim to show what is nearest.
  const hasDistance = visibleSpots.some((spot) => Number.isFinite(spot.distanceKm));
  // While a query is typed the tab becomes a results list: no appointment,
  // party or carousel blocks pushing the matches below the fold.
  const searching = Boolean(query.trim());
  const featuredSpots = selectedCategory !== 'popular' && !searching && visibleSpots.length >= FEATURED_MIN ? visibleSpots.slice(0, FEATURED_COUNT) : [];
  const listSpots = featuredSpots.length ? visibleSpots.slice(featuredSpots.length) : visibleSpots;
  const placesLabel = campus?.name ? `สถานที่จริงใน${campus.name}` : 'สถานที่จริงในวิทยาเขต';
  const categoryLabel = selectedCategory === 'all' ? '' : SPOT_CATEGORIES.find((item) => item.id === selectedCategory)?.label || '';

  const openMapForSpot = useCallback((spot) => {
    setMapTargetSpot(spot || selectedMeetup || visibleSpots[0]);
    setIsMapMounted(true);
    setShowMapModal(true);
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

  const handleQuickChoose = useCallback(async (spot, deferToast = false) => {
    try {
      await chooseMeetup(spot);
      const successMessage = `เลือก ${spot.name} เป็นจุดนัดหมายแล้ว`;
      if (deferToast) setTimeout(() => onToast?.(successMessage), 350);
      else onToast?.(successMessage);
    } catch (error) {
      console.error('handleQuickChoose error:', error);
      if (deferToast) setTimeout(() => onToast?.('เลือกจุดนัดหมายไม่สำเร็จ ลองใหม่อีกครั้ง', 'info'), 350);
      else onToast?.('เลือกจุดนัดหมายไม่สำเร็จ ลองใหม่อีกครั้ง', 'info');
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
      console.error('[Meetup.ios] handleClear error:', error);
      onToast?.('ยกเลิกจุดนัดหมายไม่สำเร็จ', 'info');
    }
  };

  return (
    <View onLayout={({ nativeEvent }) => {
      const nextWidth = nativeEvent.layout.width;
      if (nextWidth > 0) setMeasuredWidth(current => current != null && Math.abs(current - nextWidth) < 1 ? current : nextWidth);
    }} style={{ flex: 1, backgroundColor: palette.background }}>
      {/* Native UISearchController + bar button (system Liquid Glass on iOS 26+).
          Skipped when this screen is a neighbour-tab preview inside Messages or
          Profile: there they attached to that tab's navigation bar (the stray
          search field and map button). The map stays reachable from the map
          card, place details and party cards. */}
      {isTabPreview ? null : (
        <>
          {!partyOnly ? (
            <Stack.SearchBar
              ref={searchBarRef}
              allowToolbarIntegration
              autoCapitalize="none"
              cancelButtonText="ยกเลิก"
              hideWhenScrolling={false}
              onCancelButtonPress={() => setSearchQuery('')}
              onChangeText={(event) => setQuery(event.nativeEvent.text)}
              placeholder="ค้นหาสถานที่หรือกิจกรรม"
              placement="stacked"
              textColor={palette.text}
              tintColor={palette.accent}
            />
          ) : null}
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button accessibilityLabel="ประวัติการนัดหมาย" icon="calendar.badge.clock" onPress={() => router.push('/appointments')} />
            <Stack.Toolbar.Button accessibilityLabel="สร้างนัดหมาย" icon="plus" onPress={() => openScheduleFor(visibleSpots[0] || campusSpots[0])} />
          </Stack.Toolbar>
        </>
      )}
      {partyOnly ? <TourTarget id="party-finder.list" style={{ flex: 1 }}>
        <PartyFinderSection
          targetPartyId={targetPartyId}
          onLoadMore={loadMoreParties}
          onLoadMoreRequests={loadMoreRequests}
          hasMore={hasMoreParties}
          loadingMore={loadingMoreParties}
          onRetry={retryParties}
          parties={filteredParties}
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
          contentContainerStyle={{ paddingTop: 12 }}
        />
      </TourTarget> : <RNScrollView
        ref={tourScrollRef}
        style={{ flex: 1, width: '100%' }}
        contentContainerStyle={{
          alignSelf: 'center',
          maxWidth: isTablet ? 1040 : undefined,
          paddingBottom: 80,
          paddingHorizontal: contentPadding,
          paddingTop: 12,
          width: '100%',
        }}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
      >
        {!partyOnly && (
          <View style={{ gap: searching ? 12 : 20 }}>
            {searching ? (
              <>
                <PlaceSearchSummary categoryLabel={categoryLabel} count={visibleSpots.length} query={query} />
                <ActivityCategoryChips
                  bleed={contentPadding}
                  categories={SPOT_CATEGORIES}
                  counts={categoryCounts}
                  onSelect={setSelectedCategory}
                  selected={selectedCategory}
                />
              </>
            ) : (
              <>
                <UpcomingAppointmentCard />
                <StaggerIn index={0}>
                  <TourTarget id="meetup.party" scrollRef={tourScrollRef} scrollOffset={16}>
                    <PartyFinderEntry onCreateParty={() => openScheduleFor(visibleSpots[0] || campusSpots[0])} />
                  </TourTarget>
                </StaggerIn>

                {selectedMeetup && (
                  <StaggerIn index={1}>
                    <SelectedMeetup
                      meetup={{ ...selectedMeetup, ...campusSpots.find((spot) => spot.id === selectedMeetup.id) }}
                      onClear={handleClear}
                      onPress={setDetailSpot}
                    />
                  </StaggerIn>
                )}

                <View style={{ gap: 12 }}>
                  <TourTarget id="meetup.spots">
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
                  <ActivityCategoryChips
                    bleed={contentPadding}
                    categories={SPOT_CATEGORIES}
                    counts={categoryCounts}
                    onSelect={setSelectedCategory}
                    selected={selectedCategory}
                  />
                </View>

                {featuredSpots.length ? (
                  <View style={{ gap: 12 }}>
                    <ActivitySectionTitle
                      title={hasDistance ? 'ใกล้คุณที่สุด' : 'สถานที่แนะนำ'}
                      trailing={`${featuredSpots.length} แห่ง`}
                    />
                    <NearbySpotsCarousel
                      bleed={contentPadding}
                      key={selectedCategory}
                      onPress={setDetailSpot}
                      selectedId={selectedMeetup?.id}
                      spots={featuredSpots}
                      width={layoutWidth}
                    />
                  </View>
                ) : null}
              </>
            )}

            {listSpots.length ? (
              <View style={{ gap: 10 }}>
                {searching ? null : (
                  <ActivitySectionTitle
                    title={
                      selectedCategory === 'popular'
                        ? 'ยอดนิยมใน 30 วัน'
                        : (featuredSpots.length ? 'สถานที่อื่น ๆ' : 'จุดนัดพบแนะนำ')
                    }
                    trailing={`${listSpots.length} แห่ง${selectedCategory === 'popular' ? ' · ตามยอดนัด' : (hasDistance ? ' · ใกล้สุดก่อน' : '')}`}
                  />
                )}
                {/* One inset grouped section on phones; separate rounded rows in two columns on iPad. */}
                <View style={[
                  { gap: isTablet ? 12 : PLACE_ROW_GAP },
                  isTablet && { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
                ]}>
                  {listSpots.map((spot, index) => {
                    const row = (
                      <PlaceListRow
                        onPress={setDetailSpot}
                        position={isTablet ? 'single' : rowPosition(index, listSpots.length)}
                        query={query}
                        selected={selectedMeetup?.id === spot.id}
                        showUsage={selectedCategory === 'popular'}
                        spot={spot}
                      />
                    );
                    const width = isTablet ? { width: '48.8%' } : { width: '100%' };
                    // Results follow each keystroke, so they appear at once instead of fading in.
                    return searching
                      ? <View key={spot.id} style={width}>{row}</View>
                      : <StaggerIn index={index} key={`${selectedCategory}:${spot.id}`} style={width}>{row}</StaggerIn>;
                  })}
                </View>
              </View>
            ) : null}

            {!visibleSpots.length ? (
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
                query={query}
                searching={Boolean(query.trim())}
                selectedCategory={selectedCategory}
              />
            ) : null}
          </View>
        )}
      </RNScrollView>}

      <PlaceDetailSheet
        spot={resolvedDetailSpot}
        visible={Boolean(detailSpot)}
        selected={Boolean(detailSpot && selectedMeetup?.id === detailSpot.id)}
        onClose={() => setDetailSpot(null)}
        onSchedule={openScheduleFor}
        onChoose={handleQuickChoose}
        onOpenMap={openMapForSpot}
      />

      {/* Map Modal — uses RN Modal (UIKit) so WebView touch works */}
      <Modal
        animationType="slide"
        visible={showMapModal}
        onDismiss={() => setIsMapMounted(false)}
        onRequestClose={() => setShowMapModal(false)}
        presentationStyle="pageSheet"
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colorScheme === 'dark' ? '#14171B' : '#F7F7F8' }}>
          <View style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 2 }}>
            <View style={{ width: 44, height: 5, borderRadius: 2.5, backgroundColor: colorScheme === 'dark' ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.18)' }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingTop: 6, paddingBottom: 10 }}>
            <SymbolView name="map.fill" size={20} tintColor={palette.coral} style={{ marginRight: 8 }} />
            <RNText style={{ fontSize: 17, fontWeight: '800', color: colorScheme === 'dark' ? '#F7F8FA' : '#25272B', letterSpacing: -0.3, textAlign: 'center' }}>
              แผนที่วิทยาเขต ม.อ. หาดใหญ่
            </RNText>
          </View>
          <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: 16 }}>
            <View style={{ flex: 1, borderRadius: 22, overflow: 'hidden' }}>
              {isMapMounted ? (
                <CampusMapView
                  spots={campusSpots}
                  selectedSpot={mapTargetSpot || selectedMeetup}
                  onSelectSpot={(spot) => {
                    handleQuickChoose(spot, true);
                    setShowMapModal(false);
                  }}
                  onScheduleSpot={(spot) => {
                    setShowMapModal(false);
                    openScheduleFor(spot);
                  }}
                  height="100%"
                />
              ) : null}
            </View>
          </View>
        </SafeAreaView>
      </Modal>

      <MeetupComposer
        campus={campus}
        initialSpot={composerSpot}
        onClose={() => setComposerVisible(false)}
        onSubmit={submitMeetup}
        spots={campusSpots}
        visible={composerVisible}
      />
    </View>
  );
}

function SelectedMeetup({ meetup, onClear, onPress }) {
  const palette = usePalette();
  return <View style={{ gap: 10 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <ActivitySectionTitle icon="checkmark.circle.fill" iconColor={palette.mint} title="จุดนัดหมายของคุณ" />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="ยกเลิกจุดนัดหมาย" onPress={onClear} hitSlop={8} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.chip }}>
          <SymbolView name="xmark" size={13} tintColor={palette.secondary} />
        </View>
      </Pressable>
    </View>
    <PlaceListRow spot={meetup} selected onPress={onPress} />
  </View>;
}
