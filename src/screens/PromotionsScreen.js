import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Text, { AppTextInput as TextInput } from '../components/AppText';
import CachedImage from '../components/CachedImage';
import CampusQrCard from '../components/CampusQrCard';
import { CampusQrScannerBody } from '../components/CampusQrScannerModal';
import FeatureIcon from '../components/FeatureIcon';
import { SkeletonBox } from '../components/LikesSkeleton';
import { SkeletonRows } from '../components/SkeletonRows';
import {
  SettingsFrame,
  SettingsGroup,
  SettingsSection,
} from '../components/settings-primitives';
import { useMembership } from '../context/MembershipContext';
import { useToast } from '../context/ToastContext';
import {
  claimReferrer,
  getPromotionHub,
  redeemCampusQr,
  searchReferrers,
} from '../services/promoService';
import { useTheme } from '../theme';
import { getImageRequestUri } from '../utils/useRemoteImage';
import {
  formatRemainingPlusWindow,
  formatThaiDateTime,
} from '../utils/qrCode';

function errMsg(err, fallback) {
  if (typeof err === 'string' && err.trim()) return err;
  if (typeof err?.message === 'string' && err.message.trim()) return err.message;
  return fallback;
}

export default function PromotionsScreen() {
  const { colors, isDark } = useTheme();
  const params = useLocalSearchParams();
  const { refresh: refreshMembership } = useMembership();
  const { showToast } = useToast();

  const [hub, setHub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const scrollRef = useRef(null);
  const [activeTab, setActiveTab] = useState(() => {
    const incoming = params?.promo || params?.qr || params?.token;
    if ((typeof incoming === 'string' && incoming.trim()) || params?.tab === 'scan') {
      return 'scan';
    }
    if (params?.tab === 'history') {
      return 'history';
    }
    return 'myQr';
  });
  const [initialScanToken, setInitialScanToken] = useState(null);

  const switchModeTab = useCallback((nextTab, { token = null } = {}) => {
    setInitialScanToken(token);
    setActiveTab(nextTab);
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    });
  }, []);

  const [refQuery, setRefQuery] = useState('');
  const [refFocused, setRefFocused] = useState(false);
  const [refResults, setRefResults] = useState([]);
  const [refSearching, setRefSearching] = useState(false);
  const [claimingUid, setClaimingUid] = useState(null);
  const [claimingPromoId, setClaimingPromoId] = useState(null);
  const [claimError, setClaimError] = useState('');

  const loadHub = useCallback(async () => {
    setError('');
    try {
      const data = await getPromotionHub();
      setHub(data);
    } catch (err) {
      setError(errMsg(err, 'โหลดข้อมูลโปรโมชั่นไม่สำเร็จ'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  useEffect(() => {
    const incoming = params?.promo || params?.qr || params?.token;
    if (typeof incoming === 'string' && incoming.trim()) {
      setInitialScanToken(incoming.trim());
      setActiveTab('scan');
    } else if (params?.tab === 'scan') {
      setActiveTab('scan');
    } else if (params?.tab === 'history') {
      setActiveTab('history');
    } else if (params?.tab === 'myQr') {
      setActiveTab('myQr');
    }
  }, [params?.promo, params?.qr, params?.token, params?.tab]);

  useEffect(() => {
    if (!hub?.canClaimWelcomeReferral || hub?.claimedReferral) return;
    const trimmed = refQuery.trim();
    if (trimmed.length < 2) {
      setRefResults([]);
      setRefSearching(false);
      return;
    }
    let active = true;
    setRefSearching(true);
    const timer = setTimeout(() => {
      void searchReferrers(trimmed, 8)
        .then((rows) => {
          if (active) setRefResults(rows);
        })
        .catch(() => {
          if (active) setRefResults([]);
        })
        .finally(() => {
          if (active) setRefSearching(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [hub?.canClaimWelcomeReferral, hub?.claimedReferral, refQuery]);

  const handleSelectReferrer = async (person) => {
    if (claimingUid) return;
    setClaimingUid(person.uid);
    setClaimError('');
    try {
      const res = await claimReferrer({ referrerUid: person.uid });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast(`รับสิทธิ์ทดลอง CampusMate Plus ฟรี ${res.grantedDays} วันแล้ว!`, { tone: 'success' });
      await Promise.all([loadHub(), refreshMembership().catch(() => {})]);
    } catch (err) {
      setClaimError(errMsg(err, 'ไม่สามารถยืนยันเพื่อนที่แนะนำได้'));
    } finally {
      setClaimingUid(null);
    }
  };

  const handleScanSuccess = async (res) => {
    showToast(`รับสิทธิ์ ${res.title} (+${res.grantedDays} วัน) แล้ว!`, { tone: 'success' });
    await Promise.all([loadHub(), refreshMembership().catch(() => {})]);
  };

  const handleClaimRecommended = async (promo) => {
    if (claimingPromoId || promo.alreadyClaimed) return;
    setClaimingPromoId(promo.id);
    try {
      const res = await redeemCampusQr(promo.qrPayload || promo.code);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast(`รับสิทธิ์ ${res.title} (+${res.grantedDays} วัน) สำเร็จแล้ว!`, { tone: 'success' });
      await Promise.all([loadHub(), refreshMembership().catch(() => {})]);
    } catch (err) {
      showToast(errMsg(err, 'ไม่สามารถรับสิทธิ์โปรโมชั่นนี้ได้'), { tone: 'error' });
    } finally {
      setClaimingPromoId(null);
    }
  };

  const nowMs = Date.now();
  const activePromo =
    hub?.promoGrant && hub.promoGrant.activeUntil > nowMs
      ? hub.promoGrant
      : null;
  const recommendedPromos = Array.isArray(hub?.recommendedPromos)
    ? hub.recommendedPromos
    : [];

  // Split history items into Active (กำลังใช้งาน) vs Expired (หมดอายุแล้ว)
  const activeRedemptions = (hub?.redemptions || []).filter(
    (item) => (item.isActive ?? item.newUntilMs > nowMs),
  );
  const expiredRedemptions = (hub?.redemptions || []).filter(
    (item) => !(item.isActive ?? item.newUntilMs > nowMs),
  );
  const referralIsActive = hub?.claimedReferral
    ? (hub.claimedReferral.isActive ?? hub.claimedReferral.newUntilMs > nowMs)
    : false;

  const modeToggleBar = (
    <View
      accessibilityRole="tablist"
      style={[
        styles.modeSwitchWrap,
        { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line },
      ]}
    >
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: activeTab === 'myQr' }}
        onPress={() => switchModeTab('myQr')}
        style={({ pressed }) => [
          styles.modeSwitchBtn,
          activeTab === 'myQr' && [
            styles.modeSwitchBtnActive,
            { backgroundColor: colors.card, borderColor: colors.line },
          ],
          { opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <FeatureIcon
          name="qrcode"
          size={15}
          color={activeTab === 'myQr' ? colors.primary : colors.inkMuted}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.modeSwitchLabel,
            { color: activeTab === 'myQr' ? colors.primary : colors.inkMuted },
          ]}
        >
          คิวอาร์ของฉัน
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: activeTab === 'scan' }}
        onPress={() => switchModeTab('scan')}
        style={({ pressed }) => [
          styles.modeSwitchBtn,
          activeTab === 'scan' && [
            styles.modeSwitchBtnActive,
            { backgroundColor: colors.card, borderColor: colors.line },
          ],
          { opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <FeatureIcon
          name="qrcode.viewfinder"
          size={15}
          color={activeTab === 'scan' ? colors.primary : colors.inkMuted}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.modeSwitchLabel,
            { color: activeTab === 'scan' ? colors.primary : colors.inkMuted },
          ]}
        >
          สแกนคิวอาร์
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: activeTab === 'history' }}
        onPress={() => switchModeTab('history')}
        style={({ pressed }) => [
          styles.modeSwitchBtn,
          activeTab === 'history' && [
            styles.modeSwitchBtnActive,
            { backgroundColor: colors.card, borderColor: colors.line },
          ],
          { opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <FeatureIcon
          name="clock.arrow.circlepath"
          size={15}
          color={activeTab === 'history' ? colors.primary : colors.inkMuted}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.modeSwitchLabel,
            { color: activeTab === 'history' ? colors.primary : colors.inkMuted },
          ]}
        >
          ประวัติรับสิทธิ์
        </Text>
      </Pressable>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'โปรโมชั่นพิเศษ' }} />
      <SettingsFrame
        detail
        title="โปรโมชั่นพิเศษ"
        error={error}
        scrollRef={scrollRef}
        topBar={modeToggleBar}
      >
        {activeTab === 'scan' ? (
          <View style={styles.inlineScannerWrap}>
            <CampusQrScannerBody
              inline
              active={activeTab === 'scan'}
              initialToken={initialScanToken}
              doneLabel="ดูประวัติการรับสิทธิ์"
              onDone={() => switchModeTab('history')}
              onSuccess={(res) => {
                void handleScanSuccess(res);
              }}
            />
          </View>
        ) : loading && !hub ? (
          <PromotionsSkeleton colors={colors} />
        ) : activeTab === 'history' ? (
          <>
            {/* Section 1: กำลังใช้งาน (Active) — Clean Unified Card */}
            <SettingsSection title="กำลังใช้งาน">
              <SettingsGroup style={styles.historyCardGroup}>
                {activePromo ? (
                  <View
                    style={[
                      styles.activeGrantBanner,
                      {
                        backgroundColor: isDark ? 'rgba(16,185,129,0.14)' : '#ECFDF5',
                        borderBottomWidth:
                          (referralIsActive && hub?.claimedReferral) || activeRedemptions.length > 0
                            ? StyleSheet.hairlineWidth
                            : 0,
                        borderBottomColor: isDark ? 'rgba(16,185,129,0.25)' : '#D1FAE5',
                      },
                    ]}
                  >
                    <View style={styles.activeGrantCopy}>
                      <Text
                        maxFontSizeMultiplier={1.1}
                        numberOfLines={1}
                        style={[styles.activeGrantTitle, { color: isDark ? '#A7F3D0' : '#065F46' }]}
                      >
                        สิทธิ์ Plus พิเศษ
                      </Text>
                      <Text
                        maxFontSizeMultiplier={1.1}
                        numberOfLines={1}
                        style={[styles.activeGrantExpiry, { color: isDark ? '#6EE7B7' : '#047857' }]}
                      >
                        ใช้ได้ถึง {formatThaiDateTime(activePromo.activeUntil)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.activeGrantPill,
                        { backgroundColor: isDark ? '#059669' : '#10B981' },
                      ]}
                    >
                      <Text maxFontSizeMultiplier={1.08} style={styles.activeGrantPillText}>
                        {formatRemainingPlusWindow(activePromo.activeUntil)}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <View style={styles.emptyActiveRow}>
                    <Text style={[styles.helperCopy, { color: colors.inkMuted, flex: 1 }]}>
                      ไม่มีโปรโมชั่นที่กำลังใช้งาน
                    </Text>
                    <Pressable
                      onPress={() => switchModeTab('scan')}
                      style={({ pressed }) => [
                        styles.compactScanBtn,
                        { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
                      ]}
                    >
                      <Text style={[styles.compactScanBtnText, { color: colors.onPrimary }]}>
                        สแกน QR
                      </Text>
                    </Pressable>
                  </View>
                )}

                {(referralIsActive && hub?.claimedReferral) || activeRedemptions.length > 0 ? (
                  <View style={styles.activeItemsList}>
                    {referralIsActive && hub?.claimedReferral ? (
                      <FriendPersonRow
                        person={hub.claimedReferral.referrer}
                        badgeText={`+${hub.claimedReferral.grantedDays} วัน`}
                        subText="คำเชิญเพื่อน"
                        colors={colors}
                      />
                    ) : null}
                    {activeRedemptions.map((item, idx) => (
                      <View
                        key={item.id}
                        style={[
                          styles.historyRow,
                          (idx > 0 || (referralIsActive && hub?.claimedReferral)) && {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: colors.line,
                            paddingTop: 10,
                          },
                        ]}
                      >
                        <View style={styles.historyCopy}>
                          <Text
                            maxFontSizeMultiplier={1.1}
                            style={[styles.historyTitle, { color: colors.ink }]}
                            numberOfLines={1}
                          >
                            {item.title}
                          </Text>
                          <Text
                            maxFontSizeMultiplier={1.1}
                            style={[styles.historyMeta, { color: colors.inkMuted }]}
                            numberOfLines={1}
                          >
                            รหัส {item.code}
                          </Text>
                        </View>
                        <View style={[styles.daysPill, { backgroundColor: colors.greenSoft }]}>
                          <Text maxFontSizeMultiplier={1.08} style={[styles.daysPillText, { color: colors.green }]}>
                            +{item.grantedDays} วัน
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
              </SettingsGroup>
            </SettingsSection>

            {/* Section 2: หมดอายุแล้ว (Expired) */}
            <SettingsSection title="หมดอายุแล้ว">
              <SettingsGroup style={styles.paddedGroup}>
                {(!referralIsActive && hub?.claimedReferral) || expiredRedemptions.length > 0 ? (
                  <>
                    {!referralIsActive && hub?.claimedReferral ? (
                      <FriendPersonRow
                        person={hub.claimedReferral.referrer}
                        badgeText={`+${hub.claimedReferral.grantedDays} วัน · หมดอายุ`}
                        badgeMuted
                        subText={`คำเชิญเพื่อน · ${formatThaiDateTime(hub.claimedReferral.claimedAtMs)}`}
                        colors={colors}
                      />
                    ) : null}
                    {expiredRedemptions.map((item, idx) => (
                      <View
                        key={item.id}
                        style={[
                          styles.historyRow,
                          (idx > 0 || (!referralIsActive && hub?.claimedReferral)) && {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: colors.line,
                            paddingTop: 10,
                          },
                        ]}
                      >
                        <View style={styles.historyCopy}>
                          <Text style={[styles.historyTitle, { color: colors.ink }]} numberOfLines={1}>
                            {item.title}
                          </Text>
                          <Text style={[styles.historyMeta, { color: colors.inkMuted }]} numberOfLines={1}>
                            {item.code} · {formatThaiDateTime(item.createdAtMs)}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.daysPill,
                            { backgroundColor: colors.surfaceContainerHigh },
                          ]}
                        >
                          <Text style={[styles.daysPillText, { color: colors.inkMuted }]}>
                            +{item.grantedDays} วัน
                          </Text>
                        </View>
                      </View>
                    ))}
                  </>
                ) : hub?.expiredPromoGrant ? (
                  <View style={styles.historyRow}>
                    <View style={styles.historyCopy}>
                      <Text style={[styles.historyTitle, { color: colors.ink }]} numberOfLines={1}>
                        {hub.expiredPromoGrant.campaignTitle || 'สิทธิ์ทดลอง CampusMate Plus'}
                      </Text>
                      <Text style={[styles.historyMeta, { color: colors.inkMuted }]}>
                        ถึง {formatThaiDateTime(hub.expiredPromoGrant.activeUntil)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.daysPill,
                        { backgroundColor: colors.surfaceContainerHigh },
                      ]}
                    >
                      <Text style={[styles.daysPillText, { color: colors.inkMuted }]}>
                        หมดอายุ
                      </Text>
                    </View>
                  </View>
                ) : (
                  <Text style={[styles.helperCopy, { color: colors.inkMuted }]}>
                    ไม่มีรายการที่หมดอายุ
                  </Text>
                )}
              </SettingsGroup>
            </SettingsSection>

            {hub?.invitedFriends?.length ? (
              <SettingsSection
                title="เพื่อนที่ใช้คำเชิญของคุณ"
                badge={`${hub.invitedFriends.length}`}
              >
                <SettingsGroup style={styles.paddedGroup}>
                  {hub.invitedFriends.map((friend, idx) => (
                    <View
                      key={friend.uid}
                      style={[
                        styles.listItemWrap,
                        idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 10 },
                      ]}
                    >
                      <FriendPersonRow
                        person={friend}
                        subText={
                          (friend.faculty || friend.university || 'เพื่อนใหม่') +
                          (friend.joinedAtMs ? ` · ${formatThaiDateTime(friend.joinedAtMs)}` : '')
                        }
                        colors={colors}
                      />
                    </View>
                  ))}
                </SettingsGroup>
              </SettingsSection>
            ) : null}
          </>
        ) : (
          <>
            {/* Recommended Promotions (set by Admin showInApp) */}
            {recommendedPromos.length > 0 ? (
              <SettingsSection title="โปรโมชั่นแนะนำ" badge="กดรับได้ทันที">
                <SettingsGroup style={styles.paddedGroup}>
                  {recommendedPromos.map((promo, idx) => (
                    <View
                      key={promo.id}
                      style={[
                        styles.recPromoRow,
                        idx > 0 && {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.line,
                          paddingTop: 12,
                        },
                      ]}
                    >
                      <View style={styles.recPromoCopy}>
                        <View style={styles.recPromoTitleRow}>
                          <Text style={[styles.recPromoTitle, { color: colors.ink }]} numberOfLines={1}>
                            {promo.title}
                          </Text>
                          <View style={[styles.recDaysBadge, { backgroundColor: colors.primarySoft }]}>
                            <Text style={[styles.recDaysBadgeText, { color: colors.primary }]}>
                              +{promo.plusDays} วัน
                            </Text>
                          </View>
                        </View>
                        <Text style={[styles.recPromoMeta, { color: colors.inkMuted }]} numberOfLines={1}>
                          {promo.remaining !== null && promo.remaining !== undefined
                            ? `คงเหลือ ${promo.remaining} สิทธิ์`
                            : 'สิทธิ์ไม่จำกัด'}
                          {promo.expiresAtMs
                            ? ` · ${formatRemainingPlusWindow(promo.expiresAtMs)}`
                            : ''}
                        </Text>
                      </View>
                      {promo.alreadyClaimed ? (
                        <View style={[styles.daysPill, { backgroundColor: colors.greenSoft }]}>
                          <Text style={[styles.daysPillText, { color: colors.green }]}>รับแล้ว</Text>
                        </View>
                      ) : (
                        <Pressable
                          disabled={claimingPromoId === promo.id}
                          onPress={() => void handleClaimRecommended(promo)}
                          style={({ pressed }) => [
                            styles.claimPromoBtn,
                            {
                              backgroundColor: colors.primary,
                              opacity: pressed || claimingPromoId === promo.id ? 0.65 : 1,
                            },
                          ]}
                        >
                          <Text style={[styles.claimPromoBtnText, { color: colors.onPrimary }]}>
                            {claimingPromoId === promo.id ? 'กำลังรับ...' : 'รับสิทธิ์'}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  ))}
                </SettingsGroup>
              </SettingsSection>
            ) : null}

            {hub?.referralQrPayload ? (
              <CampusQrCard
                value={hub.referralQrPayload}
                code={hub.referralCode}
                title="CAMPUSMATE PASS"
                subtitle={`เพื่อนสแกนรับ Plus +${hub.referralDays || 1} วัน`}
                badgeText={hub.referralCount ? `ชวนแล้ว ${hub.referralCount}` : 'VIP PASS'}
                qrSize={196}
              />
            ) : null}

            {hub?.canClaimWelcomeReferral && !hub?.claimedReferral ? (
              <SettingsSection title="เพื่อนที่แนะนำ" badge="+1 วัน">
                <SettingsGroup style={styles.paddedGroup}>
                  <View
                    style={[
                      styles.searchInputWrap,
                      {
                        backgroundColor: colors.surfaceContainerLow,
                        borderColor: refFocused ? colors.primary : colors.line,
                      },
                    ]}
                  >
                    <FeatureIcon
                      name="magnifyingglass"
                      size={16}
                      color={refFocused ? colors.primary : colors.inkMuted}
                    />
                    <TextInput
                      value={refQuery}
                      onFocus={() => {
                        setRefFocused(true);
                        setTimeout(() => {
                          scrollRef.current?.scrollToEnd?.({ animated: true });
                        }, 220);
                      }}
                      onBlur={() => setRefFocused(false)}
                      onChangeText={(txt) => {
                        setRefQuery(txt);
                        setClaimError('');
                      }}
                      placeholder="ค้นหาชื่อ หรือ @username เพื่อน"
                      placeholderTextColor={colors.inkSoft}
                      autoCorrect={false}
                      maxFontSizeMultiplier={1.1}
                      returnKeyType="search"
                      onSubmitEditing={() => Keyboard.dismiss()}
                      style={[styles.searchInput, { color: colors.ink }]}
                    />
                    {refQuery.length > 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="ล้างคำค้นหา"
                        hitSlop={8}
                        onPress={() => {
                          setRefQuery('');
                          setClaimError('');
                        }}
                      >
                        <FeatureIcon name="xmark.circle.fill" size={16} color={colors.inkSoft} />
                      </Pressable>
                    ) : null}
                  </View>

                  {claimError ? (
                    <Text style={[styles.claimError, { color: colors.danger }]}>{claimError}</Text>
                  ) : null}

                  {refSearching && refResults.length === 0 ? (
                    <SkeletonRows count={2} avatarSize={40} label="กำลังค้นหาเพื่อนที่แนะนำ" />
                  ) : !refSearching && refQuery.trim().length >= 2 && refResults.length === 0 ? (
                    <Text style={[styles.helperCopy, { color: colors.inkMuted }]}>
                      ไม่พบชื่อหรือ @username นี้
                    </Text>
                  ) : null}

                  {refResults.map((person) => (
                    <View key={person.uid} style={[styles.searchRow, { borderTopColor: colors.line }]}>
                      <FriendPersonRow
                        person={person}
                        subText={
                          (person.username ? `@${person.username} · ` : '') +
                          (person.faculty || person.university || 'CampusMate')
                        }
                        colors={colors}
                      />
                      <Pressable
                        disabled={Boolean(claimingUid)}
                        onPress={() => void handleSelectReferrer(person)}
                        style={({ pressed }) => [
                          styles.selectFriendBtn,
                          { backgroundColor: colors.primary, opacity: pressed || claimingUid ? 0.75 : 1 },
                        ]}
                      >
                        <Text style={[styles.selectFriendBtnText, { color: colors.onPrimary }]}>
                          {claimingUid === person.uid ? 'กำลังบันทึก...' : 'เลือก'}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </SettingsGroup>
              </SettingsSection>
            ) : null}
          </>
        )}
      </SettingsFrame>
    </>
  );
}

function FriendPersonRow({ person, subText, badgeText, badgeMuted = false, colors }) {
  const avatarUri = person?.photoUrl ? getImageRequestUri(person.photoUrl) : null;
  const displayName = person?.displayName || 'เพื่อน CampusMate';
  return (
    <View style={styles.personRow}>
      {avatarUri ? (
        <CachedImage
          source={{ uri: avatarUri }}
          imageIdentity={`promo-friend:${person?.uid || displayName}`}
          contentFit="cover"
          style={styles.personAvatar}
        />
      ) : (
        <View style={[styles.personFallback, { backgroundColor: colors.primarySoft }]}>
          <Text style={[styles.personInitial, { color: colors.primary }]}>
            {displayName.slice(0, 1).toUpperCase()}
          </Text>
        </View>
      )}
      <View style={styles.personCopy}>
        <View style={styles.personNameRow}>
          <Text style={[styles.personName, { color: colors.ink }]} numberOfLines={1}>
            {displayName}
          </Text>
          {person?.isFaceVerified ? (
            <FeatureIcon name="checkmark.seal.fill" size={14} color="#0EA5E9" />
          ) : null}
        </View>
        <Text style={[styles.personSub, { color: colors.inkMuted }]} numberOfLines={1}>
          {subText}
        </Text>
      </View>
      {badgeText ? (
        <View
          style={[
            styles.daysPill,
            {
              backgroundColor: badgeMuted ? colors.surfaceContainerHigh : colors.greenSoft,
            },
          ]}
        >
          <Text
            style={[
              styles.daysPillText,
              { color: badgeMuted ? colors.inkMuted : colors.green },
            ]}
          >
            {badgeText}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function PromotionsSkeleton({ colors }) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="กำลังโหลดข้อมูลโปรโมชั่น"
      style={styles.skeletonWrap}
    >
      <View style={styles.skeletonSectionHead}>
        <SkeletonBox width={168} height={18} borderRadius={6} />
        <SkeletonBox width={84} height={22} borderRadius={999} />
      </View>

      <View
        style={[
          styles.skeletonQrCard,
          { backgroundColor: colors.card, borderColor: colors.line },
        ]}
      >
        <SkeletonBox width={172} height={26} borderRadius={999} />
        <SkeletonBox width="74%" height={22} borderRadius={7} />
        <SkeletonBox width="52%" height={14} borderRadius={5} />
        <SkeletonBox width={210} height={210} borderRadius={18} style={{ marginVertical: 4 }} />
        <SkeletonBox width={148} height={38} borderRadius={14} />
        <SkeletonBox width="68%" height={13} borderRadius={5} />
        <View style={styles.skeletonBtnRow}>
          <SkeletonBox style={{ flex: 1, height: 44 }} borderRadius={14} />
          <SkeletonBox style={{ flex: 1, height: 44 }} borderRadius={14} />
        </View>
      </View>

      <View
        style={[
          styles.skeletonBottomCard,
          { backgroundColor: colors.card, borderColor: colors.line },
        ]}
      >
        <SkeletonBox width="50%" height={16} borderRadius={6} />
        <SkeletonBox width="88%" height={13} borderRadius={5} />
        <SkeletonBox width="100%" height={42} borderRadius={14} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  skeletonWrap: { gap: 18, paddingTop: 2 },
  skeletonSectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  skeletonQrCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
    gap: 11,
  },
  skeletonBtnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 4,
  },
  skeletonBottomCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  historyCardGroup: {
    paddingHorizontal: 0,
    overflow: 'hidden',
  },
  activeGrantBanner: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  activeItemsList: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 10,
  },
  activeGrantCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  activeGrantPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  activeGrantPillText: { color: '#FFFFFF', fontSize: 11.5, lineHeight: 16, fontWeight: '800' },
  activeGrantTitle: { fontSize: 14.5, lineHeight: 20, fontWeight: '800' },
  activeGrantExpiry: { fontSize: 12, lineHeight: 16 },
  modeSwitchWrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 18,
    borderWidth: 1,
    gap: 4,
  },
  modeSwitchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 14,
  },
  modeSwitchBtnActive: {
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  modeSwitchLabel: { fontSize: 12.5, fontWeight: '800' },
  inlineScannerWrap: { gap: 12 },
  refModeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  refModeBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  refModeText: { fontSize: 12.5, fontWeight: '800' },
  refModeReset: { fontSize: 12, fontWeight: '800', textDecorationLine: 'underline' },
  paddedGroup: { padding: 14, gap: 12 },
  helperCopy: { fontSize: 13, lineHeight: 19 },
  inlineActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 14,
  },
  inlineActionBtnText: { fontSize: 14, fontWeight: '800' },
  searchInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 46,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    lineHeight: 19,
    paddingVertical: 2,
  },
  claimError: { fontSize: 12.5, fontWeight: '600' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  selectFriendBtn: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  selectFriendBtnText: { fontSize: 12.5, fontWeight: '800' },
  listItemWrap: { width: '100%' },
  personRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
  personAvatar: { width: 42, height: 42, borderRadius: 21 },
  personFallback: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personInitial: { fontSize: 15, fontWeight: '900' },
  personCopy: { flex: 1, minWidth: 0, gap: 2 },
  personNameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  personName: { fontSize: 14.5, fontWeight: '700', flexShrink: 1 },
  personSub: { fontSize: 12 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  historyCopy: { flex: 1, minWidth: 0, gap: 2 },
  historyTitle: { fontSize: 14, fontWeight: '700' },
  historyMeta: { fontSize: 12 },
  daysPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  daysPillText: { fontSize: 12, fontWeight: '800' },
  emptyActiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    gap: 10,
  },
  compactScanBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  compactScanBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  recPromoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  recPromoCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  recPromoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recPromoTitle: {
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
  recDaysBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  recDaysBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  recPromoMeta: {
    fontSize: 12,
  },
  claimPromoBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  claimPromoBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
});
