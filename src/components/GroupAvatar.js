import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { IosLikeAvatar } from './iosLike';
import Text from './AppText';
import { useTheme } from '../theme';
import { getPublicProfilesByIds } from '../services/firestoreService';

// Module-level in-memory cache to prevent duplicate fetches across screens
const profileAvatarCache = new Map();

/**
 * GroupAvatar
 * Displays group avatar. When the group hasn't uploaded a group image,
 * it pulls and displays the profile picture of the creator (host) and group members
 * in an overlapping composite avatar.
 *
 * @param {string|null} avatarUri - Group's uploaded avatar URL (if any)
 * @param {string|null} hostAvatar - Group creator's (host) avatar URL
 * @param {Array<string>} [memberAvatars=[]] - Other members' avatar URLs
 * @param {string} [hostId] - Creator/host user ID (for auto-fetching if avatars not passed)
 * @param {Array<string>} [memberIds=[]] - Member IDs (for auto-fetching if avatars not passed)
 * @param {string} partyId - Group / Party ID
 * @param {number} [size=44] - Target avatar diameter
 * @param {object} [style] - Custom container style
 */
export default function GroupAvatar({
  avatarUri,
  photoURL,
  avatarUrl,
  hostAvatar: propHostAvatar,
  memberAvatars: propMemberAvatars = [],
  hostId,
  creatorId,
  ownerId,
  memberIds = [],
  participants = [],
  memberCount,
  partyId,
  size = 44,
  style,
}) {
  const { colors } = useTheme();

  const effectiveAvatarUri = avatarUri || photoURL || avatarUrl || null;
  const effectiveHostId = hostId || creatorId || ownerId || null;
  const effectiveMemberIds = (Array.isArray(memberIds) && memberIds.length > 0)
    ? memberIds
    : (Array.isArray(participants) ? participants : []);
  const effectiveMemberCount = typeof memberCount === 'number'
    ? memberCount
    : (effectiveMemberIds.length > 0 ? effectiveMemberIds.length : null);

  // 1. If group photo has been uploaded, display it directly
  if (effectiveAvatarUri) {
    return (
      <IosLikeAvatar
        cacheScope={`group:${partyId}`}
        color={colors.primarySoft}
        icon="person.3.fill"
        size={size}
        style={style}
        uri={effectiveAvatarUri}
      />
    );
  }

  // Helper to compile existing avatars
  const compileAvatars = (host, members, hId, mIds) => {
    const list = [];
    if (host) {
      list.push(host);
    } else if (hId && profileAvatarCache.has(hId)) {
      list.push(profileAvatarCache.get(hId));
    }

    (members || []).forEach((uri) => {
      if (uri && !list.includes(uri)) list.push(uri);
    });

    (mIds || []).forEach((id) => {
      if (id !== hId && profileAvatarCache.has(id)) {
        const uri = profileAvatarCache.get(id);
        if (uri && !list.includes(uri)) list.push(uri);
      }
    });

    return list;
  };

  const [resolvedAvatars, setResolvedAvatars] = useState(() =>
    compileAvatars(propHostAvatar, propMemberAvatars, effectiveHostId, effectiveMemberIds)
  );

  const memberIdsKey = effectiveMemberIds.join('|');

  useEffect(() => {
    if (effectiveAvatarUri) return undefined;

    // Check if props already provided sufficient avatars
    const currentList = compileAvatars(propHostAvatar, propMemberAvatars, effectiveHostId, effectiveMemberIds);
    if (currentList.length >= 2 || (propHostAvatar && (propMemberAvatars?.length || 0) > 0)) {
      setResolvedAvatars(currentList);
      return undefined;
    }

    // Auto-fetch uncached profiles if hostId or memberIds are passed
    const neededIds = Array.from(new Set([...effectiveMemberIds, effectiveHostId].filter(Boolean)));
    if (!neededIds.length) return undefined;

    const uncachedIds = neededIds.filter((id) => !profileAvatarCache.has(id));
    let active = true;

    if (uncachedIds.length > 0) {
      getPublicProfilesByIds(uncachedIds)
        .then((profiles) => {
          if (!active) return;
          (profiles || []).forEach((p) => {
            const uri = p.avatarUri
              || p.photoURL
              || p.photoUrl
              || p.avatarUrl
              || (Array.isArray(p.photos) ? p.photos[0] : null);
            if (uri) profileAvatarCache.set(p.id, uri);
          });
          setResolvedAvatars(compileAvatars(propHostAvatar, propMemberAvatars, effectiveHostId, effectiveMemberIds));
        })
        .catch(() => {});
    } else {
      setResolvedAvatars(currentList);
    }

    return () => {
      active = false;
    };
  }, [effectiveAvatarUri, propHostAvatar, propMemberAvatars, effectiveHostId, memberIdsKey]);

  const allAvatars = resolvedAvatars;

  // 2a. If only 1 avatar available (e.g. host only or only 1 member has a photo)
  if (allAvatars.length === 1) {
    return (
      <IosLikeAvatar
        cacheScope={`group-host:${partyId}`}
        color={colors.primarySoft}
        icon="person.fill"
        size={size}
        style={style}
        uri={allAvatars[0]}
      />
    );
  }

  // 2b. If 2 or more avatars available: Render composite stacked avatars (iOS style)
  if (allAvatars.length >= 2) {
    const subSize = Math.round(size * 0.66);
    const borderWidth = Math.max(1.5, Math.round(size * 0.04));
    const extraCount = effectiveMemberCount && effectiveMemberCount > 2
      ? effectiveMemberCount - 1
      : (allAvatars.length > 2 ? allAvatars.length - 1 : 0);

    return (
      <View style={[styles.container, { width: size, height: size }, style]}>
        {/* Background avatar: Member (top-right) */}
        <View style={[styles.subAvatarTopRight, { width: subSize, height: subSize }]}>
          <IosLikeAvatar
            cacheScope={`group-member:${partyId}`}
            color={colors.surfaceRaised || colors.card}
            icon="person.fill"
            size={subSize}
            uri={allAvatars[1]}
          />
        </View>

        {/* Foreground avatar: Creator / Host (bottom-left with clean separation border) */}
        <View
          style={[
            styles.subAvatarBottomLeft,
            {
              width: subSize + borderWidth * 2,
              height: subSize + borderWidth * 2,
              borderRadius: (subSize + borderWidth * 2) / 2,
              borderColor: colors.card,
              borderWidth,
            },
          ]}
        >
          <IosLikeAvatar
            cacheScope={`group-creator:${partyId}`}
            color={colors.primarySoft}
            icon="person.fill"
            size={subSize}
            uri={allAvatars[0]}
          />
        </View>

        {/* If 3 or more members, small badge indicator */}
        {extraCount > 0 ? (
          <View
            style={[
              styles.extraBadge,
              {
                backgroundColor: colors.primary,
                borderColor: colors.card,
                borderWidth: 1,
              },
            ]}
          >
            <Text style={styles.extraBadgeText}>+{extraCount}</Text>
          </View>
        ) : null}
      </View>
    );
  }

  // 2c. Fallback if no members have photos yet: default group icon
  return (
    <IosLikeAvatar
      cacheScope={`group:${partyId}`}
      color={colors.primarySoft}
      icon="person.3.fill"
      size={size}
      style={style}
      uri={null}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  subAvatarTopRight: {
    position: 'absolute',
    top: 0,
    right: 0,
  },
  subAvatarBottomLeft: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  extraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    borderRadius: 7,
    paddingHorizontal: 3,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 14,
  },
  extraBadgeText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '800',
    includeFontPadding: false,
    lineHeight: 11,
  },
});
