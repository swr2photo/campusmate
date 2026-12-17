import { Pressable } from '../components/NativePressable';
import NativeCard from '../components/NativeCard';
import React, { useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from '../components/AppText';
import FeatureIcon from '../components/FeatureIcon';
import FaceVerificationModal from '../components/FaceVerificationModal';
import { useAppActions, useAppBadges, useAppProfile } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { TourTarget, useAppTour } from '../context/AppTourContext';
import { useMembership } from '../context/MembershipContext';
import { activateProfileBoost } from '../services/secureDiscoveryService';
import { getActivityCategory } from '../data/activityCategories';
import { FEATURE_PROFILE_BOOST, FEATURE_UNLIMITED_REWIND, FEATURE_VIP_BADGE } from '../data/plans';
import { MAX_PROFILE_PHOTOS } from '../data/profilePhotos';
import { isSpotifyFeatureAllowed } from '../utils/featureFlags';
import { formatStudyYearLabel } from '../utils/studentId';
import { formatRemainingPlusWindow } from '../utils/qrCode';
import { useTheme } from '../theme';
import { StatusBarScrim } from '../components/TabPageHeader';
import { useFloatingTabBarInset } from '../components/FloatingGlassTabBar';
import { GlassCapsule } from '../components/GlassStackHeader';
import { GlassBackground, useLiquidGlass } from '../components/LiquidGlassSurface';
import ProfilePhotoThumbnail from '../components/ProfilePhotoThumbnail';
import ProfileCompletionCard from '../components/ProfileCompletionCard';
import ProfileSettingsSheet from '../components/ProfileSettingsSheet';
import { INTEREST_CARDS, interestCardItems } from '../data/profileInterestCards';
import { SkeletonRows } from '../components/SkeletonRows';

const PHOTO_PREVIEW_SLOTS = 6;
const RECOMMENDED_PHOTOS = 3;
const LISTENING_ICON = { ios: 'headphones', android: 'headset', web: 'headset' };

// Each profile detail has its own settings page.
const openField = (field, card) => router.push({ pathname: '/profile-field', params: card ? { field, card } : { field } });

function ProfilePhoto({ uri, profile, index, style }) {
  const { colors } = useTheme();

  return (
    <View style={[styles.photo, { backgroundColor: colors.surfaceRaised }, style]}>
      {uri ? (
        <ProfilePhotoThumbnail uri={uri} revision={index === 0 ? profile?.avatarRevision : undefined} identity={`profile-hub:${profile?.id || 'me'}:${index}`} />
      ) : (
        <FeatureIcon color={colors.inkMuted} name={uri ? 'photo' : 'person.fill'} size={24} />
      )}
    </View>
  );
}

function RoundButton({ label, icon, onPress, palette, size = 44 }) {
  // Header controls float over the page: Liquid Glass on iOS 26.
  const glass = useLiquidGlass();
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.roundButton, {
        backgroundColor: glass ? 'transparent' : palette.raised,
        borderColor: glass ? 'transparent' : palette.line,
        height: size,
        width: size,
      }, pressed && styles.pressed]}
    >
      <GlassBackground style={{ borderRadius: size / 2 }} />
      <FeatureIcon color={palette.text} name={icon} size={23} />
    </Pressable>
  );
}

function DetailChip({ label, icon, filled, palette, onPress }) {
  return (
    <Pressable
      accessibilityLabel={`${filled ? 'แก้ไข' : 'เพิ่ม'}${label}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.detailChip, {
        backgroundColor: filled ? palette.card : palette.empty,
      }, pressed && styles.pressed]}
    >
      <FeatureIcon color={palette.muted} name={icon} size={17} />
      <Text numberOfLines={1} style={[styles.chipLabel, { color: palette.text }]}>{label}</Text>
      {!filled ? <FeatureIcon color={palette.muted} name="plus" size={18} /> : null}
    </Pressable>
  );
}

function InterestTile({ badge, color, icon, items, onPress, palette, title, wide }) {
  const filled = items.length > 0;
  return (
    <Pressable
      accessibilityHint={filled ? items.join(', ') : undefined}
      accessibilityLabel={`${filled ? 'แก้ไข' : 'เพิ่ม'} ${title}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.interestTile, wide && styles.interestTileWide, { backgroundColor: palette.card }, pressed && styles.pressed]}
    >
      <View style={styles.interestTileTop}>
        <View style={styles.interestIcon}>
          <FeatureIcon color={palette.text} name={icon} size={20} />
        </View>
        <View style={styles.interestAction}>
          <FeatureIcon color={palette.text} name={filled ? 'pencil' : 'plus'} size={16} />
        </View>
      </View>
      <View style={styles.interestTitleRow}>
        <Text numberOfLines={1} style={[styles.interestTitle, { color: palette.text }]}>{title}</Text>
        {badge ? <Text style={[styles.interestBadge, { color: palette.muted }]}>{badge}</Text> : null}
      </View>
      <Text numberOfLines={2} style={[styles.interestItems, { color: filled ? palette.text : palette.muted }]}>
        {filled ? items.join(' · ') : 'แตะเพื่อเพิ่ม'}
      </Text>
    </Pressable>
  );
}

function SectionHeading({ title, incomplete, palette, action }) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={[styles.sectionTitle, { color: palette.text }]}>{title}</Text>
      {incomplete ? <FeatureIcon color={palette.hint} name="sparkles" size={17} /> : null}
      {action}
    </View>
  );
}

// The first missing piece, phrased as a friendly suggestion with where to fix it.
function nextProfileStep(profile, { photos, interests, hasBio }) {
  if (!(profile.name || profile.nickname)) return { label: 'เพิ่มชื่อที่อยากให้เพื่อนเรียก', field: 'basic' };
  if (photos.length < RECOMMENDED_PHOTOS) return { label: `เพิ่มรูปอีก ${RECOMMENDED_PHOTOS - photos.length} รูป ให้เพื่อนเห็นตัวตนของคุณ`, route: '/profile-photos' };
  if (!profile.faculty) return { label: 'บอกคณะของคุณ', field: 'faculty' };
  if (!profile.year) return { label: 'บอกชั้นปีของคุณ', field: 'year' };
  if (!profile.age || !profile.gender) return { label: 'เติมข้อมูลพื้นฐานอีกนิด', field: 'basic' };
  if (!interests.length) return { label: 'เลือกกิจกรรมที่ชอบ เพื่อเจอเพื่อนสายเดียวกัน', field: 'activities' };
  if (!hasBio) return { label: 'เขียนประโยคแนะนำตัวสั้น ๆ สักประโยค', field: 'bio' };
  return { label: '', field: 'basic' };
}

export default function ProfileHubScreen({ onToast }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarInset = useFloatingTabBarInset();
  const { width } = useWindowDimensions();
  const isTablet = (Platform.OS === 'ios' && Boolean(Platform.isPad)) || width >= 700;
  const { profile, profileLoading } = useAppProfile();
  const { user } = useAuth();
  const { saveProfile, markFaceVerified } = useAppActions();
  const { pendingLikeCount = 0, matchedCount = 0 } = useAppBadges();
  const membership = useMembership();
  const { startTour } = useAppTour();
  const scrollRef = useRef(null);
  const [showFaceModal, setShowFaceModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [boostState, setBoostState] = useState(null);
  const palette = {
    canvas: isDark ? '#15120F' : colors.canvas,
    card: isDark ? '#26221E' : colors.card,
    raised: isDark ? '#2E2B27' : colors.surfaceRaised,
    empty: isDark ? '#080706' : colors.surfaceRaised,
    line: isDark ? '#423D37' : colors.line,
    text: colors.ink,
    muted: isDark ? '#B8B3AD' : colors.inkMuted,
    coral: isDark ? '#FF686E' : colors.danger,
    hint: colors.amber,
  };

  if (!profile) {
    return (
      <View style={[styles.loading, { backgroundColor: palette.canvas }]}>
        {profileLoading ? <SkeletonRows count={3} label="กำลังโหลดโปรไฟล์" /> : null}
        <Text style={{ color: palette.muted }}>{profileLoading ? 'กำลังโหลดโปรไฟล์…' : 'ยังไม่มีข้อมูลโปรไฟล์'}</Text>
        {!profileLoading ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/profile?tab=edit')} style={styles.emptyAction}>
            <Text style={{ color: colors.primary }}>เพิ่มข้อมูลโปรไฟล์</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const photos = [profile.avatarUri, ...(Array.isArray(profile.gallery) ? profile.gallery : [])]
    .filter((uri) => typeof uri === 'string' && uri.trim())
    .slice(0, MAX_PROFILE_PHOTOS);
  const interests = [profile.interests, profile.activities].find((value) => Array.isArray(value) && value.length)
    || (profile.activity ? [profile.activity] : []);
  const hasBio = Boolean(profile.bio?.trim());
  const checklist = [
    profile.name || profile.nickname,
    photos.length >= RECOMMENDED_PHOTOS,
    profile.faculty,
    profile.year,
    profile.age,
    profile.gender,
    interests.length,
    hasBio,
  ];
  const completion = Math.round(checklist.filter(Boolean).length / checklist.length * 100);
  const nextStep = nextProfileStep(profile, { photos, interests, hasBio });
  const isFaceVerified = profile.isFaceVerified === true;
  const userEmail = (user?.email || profile?.email || '').toLowerCase().trim();
  const isSuperAdmin = userEmail === '6710210317@psu.ac.th' || userEmail === 'doralaikon.th@gmail.com';
  const explicitlyUserMode = (profile.isAdmin === false || profile.role === 'user') && profile.isAdmin !== true && profile.role !== 'admin';
  const isAdmin = !explicitlyUserMode && (
    isSuperAdmin ||
    profile.isAdmin === true ||
    profile.role === 'admin' ||
    user?.role === 'admin' ||
    user?.isAdmin === true
  );
  const isPlus = Boolean(
    membership.can(FEATURE_VIP_BADGE) ||
    (isAdmin && membership.plusConfig?.[FEATURE_VIP_BADGE] !== false)
  );
  const canUseProfileBoost = membership.can(FEATURE_PROFILE_BOOST);
  const boostUntil = Math.max(Number(boostState?.boostUntil || 0), Number(profile?.boostUntil || 0));
  const lastBoostAt = Math.max(Number(boostState?.lastBoostAt || 0), Number(profile?.lastBoostAt || 0));
  const nowMs = Date.now();
  const isBoostActive = boostUntil > nowMs;
  const BOOST_WEEK_MS = 7 * 86_400_000;
  const boostNextAt = lastBoostAt > 0 ? lastBoostAt + BOOST_WEEK_MS : 0;
  const isBoostCooldown = !isBoostActive && boostNextAt > nowMs;
  const boostHoursLeft = isBoostActive ? Math.max(1, Math.ceil((boostUntil - nowMs) / 3_600_000)) : 0;
  const boostCooldownDays = isBoostCooldown ? Math.max(1, Math.ceil((boostNextAt - nowMs) / 86_400_000)) : 0;
  const handleBoostProfile = async () => {
    if (isBoostActive) {
      onToast?.(`โปรไฟล์กำลัง Boost อยู่ (ใช้งานได้อีก ${boostHoursLeft} ชม.)`, 'info');
      return;
    }
    if (isBoostCooldown) {
      onToast?.(`ใช้สิทธิ์ Boost สัปดาห์นี้ไปแล้ว (1 วัน/สัปดาห์) ใช้ได้อีกใน ${boostCooldownDays} วัน`, 'info');
      return;
    }
    try {
      const res = await activateProfileBoost();
      setBoostState({
        boostUntil: res?.boostUntil || Date.now() + 24 * 3_600_000,
        lastBoostAt: res?.lastBoostAt || Date.now(),
      });
      onToast?.('บูสต์โปรไฟล์สำเร็จ! แสดงอันดับแรกในฟีด 24 ชม. (1 วัน/สัปดาห์)', 'success');
    } catch (err) {
      onToast?.(err.message || 'ไม่สามารถบูสต์โปรไฟล์ได้ กรุณาลองใหม่', 'error');
    }
  };
  const remainingRecommended = Math.max(RECOMMENDED_PHOTOS - photos.length, 0);
  const canUseSpotify = isSpotifyFeatureAllowed(user, profile);
  const activityLabel = interests.map((id) => getActivityCategory(id)?.shortLabel).filter(Boolean).slice(0, 2).join(' · ');
  const verifyFace = () => {
    if (isFaceVerified) {
      onToast?.('ยืนยันใบหน้าจริงแล้ว', 'success');
      return;
    }
    if (!profile.avatarUri) {
      onToast?.('กรุณาเพิ่มรูปโปรไฟล์หลักก่อนยืนยันใบหน้า', 'info');
      router.push('/profile-photos');
      return;
    }
    setShowFaceModal(true);
  };
  const detailRows = [
    [
      { label: profile.faculty || 'คณะ', icon: 'building.columns.fill', filled: Boolean(profile.faculty), field: 'faculty' },
      { label: formatStudyYearLabel(profile.year) || 'ชั้นปี', icon: 'graduationcap.fill', filled: Boolean(profile.year), field: 'year' },
    ],
    [
      { label: 'ข้อมูลพื้นฐาน', icon: 'person.text.rectangle.fill', filled: Boolean(profile.age && profile.gender), field: 'basic' },
      { label: activityLabel || 'ไลฟ์สไตล์', icon: 'figure.run', filled: Boolean(interests.length), field: 'activities' },
      ...(canUseSpotify ? [{ label: 'เพลงโปรด', icon: 'music.note', filled: Boolean(profile.favoriteTracks?.length), field: 'music' }] : []),
    ],
  ];
  const favoriteTrackNames = (Array.isArray(profile.favoriteTracks) ? profile.favoriteTracks : [])
    .map((track) => (typeof track?.name === 'string' ? track.name.trim() : ''))
    .filter(Boolean);
  const interestTiles = INTEREST_CARDS.map((card) => ({
    key: card.key,
    title: card.title,
    icon: card.icon,
    color: card.color,
    items: interestCardItems(profile.interestCards, card.key),
    onPress: () => openField('interest', card.key),
  }));
  if (canUseSpotify) {
    // "กำลังฟัง" mirrors the Spotify favourites instead of a separate list.
    interestTiles.splice(5, 0, {
      key: 'listening',
      title: 'กำลังฟัง',
      badge: 'Spotify',
      icon: LISTENING_ICON,
      color: '#1DB954',
      items: favoriteTrackNames,
      onPress: () => openField('music'),
    });
  }
  const hasInterestCards = interestTiles.some((tile) => tile.items.length);

  return (
    <View style={[styles.screen, { backgroundColor: palette.canvas }]}>
      <StatusBarScrim />
      <ScrollView
        ref={scrollRef}
        contentInsetAdjustmentBehavior={Platform.OS === 'ios' ? 'automatic' : 'never'}
        contentContainerStyle={[
          styles.content,
          isTablet && { maxWidth: 960, paddingHorizontal: 28 },
          {
            paddingTop: Platform.OS === 'ios' ? (isTablet ? 28 : 18) : Math.max(insets.top, isTablet ? 36 : 24) + (isTablet ? 28 : 18),
            paddingBottom: Platform.OS === 'ios' ? 32 : (tabBarInset ? tabBarInset + 16 : Math.max(insets.bottom + 32, 52)),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <TourTarget id="me.profile" scrollRef={scrollRef}>
          <View style={styles.profileHeader}>
            <Pressable
              accessibilityLabel="แก้ไขรูปภาพของฉัน"
              accessibilityRole="button"
              onPress={() => router.push('/profile-photos')}
              style={({ pressed }) => [styles.avatarStack, pressed && styles.pressed]}
            >
              <ProfilePhoto uri={photos[1] || photos[0]} profile={profile} index={1} style={styles.avatarBehind} />
              <ProfilePhoto uri={photos[0]} profile={profile} index={0} style={[styles.avatarFront, isPlus && styles.avatarPlusBorder]} />
            </Pressable>
            <View style={styles.identityCopy}>
              <View style={styles.nameLine}>
                <View style={styles.nameRow}>
                  <Text numberOfLines={1} style={[styles.name, { color: palette.text, fontSize: width < 360 ? 20 : 24 }]}>
                    {profile.name || profile.nickname || user?.displayName || 'โปรไฟล์ของฉัน'}
                  </Text>
                  {isFaceVerified ? (
                    <View style={styles.verifiedBadgeContainer}>
                      <FeatureIcon color="#3B82F6" name="checkmark.seal.fill" size={19} />
                    </View>
                  ) : null}
                  {isPlus ? (
                    <View style={styles.plusCrownBadge}>
                      <FeatureIcon color="#F59E0B" name="crown.fill" size={11} />
                      <Text style={styles.plusCrownText}>PLUS</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.headerActions}>
                  {Platform.OS === 'android' ? (
                    <GlassCapsule>
                      <Pressable
                        accessibilityLabel="ดูคนที่ถูกใจและเพื่อนที่จับคู่"
                        accessibilityRole="button"
                        hitSlop={4}
                        onPress={() => router.push('/likes')}
                        style={({ pressed }) => [styles.androidHeaderSlot, pressed && styles.pressed]}
                      >
                        <FeatureIcon color={palette.text} name="person.2.fill" size={21} />
                      </Pressable>
                      <Pressable
                        accessibilityLabel="เมนูการตั้งค่า"
                        accessibilityRole="button"
                        hitSlop={4}
                        onPress={() => router.push('/profile-settings')}
                        style={({ pressed }) => [styles.androidHeaderSlot, pressed && styles.pressed]}
                      >
                        <FeatureIcon color={palette.text} name="gearshape.fill" size={21} />
                      </Pressable>
                    </GlassCapsule>
                  ) : (
                    <>
                      <RoundButton label="ดูคนที่ถูกใจและเพื่อนที่จับคู่" icon="person.2.fill" onPress={() => router.push('/likes')} palette={palette} size={width < 360 ? 38 : 42} />
                      <RoundButton label="เมนูการตั้งค่า" icon="gearshape.fill" onPress={() => router.push('/profile-settings')} palette={palette} size={width < 360 ? 38 : 42} />
                    </>
                  )}
                </View>
              </View>
              <Text numberOfLines={1} style={[styles.profileSubtitle, { color: palette.muted }]}>
                {profile.nickname && profile.nickname !== profile.name ? `@${profile.nickname} · ` : ''}
                {profile.faculty || formatStudyYearLabel(profile.studentId) || 'นักศึกษา ม.อ.'}
              </Text>
            </View>
          </View>

          {/* Profile Action Buttons - Full-width below header */}
          <View style={styles.editRow}>
            <Pressable
              accessibilityLabel="แก้ไขโปรไฟล์"
              accessibilityRole="button"
              hitSlop={4}
              onPress={() => router.push('/profile')}
              style={({ pressed }) => [styles.editProfileButton, { backgroundColor: palette.text }, pressed && styles.pressed]}
            >
              <FeatureIcon color={palette.canvas} name="pencil" size={14} />
              <Text numberOfLines={1} style={[styles.editProfileText, { color: palette.canvas }]}>แก้ไขโปรไฟล์</Text>
            </Pressable>
            <Pressable
              accessibilityHint="ดูการ์ดโปรไฟล์แบบที่เพื่อนเห็นในหน้าค้นหา"
              accessibilityLabel="ดูตัวอย่างโปรไฟล์"
              accessibilityRole="button"
              hitSlop={5}
              onPress={() => router.push('/profile?tab=preview')}
              style={({ pressed }) => [styles.previewProfileButton, { backgroundColor: palette.card, borderColor: palette.line }, pressed && styles.pressed]}
            >
              <FeatureIcon color={palette.text} name="eye.fill" size={14} />
              <Text numberOfLines={1} style={[styles.editProfileText, { color: palette.text }]}>ดูตัวอย่าง</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="เมนูการตั้งค่าโปรไฟล์"
              accessibilityRole="button"
              hitSlop={4}
              onPress={() => setShowSettings(true)}
              style={({ pressed }) => [styles.profileOptionsButton, { backgroundColor: palette.card, borderColor: palette.line }, pressed && styles.pressed]}
            >
              <FeatureIcon color={palette.text} name="slider.horizontal.3" size={16} />
            </Pressable>
          </View>

          {canUseProfileBoost ? (
            <Pressable
              accessibilityLabel="บูสต์โปรไฟล์ขึ้นอันดับหนึ่ง"
              accessibilityRole="button"
              hitSlop={4}
              onPress={handleBoostProfile}
              style={({ pressed }) => [
                styles.boostProfileButton,
                isBoostActive
                  ? { backgroundColor: '#059669' }
                  : isBoostCooldown
                  ? { backgroundColor: palette.card, borderWidth: 1, borderColor: palette.line }
                  : { backgroundColor: '#F59E0B' },
                pressed && styles.pressed,
              ]}
            >
              <FeatureIcon
                color={isBoostCooldown ? palette.muted : '#FFFFFF'}
                name="bolt.fill"
                size={15}
              />
              <Text
                numberOfLines={1}
                style={[styles.editProfileText, { color: isBoostCooldown ? palette.muted : '#FFFFFF' }]}
              >
                {isBoostActive
                  ? `Boosted โปรไฟล์อยู่ · เหลือ ${boostHoursLeft} ชม.`
                  : isBoostCooldown
                  ? `ใช้ Boost สัปดาห์นี้แล้ว · อีก ${boostCooldownDays} วัน`
                  : 'Boost โปรไฟล์ · ฟรี 1 วัน / สัปดาห์'}
              </Text>
            </Pressable>
          ) : null}

          {isAdmin ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="สิทธิ์ผู้ดูแลระบบ แตะเพื่อเปิดเครื่องมือตรวจสอบข้อมูลผู้ใช้"
              onPress={() => router.push('/admin-users')}
              style={({ pressed }) => [
                styles.adminVerificationBanner,
                { backgroundColor: colors.danger },
                pressed && styles.pressed,
              ]}
            >
              <FeatureIcon color="#FFFFFF" name="checkmark.shield.fill" size={22} />
              <View style={styles.adminVerificationCopy}>
                <Text style={styles.adminVerificationTitle}>ยืนยันระดับ ADMIN</Text>
                <Text style={styles.adminVerificationSubtitle}>แตะเพื่อเปิดเครื่องมือแอดมิน · ตรวจสอบข้อมูล</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.adminVerificationBadge}>ADMIN</Text>
                <FeatureIcon color="#FFFFFF" name="chevron.right" size={14} />
              </View>
            </Pressable>
          ) : null}
        </TourTarget>

        {completion < 100 ? (
          <ProfileCompletionCard
            percent={completion}
            nextStep={nextStep.label}
            onPress={() => (nextStep.route ? router.push(nextStep.route) : openField(nextStep.field))}
          />
        ) : null}

        <View style={styles.detailRows}>
          {detailRows.map((row, index) => (
            <ScrollView horizontal key={index} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.detailRow}>
              {row.map((detail) => <DetailChip key={detail.field} {...detail} palette={palette} onPress={() => openField(detail.field)} />)}
            </ScrollView>
          ))}
        </View>

        <View style={styles.section}>
          <SectionHeading title="รูปภาพของฉัน" incomplete={remainingRecommended > 0} palette={palette} />
          <Text style={[styles.sectionHint, { color: palette.muted }]}>
            {remainingRecommended ? `เพิ่มอีก ${remainingRecommended} รูป เพื่อให้เพื่อนรู้จักคุณมากขึ้น` : `${photos.length}/${MAX_PROFILE_PHOTOS} รูป · เติมเรื่องราวในแบบของคุณ`}
          </Text>
          <NativeCard style={[styles.photoCard, { backgroundColor: palette.card }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoStrip}>
              {Array.from({ length: PHOTO_PREVIEW_SLOTS }, (_, index) => (
                <Pressable
                  key={index}
                  accessibilityLabel={photos[index] ? `แก้ไขรูปภาพที่ ${index + 1}` : `เพิ่มรูปภาพที่ ${index + 1}`}
                  accessibilityRole="button"
                  onPress={() => router.push('/profile-photos')}
                  style={({ pressed }) => [styles.photoSlot, { backgroundColor: palette.empty, borderColor: palette.card }, pressed && styles.pressed]}
                >
                  {photos[index] ? <ProfilePhoto uri={photos[index]} profile={profile} index={index} style={StyleSheet.absoluteFill} /> : <FeatureIcon color={palette.text} name="plus" size={23} />}
                  {index === PHOTO_PREVIEW_SLOTS - 1 && photos.length > PHOTO_PREVIEW_SLOTS ? (
                    <View style={styles.morePhotos}><Text style={styles.morePhotosText}>+{photos.length - PHOTO_PREVIEW_SLOTS}</Text></View>
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.photoCardFooter}>
              <Text style={[styles.photoCardCopy, { color: palette.text }]}>เล่าเรื่องของคุณผ่านรูปภาพ{ '\n' }เพิ่มได้สูงสุด {MAX_PROFILE_PHOTOS} รูป</Text>
              <Pressable
                accessibilityLabel="แก้ไขรูปภาพของฉัน"
                accessibilityRole="button"
                onPress={() => router.push('/profile-photos')}
                style={({ pressed }) => [styles.editPhotosButton, { backgroundColor: palette.text }, pressed && styles.pressed]}
              >
                <Text style={{ color: palette.canvas, fontSize: 16, fontWeight: '600' }}>แก้ไข</Text>
              </Pressable>
            </View>
          </NativeCard>
        </View>

        <View style={styles.section}>
          <SectionHeading title="ประโยคชวนรู้จักของฉัน" incomplete={!hasBio} palette={palette} />
          <Pressable nativeCardSurface
            accessibilityLabel="แก้ไขคำแนะนำตัวของฉัน"
            accessibilityRole="button"
            onPress={() => openField('bio')}
            style={({ pressed }) => [styles.bioCard, { backgroundColor: palette.card }, pressed && styles.pressed]}
          >
            <View style={styles.bioCardHeader}>
              <FeatureIcon color={palette.muted} name="quote.bubble.fill" size={25} />
              <FeatureIcon color={palette.text} name={hasBio ? 'pencil' : 'plus'} size={22} />
            </View>
            <Text numberOfLines={4} style={[styles.bioText, { color: hasBio ? palette.text : palette.muted }]}>
              {hasBio ? profile.bio : 'กิจกรรมที่ชอบ เรื่องที่คุยได้ทั้งวัน หรือเพื่อนแบบที่อยากเจอ…'}
            </Text>
            <Text style={{ color: palette.muted, fontSize: 12 }}>{hasBio ? 'แตะเพื่อแก้ไขคำแนะนำตัว' : 'เพิ่มประโยคแรก แล้วให้เพื่อนทักมารู้จักคุณ'}</Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <SectionHeading title="Interests ของฉัน" incomplete={!hasInterestCards} palette={palette} />
          <Text style={[styles.sectionHint, { color: palette.muted }]}>เล่าเรื่องที่อินช่วงนี้ ให้เพื่อนมีเรื่องทักมาคุย</Text>
          <View style={styles.interestGrid}>
            {interestTiles.map((tile, index) => (
              <InterestTile
                {...tile}
                key={tile.key}
                palette={palette}
                wide={!isTablet && index === interestTiles.length - 1 && interestTiles.length % 2 === 1}
              />
            ))}
          </View>
        </View>

        {!isFaceVerified ? (
          <TourTarget id="me.face" scrollRef={scrollRef}>
            <Pressable nativeCardSurface accessibilityLabel="เริ่มยืนยันใบหน้า" accessibilityRole="button" onPress={verifyFace} style={({ pressed }) => [styles.faceCard, { backgroundColor: palette.card }, pressed && styles.pressed]}>
              <FeatureIcon color={palette.coral} name="checkmark.seal.fill" size={27} />
              <View style={styles.faceCopy}>
                <Text style={{ color: palette.text, fontSize: 17, fontWeight: '600' }}>เป็นตัวเองอย่างมั่นใจ</Text>
                <Text style={{ color: palette.muted, fontSize: 13 }}>ยืนยันใบหน้าเพื่อให้เพื่อนรู้ว่าเป็นคุณจริง ๆ</Text>
              </View>
              <FeatureIcon color={palette.text} name="chevron.right" size={18} />
            </Pressable>
          </TourTarget>
        ) : null}

        <TourTarget id="me.plus" scrollRef={scrollRef}>
          <View style={styles.membershipSection}>
            <Pressable accessibilityLabel="ดูแพลน CampusMate Plus" accessibilityRole="button" onPress={() => router.push('/membership')} style={({ pressed }) => pressed && styles.pressed}>
              <LinearGradient
                colors={isDark ? ['#B45309', '#78350F'] : ['#F59E0B', '#D97706']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.membershipBanner}
              >
                <View style={styles.membershipCopy}>
                  <View style={styles.membershipBrand}>
                    <FeatureIcon color="#FFEAA7" name="crown.fill" size={17} />
                    <Text style={styles.membershipName}>CAMPUSMATE</Text>
                    <View style={styles.plusPill}><Text style={styles.plusPillText}>PLUS</Text></View>
                  </View>
                  <Text style={styles.membershipSubtitle}>{membership.loading ? 'กำลังตรวจสอบสถานะสมาชิก…' : membership.plus ? 'สิทธิ์ Plus ของคุณพร้อมใช้งาน' : 'ดูว่าใครถูกใจ แล้วเริ่มรู้จักกันเร็วขึ้น'}</Text>
                </View>
                <FeatureIcon color="#FFFFFF" name="chevron.right" size={16} />
              </LinearGradient>
            </Pressable>

            <Pressable accessibilityLabel="โปรโมชั่นพิเศษ และสแกน QR รับ CampusMate Plus" accessibilityRole="button" onPress={() => router.push('/promotions')} style={({ pressed }) => pressed && styles.pressed}>
              <LinearGradient
                colors={isDark ? ['#312E81', '#881337'] : ['#4F46E5', '#E11D48']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.promoBanner}
              >
                <FeatureIcon color="#FFFFFF" name="qrcode.viewfinder" size={19} />
                <View style={styles.promoCopy}>
                  <Text maxFontSizeMultiplier={1.1} style={styles.promoTitle} numberOfLines={1}>
                    โปรโมชั่นพิเศษ
                  </Text>
                  <Text maxFontSizeMultiplier={1.1} style={styles.promoSubtitle} numberOfLines={1}>
                    {membership.recordSource === 'promo_grant' && membership.activeUntil > nowMs
                      ? formatRemainingPlusWindow(membership.activeUntil)
                      : 'สแกนรับสิทธิ์ Plus'}
                  </Text>
                </View>
                <View style={styles.promoActionPill}>
                  <Text maxFontSizeMultiplier={1.08} style={styles.promoActionPillText}>สแกน QR</Text>
                </View>
              </LinearGradient>
            </Pressable>

            <NativeCard style={[styles.statsCard, { backgroundColor: palette.card, borderColor: palette.line }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`มีคนถูกใจคุณ ${pendingLikeCount} คน`} onPress={() => router.push('/likes')} style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
                <FeatureIcon color={palette.text} name="heart.fill" size={22} />
                <Text style={[styles.statValue, { color: palette.text }]}>{pendingLikeCount}</Text>
                <Text style={[styles.statLabel, { color: palette.muted }]}>ถูกใจคุณ</Text>
              </Pressable>
              <View style={[styles.statDivider, { backgroundColor: palette.line }]} />
              <Pressable accessibilityRole="button" accessibilityLabel={`จับคู่แล้ว ${matchedCount} คน`} onPress={() => router.push('/chat')} style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
                <FeatureIcon color={palette.text} name="person.2.fill" size={22} />
                <Text style={[styles.statValue, { color: palette.text }]}>{matchedCount}</Text>
                <Text style={[styles.statLabel, { color: palette.muted }]}>จับคู่แล้ว</Text>
              </Pressable>
              <View style={[styles.statDivider, { backgroundColor: palette.line }]} />
              <Pressable accessibilityRole="button" accessibilityLabel="ดูสิทธิ์ย้อนกลับรายการ" onPress={() => router.push('/membership')} style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
                <FeatureIcon color={palette.text} name="arrow.uturn.backward" size={22} />
                <Text style={[styles.statValue, { color: palette.text }]}>{membership.loading ? '…' : membership.can(FEATURE_UNLIMITED_REWIND) ? 'ไม่จำกัด' : 'Plus'}</Text>
                <Text style={[styles.statLabel, { color: palette.muted }]}>ย้อนกลับ</Text>
              </Pressable>
            </NativeCard>
          </View>
        </TourTarget>

        <TourTarget id="me.replay" scrollRef={scrollRef}>
          <Pressable accessibilityRole="button" onPress={() => startTour({ replay: true })} style={({ pressed }) => [styles.replayButton, pressed && styles.pressed]}>
            <FeatureIcon color={palette.muted} name="hand.wave.fill" size={16} />
            <Text style={{ color: palette.muted, fontSize: 13 }}>ดูการแนะนำแอปอีกครั้ง</Text>
          </Pressable>
        </TourTarget>
      </ScrollView>
      <ProfileSettingsSheet onClose={() => setShowSettings(false)} onToast={onToast} visible={showSettings} />
      <FaceVerificationModal
        avatarUri={profile.avatarUri}
        visible={showFaceModal}
        onClose={() => setShowFaceModal(false)}
        onSuccess={() => {
          // The server already recorded the result; only mirror it locally.
          markFaceVerified?.();
          onToast?.('ยืนยันใบหน้าสำเร็จแล้ว', 'success');
          setShowFaceModal(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, width: '100%', maxWidth: 640, alignSelf: 'center', gap: 24 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  androidHeaderSlot: { alignItems: 'center', height: 48, justifyContent: 'center', width: 44 },
  emptyAction: { padding: 14 },
  pressed: { opacity: 0.72 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 82 },
  identityCopy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 4 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  verifiedBadgeContainer: { justifyContent: 'center', alignItems: 'center', marginLeft: 2, marginRight: 3 },
  profileSubtitle: { fontSize: 13, lineHeight: 18, marginTop: 1 },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, width: '100%' },
  editProfileButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 8 },
  editProfileText: { fontSize: 13, fontWeight: '700' },
  previewProfileButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, borderRadius: 99, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 8 },
  profileOptionsButton: { flexShrink: 0, alignItems: 'center', justifyContent: 'center', width: 40, height: 40, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  name: { flexShrink: 1, fontWeight: '500', lineHeight: 30 },
  avatarStack: { width: 79, height: 82 },
  photo: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarBehind: { position: 'absolute', width: 56, height: 70, borderRadius: 9, right: 2, top: 7, transform: [{ rotate: '10deg' }] },
  avatarFront: { position: 'absolute', width: 58, height: 76, borderRadius: 9, left: 3, top: 1, transform: [{ rotate: '-5deg' }] },
  headerActions: { flexDirection: 'row', gap: 8 },
  roundButton: { alignItems: 'center', justifyContent: 'center', borderRadius: 99, borderWidth: StyleSheet.hairlineWidth },
  identityBadges: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 8 },
  verificationBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32 },
  adminVerificationBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, marginTop: 12, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 11 },
  adminVerificationIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' },
  adminVerificationCopy: { flex: 1, gap: 2 },
  adminVerificationTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  adminVerificationSubtitle: { color: 'rgba(255,255,255,0.88)', fontSize: 12 },
  adminVerificationBadge: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.55)', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 4 },
  detailRows: { gap: 9, marginTop: -7 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 4 },
  detailChip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 99, paddingHorizontal: 13, paddingVertical: 10, minHeight: Platform.OS === 'android' ? 48 : 44 },
  chipLabel: { fontSize: 15, maxWidth: 220 },
  section: { gap: 10 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 9, flexWrap: 'wrap' },
  sectionTitle: { fontSize: 23, fontWeight: '500', flexShrink: 1 },
  sectionHint: { fontSize: 14, marginTop: -5 },
  photoCard: { borderRadius: 26, borderCurve: 'continuous', padding: 8, gap: 12 },
  photoStrip: { flexDirection: 'row', gap: 10, padding: 4 },
  photoSlot: { width: 88, height: 120, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  morePhotos: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.48)' },
  morePhotosText: { color: '#FFFFFF', fontSize: 23, fontWeight: '600' },
  photoCardFooter: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 5, paddingBottom: 8 },
  photoCardCopy: { flex: 1, fontSize: 14 },
  editPhotosButton: { minWidth: 83, minHeight: Platform.OS === 'android' ? 48 : 44, alignItems: 'center', justifyContent: 'center', borderRadius: 99, paddingHorizontal: 18, paddingVertical: 8 },
  interestGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  interestTile: { flexGrow: 1, flexBasis: '40%', minWidth: 140, minHeight: 132, borderRadius: 22, borderCurve: 'continuous', padding: 14, gap: 6 },
  interestTileWide: { flexBasis: '100%' },
  interestTileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  interestIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  interestAction: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  interestTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  interestTitle: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
  interestBadge: { fontSize: 11, fontWeight: '700' },
  interestItems: { fontSize: 13, lineHeight: 19 },
  bioCard: { borderRadius: 26, borderCurve: 'continuous', padding: 19, gap: 15, minHeight: 155 },
  bioCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bioText: { fontSize: 18 },
  faceCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 25, borderCurve: 'continuous', padding: 18 },
  faceCopy: { flex: 1, gap: 3 },
  membershipSection: { gap: 9 },
  membershipBanner: {
    borderRadius: 24,
    borderCurve: 'continuous',
    paddingHorizontal: 18,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 84,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  promoBanner: {
    borderRadius: 22,
    borderCurve: 'continuous',
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  promoIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoCopy: { flex: 1, minWidth: 0, gap: 2 },
  promoTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  promoTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', flexShrink: 1 },
  promoRemainingPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  promoRemainingText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '800' },
  promoSubtitle: { color: 'rgba(255, 255, 255, 0.9)', fontSize: 12, lineHeight: 17 },
  promoActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  promoActionPillText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  membershipCopy: { flex: 1, gap: 4 },
  membershipBrand: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  membershipName: { color: '#FFFFFF', fontSize: 19, fontWeight: '800', letterSpacing: -0.5 },
  plusPill: { backgroundColor: '#FFCF26', borderRadius: 99, paddingHorizontal: 9, paddingVertical: 2 },
  plusPillText: { color: '#312400', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  membershipSubtitle: { color: 'rgba(255, 255, 255, 0.92)', fontSize: 13, lineHeight: 18 },
  membershipArrowBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsCard: { flexDirection: 'row', alignItems: 'stretch', borderRadius: 27, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, padding: 10 },
  stat: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 91, paddingHorizontal: 3, paddingVertical: 4 },
  statValue: { fontSize: 18, fontWeight: '500' },
  statLabel: { fontSize: 12, textAlign: 'center' },
  statDivider: { width: StyleSheet.hairlineWidth, marginVertical: 13 },
  replayButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44, padding: 10 },
  plusCrownBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(245, 158, 11, 0.15)', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 99, paddingHorizontal: 7, paddingVertical: 2 },
  plusCrownText: { color: '#F59E0B', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  avatarPlusBorder: { borderWidth: 2.5, borderColor: '#F59E0B' },
  boostProfileButton: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, borderRadius: 99, paddingHorizontal: 14, paddingVertical: 8, marginTop: 10 },
});
