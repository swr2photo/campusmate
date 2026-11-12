import { Pressable } from './NativePressable';
import Text from './AppText';
import { AppTextInput as TextInput } from './AppText';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import Constants from 'expo-constants';
let MapView = null;
let Circle = null;
let Marker = null;
let PROVIDER_GOOGLE = null;
let isMapsSupported = false;

try {
  const Maps = require('react-native-maps');
  MapView = Maps.default || Maps;
  Circle = Maps.Circle;
  Marker = Maps.Marker;
  PROVIDER_GOOGLE = Maps.PROVIDER_GOOGLE;
  isMapsSupported = Boolean(MapView);
} catch {
  isMapsSupported = false;
}

import FeatureIcon from './FeatureIcon';
import PlacePhoto from './PlacePhoto';
import { PLACE_CATEGORIES, canonicalPlaceCategory, categoryMeta } from './activities/categories';
import { CALM_SPRING, PressScale, SWAP_FADE_MS } from './activities/motion';
import { resolveCampusPlace, searchCampusPlaces } from '../services/partyService';
import { campusHoldsSpot, distanceMeters, isWithinCampus, isNearCampus } from '../utils/campusRadius';
import { isSelectableCampusPlace, placeSelectionScope } from '../utils/placeSelection.mjs';
import { externalMapUrl, getSpotCoordinates } from '../utils/mapCoordinates';
import { getSpotCampusLabel } from '../utils/placeDetails';
import { motion, radius, spacing, useTheme } from '../theme';

const pointOf = getSpotCoordinates;
const FOCUS_DELTA = 0.007;
// Camera glide to a newly chosen place: long enough to follow, short enough
// that tapping through the list does not feel like the map is flying around.
const CAMERA_MS = 320;
const FILTERS = [{ id: 'all', label: 'ทั้งหมด', icon: 'square.grid.2x2.fill' }, ...PLACE_CATEGORIES];

function distanceLabel(point, campus) {
  const meters = distanceMeters(campus, point);
  if (!Number.isFinite(meters)) return 'สถานที่ของวิทยาเขตนี้';
  return meters < 1000 ? `${Math.round(meters / 10) * 10} ม. จากกลางวิทยาเขต` : `${(meters / 1000).toFixed(1)} กม. จากกลางวิทยาเขต`;
}

/**
 * Chooses a meetup place: campus places as pins and a list, Google Places
 * search, or a pin dropped inside the server-selected campus. Off-campus
 * meetings use resolved public Google venues within the campus's outer radius.
 */
export default function AppointmentPlacePicker({ visible, spots = [], campus, initialSpot, onSelect, onClose }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const ios = Platform.OS === 'ios';
  const collapsedMapHeight = Math.round(Math.min(Math.max(windowHeight * 0.36, 210), 320));
  const expandedMapHeight = Math.round(Math.max((ios ? 12 : insets.top + 8) + 68, 116));
  const collapsedTop = collapsedMapHeight - 20;
  const expandedTop = expandedMapHeight;
  const mapRef = useRef(null);
  const requestVersion = useRef(0);
  const currentScopeKey = useRef('');
  const [scope, setScope] = useState('campus');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [remote, setRemote] = useState([]);
  const [selection, setSelection] = useState(null);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapError, setMapError] = useState('');
  const [mapRetry, setMapRetry] = useState(0);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const panelTop = useSharedValue(collapsedTop);
  const panelStart = useSharedValue(collapsedTop);
  const panelStyle = useAnimatedStyle(() => ({ top: panelTop.get() }));

  const snapSheet = useCallback((nextExpanded) => {
    setSheetExpanded(nextExpanded);
    const target = nextExpanded ? expandedTop : collapsedTop;
    panelTop.set(reduceMotion ? target : withSpring(target, { damping: 22, stiffness: 220, mass: 0.9 }));
  }, [collapsedTop, expandedTop, panelTop, reduceMotion]);

  const panelPan = useMemo(() => Gesture.Pan()
    .activeOffsetY([-6, 6])
    .onStart(() => {
      'worklet';
      panelStart.set(panelTop.get());
    })
    .onUpdate((event) => {
      'worklet';
      const next = panelStart.get() + event.translationY;
      panelTop.set(Math.min(collapsedTop + 24, Math.max(expandedTop, next)));
    })
    .onEnd((event) => {
      'worklet';
      const shouldExpand = event.velocityY < -350 || (event.velocityY < 350 && panelTop.get() < (collapsedTop + expandedTop) / 2);
      panelTop.set(withSpring(shouldExpand ? expandedTop : collapsedTop, { damping: 22, stiffness: 220, mass: 0.9 }));
      scheduleOnRN(setSheetExpanded, shouldExpand);
    }), [collapsedTop, expandedTop, panelStart, panelTop]);

  const scopeKey = `${campus?.id || ''}:${scope}`;
  currentScopeKey.current = scopeKey;
  const campusPoint = pointOf(campus);
  const scopeRadius = scope === 'offCampus' ? (campus?.offCampusRadiusMeters || 10000) : campus?.radiusMeters;
  const campusRegion = campusPoint ? { ...campusPoint, latitudeDelta: Math.max(0.012, scopeRadius * 2.4 / 111000), longitudeDelta: Math.max(0.012, scopeRadius * 2.4 / 111000) } : null;

  useEffect(() => {
    if (!visible) return;
    requestVersion.current += 1;
    const nextScope = placeSelectionScope(initialSpot);
    setScope(nextScope);
    setSelection(isSelectableCampusPlace(campus, initialSpot, nextScope) ? initialSpot : null);
    setQuery('');
    setCategory('all');
    setRemote([]);
    setError('');
    setMapLoaded(false);
    setMapError('');
    setBusy(false);
    setSearching(false);
    setSheetExpanded(false);
    panelTop.set(collapsedTop);
    return () => { requestVersion.current += 1; };
  }, [visible, initialSpot?.id, campus?.id, collapsedTop, panelTop]);

  useEffect(() => {
    panelTop.set(sheetExpanded ? expandedTop : collapsedTop);
  }, [collapsedTop, expandedTop, sheetExpanded, panelTop]);

  useEffect(() => {
    setRemote([]);
    setSearching(false);
    if (!visible || !campus || query.trim().length < 2) return undefined;
    let active = true;
    setSearching(true);
    const timeout = setTimeout(async () => {
      try {
        const results = await searchCampusPlaces(query.trim(), { scope });
        if (active) { setRemote(results); setError(''); }
      } catch {
        if (active) { setRemote([]); setError('ค้นหาสถานที่ไม่ได้ กรุณาลองอีกครั้ง หรือเลือกจากรายการวิทยาเขต'); }
      } finally { if (active) setSearching(false); }
    }, 350);
    return () => { active = false; clearTimeout(timeout); };
  }, [query, visible, campus?.id, scope]);

  const campusPlaces = useMemo(() => scope === 'campus' ? spots.filter(spot => campusHoldsSpot(campus, spot)) : [], [spots, campus, scope]);
  const local = useMemo(() => {
    const text = query.trim().toLowerCase();
    return campusPlaces.filter((spot) => (category === 'all' || canonicalPlaceCategory(spot.category) === category)
      && (!text || String(spot.name || '').toLowerCase().includes(text)));
  }, [campusPlaces, category, query]);
  const selectedPoint = pointOf(selection);
  const selectionAllowed = isSelectableCampusPlace(campus, selection, scope);
  const mapsAvailable = Boolean(campusRegion && isMapsSupported && (Platform.OS === 'ios'
    ? true
    : Constants.expoConfig?.extra?.androidMapsConfigured));

  useEffect(() => {
    if (!visible || !mapsAvailable || mapLoaded) return undefined;
    const timeout = setTimeout(() => setMapError('โหลดแผนที่ไม่สำเร็จ'), 15000);
    return () => clearTimeout(timeout);
  }, [visible, mapsAvailable, mapLoaded, mapRetry]);

  useEffect(() => {
    if (!mapLoaded || !selectedPoint) return;
    mapRef.current?.animateToRegion({ ...selectedPoint, latitudeDelta: FOCUS_DELTA, longitudeDelta: FOCUS_DELTA }, reduceMotion ? 0 : CAMERA_MS);
  }, [mapLoaded, reduceMotion, selectedPoint?.latitude, selectedPoint?.longitude]);

  const choose = (spot) => {
    if (!isSelectableCampusPlace(campus, spot, scope)) return;
    Haptics.selectionAsync().catch(() => {});
    setSelection(spot);
    setError('');
  };

  const selectRemote = async (item) => {
    if (!campus || busy) return;
    const selectedScopeKey = scopeKey;
    const version = ++requestVersion.current;
    setBusy(true);
    try {
      const result = await resolveCampusPlace(item.placeId, { scope });
      if (version !== requestVersion.current || selectedScopeKey !== currentScopeKey.current) return;
      if (!(scope === 'offCampus' ? isNearCampus(campus, result) : isWithinCampus(campus, result))) throw new Error('สถานที่อยู่นอกขอบเขตที่เลือก');
      choose({
        id: `google-${item.placeId}`, name: result.name,
        latitude: result.latitude, longitude: result.longitude,
        campusId: campus.id,
        location: { kind: 'google', placeId: item.placeId, scope, offCampus: scope === 'offCampus', campusId: campus.id },
      });
    } catch (reason) { if (version === requestVersion.current) setError(reason?.message || 'เลือกสถานที่ไม่ได้'); }
    finally { if (version === requestVersion.current) setBusy(false); }
  };

  const dropPin = ({ nativeEvent }) => {
    const point = nativeEvent.coordinate;
    if (!campus || !point || nativeEvent.action === 'marker-press') return;
    if (scope === 'offCampus') { setError('โหมดนอกมหาวิทยาลัยให้ค้นหาและเลือกสถานที่สาธารณะจากรายการ'); return; }
    if (!isWithinCampus(campus, point)) {
      setError('จุดที่ปักต้องอยู่ภายในขอบเขตวิทยาเขตของคุณ');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    choose({
      id: `pin-${point.latitude.toFixed(6)}-${point.longitude.toFixed(6)}`,
      name: 'จุดที่ปักหมุด', ...point,
      campusId: campus.id,
      location: { kind: 'pin', ...point, name: 'จุดที่ปักหมุด', scope: 'campus', campusId: campus.id },
    });
  };

  const recenter = () => { if (campusRegion) mapRef.current?.animateToRegion(campusRegion, reduceMotion ? 0 : CAMERA_MS); };
  const switchScope = next => {
    requestVersion.current += 1;
    setScope(next); setSelection(null); setRemote([]); setQuery(''); setError(''); setBusy(false); setSearching(false);
    setMapLoaded(false); setMapError('');
  };
  const isPin = selection?.location?.kind === 'pin';

  return (
    <Modal animationType="slide" onRequestClose={onClose} presentationStyle={ios ? 'pageSheet' : 'fullScreen'} visible={visible}>
      <GestureHandlerRootView style={[styles.page, { backgroundColor: colors.canvas }]}>
        <View style={[styles.mapWrap, { height: collapsedMapHeight }]}>
          {mapsAvailable && visible ? (
            <MapView
              initialRegion={campusRegion}
              key={`${scopeKey}:${mapRetry}`}
              onMapLoaded={() => { setMapLoaded(true); setMapError(''); }}
              onMapReady={() => { setMapLoaded(true); setMapError(''); }}
              onPress={dropPin}
              provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
              ref={mapRef}
              showsPointsOfInterests={false}
              style={StyleSheet.absoluteFill}
              toolbarEnabled={false}
              userInterfaceStyle={isDark ? 'dark' : 'light'}
            >
              <Circle center={campusPoint} fillColor="rgba(40,105,199,0.07)" radius={scopeRadius} strokeColor={colors.primary} strokeWidth={1.5} />
              {local.map((spot) => {
                const point = pointOf(spot);
                if (!point) return null;
                const selected = selection?.id === spot.id;
                return (
                  <Marker
                    coordinate={point}
                    description={spot.categoryLabel || categoryMeta(spot.category).label}
                    identifier={spot.id}
                    key={`${spot.id}:${selected}`}
                    onPress={() => choose(spot)}
                    pinColor={selected ? colors.primary : categoryMeta(spot.category).color}
                    title={spot.name}
                    zIndex={selected ? 10 : 1}
                  />
                );
              })}
              {selectedPoint && !local.some((spot) => spot.id === selection.id) ? (
                <Marker coordinate={selectedPoint} key={selection.id} pinColor={colors.primary} title={selection.name} zIndex={11} />
              ) : null}
            </MapView>
          ) : (
            <View style={[styles.mapUnavailable, { backgroundColor: colors.surfaceRaised }]}>
              <FeatureIcon color={colors.inkMuted} name="map.fill" size={28} />
              <Text style={[styles.mapUnavailableText, { color: colors.inkMuted }]}>แผนที่ยังไม่พร้อมในบิลด์นี้ เลือกสถานที่จากรายการด้านล่างได้</Text>
            </View>
          )}

          <View style={[styles.topBar, { top: (ios ? 12 : insets.top + 8), zIndex: 25 }]}>
            <Pressable accessibilityLabel="ปิดหน้าเลือกสถานที่" accessibilityRole="button" onPress={onClose} style={[styles.roundButton, { backgroundColor: colors.card }]}>
              <FeatureIcon color={colors.ink} name={ios ? 'chevron.down' : 'arrow.left'} size={20} />
            </Pressable>
            <View style={[styles.search, { backgroundColor: colors.card }]}>
              <FeatureIcon color={colors.inkMuted} name="magnifyingglass" size={18} />
              <TextInput
                accessibilityLabel="ค้นหาสถานที่"
                cursorColor={colors.primary}
                keyboardAppearance={isDark ? 'dark' : 'light'}
                onChangeText={setQuery}
                onFocus={() => snapSheet(true)}
                placeholder={scope === 'offCampus' ? 'ค้นหาสถานที่สาธารณะใกล้วิทยาเขต' : 'ค้นหาสถานที่ในวิทยาเขตของคุณ'}
                placeholderTextColor={colors.inkSoft}
                returnKeyType="search"
                selectionColor={colors.primary}
                style={[styles.input, { color: colors.ink }]}
                value={query}
              />
              {query ? (
                <Pressable accessibilityLabel="ล้างคำค้นหา" accessibilityRole="button" hitSlop={10} onPress={() => setQuery('')}>
                  <FeatureIcon color={colors.inkMuted} name="xmark.circle.fill" size={18} />
                </Pressable>
              ) : null}
            </View>
          </View>

          {mapsAvailable && !sheetExpanded ? (
            <>
              <Animated.View entering={reduceMotion ? undefined : FadeIn.delay(400)} pointerEvents="none" style={[styles.hint, { backgroundColor: colors.card }]}>
                <FeatureIcon color={colors.primary} name="mappin.circle.fill" size={15} />
                <Text style={[styles.hintText, { color: colors.ink }]}>{scope === 'offCampus' ? 'เลือกสถานที่สาธารณะจากผลค้นหา' : 'แตะหมุดเพื่อเลือก หรือปักหมุดภายในวิทยาเขต'}</Text>
              </Animated.View>
              <Pressable accessibilityLabel="กลับไปที่วิทยาเขต" accessibilityRole="button" onPress={recenter} style={[styles.recenter, { backgroundColor: colors.card }]}>
                <FeatureIcon color={colors.primary} name="scope" size={20} />
              </Pressable>
            </>
          ) : null}
          {mapError ? (
            <View style={[styles.mapNotice, { backgroundColor: colors.card }]}>
              <Text style={{ color: colors.ink }}>{mapError}</Text>
              <View style={styles.noticeActions}>
                <Pressable accessibilityRole="button" onPress={() => { setMapLoaded(false); setMapError(''); setMapRetry((value) => value + 1); }} style={styles.noticeButton}>
                  <Text style={[styles.noticeText, { color: colors.primary }]}>ลองอีกครั้ง</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => Linking.openURL(externalMapUrl(selection)).catch(() => setError('เปิดแผนที่ไม่ได้'))} style={styles.noticeButton}>
                  <Text style={[styles.noticeText, { color: colors.primary }]}>เปิด Google Maps</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        <Animated.View style={[styles.panel, { backgroundColor: colors.canvas }, panelStyle]}>
          <GestureDetector gesture={panelPan}>
            <View style={styles.sheetDragHeader}>
              <Pressable
                accessibilityHint="ลากขึ้นหรือลงเพื่อปรับขนาดรายการสถานที่"
                accessibilityLabel={sheetExpanded ? 'ย่อรายการสถานที่' : 'ขยายรายการสถานที่'}
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 30, right: 30 }}
                onPress={() => snapSheet(!sheetExpanded)}
                style={styles.handleHit}
              >
                <View style={[styles.handle, { backgroundColor: colors.line }]} />
              </Pressable>
              <View style={styles.scopeRow}>
                {[{ id: 'campus', label: 'ในวิทยาเขต' }, { id: 'offCampus', label: 'นอกมหาวิทยาลัย' }].map(item => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: scope === item.id, disabled: !campus }}
                    disabled={!campus}
                    key={item.id}
                    onPress={() => switchScope(item.id)}
                    style={[styles.scopeButton, { backgroundColor: scope === item.id ? colors.primarySoft : colors.card }]}
                  >
                    <Text style={{ color: scope === item.id ? colors.primary : colors.ink, fontWeight: '700' }}>{item.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={[styles.scopeCaption, { color: colors.inkMuted }]}>{campus ? `${campus.name} · ${scope === 'offCampus' ? 'สถานที่สาธารณะ ภายใน 10 กม. นัดต่างมหาวิทยาลัยได้โดยไม่เปลี่ยนวิทยาเขต' : 'แสดงเฉพาะสถานที่ในวิทยาเขตของคุณ'}` : 'ยังไม่มีข้อมูลวิทยาเขต กรุณาตรวจสอบวิทยาเขตในตั้งค่า'}</Text>
            </View>
          </GestureDetector>
          {/* A horizontal ScrollView grows by default; without flexGrow 0 it took half the panel,
              stretched the chips into tall pills and resized when the confirm bar appeared. */}
          <ScrollView contentContainerStyle={styles.filterRow} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
            {FILTERS.map((item) => {
              const active = category === item.id;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  key={item.id}
                  onPress={() => setCategory(item.id)}
                  style={[styles.filter, { backgroundColor: active ? colors.primary : colors.card, borderColor: active ? colors.primary : colors.line }]}
                >
                  <FeatureIcon color={active ? colors.onPrimary : item.color || colors.inkMuted} name={item.icon} size={14} />
                  <Text style={[styles.filterText, { color: active ? colors.onPrimary : colors.ink }]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <ScrollView
            contentContainerStyle={[
              styles.resultsContent,
              { paddingBottom: selection ? (ios ? 160 : 175) : Math.max(insets.bottom + 16, 32) },
            ]}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            onScroll={(event) => {
              if (!sheetExpanded && event.nativeEvent.contentOffset.y > 12) snapSheet(true);
            }}
            onScrollEndDrag={(event) => {
              if (sheetExpanded && event.nativeEvent.contentOffset.y < -30) snapSheet(false);
            }}
            scrollEventThrottle={16}
            style={styles.results}
          >
            {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
            {searching ? <View style={styles.searchStatus}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.inkMuted }}>กำลังค้นหาสถานที่…</Text></View> : null}
            {local.length ? <Text style={[styles.sectionTitle, { color: colors.inkMuted }]}>สถานที่ใน{campus?.name || 'วิทยาเขต'} · {local.length} แห่ง</Text> : null}
            {local.map((spot, index) => {
              const meta = categoryMeta(spot.category);
              const campusLabel = getSpotCampusLabel(spot, campus);
              const selected = selection?.id === spot.id;
              return (
                <Animated.View entering={reduceMotion || index > 8 ? undefined : FadeInDown.delay(index * 30).duration(motion.duration.base)} key={spot.id}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => choose(spot)}
                    style={[styles.result, { backgroundColor: selected ? colors.primarySoft : colors.card, borderColor: selected ? colors.primary : colors.line }]}
                  >
                    <View style={styles.resultPhoto}><PlacePhoto showCredit={false} spot={spot} style={StyleSheet.absoluteFill} /></View>
                    <View style={styles.resultCopy}>
                      <Text numberOfLines={1} style={[styles.resultName, { color: colors.ink }]}>{spot.name}</Text>
                      <View style={styles.resultMetaRow}>
                        <FeatureIcon color={meta.color} name={meta.icon} size={12} />
                        <Text numberOfLines={1} style={[styles.resultMeta, { color: colors.inkMuted }]}>{campusLabel ? `${campusLabel} · ` : ''}{meta.label} · {distanceLabel(pointOf(spot), campus)}</Text>
                      </View>
                    </View>
                    <FeatureIcon color={selected ? colors.primary : colors.line} name={selected ? 'checkmark.circle.fill' : 'circle'} size={22} />
                  </Pressable>
                </Animated.View>
              );
            })}
            {!searching && !local.length && !remote.length ? (
              <Text style={[styles.empty, { color: colors.inkMuted }]}>{!campus ? 'เลือกวิทยาเขตของคุณในตั้งค่าก่อนค้นหาสถานที่' : scope === 'offCampus' && !query.trim() ? 'พิมพ์ชื่อคาเฟ่ ร้านอาหาร ห้องสมุด หรือสวนสาธารณะที่ต้องการนัด' : query.trim() ? 'ไม่พบสถานที่ในขอบเขตนี้ ลองใช้ชื่ออื่น' : 'ยังไม่มีสถานที่ในหมวดนี้ของวิทยาเขตคุณ'}</Text>
            ) : null}
            {remote.length ? <Text style={[styles.sectionTitle, { color: colors.inkMuted }]}>ผลค้นหาจาก Google Maps</Text> : null}
            {remote.map((place) => (
              <Pressable accessibilityRole="button" key={place.placeId} onPress={() => selectRemote(place)}
                style={[styles.result, { backgroundColor: colors.card, borderColor: colors.line }]}>
                <View style={[styles.remoteIcon, { backgroundColor: colors.primarySoft }]}>
                  <FeatureIcon color={colors.primary} name="magnifyingglass" size={18} />
                </View>
                <Text numberOfLines={2} style={[styles.resultName, styles.resultCopy, { color: colors.ink }]}>{place.name}</Text>
                <FeatureIcon color={colors.inkMuted} name="chevron.right" size={16} />
              </Pressable>
            ))}
          </ScrollView>
        </Animated.View>

        {selection ? (
          // Mounted once per selection run, not per place: changing the place
          // only crossfades the row below instead of springing the bar in again.
          <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(motion.duration.base).easing(Easing.out(Easing.cubic))}
            exiting={reduceMotion ? undefined : FadeOut.duration(motion.duration.fast)}
            style={[styles.bottom, { backgroundColor: colors.card, borderTopColor: colors.line, paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
            <Animated.View accessibilityLiveRegion="polite" entering={reduceMotion ? undefined : FadeIn.duration(SWAP_FADE_MS)} key={selection.id} style={styles.selectedRow}>
              <View style={styles.selectedPhoto}>
                {isPin ? (
                  <View style={[styles.pinIcon, { backgroundColor: colors.primarySoft }]}><FeatureIcon color={colors.primary} name="mappin.and.ellipse" size={20} /></View>
                ) : <PlacePhoto showCredit={false} spot={selection} style={StyleSheet.absoluteFill} />}
              </View>
              <View style={styles.resultCopy}>
                <Text numberOfLines={1} style={[styles.resultName, { color: colors.ink }]}>{selection.name}</Text>
                <Text numberOfLines={1} style={[styles.resultMeta, { color: colors.inkMuted }]}>{distanceLabel(selectedPoint, campus)}</Text>
              </View>
            </Animated.View>
            <PressScale>
              <Pressable accessibilityRole="button" disabled={!selectionAllowed || busy} onPress={() => { if (selectionAllowed) onSelect?.(selection); }}
                style={[styles.confirm, { backgroundColor: colors.primary, opacity: !selectionAllowed || busy ? 0.5 : 1 }]}>
                {busy ? <ActivityIndicator color={colors.onPrimary} /> : (
                  <>
                    <FeatureIcon color={colors.onPrimary} name="checkmark.circle.fill" size={18} />
                    <Text style={[styles.confirmText, { color: colors.onPrimary }]}>ใช้สถานที่นี้</Text>
                  </>
                )}
              </Pressable>
            </PressScale>
          </Animated.View>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  mapWrap: { overflow: 'hidden' },
  mapUnavailable: { alignItems: 'center', flex: 1, gap: 9, justifyContent: 'center', padding: 24 },
  mapUnavailableText: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  topBar: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, left: spacing.md, position: 'absolute', right: spacing.md },
  roundButton: { alignItems: 'center', borderRadius: radius.pill, elevation: 4, height: 48, justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.16, shadowRadius: 8, width: 48 },
  search: { alignItems: 'center', borderRadius: radius.pill, elevation: 4, flex: 1, flexDirection: 'row', gap: 8, height: 48, paddingHorizontal: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.16, shadowRadius: 8 },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  hint: { alignItems: 'center', alignSelf: 'center', borderRadius: radius.pill, bottom: 30, elevation: 3, flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 8, position: 'absolute', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 6 },
  hintText: { fontSize: 12, fontWeight: '700' },
  recenter: { alignItems: 'center', borderRadius: radius.pill, bottom: 76, elevation: 4, height: 48, justifyContent: 'center', position: 'absolute', right: spacing.md, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.16, shadowRadius: 8, width: 48 },
  mapNotice: { borderRadius: radius.lg, gap: 8, left: spacing.md, padding: 14, position: 'absolute', right: spacing.md, top: 76 },
  noticeActions: { flexDirection: 'row', gap: spacing.lg },
  noticeButton: { justifyContent: 'center', minHeight: 44 },
  noticeText: { fontSize: 14, fontWeight: '700' },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingTop: 4,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -3 },
    elevation: 8,
    zIndex: 10,
  },
  sheetDragHeader: { alignSelf: 'stretch' },
  handleHit: { alignItems: 'center', justifyContent: 'center', paddingBottom: 10, paddingTop: 6 },
  scopeRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  scopeButton: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, minHeight: 44, paddingHorizontal: 10 },
  scopeCaption: { fontSize: 12, lineHeight: 18, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  searchStatus: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  handle: { alignSelf: 'center', borderRadius: 3, height: 5, width: 40 },
  filterScroll: { flexGrow: 0, flexShrink: 0 },
  filterRow: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  filter: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 6, minHeight: 44, paddingHorizontal: 14 },
  filterText: { fontSize: 13, fontWeight: '700' },
  results: { flex: 1 },
  resultsContent: { gap: spacing.sm, paddingHorizontal: spacing.lg },
  sectionTitle: { fontSize: 12, fontWeight: '800', marginTop: spacing.xs },
  result: { alignItems: 'center', borderRadius: radius.lg, borderWidth: 1, flexDirection: 'row', gap: spacing.md, minHeight: 64, padding: spacing.sm },
  resultPhoto: { borderRadius: radius.md, height: 48, overflow: 'hidden', width: 48 },
  remoteIcon: { alignItems: 'center', borderRadius: radius.md, height: 48, justifyContent: 'center', width: 48 },
  resultCopy: { flex: 1, minWidth: 0 },
  resultName: { fontSize: 15, fontWeight: '700' },
  resultMetaRow: { alignItems: 'center', flexDirection: 'row', gap: 5, marginTop: 2 },
  resultMeta: { flexShrink: 1, fontSize: 12 },
  empty: { fontSize: 13, paddingVertical: spacing.lg, textAlign: 'center' },
  error: { fontSize: 13, lineHeight: 19 },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -3 },
    elevation: 16,
    zIndex: 20,
  },
  selectedRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
  selectedPhoto: { borderRadius: radius.md, height: 48, overflow: 'hidden', width: 48 },
  pinIcon: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  confirm: { alignItems: 'center', borderRadius: radius.pill, flexDirection: 'row', gap: spacing.sm, justifyContent: 'center', minHeight: 52 },
  confirmText: { fontSize: 16, fontWeight: '800' },
});
