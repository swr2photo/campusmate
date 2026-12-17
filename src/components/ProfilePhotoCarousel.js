import { Pressable } from './NativePressable';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';
import Text from './AppText';
import CachedImage from './CachedImage';
import { EmptyPhotoScene } from './illustrations';
import { getImageRequestUri } from '../utils/useRemoteImage';
import { getProfilePhotos } from '../utils/discoveryPresentation';
import { getMediaPerformanceConfig } from '../utils/deviceTier';
import { SkeletonBox } from './LikesSkeleton';

export default function ProfilePhotoCarousel({ profile, width, height, children, interactive = true, swipePhotos = true, tapToChangePhotos = true, topInset = 0, footerBlurHeight = 0, onPress, onSelectedPhotoChange, onSelectedIndexChange }) {
  const photos = getProfilePhotos(profile, getImageRequestUri);
  // One photo has nothing to page through. Several photos keep the pager,
  // including side taps, even when the card itself also handles a swipe.
  if (photos.length <= 1) {
    return (
      <StillPhoto
        profile={profile}
        photos={photos}
        width={width}
        height={height}
        footerBlurHeight={footerBlurHeight}
        onPress={onPress}
        onSelectedPhotoChange={onSelectedPhotoChange}
        onSelectedIndexChange={onSelectedIndexChange}
      >
        {children}
      </StillPhoto>
    );
  }
  // A renewed URL may remount the image, but must not reset the selected photo.
  return <PhotoSet key={profile?.id} profile={profile} photos={photos} width={width} height={height} interactive={interactive} swipePhotos={swipePhotos} tapToChangePhotos={tapToChangePhotos} topInset={topInset} footerBlurHeight={footerBlurHeight} onPress={onPress} onSelectedPhotoChange={onSelectedPhotoChange} onSelectedIndexChange={onSelectedIndexChange}>{children}</PhotoSet>;
}

function StillPhoto({ profile, photos, width, height, children, footerBlurHeight = 0, onPress, onSelectedPhotoChange, onSelectedIndexChange }) {
  const givenWidth = typeof width === 'number' && width > 0 ? width : 0;
  const givenHeight = typeof height === 'number' && height > 0 ? height : 0;
  const [measuredWidth, setMeasuredWidth] = useState(givenWidth);
  const frameWidth = givenWidth || measuredWidth;
  const frameHeight = givenHeight;
  useEffect(() => { onSelectedPhotoChange?.(photos[0] || null); }, [photos[0]]);
  useEffect(() => { onSelectedIndexChange?.(0); }, []);
  return (
    <View
      collapsable={false}
      onLayout={(event) => {
        const next = Math.round(event?.nativeEvent?.layout?.width || 0);
        if (!givenWidth && next > 0 && next !== measuredWidth) setMeasuredWidth(next);
      }}
      style={{
        width: givenWidth || '100%',
        height: givenHeight || '100%',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: '#121214',
      }}
    >
      <Photo
        key={`${profile?.id || 'profile'}:${photos[0] || 'empty'}:${profile?.avatarRevision || ''}`}
        uri={photos[0] || null}
        identity={`${profile?.id || 'profile'}:${profile?.avatarRevision || ''}`}
        width={frameWidth || undefined}
        height={frameHeight || undefined}
        footerBlurHeight={footerBlurHeight}
        isActive
        priority="high"
        onPress={onPress}
      />
      <EdgeVignette />
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>{children}</View>
    </View>
  );
}

function PhotoSet({ profile, photos, width, height, children, interactive = true, swipePhotos = true, tapToChangePhotos = true, topInset = 0, footerBlurHeight = 0, onPress, onSelectedPhotoChange, onSelectedIndexChange }) {
  const [index, setIndex] = useState(0);
  const scrollRef = useRef(null);
  const [layoutWidth, setLayoutWidth] = useState(typeof width === 'number' && width > 0 ? width : 0);
  const pageWidth = (typeof width === 'number' && width > 0 ? width : layoutWidth) || 0;
  const selected = Math.min(index, Math.max(0, photos.length - 1));
  const selectedPage = useRef(selected);
  selectedPage.current = selected;
  const selectedUri = photos[selected] || null;
  const mediaPerf = typeof getMediaPerformanceConfig === 'function'
    ? getMediaPerformanceConfig()
    : { carouselRenderRadius: 1, neighborImagePriority: 'low' };
  const renderRadius = mediaPerf.carouselRenderRadius ?? 1;

  useEffect(() => { onSelectedPhotoChange?.(selectedUri); }, [selectedUri]);
  useEffect(() => { onSelectedIndexChange?.(selected); }, [selected]);
  const items = photos.length > 0 ? photos : [null];
  const moveTo = (next) => {
    const target = Math.max(0, Math.min(next, photos.length - 1));
    setIndex(target);
    scrollRef.current?.scrollTo({ x: target * pageWidth, animated: false });
  };
  // Keep the actual page and its label aligned after rotation or a gallery update.
  useEffect(() => {
    scrollRef.current?.scrollTo({ x: selectedPage.current * pageWidth, animated: false });
  }, [pageWidth, photos.length]);

  const handleScroll = (event) => {
    const offsetX = event?.nativeEvent?.contentOffset?.x;
    const measured = event?.nativeEvent?.layoutMeasurement?.width || pageWidth;
    if (typeof offsetX !== 'number' || !measured || measured <= 0) return;
    const nextIndex = Math.max(0, Math.min(Math.round(offsetX / measured), Math.max(0, photos.length - 1)));
    if (nextIndex !== selected) setIndex(nextIndex);
  };

  return (
    <View
      onLayout={(event) => {
        const nextWidth = Math.round(event?.nativeEvent?.layout?.width || 0);
        if (nextWidth > 0 && nextWidth !== layoutWidth) setLayoutWidth(nextWidth);
      }}
      style={{ width: width || '100%', height: height || '100%', backgroundColor: '#121214', overflow: 'hidden' }}
    >
      {pageWidth > 0 ? <ScrollView
        ref={scrollRef}
        accessibilityLabel="เลื่อนดูรูปโปรไฟล์และแกลเลอรี"
        accessibilityValue={{ text: photos.length ? `รูป ${selected + 1} จาก ${photos.length}` : 'ยังไม่มีรูป' }}
        accessibilityActions={interactive && photos.length > 1 ? [{ name: 'increment', label: 'รูปถัดไป' }, { name: 'decrement', label: 'รูปก่อนหน้า' }] : []}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'increment') moveTo(selected + 1);
          if (nativeEvent.actionName === 'decrement') moveTo(selected - 1);
        }}
        bounces={false}
        directionalLockEnabled
        horizontal
        nestedScrollEnabled
        onMomentumScrollEnd={handleScroll}
        onScroll={handleScroll}
        pagingEnabled
        scrollEnabled={Boolean(interactive && swipePhotos && photos.length > 1)}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        style={StyleSheet.absoluteFill}
      >
        {items.map((uri, itemIndex) => {
          const isActiveSlide = itemIndex === selected;
          const withinWindow = Math.abs(itemIndex - selected) <= renderRadius;
          return (
            <Pressable
              key={`${uri || 'empty'}-${itemIndex}`}
              collapsable={false}
              disabled={!onPress}
              accessibilityRole={onPress ? 'button' : undefined}
              accessibilityLabel={onPress ? 'ดูรายละเอียดโปรไฟล์' : undefined}
              onPress={onPress}
              style={{ width: pageWidth || width || '100%', height: height || '100%', position: 'relative', overflow: 'hidden' }}
            >
              {withinWindow ? (
                <Photo
                  uri={uri}
                  identity={`${profile?.id}:${itemIndex}:${profile?.avatarRevision || ''}`}
                  width={pageWidth || width}
                  height={height}
                  footerBlurHeight={footerBlurHeight}
                  isActive={isActiveSlide}
                  priority={isActiveSlide ? 'high' : (mediaPerf.neighborImagePriority || 'low')}
                />
              ) : (
                <View style={styles.offscreenSlidePlaceholder} />
              )}
            </Pressable>
          );
        })}
      </ScrollView> : null}
      <EdgeVignette />
      {photos.length > 1 ? (
        <View pointerEvents="none" style={[styles.indicatorsRow, { top: topInset || 10 }]}>
          {photos.map((uri, dotIndex) => (
            <View
              key={`dot-${uri}-${dotIndex}`}
              style={[
                styles.indicatorBar,
                dotIndex === selected ? styles.indicatorBarActive : styles.indicatorBarInactive,
              ]}
            />
          ))}
        </View>
      ) : null}
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>{children}</View>
      {interactive && tapToChangePhotos && photos.length > 1 ? <>
        <View pointerEvents="box-none" style={[styles.photoControls, { top: (topInset || 10) + 14 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="รูปก่อนหน้า" accessibilityState={{ disabled: selected === 0 }} disabled={selected === 0} onPress={event => { event?.stopPropagation?.(); moveTo(selected - 1); }} style={styles.photoTapZone} />
          <Pressable accessibilityRole="button" accessibilityLabel="รูปถัดไป" accessibilityState={{ disabled: selected === photos.length - 1 }} disabled={selected === photos.length - 1} onPress={event => { event?.stopPropagation?.(); moveTo(selected + 1); }} style={styles.photoTapZone} />
        </View>
      </> : null}
    </View>
  );
}

function EdgeVignette() {
  return (
    <>
      <LinearGradient
        pointerEvents="none"
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        colors={['rgba(5, 10, 20, 0.18)', 'rgba(5, 10, 20, 0.05)', 'transparent']}
        locations={[0, 0.5, 1]}
        style={styles.sideVignetteLeft}
      />
      <LinearGradient
        pointerEvents="none"
        start={{ x: 1, y: 0 }}
        end={{ x: 0, y: 0 }}
        colors={['rgba(5, 10, 20, 0.18)', 'rgba(5, 10, 20, 0.05)', 'transparent']}
        locations={[0, 0.5, 1]}
        style={styles.sideVignetteRight}
      />
    </>
  );
}

function Photo({ uri, identity, width, height, footerBlurHeight = 0, isActive = true, priority = 'high', onPress }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [showSpinner, setShowSpinner] = useState(false);

  const mediaPerf = typeof getMediaPerformanceConfig === 'function'
    ? getMediaPerformanceConfig()
    : { enableTopPhotoBlur: Platform.OS === 'ios', enableFooterPhotoBlur: Platform.OS === 'ios', footerBlurRadius: 24 };

  useEffect(() => {
    if (loaded || failed || !uri) {
      setShowSpinner(false);
      return undefined;
    }
    const timer = setTimeout(() => {
      setShowSpinner(true);
    }, 180);
    return () => clearTimeout(timer);
  }, [loaded, failed, uri]);

  const sized = width > 0 && height > 0;
  // Pixel size, in normal flow. Absolute fill was leaving the Find Friends
  // card blank on Android even when the photo URL was valid.
  const sizeStyle = sized
    ? { width, height }
    : { width: '100%', height: '100%' };
  const topBlurHeight = typeof height === 'number' && height > 0 ? Math.round(height * 0.15) : 96;
  const resolvedFooterBlurHeight = footerBlurHeight > 0
    ? footerBlurHeight
    : (typeof height === 'number' && height > 0 ? Math.round(height * 0.40) : 260);

  // On Android, skip offscreen MaskedView + duplicate full-screen blurred bitmaps on LOW/MID
  // devices and on non-active neighbor slides; use lightweight GPU-friendly gradients instead.
  const useTopNativeBlur = Platform.OS === 'ios' && isActive && mediaPerf.enableTopPhotoBlur;
  const useFooterMaskedBlur = isActive && mediaPerf.enableFooterPhotoBlur;

  return <>
    {uri ? (
      <CachedImage
        key={attempt}
        imageIdentity={identity}
        source={{ uri }}
        priority={priority}
        contentFit="cover"
        style={sizeStyle}
        onLoad={() => { setLoaded(true); setFailed(false); }}
        onError={() => { setLoaded(false); setFailed(true); }}
      />
    ) : null}

    {uri && topBlurHeight > 0 ? (
      useTopNativeBlur ? (
        <MaskedView
          pointerEvents="none"
          accessible={false}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: topBlurHeight }}
          maskElement={
            <LinearGradient
              colors={['#000000', 'rgba(0,0,0,0.85)', 'rgba(0,0,0,0.35)', 'transparent']}
              locations={[0, 0.35, 0.70, 1.0]}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          <BlurView
            intensity={45}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(0,0,0,0.68)', 'rgba(0,0,0,0.32)', 'transparent']}
            locations={[0, 0.48, 1.0]}
            style={StyleSheet.absoluteFill}
          />
        </MaskedView>
      ) : (
        <LinearGradient
          pointerEvents="none"
          accessible={false}
          colors={['rgba(8,10,14,0.62)', 'rgba(8,10,14,0.26)', 'transparent']}
          locations={[0, 0.46, 1.0]}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: topBlurHeight }}
        />
      )
    ) : null}

    {uri && resolvedFooterBlurHeight > 0 ? (
      useFooterMaskedBlur ? (
        <MaskedView
          pointerEvents="none"
          accessible={false}
          style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: resolvedFooterBlurHeight }}
          maskElement={
            <LinearGradient
              colors={[
                'transparent',
                'rgba(0,0,0,0.08)',
                'rgba(0,0,0,0.32)',
                'rgba(0,0,0,0.68)',
                'rgba(0,0,0,0.92)',
                'rgba(0,0,0,1)',
              ]}
              locations={[0, 0.15, 0.38, 0.65, 0.88, 1]}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          {Platform.OS === 'ios' ? (
            <BlurView
              intensity={70}
              tint="dark"
              style={StyleSheet.absoluteFill}
            />
          ) : (
            <CachedImage
              source={{ uri }}
              contentFit="cover"
              priority="low"
              blurRadius={mediaPerf.footerBlurRadius || 24}
              accessible={false}
              style={{ position: 'absolute', bottom: 0, width: width || '100%', height: height || '100%' }}
            />
          )}
          <LinearGradient
            pointerEvents="none"
            colors={Platform.OS === 'android' ? [
              'transparent',
              'rgba(0,0,0,0.18)',
              'rgba(10,10,12,0.52)',
              'rgba(10,10,12,0.82)',
            ] : [
              'transparent',
              'rgba(0,0,0,0.12)',
              'rgba(10,10,12,0.38)',
              'rgba(10,10,12,0.68)',
            ]}
            locations={[0, 0.28, 0.65, 1.0]}
            style={StyleSheet.absoluteFill}
          />
        </MaskedView>
      ) : (
        <LinearGradient
          pointerEvents="none"
          accessible={false}
          colors={[
            'transparent',
            'rgba(8,10,14,0.18)',
            'rgba(8,10,14,0.54)',
            'rgba(8,10,14,0.84)',
            'rgba(8,10,14,0.94)',
          ]}
          locations={[0, 0.22, 0.54, 0.82, 1.0]}
          style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: resolvedFooterBlurHeight }}
        />
      )
    ) : null}

    {onPress ? <Pressable accessibilityRole="button" accessibilityLabel="ดูรายละเอียดโปรไฟล์" onPress={onPress} style={StyleSheet.absoluteFill} /> : null}
    {!uri || failed ? <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.center, styles.emptyState]}>
      <View pointerEvents="none" style={styles.center}>
        <EmptyPhotoScene size={Math.max(96, Math.min(150, (Math.min(width || 300, height || 300)) * 0.42))} />
        <Text style={styles.white}>{uri ? 'รูปนี้ยังโหลดไม่ขึ้น' : 'ยังไม่มีรูปโปรไฟล์'}</Text>
        {uri ? <Text style={styles.whiteSoft}>อาจเป็นเพราะสัญญาณอินเทอร์เน็ต ลองอีกครั้งได้เลย</Text> : null}
      </View>
      {uri ? <Pressable accessibilityRole="button" accessibilityLabel="ลองโหลดรูปอีกครั้ง" onPress={(event) => { event?.stopPropagation?.(); setLoaded(false); setFailed(false); setAttempt(value => value + 1); }} style={styles.retry}><Text style={styles.white}>ลองอีกครั้ง</Text></Pressable> : null}
    </View> : (!loaded && showSpinner) ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
      <SkeletonBox width="100%" height="100%" borderRadius={0} />
    </View> : null}
  </>;
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  white: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  offscreenSlidePlaceholder: {
    flex: 1,
    backgroundColor: '#121214',
  },
  indicatorsRow: {
    position: 'absolute',
    top: 10,
    left: 64,
    right: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  indicatorBar: {
    height: 2,
    borderRadius: 999,
    maxWidth: 16,
    flex: 1,
  },
  indicatorBarActive: {
    backgroundColor: '#FFFFFF',
  },
  indicatorBarInactive: {
    backgroundColor: 'rgba(255,255,255,0.34)',
  },
  retry: { paddingVertical: 12, paddingHorizontal: 22, minHeight: 48, borderRadius: 24, borderCurve: 'continuous', backgroundColor: '#2259A6', justifyContent: 'center' },
  emptyState: { backgroundColor: '#1F2A3A', paddingHorizontal: 24 },
  whiteSoft: { color: 'rgba(255,255,255,0.78)', fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 260 },
  photoControls: { position: 'absolute', top: 38, bottom: '36%', left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between' },
  photoTapZone: { width: '28%', minHeight: 48 },
  disabled: { opacity: 0.35 },
  sideVignetteLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 32,
  },
  sideVignetteRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 32,
  },
});
