import { Pressable } from './NativePressable';
import Text from './AppText';
import { AppTextInput as TextInput } from './AppText';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Dimensions, FlatList, Keyboard, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import FeatureIcon from './FeatureIcon';
import {
  fetchTrendingGifs,
  fetchTrendingStickers,
  searchGifs,
  searchStickers,
} from '../services/klipyService';
import { EMOJI_CATEGORIES } from '../data/iosEmojiCategories';
import { project, rubberband } from '../utils/motion';
import { GlassBackground, useLiquidGlass, useSheetGlassTint } from './LiquidGlassSurface';
import { SkeletonTiles } from './SkeletonRows';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GRID_PADDING = 12;
const GAP = 8;
const COLUMN_WIDTH = (SCREEN_WIDTH - GRID_PADDING * 2 - GAP) / 2;
const STICKER_COLUMN_WIDTH = (SCREEN_WIDTH - GRID_PADDING * 2 - GAP * 2) / 3;

const GIF_CATEGORIES = [
  { id: 'trending', label: 'ยอดนิยม', icon: 'flame.fill', query: '' },
  { id: 'happy', label: 'ขำขัน', icon: 'face.smiling', query: 'lol funny' },
  { id: 'love', label: 'ความรัก', icon: 'heart.fill', query: 'love heart' },
  { id: 'clap', label: 'ปรบมือ', icon: 'hand.wave.fill', query: 'applause cheers' },
  { id: 'sad', label: 'เศร้า', icon: 'exclamationmark.triangle.fill', query: 'sad cry' },
  { id: 'pets', label: 'สัตว์เลี้ยง', icon: 'sparkles', query: 'cute cat dog' },
  { id: 'celebrate', label: 'ฉลอง', icon: 'star.fill', query: 'party celebration' },
  { id: 'yes', label: 'ได้เลย', icon: 'checkmark.circle.fill', query: 'thumbs up yes' },
];

const STICKER_CATEGORIES = [
  { id: 'trending', label: 'ยอดนิยม', icon: 'flame.fill', query: '' },
  { id: 'cute', label: 'น่ารัก', icon: 'sparkles', query: 'cute sticker' },
  { id: 'love', label: 'ความรัก', icon: 'heart.fill', query: 'love sticker' },
  { id: 'funny', label: 'ขำขัน', icon: 'face.smiling', query: 'funny sticker' },
  { id: 'reaction', label: 'รีแอคชั่น', icon: 'hand.wave.fill', query: 'reaction sticker' },
  { id: 'cat', label: 'น้องแมว', icon: 'sparkles', query: 'cute cat sticker' },
  { id: 'hello', label: 'ทักทาย', icon: 'hand.wave.fill', query: 'hello sticker' },
  { id: 'yes', label: 'โอเค', icon: 'checkmark.circle.fill', query: 'yes sticker' },
];

export default function ChatKlipyPickerSheet({
  isOpen,
  onClose,
  onSelectGif,
  onSelectEmoji,
  colors = {},
  isDark = false,
}) {
  const [activeTab, setActiveTab] = useState('gif'); // 'gif' | 'sticker' | 'emoji'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('trending');
  const [mediaItems, setMediaItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);

  const searchDebounceRef = useRef(null);
  const inputRef = useRef(null);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const expandedHeight = Math.max(280, windowHeight - insets.top - 16);
  const collapsedHeight = Math.min(380, expandedHeight);
  const visibleH = useSharedValue(collapsedHeight);
  const dragStartH = useSharedValue(collapsedHeight);
  const closingSv = useSharedValue(0);
  const expandedHSv = useSharedValue(expandedHeight);
  const collapsedHSv = useSharedValue(collapsedHeight);
  const closing = useRef(false);

  useEffect(() => {
    expandedHSv.set(expandedHeight);
    collapsedHSv.set(collapsedHeight);
  }, [collapsedHSv, collapsedHeight, expandedHSv, expandedHeight]);

  useEffect(() => {
    if (isOpen) {
      closing.current = false;
      closingSv.set(0);
      visibleH.set(collapsedHeight);
    }
  }, [collapsedHeight, isOpen, visibleH, closingSv]);

  const handleClosed = useCallback(() => {
    closing.current = false;
    closingSv.set(0);
    onClose?.();
  }, [closingSv, onClose]);

  const dismissKeyboard = useCallback(() => {
    Keyboard.dismiss();
  }, []);

  const closeSheet = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    closingSv.set(1);
    Keyboard.dismiss();
    visibleH.set(withTiming(0, { duration: 200, easing: EASE_OUT }, (finished) => {
      if (finished) scheduleOnRN(handleClosed);
    }));
  }, [closingSv, handleClosed, visibleH]);

  const panGesture = useMemo(() => Gesture.Pan()
    .onStart(() => {
      'worklet';
      dragStartH.set(visibleH.get());
    })
    .onUpdate((event) => {
      'worklet';
      const raw = dragStartH.get() - event.translationY;
      const minH = 0;
      const maxH = expandedHSv.get();
      if (raw > maxH) {
        visibleH.set(maxH + rubberband(raw - maxH, maxH, 0.45));
      } else if (raw < minH) {
        visibleH.set(minH);
      } else {
        visibleH.set(raw);
      }
    })
    .onEnd((event) => {
      'worklet';
      const height = visibleH.get();
      const minH = 0;
      const collapsedH = collapsedHSv.get();
      const maxH = expandedHSv.get();
      const projected = project(height, -event.velocityY, 0.996);

      if (event.translationY > 0 && event.velocityY > 100) {
        scheduleOnRN(dismissKeyboard);
      }

      if (projected <= minH + 60) {
        scheduleOnRN(closeSheet);
      } else if (event.translationY > 10 && event.velocityY > 650) {
        if (height > collapsedH + 80) {
          visibleH.set(withSpring(collapsedH, { duration: 300, dampingRatio: 0.8, velocity: -event.velocityY }));
        } else {
          scheduleOnRN(closeSheet);
        }
      } else if (event.velocityY < -450 || projected >= maxH - 40) {
        visibleH.set(withSpring(maxH, { duration: 300, dampingRatio: 0.8, velocity: -event.velocityY }));
      } else if (projected <= collapsedH + 35) {
        visibleH.set(withSpring(collapsedH, { duration: 300, dampingRatio: 0.8, velocity: -event.velocityY }));
      } else {
        visibleH.set(withSpring(height, { duration: 300, dampingRatio: 1, velocity: -event.velocityY, overshootClamping: true }));
      }
    }), [closeSheet, collapsedHSv, closingSv, dismissKeyboard, dragStartH, expandedHSv, visibleH]);

  const spacerStyle = useAnimatedStyle(() => ({
    height: interpolate(visibleH.get(), [0, collapsedHSv.get()], [0, collapsedHSv.get()], Extrapolation.CLAMP),
  }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: expandedHSv.get() - visibleH.get() }],
  }));

  // Palette tokens
  const bg = isDark ? '#121620' : '#FFFFFF';
  const glass = useLiquidGlass();
  const glassTint = useSheetGlassTint();
  const cardBg = isDark ? '#1E2433' : '#F1F5F9';
  const textPrimary = isDark ? '#F8FAFC' : '#0F172A';
  const textSecondary = isDark ? '#94A3B8' : '#64748B';
  const searchInputBg = isDark ? '#1A202C' : '#F1F5F9';
  const borderColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';
  const activePillBg = '#3B5AFE';
  const activePillText = '#FFFFFF';

  // Fetch GIFs or Stickers from KLIPY
  const loadMedia = useCallback(
    async (tabToUse, queryToUse, pageToUse = 1, isInitial = false) => {
      if (tabToUse === 'emoji') return;

      if (isInitial) {
        setLoading(true);
        if (pageToUse === 1) {
          setMediaItems([]);
        }
      } else {
        setLoadingMore(true);
      }

      try {
        let result;
        const trimmed = (queryToUse || '').trim();

        if (tabToUse === 'sticker') {
          if (trimmed) {
            result = await searchStickers(trimmed, 24, pageToUse);
          } else {
            result = await fetchTrendingStickers(24, pageToUse);
          }
        } else {
          if (trimmed) {
            result = await searchGifs(trimmed, 24, pageToUse);
          } else {
            result = await fetchTrendingGifs(24, pageToUse);
          }
        }

        const newItems = result.data || [];
        if (isInitial || pageToUse === 1) {
          setMediaItems(newItems);
        } else {
          setMediaItems((prev) => {
            const existingIds = new Set(prev.map((g) => g.id));
            const filtered = newItems.filter((g) => !existingIds.has(g.id));
            return [...prev, ...filtered];
          });
        }

        setPage(pageToUse);
        setHasMore(Boolean(result.pagination?.has_next ?? newItems.length >= 20));
      } catch (err) {
        console.warn(`[ChatKlipyPickerSheet] Error loading ${tabToUse}:`, err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      if (activeTab === 'emoji') {
        setSelectedCategory(EMOJI_CATEGORIES[0]?.id || 'smileys_people');
      } else {
        setSelectedCategory('trending');
        loadMedia(activeTab, '', 1, true);
      }
    }
  }, [activeTab, isOpen, loadMedia]);

  const handleQueryChange = useCallback(
    (text) => {
      setSearchQuery(text);
      if (activeTab === 'emoji') return;

      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }

      searchDebounceRef.current = setTimeout(() => {
        loadMedia(activeTab, text, 1, true);
      }, 350);
    },
    [activeTab, loadMedia]
  );

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    if (activeTab !== 'emoji') {
      loadMedia(activeTab, '', 1, true);
    }
  }, [activeTab, loadMedia]);

  const handleCategorySelect = useCallback(
    (cat) => {
      setSelectedCategory(cat.id);
      setSearchQuery('');
      if (activeTab === 'emoji') return;
      loadMedia(activeTab, cat.query, 1, true);
    },
    [activeTab, loadMedia]
  );

  const handleTabChange = useCallback(
    (newTab) => {
      setActiveTab(newTab);
      setSearchQuery('');
      if (newTab === 'emoji') {
        setSelectedCategory(EMOJI_CATEGORIES[0]?.id || 'smileys_people');
      } else {
        setSelectedCategory('trending');
        loadMedia(newTab, '', 1, true);
      }
    },
    [loadMedia]
  );

  const handleEndReached = useCallback(() => {
    if (loading || loadingMore || !hasMore || activeTab === 'emoji') return;
    const currentQuery = searchQuery || GIF_CATEGORIES.find((c) => c.id === selectedCategory)?.query || '';
    loadMedia(activeTab, currentQuery, page + 1, false);
  }, [activeTab, hasMore, loading, loadingMore, loadMedia, page, searchQuery, selectedCategory]);

  // Transform mediaItems into 2-column paired rows for masonry layout
  const gifRows = useMemo(() => {
    if (activeTab !== 'gif') return [];
    const rows = [];
    for (let i = 0; i < mediaItems.length; i += 2) {
      rows.push(mediaItems.slice(i, i + 2));
    }
    return rows;
  }, [activeTab, mediaItems]);

  const displayEmojis = useMemo(() => {
    if (activeTab !== 'emoji') return [];
    if (!searchQuery) {
      const cat = EMOJI_CATEGORIES.find((c) => c.id === selectedCategory) || EMOJI_CATEGORIES[0];
      return cat?.emojis || [];
    }
    const q = searchQuery.toLowerCase();
    const matched = [];
    EMOJI_CATEGORIES.forEach((cat) => {
      if (cat.label.toLowerCase().includes(q) || cat.id.toLowerCase().includes(q)) {
        matched.push(...cat.emojis);
      }
    });
    return matched.length > 0 ? matched : EMOJI_CATEGORIES[0]?.emojis || [];
  }, [activeTab, searchQuery, selectedCategory]);

  const currentCategories = useMemo(() => {
    if (activeTab === 'sticker') return STICKER_CATEGORIES;
    if (activeTab === 'emoji') {
      return EMOJI_CATEGORIES.map((c) => ({
        id: c.id,
        label: c.label,
        emojiIcon: c.icon,
      }));
    }
    return GIF_CATEGORIES;
  }, [activeTab]);

  if (!isOpen) return null;

  const searchPlaceholder =
    activeTab === 'sticker'
      ? 'ค้นหาสติกเกอร์ KLIPY...'
      : activeTab === 'emoji'
      ? 'ค้นหาอิโมจิ...'
      : 'ค้นหา GIF จาก KLIPY (พิมพ์ไทย/อังกฤษ)...';

  return (
    <View style={styles.sheetWrapper}>
      <Animated.View pointerEvents="none" style={spacerStyle} />
      <Animated.View
        style={[
          styles.sheetContainer,
          {
            height: expandedHeight,
            paddingBottom: insets.bottom,
            backgroundColor: glass ? 'transparent' : bg,
            borderTopColor: glass ? 'transparent' : borderColor,
          },
          sheetStyle,
        ]}
      >
        <GlassBackground style={styles.sheetGlass} tintColor={glassTint} />

        {/* Drag handle / Header */}
        <GestureDetector gesture={panGesture}>
          <View style={styles.header}>
            <View style={[styles.dragHandle, { backgroundColor: isDark ? '#334155' : '#CBD5E1' }]} />
          </View>
        </GestureDetector>

        {/* Search Bar */}
        <View style={styles.searchRow}>
          <View style={[styles.searchPill, { backgroundColor: searchInputBg }]}>
            <FeatureIcon color={textSecondary} name="magnifyingglass" size={16} style={styles.searchIcon} />
            <TextInput
              ref={inputRef}
              placeholder={searchPlaceholder}
              placeholderTextColor={textSecondary}
              value={searchQuery}
              onChangeText={handleQueryChange}
              style={[styles.searchInput, { color: textPrimary }]}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
            />
            {searchQuery ? (
              <Pressable
                accessibilityLabel="ล้างคำค้นหา"
                hitSlop={6}
                onPress={handleClearSearch}
                style={styles.clearSearchBtn}
              >
                <FeatureIcon color={textSecondary} name="xmark.circle.fill" size={16} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Category Pills Bar */}
        <View style={styles.categoryContainer}>
          <FlatList
            key={`categories-${activeTab}`}
            data={currentCategories}
            horizontal
            keyExtractor={(item) => item.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryContent}
            keyboardShouldPersistTaps="always"
            renderItem={({ item }) => {
              const isSelected = selectedCategory === item.id && !searchQuery;
              return (
                <Pressable
                  accessibilityLabel={`หมวดหมู่ ${item.label}`}
                  onPress={() => handleCategorySelect(item)}
                  style={({ pressed }) => [
                    styles.categoryPill,
                    {
                      backgroundColor: isSelected ? activePillBg : cardBg,
                      borderColor: isSelected ? activePillBg : borderColor,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  {item.emojiIcon ? (
                    <Text style={styles.categoryEmojiIcon}>{item.emojiIcon}</Text>
                  ) : (
                    <FeatureIcon
                      color={isSelected ? activePillText : textSecondary}
                      name={item.icon}
                      size={13}
                      style={styles.pillIcon}
                    />
                  )}
                  <Text
                    style={[
                      styles.categoryLabel,
                      { color: isSelected ? activePillText : textPrimary },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            }}
          />
        </View>

        {/* Content Area according to activeTab */}
        {activeTab === 'emoji' ? (
          /* EMOJI GRID */
          <FlatList
            key="emoji-flatlist-grid"
            data={displayEmojis}
            numColumns={7}
            keyExtractor={(item, idx) => `${item}-${idx}`}
            contentContainerStyle={styles.emojiGridContent}
            keyboardShouldPersistTaps="always"
            renderItem={({ item }) => (
              <Pressable
                accessibilityLabel={`อิโมจิ ${item}`}
                onPress={() => onSelectEmoji?.(item)}
                style={({ pressed }) => [styles.emojiCell, pressed && styles.emojiCellPressed]}
              >
                <Text style={styles.emojiGlyph}>{item}</Text>
              </Pressable>
            )}
          />
        ) : loading ? (
          <View style={styles.loadingContainer}>
            <SkeletonTiles columns={3} count={9} gap={4} label={activeTab === 'sticker' ? 'กำลังโหลดสติกเกอร์' : 'กำลังค้นหาภาพจาก KLIPY'} />
          </View>
        ) : mediaItems.length === 0 ? (
          <View style={styles.emptyContainer}>
            <FeatureIcon color={textSecondary} name={activeTab === 'sticker' ? 'sparkles' : 'photo'} size={36} />
            <Text style={[styles.emptyTitle, { color: textPrimary }]}>
              {activeTab === 'sticker' ? 'ไม่พบสติกเกอร์' : 'ไม่พบภาพ GIF'}
            </Text>
            <Text style={[styles.emptySub, { color: textSecondary }]}>ลองค้นหาด้วยคำอื่น เช่น cat, happy, love หรือคำภาษาไทย</Text>
          </View>
        ) : activeTab === 'sticker' ? (
          /* STICKER GRID (3 columns, transparent items) */
          <FlatList
            key="sticker-flatlist-grid"
            data={mediaItems}
            numColumns={3}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.stickerGridContent}
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.4}
            keyboardShouldPersistTaps="always"
            ListFooterComponent={
              loadingMore ? (
                <View style={styles.footerLoader}>
                  <ActivityIndicator color={activePillBg} size="small" />
                </View>
              ) : null
            }
            renderItem={({ item }) => (
              <Pressable
                nativeCardSurface
                accessibilityLabel={`ส่งสติกเกอร์ ${item.title}`}
                onPress={() => onSelectGif?.(item)}
                style={({ pressed }) => [styles.stickerCard, pressed && styles.pressedCard]}
              >
                <Image
                  source={{ uri: item.previewUrl || item.url }}
                  style={styles.stickerImage}
                  contentFit="contain"
                  transition={120}
                  cachePolicy="memory-disk"
                  recyclingKey={item.id}
                />
              </Pressable>
            )}
          />
        ) : (
          /* GIF GRID (2 columns masonry with expo-image WebP acceleration) */
          <FlatList
            key="gif-flatlist-grid"
            data={gifRows}
            keyExtractor={(row) => row[0].id}
            contentContainerStyle={styles.gridContent}
            initialNumToRender={6}
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.4}
            keyboardShouldPersistTaps="always"
            removeClippedSubviews={Platform.OS === 'android'}
            windowSize={5}
            ListFooterComponent={
              loadingMore ? (
                <View style={styles.footerLoader}>
                  <ActivityIndicator color={activePillBg} size="small" />
                </View>
              ) : null
            }
            renderItem={({ item: row }) => (
              <View style={styles.columnsContainer}>
                {row.map((gif) => {
                  const cardHeight = Math.min(
                    Math.max(Math.round(COLUMN_WIDTH / (gif.aspectRatio || 1.33)), 90),
                    180
                  );
                  return (
                    <View key={gif.id} style={styles.column}>
                      <Pressable
                        nativeCardSurface
                        accessibilityLabel={`ส่งภาพ ${gif.title}`}
                        onPress={() => onSelectGif?.(gif)}
                        style={({ pressed }) => [
                          styles.gifCard,
                          {
                            height: cardHeight,
                            backgroundColor: cardBg,
                            borderColor,
                          },
                          pressed && styles.pressedCard,
                        ]}
                      >
                        <Image
                          source={{ uri: gif.previewUrl || gif.url }}
                          placeholder={gif.blurPreview ? { uri: gif.blurPreview } : undefined}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          transition={150}
                          cachePolicy="memory-disk"
                          recyclingKey={gif.id}
                        />
                      </Pressable>
                    </View>
                  );
                })}
                {row.length < 2 ? <View style={styles.column} /> : null}
              </View>
            )}
          />
        )}

        {/* KLIPY Attribution */}
        {activeTab !== 'emoji' && (
          <View style={styles.attributionRow}>
            <View style={styles.klipyAttributionBadge}>
              <Text style={[styles.klipyPoweredText, { color: textSecondary }]}>Powered by</Text>
              <View style={styles.klipyBrandBadge}>
                <Text style={styles.klipyBrandText}>KLIPY</Text>
              </View>
            </View>
          </View>
        )}

        {/* Bottom Tab Selector (GIF | STICKER | EMOJI) */}
        <View style={[styles.bottomTabBar, { borderTopColor: borderColor, backgroundColor: cardBg }]}>
          <Pressable
            accessibilityLabel="แท็บ GIF"
            onPress={() => handleTabChange('gif')}
            style={[styles.tabButton, activeTab === 'gif' && styles.tabButtonActive]}
          >
            <FeatureIcon
              color={activeTab === 'gif' ? activePillBg : textSecondary}
              name="photo.stack.fill"
              size={18}
            />
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'gif' ? activePillBg : textSecondary },
              ]}
            >
              GIFs
            </Text>
          </Pressable>

          <Pressable
            accessibilityLabel="แท็บ สติกเกอร์"
            onPress={() => handleTabChange('sticker')}
            style={[styles.tabButton, activeTab === 'sticker' && styles.tabButtonActive]}
          >
            <FeatureIcon
              color={activeTab === 'sticker' ? activePillBg : textSecondary}
              name="sparkles"
              size={18}
            />
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'sticker' ? activePillBg : textSecondary },
              ]}
            >
              สติกเกอร์
            </Text>
          </Pressable>

          <Pressable
            accessibilityLabel="แท็บ อิโมจิ"
            onPress={() => handleTabChange('emoji')}
            style={[styles.tabButton, activeTab === 'emoji' && styles.tabButtonActive]}
          >
            <FeatureIcon
              color={activeTab === 'emoji' ? activePillBg : textSecondary}
              name="face.smiling.fill"
              size={18}
            />
            <Text
              style={[
                styles.tabLabel,
                { color: activeTab === 'emoji' ? activePillBg : textSecondary },
              ]}
            >
              อิโมจิ
            </Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheetWrapper: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
  },
  sheetContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sheetGlass: {
    ...StyleSheet.absoluteFillObject,
  },
  header: {
    alignItems: 'center',
    paddingVertical: 10,
    width: '100%',
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  searchRow: {
    paddingHorizontal: GRID_PADDING,
    paddingBottom: 8,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    borderRadius: 12,
    paddingHorizontal: 10,
  },
  searchIcon: {
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    padding: 4,
  },
  categoryContainer: {
    height: 38,
    marginBottom: 6,
  },
  categoryContent: {
    paddingHorizontal: GRID_PADDING,
    gap: 8,
    alignItems: 'center',
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  pillIcon: {
    marginRight: 4,
  },
  categoryEmojiIcon: {
    fontSize: 13,
    marginRight: 4,
  },
  categoryLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
  gridContent: {
    paddingHorizontal: GRID_PADDING,
    paddingBottom: 80,
  },
  columnsContainer: {
    flexDirection: 'row',
    gap: GAP,
    marginBottom: GAP,
  },
  column: {
    flex: 1,
  },
  gifCard: {
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
  },
  stickerGridContent: {
    paddingHorizontal: GRID_PADDING,
    paddingBottom: 80,
  },
  stickerCard: {
    width: STICKER_COLUMN_WIDTH,
    height: STICKER_COLUMN_WIDTH,
    margin: GAP / 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stickerImage: {
    width: '90%',
    height: '90%',
  },
  pressedCard: {
    transform: [{ scale: 0.96 }],
  },
  emojiGridContent: {
    paddingHorizontal: 8,
    paddingBottom: 80,
    alignItems: 'center',
  },
  emojiCell: {
    width: (SCREEN_WIDTH - 16) / 7,
    height: (SCREEN_WIDTH - 16) / 7,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emojiCellPressed: {
    transform: [{ scale: 1.2 }],
  },
  emojiGlyph: {
    fontSize: 28,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: 60,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: 60,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginTop: 10,
  },
  emptySub: {
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
  },
  footerLoader: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  attributionRow: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 28,
    marginBottom: 52, // Space above bottom bar
  },
  klipyAttributionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  klipyPoweredText: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  klipyBrandBadge: {
    backgroundColor: '#8B5CF6',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  klipyBrandText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  bottomTabBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    height: 52,
    borderTopWidth: StyleSheet.hairlineWidth,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 16,
    gap: 6,
  },
  tabButtonActive: {
    backgroundColor: 'rgba(59, 90, 254, 0.1)',
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
});
