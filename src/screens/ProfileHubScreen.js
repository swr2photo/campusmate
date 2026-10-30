import { Pressable } from '../components/NativePressable';
import NativeCard from '../components/NativeCard';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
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
import { getActivityCategory } from '../data/activityCategories';
import { FEATURE_UNLIMITED_REWIND } from '../data/plans';
import { MAX_PROFILE_PHOTOS } from '../data/profilePhotos';
import { isSpotifyFeatureAllowed } from '../utils/featureFlags';
import { formatStudyYearLabel } from '../utils/studentId';
import { useTheme } from '../theme';
import { StatusBarScrim } from '../components/TabPageHeader';
import { GlassBackground, useLiquidGlass } from '../components/LiquidGlassSurface';
import ProfilePhotoThumbnail from '../components/ProfilePhotoThumbnail';
import ProfileCompletionCard from '../components/ProfileCompletionCard';
import ProfileSettingsSheet from '../components/ProfileSettingsSheet';
import { INTEREST_CARDS, interestCardItems } from '../data/profileInterestCards';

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
        <View style={[styles.interestIcon, { backgroundColor: `${color}26` }]}>
          <FeatureIcon color={color} name={icon} size={18} />
        </View>
        <View style={[styles.interestAction, { backgroundColor: filled ? palette.raised : palette.text }]}>
          <FeatureIcon color={filled ? palette.text : palette.canvas} name={filled ? 'pencil' : 'plus'} size={14} />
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
        {profileLoading ? <ActivityIndicator color={palette.text} /> : null}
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
  const isAdmin = profile.isAdmin === true || profile.role === 'admin';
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
            paddingBottom: Platform.OS === 'ios' ? 32 : Math.max(insets.bottom + 32, 52),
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
              <ProfilePhoto uri={photos[0]} profile={profile} index={0} style={styles.avatarFront} />
            </Pressable>
            <View style={styles.identityCopy}>
              <View style={styles.nameLine}>
                <View style={styles.nameRow}>
                  <Text numberOfLines={1} style={[styles.name, { color: palette.text, fontSize: width < 360 ? 22 : 26 }]}>
                    {profile.name || profile.nickname || user?.displayName || 'โปรไฟล์ของฉัน'}
                  </Text>
                  {isFaceVerified ? (
                    <FeatureIcon color="#3B82F6" name="checkmark.seal.fill" size={20} />
                  ) : null}
                </View>
                <View style={styles.headerActions}>
                  <RoundButton label="ดูคนที่ถูกใจและเพื่อนที่จับคู่" icon="person.2.fill" onPress={() => router.push('/likes')} palette={palette} size={width < 360 ? 40 : 44} />
                  <RoundButton label="เมนูการตั้งค่า" icon="gearshape.fill" onPress={() => router.push('/profile-settings')} palette={palette} size={width < 360 ? 40 : 44} />
                </View>
              </View>
              <View style={styles.editRow}>
                <Pressable
                  accessibilityLabel="แก้ไขโปรไฟล์"
                  accessibilityRole="button"
                  onPress={() => router.push('/profile')}
                  style={({ pressed }) => [styles.editProfileButton, { backgroundColor: palette.text }, pressed && styles.pressed]}
                >
                  <FeatureIcon color={palette.canvas} name="pencil" size={15} />
                  <Text numberOfLines={1} style={[styles.editProfileText, { color: palette.canvas }]}>แก้ไขโปรไฟล์</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="เมนูการตั้งค่าโปรไฟล์"
                  accessibilityRole="button"
                  hitSlop={4}
                  onPress={() => setShowSettings(true)}
                  style={({ pressed }) => [styles.profileOptionsButton, { backgroundColor: palette.card, borderColor: palette.line }, pressed && styles.pressed]}
                >
                  <FeatureIcon color={palette.text} name="slider.horizontal.3" size={17} />
                </Pressable>
              </View>
            </View>
          </View>
          {(!isFaceVerified || isAdmin) ? (
            <View style={styles.identityBadges}>
              {!isFaceVerified ? (
                <Pressable accessibilityRole="button" accessibilityLabel="ยืนยันตัวตน" onPress={verifyFace} style={styles.verificationBadge}>
                  <FeatureIcon color={palette.muted} name="person.crop.circle.badge.checkmark" size={16} />
                  <Text style={{ color: palette.muted, fontSize: 12 }}>ยืนยันตัวตน</Text>
                </Pressable>
              ) : null}
              {isAdmin ? <Text style={{ color: colors.amber, fontSize: 11, fontWeight: '700' }}>ADMIN</Text> : null}
            </View>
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
              <LinearGradient colors={['#A97A00', '#825D00']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.membershipBanner}>
                <View style={styles.membershipCopy}>
                  <View style={styles.membershipBrand}>
                    <Text style={styles.membershipName}>CAMPUSMATE</Text>
                    <View style={styles.plusPill}><Text style={styles.plusPillText}>PLUS</Text></View>
                  </View>
                  <Text style={styles.membershipSubtitle}>{membership.loading ? 'กำลังตรวจสอบสถานะสมาชิก…' : membership.plus ? 'สิทธิ์ Plus ของคุณพร้อมใช้งาน' : 'ดูว่าใครถูกใจ แล้วเริ่มรู้จักกันเร็วขึ้น'}</Text>
                </View>
                <FeatureIcon color="#FFFFFF" name="arrow.right" size={30} />
              </LinearGradient>
            </Pressable>
            <NativeCard style={[styles.statsCard, { backgroundColor: palette.card, borderColor: palette.line }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`มีคนถูกใจคุณ ${pendingLikeCount} คน`} onPress={() => router.push('/likes')} style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
                <FeatureIcon color="#8BB2E9" name="heart.fill" size={22} />
                <Text style={[styles.statValue, { color: palette.text }]}>{pendingLikeCount}</Text>
                <Text style={[styles.statLabel, { color: palette.muted }]}>ถูกใจคุณ</Text>
              </Pressable>
              <View style={[styles.statDivider, { backgroundColor: palette.line }]} />
              <Pressable accessibilityRole="button" accessibilityLabel={`จับคู่แล้ว ${matchedCount} คน`} onPress={() => router.push('/chat')} style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
                <FeatureIcon color="#D995CD" name="person.2.fill" size={22} />
                <Text style={[styles.statValue, { color: palette.text }]}>{matchedCount}</Text>
                <Text style={[styles.statLabel, { color: palette.muted }]}>จับคู่แล้ว</Text>
              </Pressable>
              <View style={[styles.statDivider, { backgroundColor: palette.line }]} />
              <Pressable accessibilityRole="button" accessibilityLabel="ดูสิทธิ์ย้อนกลับรายการ" onPress={() => router.push('/membership')} style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
                <FeatureIcon color="#EDBC53" name="arrow.uturn.backward" size={22} />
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
  emptyAction: { padding: 14 },
  pressed: { opacity: 0.72 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 88 },
  identityCopy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 10 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  editRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  editProfileButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, borderRadius: 99, paddingHorizontal: 15, paddingVertical: 7 },
  editProfileText: { fontSize: 14, fontWeight: '700' },
  profileOptionsButton: { alignItems: 'center', justifyContent: 'center', width: 38, height: 38, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth },
  name: { flexShrink: 1, fontWeight: '500', lineHeight: 34 },
  avatarStack: { width: 79, height: 82 },
  photo: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarBehind: { position: 'absolute', width: 56, height: 70, borderRadius: 9, right: 2, top: 7, transform: [{ rotate: '10deg' }] },
  avatarFront: { position: 'absolute', width: 58, height: 76, borderRadius: 9, left: 3, top: 1, transform: [{ rotate: '-5deg' }] },
  headerActions: { flexDirection: 'row', gap: 8 },
  roundButton: { alignItems: 'center', justifyContent: 'center', borderRadius: 99, borderWidth: StyleSheet.hairlineWidth },
  identityBadges: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 8 },
  verificationBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32 },
  detailRows: { gap: 9, marginTop: -7 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 4 },
  detailChip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 99, paddingHorizontal: 13, paddingVertical: 10, minHeight: 42 },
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
  editPhotosButton: { minWidth: 83, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 99, paddingHorizontal: 18, paddingVertical: 7 },
  interestGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  interestTile: { flexGrow: 1, flexBasis: '40%', minWidth: 140, minHeight: 132, borderRadius: 22, borderCurve: 'continuous', padding: 14, gap: 6 },
  interestTileWide: { flexBasis: '100%' },
  interestTileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  interestIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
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
  membershipBanner: { borderRadius: 99, paddingHorizontal: 21, paddingVertical: 19, flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 88 },
  membershipCopy: { flex: 1, gap: 3 },
  membershipBrand: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  membershipName: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', letterSpacing: -0.5 },
  plusPill: { backgroundColor: '#FFCF26', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 1 },
  plusPillText: { color: '#312400', fontSize: 11, fontWeight: '700' },
  membershipSubtitle: { color: '#FFFFFF', fontSize: 13 },
  statsCard: { flexDirection: 'row', alignItems: 'stretch', borderRadius: 27, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, padding: 10 },
  stat: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 91, paddingHorizontal: 3, paddingVertical: 4 },
  statValue: { fontSize: 18, fontWeight: '500' },
  statLabel: { fontSize: 12, textAlign: 'center' },
  statDivider: { width: StyleSheet.hairlineWidth, marginVertical: 13 },
  replayButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44, padding: 10 },
});
