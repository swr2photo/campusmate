import Text from './AppText';
import React, { useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { useMembership } from '../context/MembershipContext';
import { useTheme } from '../theme';
import { mayRequestNativeAd } from '../utils/adPolicy';
import { FEATURE_NO_ADS } from '../data/plans';

/** Whether this person may be shown a native ad at all (configured, confirmed free plan). */
export function useNativeAdsEligible() {
  const membership = useMembership();
  const isExpoGo = Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient';
  if (isExpoGo) return { adUnitId: null, eligible: false };
  const extra = Constants.expoConfig?.extra || {};
  const platformConfigured = Platform.OS === 'android' ? extra.androidAdsConfigured : Platform.OS === 'ios' ? extra.iosAdsConfigured : false;
  const adUnitId = Platform.OS === 'android' ? extra.nativeAdAndroidUnitId : extra.nativeAdIosUnitId;
  const eligible = Boolean(adUnitId) && mayRequestNativeAd({ enabled: extra.nativeAdsEnabled, platformConfigured,
    membershipReady: membership.ready, serverConfirmed: membership.serverConfirmed, plus: membership.can(FEATURE_NO_ADS) });
  return { adUnitId, eligible };
}

/**
 * A native ad for free-plan members. `onStatus` hears 'loaded', or
 * 'unavailable' for no consent, no fill or an error, so a caller holding a
 * slot for it can move on. `variant="deck"` fills a discovery card.
 */
export default function NativeAdCard({ style, variant, onStatus }) {
  const { adUnitId, eligible } = useNativeAdsEligible();
  useEffect(() => {
    if (!eligible) onStatus?.('unavailable');
  }, [eligible, onStatus]);
  if (!eligible) return null;
  // Mounting is also the lifetime boundary: becoming Plus destroys any ad.
  return <EligibleAd adUnitId={adUnitId} style={style} variant={variant} onStatus={onStatus} />;
}

function EligibleAd({ adUnitId, style, variant, onStatus }) {
  const { colors } = useTheme();
  const ads = require('react-native-google-mobile-ads');
  const [consentReady, setConsentReady] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      const info = await ads.AdsConsent.gatherConsent();
      if (!live) return;
      if (!info.canRequestAds) { onStatus?.('unavailable'); return; }
      await ads.default().initialize();
      if (live) setConsentReady(true);
    })().catch(() => { if (live) onStatus?.('unavailable'); });
    return () => { live = false; };
  }, []);
  const { nativeAd, status } = ads.useNativeAd({ adUnitId: consentReady ? adUnitId : null, autoLoad: consentReady });
  useEffect(() => {
    if (status === 'loaded' && nativeAd) onStatus?.('loaded');
    else if (status === 'no-fill' || status === 'error') onStatus?.('unavailable');
  }, [nativeAd, onStatus, status]);
  if (status !== 'loaded' || !nativeAd) return null; // no-fill does not leave a blank card
  const { NativeAdView, NativeMediaView, NativeAsset, NativeAssetType } = ads;
  const deck = variant === 'deck';
  return <NativeAdView nativeAd={nativeAd} style={[styles.card, deck && styles.deckCard, { backgroundColor: colors.card, borderColor: colors.line }, style]}>
    <Text style={[styles.label, { color: colors.inkMuted, borderColor: colors.line }]}>โฆษณา</Text>
    <View style={styles.header}>
      {nativeAd.icon?.url ? <NativeAsset assetType={NativeAssetType.ICON}><Image source={{ uri: nativeAd.icon.url }} style={styles.icon} /></NativeAsset> : null}
      <NativeAsset assetType={NativeAssetType.HEADLINE}><Text numberOfLines={2} style={[styles.headline, { color: colors.ink }]}>{nativeAd.headline}</Text></NativeAsset>
    </View>
    <NativeMediaView style={deck ? styles.deckMedia : styles.media} />
    <NativeAsset assetType={NativeAssetType.BODY}><Text numberOfLines={deck ? 3 : undefined} style={{ color: colors.inkMuted }}>{nativeAd.body}</Text></NativeAsset>
    <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}><Text style={[styles.cta, { color: colors.onPrimary, backgroundColor: colors.primary }]}>{nativeAd.callToAction}</Text></NativeAsset>
  </NativeAdView>;
}
const styles = StyleSheet.create({ card: { borderWidth: 0, borderRadius: 26, borderCurve: 'continuous', padding: 16, gap: 12 },
  deckCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 28, padding: 18, gap: 14 },
  label: { fontSize: 11, fontWeight: '700', alignSelf: 'flex-start', borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 }, icon: { width: 44, height: 44, borderRadius: 10 },
  headline: { flex: 1, fontSize: 17, fontWeight: '700' }, media: { height: 180, width: '100%' }, deckMedia: { height: 260, width: '100%', borderRadius: 18, overflow: 'hidden' },
  cta: { padding: 12, textAlign: 'center', borderRadius: 12, fontWeight: '700', overflow: 'hidden' } });
