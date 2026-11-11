import React from 'react';
import { StyleSheet, View } from 'react-native';
import Image from '../CachedImage';
import Text from '../AppText';
import FeatureIcon from '../FeatureIcon';
import { getProfilePhotos } from '../../utils/discoveryPresentation';
import { getImageRequestUri } from '../../utils/useRemoteImage';
import { spacing, type, useTheme } from '../../theme';

const AVATAR = 76;

function PairAvatar({ offset, profile }) {
  const { colors } = useTheme();
  const uri = getProfilePhotos(profile, getImageRequestUri)[0] || null;
  const inner = AVATAR - 8;
  return (
    <View style={[styles.avatar, { backgroundColor: profile?.avatarColor || colors.primarySoft, borderColor: colors.card, marginLeft: offset }]}>
      {uri ? (
        <Image cachePolicy="memory-disk" contentFit="cover" recyclingKey={uri} source={{ uri }} style={{ width: inner, height: inner, borderRadius: inner / 2 }} transition={0} />
      ) : (
        <FeatureIcon color={colors.inkMuted} name="person.fill" size={AVATAR * 0.42} />
      )}
    </View>
  );
}

/** "Matched with" pair: both photos and the partner's bio. Shared by the celebration and the chat room. */
export default function MatchPairIntro({ me, partner }) {
  const { colors } = useTheme();
  if (!partner) return null;
  const name = String(partner.name || partner.nickname || 'เพื่อนใหม่').trim() || 'เพื่อนใหม่';
  const bio = typeof partner.bio === 'string' ? partner.bio.trim() : '';
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.line }]}>
      <View style={styles.pair}>
        <PairAvatar offset={0} profile={me} />
        <PairAvatar offset={-18} profile={partner} />
      </View>
      <Text style={[styles.title, { color: colors.ink }]}>จับคู่กับ {name} แล้ว</Text>
      <Text style={[styles.bio, { color: colors.inkMuted }]}>{bio || 'ยังไม่มีข้อความแนะนำตัว'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', borderRadius: 20, borderWidth: 1, gap: spacing.sm, marginBottom: spacing.md, padding: spacing.md },
  pair: { flexDirection: 'row', justifyContent: 'center' },
  avatar: { alignItems: 'center', borderRadius: AVATAR / 2, borderWidth: 3, height: AVATAR, justifyContent: 'center', width: AVATAR },
  title: { fontSize: type.body, fontWeight: '800', textAlign: 'center' },
  bio: { fontSize: type.caption, lineHeight: 20, textAlign: 'center' },
});