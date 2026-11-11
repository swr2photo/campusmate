import { Pressable } from '../components/NativePressable';
import Text from '../components/AppText';
import { retainLoadingConversations } from '../utils/conversationOrder';
import { isRoomClosed } from '../utils/matchState';
import { mergeMessageEdit, optimisticMessageEdit, settleMessageEdit } from '../utils/messageEditState';
import { mergePendingOwnProfile, subscribeToOwnProfileUpdates } from '../services/ownProfileSync';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocFromServer, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import NetInfo from '@react-native-community/netinfo';
import { ActivityIndicator, AppState, Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Constants from 'expo-constants';
import { scheduleDeferredTask } from '../utils/scheduleDeferredTask';
import { useAuth } from './AuthContext';
import { useMembership } from './MembershipContext';
import { FEATURE_ADVANCED_FILTERS, FEATURE_INCOMING_LIKE_PROFILES, keepPaidMatchingPreferences } from '../data/plans';
import { clearPrivateImageCaches } from '../components/CachedImage';
import { allowedMatchingPreferences, recordSecureDiscoveryAction, refreshSecureDiscovery, respondToSecureLike, rewindSecureDiscoveryAction,
  secureDiscoveryCall, secureDiscoveryConfigured, subscribeSecureProfile, toServerDiscoveryFilters } from '../services/secureDiscoveryService';
import { isCampusEmail, isLikelyNewFirebaseUser } from '../utils/campusEmail';
import { canBypassPhotoVerification, isPrivilegedProfile, sameProfilePhoto } from '../utils/profilePhoto';
import { getCurrentUserIdToken, signOutUser } from '../services/authService';
import { callFunction } from '../services/callableClient';
import { RUST_BACKEND } from '../services/rust/backend';
import FeatureIcon from '../components/FeatureIcon';
import { showInAppNotification } from '../components/InAppNotificationBanner';
import { db, requireFirebase } from '../services/dbService';
import { uploadGalleryImage } from '../services/profileGalleryService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MAX_GALLERY_PHOTOS } from '../data/profilePhotos';
import { usePreferences } from './PreferencesContext';
import { orderRecommendedProfiles } from '../utils/appPreferences';
import { mergeDiscoveryPhoto } from '../utils/discoveryPresentation';
import {
  createConversation,
  createSharedProfilesSubscription,
  createUserProfile,
  getUserProfile,
  getPublicProfilesByIds,
  getSpotDistanceFromUser,
  formatDistance,
  filterAvailableProfiles,
  hydrateDecisionLikes,
  ensurePublicProfileProjection,
  isProfileReadyForDiscovery,
  mergeProfileRecords,
  normalizeProfileRecord,
  resetSkippedDecisions,
  respondToDecision,
  saveDecision,
  subscribeToConversations,
  subscribeToUserDecisions,
  cancelOutgoingLike,
  subscribeToSpots,
  updateConversationMessage,
  markConversationAsRead,
  toggleMeetupAcceptance,
  cancelAppointment,
  ensureAppointmentHistory,
  subscribeToAppointments,
  deleteMessageForUser,
  editMessage,
  unsendMessage,
  reactToMessage,
  updateChatSettings,
  updateUserLocation,
  updateUserLocationEnabled,
  updateUserMeetup,
  updateUserMatchingPreferences,
  hideConversation,
  unhideConversation,
  unmatchUser,
  blockUserAccount,
  unblockUserAccount,
  getBlockedUserIds,
  submitContentReport,
  cleanupDeletedUserInteractions,
} from '../services/firestoreService';
import {
  enqueueOfflineOperation,
  subscribeOfflineQueueChanges,
  flushOfflineQueue,
  getOfflineQueueCount,
  getOfflineQueue,
  getFailedOfflineOperations,
  retryFailedOfflineOperation,
  isRetryableNetworkError,
  isServerTroubleError,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from '../services/offlineStorage';
import { writeQueuedGroupMessage } from '../services/partyService';

const PLACE_CATEGORY_IDS = new Set(PLACE_CATEGORIES.map((category) => category.id));

function isUnauthenticatedError(error) {
  if (!error) return false;
  const code = String(error?.code || '');
  if (code === 'unauthenticated' || code === 'functions/unauthenticated' || code.includes('unauthenticated')) return true;
  if (error?.status === 401) return true;
  const msg = String(error?.message || '');
  return msg.includes('กรุณาเข้าสู่ระบบ') || msg.includes('ต้องเข้าสู่ระบบ') || msg.includes('เซสชันหมดอายุ') || msg.includes('unauthenticated');
}

function isAuthActionRequiredError(error) {
  if (!error) return false;
  if (isUnauthenticatedError(error)) return true;
  const reason = error?.details?.reason;
  if (reason === 'CAMPUS_EMAIL_REQUIRED' || reason === 'EMAIL_NOT_VERIFIED' || reason === 'MIGRATION_PENDING') return true;
  const msg = String(error?.message || '');
  return msg.includes('กรุณายืนยันอีเมลมหาวิทยาลัย') || msg.includes('CAMPUS_EMAIL_REQUIRED') || msg.includes('Verify your email');
}
import { fetchPeerDistances } from '../services/peerDistanceService';
import {
  hasUsableCoordinates,
  loadCachedUserLocation,
  resolveUserLocation,
  saveCachedUserLocation,
} from '../services/userLocationService';
import { CAMPUS_SPOTS } from '../data/campusSpots';
import { campusHoldsSpot } from '../utils/campusRadius';
import { canonicalPlaceCategory, PLACE_CATEGORIES } from '../components/activities/categories';
import { saveAccount } from '../services/accountStorage';
import { getFastBootData, getFastBootMemory, saveFastBootData } from '../services/fastBootService';
import AppSplashScreen from '../components/AppSplashScreen';
import ConsentModal from '../components/ConsentModal';
import { canCancelMeetup, isMeetupExpired } from '../utils/meetupTime';
import { deleteAccountData } from '../services/deleteAccount';
import {
  clearNotificationBadgeAsync,
  updateNotificationBadgeAsync,
} from '../services/notificationService';
import {
  E2EE_PENDING_PREVIEW,
  ENCRYPTED_PREVIEW,
  ensureConversationEncryption,
  ensureEncryptionIdentity,
  getEncryptionDevices,
} from '../services/chatEncryptionService';

const loginHeroPhoto = require('../../assets/login-campus-hero.jpg');

const OFFLINE_SNAPSHOT_DEBOUNCE_MS = 2500;
// How long the "server trouble" banner outlives the last backend failure.
const SERVER_TROUBLE_TTL_MS = 45000;
// Automatic retry for a load error that blocks the whole app.
const BLOCKING_RETRY_MS = 20000;

const AppContext = createContext(null);

// Narrow slices of the app state. Consumers that only need one of these should
// subscribe to the slice instead of `useApp()`, which changes identity on every
// conversation, like, or sync update.
const AppActionsContext = createContext(null);
const AppProfileContext = createContext(null);
const AppBadgeContext = createContext(null);
const AppConversationsContext = createContext(null);
const AppFeedContext = createContext(null);
const AppAppointmentsContext = createContext(null);
const AppSyncContext = createContext(null);

const defaultPrivacy = {
  showAge: true,
  showGender: true,
  showFaculty: true,
  showActivity: true,
  showInterests: true,
  showAvailability: true,
  showLocation: true,
};

const defaultMatchingPreferences = {
  ageMin: 18,
  ageMax: 35,
  genders: [],
  years: [],
  activities: [],
  paces: [],
  availabilityPeriods: [],
  faculty: 'all',
  sameFacultyOnly: false,
  maxDistance: 25,
};

const PROFILE_BOOTSTRAP_TIMEOUT_MS = 8000;

function runWithTimeout(task, timeoutMs, message) {
  let timeoutId;
  const taskPromise = Promise.resolve().then(task);
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([taskPromise, timeoutPromise]).finally(() => clearTimeout(timeoutId));
}

function normalizeCoordinate(value, min, max) {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
    return null;
  }
  const coordinate = Number(value);
  return Number.isFinite(coordinate) && coordinate >= min && coordinate <= max ? coordinate : null;
}

function getFastBootFeedProfiles() {
  // Discovery feed profiles must be loaded fresh from live query, never from stale boot cache
  return [];
}

const ADMIN_MODE_STORAGE_PREFIX = 'campusmate_admin_mode_override_';
const adminModeOverrides = new Map();

function rememberAdminModeOverride(userId, email, isAdmin) {
  if (typeof isAdmin !== 'boolean') return;
  if (userId) adminModeOverrides.set(String(userId), isAdmin);
  const normalizedEmail = String(email || '').toLowerCase().trim();
  if (normalizedEmail) adminModeOverrides.set(normalizedEmail, isAdmin);
}

function getAdminModeOverride(profile, currentUser, email) {
  const candidates = [
    profile?.id,
    currentUser && typeof currentUser === 'object' ? currentUser.id : null,
    email,
  ].filter(Boolean);
  for (const key of candidates) {
    if (adminModeOverrides.has(String(key))) {
      return adminModeOverrides.get(String(key));
    }
  }
  return undefined;
}

function withProfileDefaults(profile, currentUser) {
  const email = (
    profile?.email ||
    profile?.campusEmail ||
    currentUser?.email ||
    (typeof currentUser === 'string' ? currentUser : '')
  ).toLowerCase().trim();
  const isSuper = email === '6710210317@psu.ac.th' || email === 'doralaikon.th@gmail.com';
  const override = getAdminModeOverride(profile, currentUser, email);
  const explicitlyUserMode = (profile?.isAdmin === false || profile?.role === 'user')
    && profile?.isAdmin !== true
    && profile?.role !== 'admin';
  const isAdmin = typeof override === 'boolean'
    ? override
    : explicitlyUserMode
      ? false
      : Boolean(
        isSuper ||
        profile?.isAdmin === true ||
        profile?.role === 'admin' ||
        currentUser?.role === 'admin' ||
        currentUser?.isAdmin === true
      );
  return {
    ...profile,
    ...(email && !profile?.email ? { email } : {}),
    isAdmin: Boolean(isAdmin),
    role: isAdmin ? 'admin' : 'user',
    // Older profile documents may not have this field. Keep the historical
    // discoverable-by-default behavior while honoring an explicit opt-out.
    isDiscoverable: profile?.isDiscoverable !== false,
    locationEnabled: profile?.locationEnabled !== false,
    isFaceVerified: isAdmin ? true : (profile?.isFaceVerified === true),
    faceMatchScore: isAdmin ? (profile?.faceMatchScore ?? 100) : (typeof profile?.faceMatchScore === 'number' ? profile.faceMatchScore : null),
    faceVerificationStatus: isAdmin ? 'verified' : (profile?.faceVerificationStatus || (profile?.isFaceVerified ? 'verified' : 'unverified')),
    autoVerifyFace: isAdmin ? true : Boolean(profile?.autoVerifyFace),
    privacy: { ...defaultPrivacy, ...(profile?.privacy || {}) },
    matchingPreferences: {
      ...defaultMatchingPreferences,
      ...(profile?.matchingPreferences || {}),
    },
  };
}

function areProfileRecordsEquivalent(firstRecord, secondRecord) {
  if (firstRecord === secondRecord) return true;
  if (!firstRecord || !secondRecord) return false;
  const keys = new Set([...Object.keys(firstRecord), ...Object.keys(secondRecord)]);
  return [...keys].every((key) => firstRecord[key] === secondRecord[key]);
}

function mergeConversationWithLiveProfile(conversation, latestProfile, currentUserId) {
  const otherUserId = conversation.profileId
    || conversation.participants?.find((participantId) => participantId !== currentUserId);
  if (!otherUserId || !latestProfile) return conversation;

  const storedProfile = conversation.participantProfiles?.[otherUserId] || {};
  const participantProfile = mergeProfileRecords(storedProfile, latestProfile);
  const subtitle = [participantProfile.faculty, participantProfile.year].filter(Boolean).join(' · ');
  const nextName = participantProfile.name || conversation.name || 'ผู้ใช้ CampusMate';
  const nextAvatar = participantProfile.avatar ?? conversation.avatar;
  const nextAvatarColor = participantProfile.avatarColor ?? conversation.avatarColor;
  const nextAvatarUri = participantProfile.avatarUri ?? conversation.avatarUri;
  const nextSubtitle = subtitle || conversation.subtitle;

  if (
    areProfileRecordsEquivalent(storedProfile, participantProfile)
    && conversation.name === nextName
    && conversation.avatar === nextAvatar
    && conversation.avatarColor === nextAvatarColor
    && conversation.avatarUri === nextAvatarUri
    && conversation.subtitle === nextSubtitle
  ) return conversation;

  return {
    ...conversation,
    participantProfiles: {
      ...(conversation.participantProfiles || {}),
      [otherUserId]: participantProfile,
    },
    name: nextName,
    avatar: nextAvatar,
    avatarColor: nextAvatarColor,
    avatarUri: nextAvatarUri,
    subtitle: nextSubtitle,
  };
}

function sortConversationMessages(messages) {
  return [...messages].sort((first, second) => {
    const timestampDifference = toCachedTimestampMillis(first?.createdAt || first?.time)
      - toCachedTimestampMillis(second?.createdAt || second?.time);
    if (timestampDifference !== 0) return timestampDifference;
    return String(first?.id || '').localeCompare(String(second?.id || ''));
  });
}

function preferDecryptedMessage(currentMessage, incomingMessage) {
  if (!incomingMessage) return currentMessage || null;
  if (!currentMessage) return incomingMessage;
  if (currentMessage.localEdit) return mergeMessageEdit(currentMessage, incomingMessage);
  if (
    incomingMessage.decryptionFailed
    && !currentMessage.decryptionFailed
    && currentMessage.text
  ) {
    return {
      ...incomingMessage,
      text: currentMessage.text,
      mediaUrl: currentMessage.mediaUrl || incomingMessage.mediaUrl,
      mediaUrls: currentMessage.mediaUrls || incomingMessage.mediaUrls,
      mediaType: currentMessage.mediaType || incomingMessage.mediaType,
      audioDuration: currentMessage.audioDuration ?? incomingMessage.audioDuration,
      replyTo: incomingMessage.replyTo || currentMessage.replyTo,
      decryptionFailed: false,
    };
  }
  return incomingMessage;
}

function mergeConversationSnapshots(currentConversations, incomingConversations, preserveOptimistic = true) {
  const currentById = new Map((currentConversations || []).map((conversation) => [conversation.id, conversation]));
  const incomingIds = new Set((incomingConversations || []).map((conversation) => conversation.id));
  const mergedConversations = (incomingConversations || []).map((incomingConversation) => {
    const currentConversation = currentById.get(incomingConversation.id);
    if (!currentConversation) return incomingConversation;

    const currentMessages = Array.isArray(currentConversation.messages) ? currentConversation.messages : [];
    const incomingMessages = Array.isArray(incomingConversation.messages) ? incomingConversation.messages : [];
    const incomingMessageIds = new Set(incomingMessages.map((message) => message?.id).filter(Boolean));
    const pendingLocalMessages = currentMessages.filter(
      (message) => message?.pendingSync && !incomingMessageIds.has(message.id)
    );
    const isHydratingMessages = incomingConversation.messagesHydrating === true
      && incomingConversation.encryptionPending !== true;
    const incomingPreviewOnly = incomingConversation.messagesPreviewOnly === true;
    const incomingHasShorterTimeline = incomingMessages.length < currentMessages.length;
    const keepLocalTimeline = isHydratingMessages || incomingPreviewOnly || incomingHasShorterTimeline;
    const messagesById = new Map();

    // Inbox hydration only carries the latest message. Keep a longer local
    // timeline so ChatRoom/offline cache does not collapse to one bubble.
    if (keepLocalTimeline) {
      currentMessages.forEach((message) => {
        if (message?.id) messagesById.set(message.id, message);
      });
    }
    incomingMessages.forEach((message) => {
      if (!message?.id) return;
      messagesById.set(message.id, preferDecryptedMessage(messagesById.get(message.id), message));
    });
    pendingLocalMessages.forEach((message) => {
      if (message?.id) messagesById.set(message.id, message);
    });

    const messages = sortConversationMessages([...messagesById.values()]);
    const shouldUseLocalLatest = isHydratingMessages || pendingLocalMessages.length > 0;
    const latestMessage = messages[messages.length - 1];
    const currentUpdatedAt = toCachedTimestampMillis(currentConversation.updatedAt);
    const incomingUpdatedAt = toCachedTimestampMillis(incomingConversation.updatedAt);
    const keptLongerTimeline = incomingPreviewOnly && currentMessages.length > incomingMessages.length;

    return {
      ...incomingConversation,
      messages,
      messagesPreviewOnly: incomingPreviewOnly && !keptLongerTimeline,
      ...(shouldUseLocalLatest && latestMessage ? {
        lastMessage: latestMessage.text || incomingConversation.lastMessage,
        lastMessageSenderId: latestMessage.senderId || incomingConversation.lastMessageSenderId,
        lastMessageAt: latestMessage.createdAt || incomingConversation.lastMessageAt,
        lastMessageId: latestMessage.id || incomingConversation.lastMessageId,
        updatedAt: currentUpdatedAt > incomingUpdatedAt
          ? currentConversation.updatedAt
          : incomingConversation.updatedAt,
      } : {}),
    };
  });

  // Keep an optimistic room visible until its create/match operation has
  // appeared in the realtime query.
  const optimisticOnly = preserveOptimistic
    ? (currentConversations || []).filter((conversation) => (
      !incomingIds.has(conversation.id)
        && (conversation.pendingSync || (conversation.messages || []).some((message) => message?.pendingSync))
    ))
    : [];
  return [...optimisticOnly, ...mergedConversations];
}

function toCachedTimestampMillis(value) {
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.getTime();
  if (value?.toMillis) return value.toMillis();
  if (typeof value?.seconds === 'number') {
    return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1e6);
  }
  if (typeof value?._seconds === 'number') {
    return value._seconds * 1000 + Math.floor((value._nanoseconds || 0) / 1e6);
  }
  return 0;
}

function getOfflineSnapshotSignature(snapshot) {
  const compactConversation = (conversation) => [
    conversation?.id,
    toCachedTimestampMillis(conversation?.updatedAt),
    conversation?.lastMessageId,
    conversation?.lastMessage,
    conversation?.messages?.length || 0,
  ];
  const compactProfile = (candidate) => [
    candidate?.id,
    candidate?.avatarUri,
    candidate?.isMatched,
    candidate?.distance,
    candidate?.status,
    toCachedTimestampMillis(candidate?.updatedAt),
  ];

  return JSON.stringify({
    profile: snapshot.profile,
    conversations: (snapshot.conversations || []).map(compactConversation),
    hiddenConversationIds: snapshot.hiddenConversationIds,
    availableProfiles: (snapshot.availableProfiles || []).map(compactProfile),
    incomingLikes: (snapshot.incomingLikes || []).map(compactProfile),
    outgoingLikes: (snapshot.outgoingLikes || []).map(compactProfile),
    appointments: (snapshot.appointments || []).map((appointment) => [
      appointment?.id,
      appointment?.status,
      toCachedTimestampMillis(appointment?.updatedAt),
      toCachedTimestampMillis(appointment?.createdAt),
    ]),
    campusSpots: (snapshot.campusSpots || []).map((spot) => [
      spot?.id,
      spot?.name,
      spot?.updatedAt,
    ]),
    selectedMeetup: snapshot.selectedMeetup,
    optimisticHiddenIds: snapshot.optimisticHiddenIds,
    blockedUserIds: snapshot.blockedUserIds,
    outgoingDecisions: snapshot.outgoingDecisions,
  });
}

// Strip an outgoing decision down to what the discovery filter needs.
function compactOutgoingDecisions(decisions) {
  if (!Array.isArray(decisions)) return [];
  const byTarget = new Map();
  decisions.forEach((decision) => {
    const toUserId = typeof decision?.toUserId === 'string' ? decision.toUserId : null;
    if (!toUserId) return;
    byTarget.set(toUserId, {
      toUserId,
      type: decision.type === 'skip' ? 'skip' : 'like',
      status: typeof decision.status === 'string' ? decision.status : 'pending',
    });
  });
  return [...byTarget.values()];
}

function areCompactDecisionListsEqual(first, second) {
  if (first === second) return true;
  if (!Array.isArray(first) || !Array.isArray(second) || first.length !== second.length) return false;
  return first.every((item, index) => {
    const other = second[index];
    return other && item.toUserId === other.toUserId && item.type === other.type && item.status === other.status;
  });
}

// Fallback used before the live decision listener responds: cached raw
// decisions win, hydrated likes fill in anything the cache does not know yet.
function mergeOutgoingDecisionFallback(cachedDecisions, likes) {
  const byTarget = new Map(cachedDecisions.map((decision) => [decision.toUserId, decision]));
  (Array.isArray(likes) ? likes : []).forEach((like) => {
    if (!like?.id || byTarget.has(like.id)) return;
    byTarget.set(like.id, { toUserId: like.id, type: 'like', status: like.status || 'pending' });
  });
  return [...byTarget.values()];
}

function isNearCoordinate(latA, lngA, latB, lngB, thresholdDeg = 0.002) {
  if (![latA, lngA, latB, lngB].every((value) => Number.isFinite(value))) return false;
  const dLat = latA - latB;
  const dLng = lngA - lngB;
  return (dLat * dLat + dLng * dLng) <= (thresholdDeg * thresholdDeg);
}

function locationRefreshKey(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return 'none';
  return `${lat.toFixed(3)},${lng.toFixed(3)}`;
}

function mergeDiscoveryProfiles(currentProfiles, nextProfiles) {
  const currentById = new Map((currentProfiles || []).map((item) => [item.id, item]));
  const merged = (nextProfiles || []).map((item) => {
    const previous = currentById.get(item.id);
    if (!previous) return item;
    // A later page can omit the photo that an earlier payload already had.
    const avatarUri = item.avatarUri || previous.avatarUri || null;
    const gallery = Array.isArray(item.gallery) && item.gallery.length
      ? item.gallery
      : (Array.isArray(previous.gallery) ? previous.gallery : item.gallery);
    const avatarRevision = item.avatarRevision ?? previous.avatarRevision;
    const rewindPriority = Number.isFinite(item.rewindPriority)
      ? item.rewindPriority
      : previous.rewindPriority;
    // Keep a previous distance only when the next payload omitted it.
    // Explicit null clears a stale value after a location refresh.
    const nextDistance = Number.isFinite(item.distance)
      ? item.distance
      : (Number.isFinite(previous.distance) ? previous.distance : null);
    return { ...item, avatarUri, gallery, avatarRevision, rewindPriority, distance: nextDistance };
  });
  const mergedIds = new Set(merged.map((item) => item.id));
  const restored = (currentProfiles || []).filter((item) => (
    item?.id
    && !mergedIds.has(item.id)
    && Number.isFinite(item.rewindPriority)
    && Date.now() - item.rewindPriority < 60000
  ));
  return restored.length ? [...restored, ...merged] : merged;
}

function applyPeerDistances(profiles, distances, maxDistance, fetchedIds = null) {
  const fetched = fetchedIds ? new Set(fetchedIds) : null;
  const nextProfiles = (profiles || []).map((item) => {
    const { distancePending, ...rest } = item;
    if (Number.isFinite(distances?.[item.id])) {
      return { ...rest, distance: distances[item.id] };
    }
    // Only a peer the server answered without a distance loses its old value.
    // Missing entries (rate limit, timeout, partial response) keep what we know.
    if (fetched?.has(item.id) && distances?.[item.id] === null) {
      return { ...rest, distance: null };
    }
    return { ...rest, distance: Number.isFinite(item.distance) ? item.distance : null };
  });
  return nextProfiles;
}

function clearDistancePending(profiles) {
  if (!(profiles || []).some((item) => item.distancePending)) return profiles;
  return profiles.map((item) => {
    if (!item.distancePending) return item;
    const { distancePending, ...rest } = item;
    return rest;
  });
}

function areDiscoveryProfileListsEqual(firstList, secondList) {
  if (firstList === secondList) return true;
  if (!Array.isArray(firstList) || !Array.isArray(secondList) || firstList.length !== secondList.length) return false;
  return firstList.every((firstProfile, index) => {
    const secondProfile = secondList[index];
    if (!secondProfile) return false;
    return firstProfile.id === secondProfile.id
      && firstProfile.name === secondProfile.name
      && firstProfile.nickname === secondProfile.nickname
      && firstProfile.age === secondProfile.age
      && firstProfile.faculty === secondProfile.faculty
      && firstProfile.year === secondProfile.year
      && firstProfile.activity === secondProfile.activity
      && firstProfile.activityLabel === secondProfile.activityLabel
      && firstProfile.bio === secondProfile.bio
      && firstProfile.gender === secondProfile.gender
      && firstProfile.skill === secondProfile.skill
      && firstProfile.pace === secondProfile.pace
      && firstProfile.availability === secondProfile.availability
      && firstProfile.avatarUri === secondProfile.avatarUri
      && toCachedTimestampMillis(firstProfile.avatarRevision) === toCachedTimestampMillis(secondProfile.avatarRevision)
      && JSON.stringify(firstProfile.gallery || []) === JSON.stringify(secondProfile.gallery || [])
      && JSON.stringify(firstProfile.favoriteTracks || []) === JSON.stringify(secondProfile.favoriteTracks || [])
      && firstProfile.isMatched === secondProfile.isMatched
      && firstProfile.distance === secondProfile.distance
      && firstProfile.rewindPriority === secondProfile.rewindPriority
      && Boolean(firstProfile.distancePending) === Boolean(secondProfile.distancePending)
      && firstProfile.decisionId === secondProfile.decisionId
      && firstProfile.status === secondProfile.status
      && firstProfile.likeMessage === secondProfile.likeMessage
      && toCachedTimestampMillis(firstProfile.updatedAt) === toCachedTimestampMillis(secondProfile.updatedAt);
  });
}

function applyCachedHistoryCutoff(conversation, currentUserId) {
  const mySettings = conversation?.participantSettings?.[currentUserId] || {};
  const historyClearedAt = mySettings.historyClearedAt || mySettings.hiddenAt;
  const cutoffMillis = toCachedTimestampMillis(historyClearedAt);
  if (!cutoffMillis) return conversation;

  const messages = (Array.isArray(conversation?.messages) ? conversation.messages : [])
    .filter((message) => toCachedTimestampMillis(message?.createdAt || message?.time) > cutoffMillis);
  const latestMessage = messages[messages.length - 1];
  const unreadCounts = { ...(conversation?.unreadCounts || {}) };
  if (!latestMessage) unreadCounts[currentUserId] = 0;

  return {
    ...conversation,
    messages,
    unreadCounts,
    lastMessage: latestMessage?.text || ENCRYPTED_PREVIEW,
    lastMessageSenderId: latestMessage?.senderId || null,
    lastMessageAt: latestMessage?.createdAt || null,
    lastMessageId: latestMessage?.id || null,
  };
}

function normalizeCachedConversation(conversation, currentUserId) {
  const cachedConversation = applyCachedHistoryCutoff(conversation, currentUserId);
  const cachedMessages = Array.isArray(cachedConversation?.messages) ? cachedConversation.messages : [];
  const hasLegacyPlaintext = cachedMessages.some((message) => !message?.encrypted && !message?.pendingSync)
    || (!cachedConversation?.encryption
      && !cachedConversation?.pendingSync
      && cachedConversation?.lastMessage
      && cachedConversation.lastMessage !== ENCRYPTED_PREVIEW);
  if (hasLegacyPlaintext) {
    return applyCachedHistoryCutoff({
      ...cachedConversation,
      messages: cachedMessages.filter((message) => message?.pendingSync),
      lastMessage: E2EE_PENDING_PREVIEW,
      encryptionPending: true,
    }, currentUserId);
  }
  const participantProfiles = Object.fromEntries(
    Object.entries(cachedConversation?.participantProfiles || {}).map(([userId, participantProfile]) => [
      userId,
      normalizeProfileRecord(userId, participantProfile),
    ])
  );
  const otherUserId = cachedConversation?.profileId
    || cachedConversation?.participants?.find((participantId) => participantId !== currentUserId);
  const otherProfile = otherUserId ? participantProfiles[otherUserId] : null;
  if (!otherProfile) return cachedConversation;
  return applyCachedHistoryCutoff({
    ...cachedConversation,
    participantProfiles,
    name: cachedConversation.name || otherProfile.name || 'ผู้ใช้ CampusMate',
    avatar: cachedConversation.avatar ?? otherProfile.avatar,
    avatarColor: cachedConversation.avatarColor ?? otherProfile.avatarColor,
    avatarUri: cachedConversation.avatarUri ?? otherProfile.avatarUri,
    subtitle: cachedConversation.subtitle || [otherProfile.faculty, otherProfile.year].filter(Boolean).join(' · '),
  }, currentUserId);
}

function createClientMessageId() {
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildOptimisticConversation(userId, currentProfile, candidate) {
  const participantIds = [userId, candidate.id].sort();
  return {
    id: `c-${participantIds.join('-')}`,
    participants: participantIds,
    participantProfiles: {
      [userId]: currentProfile,
      [candidate.id]: candidate,
    },
    profileId: candidate.id,
    name: candidate.nickname || candidate.name || 'ผู้ใช้ CampusMate',
    avatar: candidate.avatar,
    avatarColor: candidate.avatarColor,
    avatarUri: candidate.avatarUri,
    subtitle: [candidate.faculty, candidate.year].filter(Boolean).join(' · '),
    unreadCounts: { [userId]: 0, [candidate.id]: 0 },
    lastMessage: 'เริ่มบทสนทนาได้เลย',
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    pendingSync: true,
  };
}

async function persistProfileToFirestore(userId, profileData) {
  const nextProfile = { ...profileData };
  if (
    nextProfile.avatarUri
    && (nextProfile.avatarUri.startsWith('data:image') || nextProfile.avatarUri.startsWith('file:'))
  ) {
    // Even a queued legacy save must never overwrite the bytes behind the
    // currently published mutable avatar URL before a server write is checked.
    nextProfile.avatarUri = await uploadGalleryImage(nextProfile.avatarUri, userId);
    nextProfile.avatarRevision = Date.now();
  }
  if (Array.isArray(nextProfile.gallery)) {
    const gallery = nextProfile.gallery.filter((uri) => typeof uri === 'string' && uri).slice(0, MAX_GALLERY_PHOTOS);
    const uploadedGallery = new Array(gallery.length);
    let position = 0;
    const uploadNext = async () => {
      while (position < gallery.length) {
        const index = position++;
        const uri = gallery[index];
        uploadedGallery[index] = /^(data:image|file:|content:|ph:)/.test(uri)
          ? await uploadGalleryImage(uri, userId) : uri;
      }
    };
    await Promise.all([uploadNext(), uploadNext()]);
    nextProfile.gallery = uploadedGallery.filter(Boolean);
  }
  const saved = await createUserProfile(userId, nextProfile);
  return { ...nextProfile, avatarRevision: saved?.avatarRevision ?? nextProfile.avatarRevision ?? 0 };
}

async function persistLikeResponse(userId, currentProfile, candidate, response) {
  if (secureDiscoveryConfigured()) {
    if (response === 'reject' && candidate.status === 'accepted') {
      return secureDiscoveryCall('unmatchProfile', { targetUserId: candidate.id });
    }
    const result = await respondToSecureLike(candidate.id, response);
    if (response === 'accept') return createConversation(userId, currentProfile, candidate);
    return result;
  }
  const decisionId = candidate.decisionId || `${candidate.id}_${userId}`;
  if (response === 'accept') {
    // 1. Await updating incoming like decision to 'accepted' first so Firestore security
    //    rules pass acceptedLike(candidate.id, userId) for subsequent operations.
    await respondToDecision(decisionId, userId, 'accepted', candidate.id);

    // 2. Await saving reciprocal decision from current user with status 'accepted'.
    await saveDecision(userId, candidate.id, 'like', '', 'accepted');

    // 3. Create conversation document between both users and return its ID.
    const conversationId = await createConversation(userId, currentProfile, candidate);
    return conversationId;
  }

  const skipStatus = candidate.status === 'accepted' ? 'removed' : 'pending';
  const conversationId = `c-${[userId, candidate.id].sort().join('-')}`;
  // Reject the incoming request before writing our skip decision. Running
  // these in parallel can make saveDecision observe a still-pending like,
  // attempt an accepted reciprocal write, and be rejected by Firestore rules.
  await respondToDecision(decisionId, userId, 'rejected', candidate.id);
  await saveDecision(userId, candidate.id, 'skip', '', skipStatus);
  if (candidate.status === 'accepted') await hideConversation(conversationId, userId);
}

async function executeQueuedOperation(operation) {
  const { payload = {}, type, userId } = operation;
  switch (type) {
    case 'saveProfile':
      return persistProfileToFirestore(userId, payload.profile);
    case 'updateMeetup':
      return updateUserMeetup(userId, payload.meetup, payload.privacy);
    case 'saveMatchingPreferences':
      return updateUserMatchingPreferences(userId, payload.matchingPreferences);
    case 'saveLocationEnabled':
      return updateUserLocationEnabled(userId, payload.locationEnabled);
    case 'saveDecision':
      return saveDecision(userId, payload.otherUserId, payload.decisionType, payload.likeMessage, payload.status, operation.id);
    case 'matchProfile': {
      const result = await saveDecision(userId, payload.candidate.id, 'like', payload.likeMessage || '', 'pending', operation.id);
      if (result?.matched) await createConversation(userId, payload.profile, payload.candidate);
      return result;
    }
    case 'respondToLike':
      return persistLikeResponse(userId, payload.profile, payload.candidate, payload.response);
    case 'cancelOutgoingLike':
      return cancelOutgoingLike(userId, payload.otherUserId, payload.decisionId);
    case 'unmatchUser':
      return unmatchUser(userId, payload.otherUserId);
    case 'resetMatching': {
      if (secureDiscoveryConfigured()) return rewindSecureDiscoveryAction();
      const { db } = requireFirebase();
      const outgoingQuery = query(collection(db, 'decisions'), where('fromUserId', '==', userId));
      const snapshot = await getDocs(outgoingQuery);
      return Promise.all(snapshot.docs.map((decisionDoc) => deleteDoc(decisionDoc.ref).catch((err) => {
        console.warn('[queue resetMatching] deleteDoc error:', decisionDoc.id, err?.message || err);
      })));
    }
    case 'resetSkippedDecisions':
      return resetSkippedDecisions(userId);
    case 'createConversation':
      return createConversation(userId, payload.profile, payload.candidate);
    case 'sendMessage':
      return updateConversationMessage(payload.conversationId, userId, payload.text, payload.options);
    case 'sendGroupMessage':
      return writeQueuedGroupMessage(payload, userId);
    case 'markConversationAsRead':
      return markConversationAsRead(payload.conversationId, userId);
    case 'toggleMeetupAcceptance':
      return toggleMeetupAcceptance(payload.conversationId, userId, payload.hostUserId, payload.spotName, payload.options);
    case 'cancelAppointment':
      return cancelAppointment(payload.appointmentId, userId);
    case 'updateChatSettings':
      return updateChatSettings(payload.conversationId, userId, payload.settings);
    case 'unsendMessage':
      return unsendMessage(payload.conversationId, payload.messageId, userId);
    case 'editMessage':
      return editMessage(payload.conversationId, payload.messageId, userId, payload.newText);
    case 'deleteMessageForUser':
      return deleteMessageForUser(payload.conversationId, payload.messageId, userId);
    case 'reactToMessage':
      return reactToMessage(payload.conversationId, payload.messageId, userId, payload.emoji, payload.desiredReaction);
    default:
      throw Object.assign(new Error(`Unknown offline operation: ${type}`), { code: 'invalid-argument' });
  }
}

/**
 * แปลง date string (YYYY-MM-DD) เป็นข้อความภาษาไทย เช่น "จ. 1 ก.ย."
 */
function formatScheduleDate(dateStr) {
  if (!dateStr) return 'ยังไม่ได้เลือกวัน';
  const date = new Date(dateStr + 'T00:00:00');
  const days = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${days[date.getDay()]} ${date.getDate()} ${months[date.getMonth()]}`;
}

function withScheduleTimestamp(schedule) {
  if (!schedule || !schedule.date) return schedule;
  const existing = schedule.scheduledFor;
  if (existing instanceof Date && !Number.isNaN(existing.getTime())) return schedule;
  if (existing && typeof existing.toMillis === 'function') return schedule;

  const dateParts = String(schedule.date).split('-').map(Number);
  const timeParts = String(schedule.startTime || '00:00').split(':').map(Number);
  if (dateParts.length !== 3 || dateParts.some((value) => !Number.isFinite(value))) return schedule;
  const [year, month, day] = dateParts;
  const hour = Number.isFinite(timeParts[0]) ? timeParts[0] : 0;
  const minute = Number.isFinite(timeParts[1]) ? timeParts[1] : 0;
  const scheduledFor = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (Number.isNaN(scheduledFor.getTime())) return schedule;
  return { ...schedule, scheduledFor };
}

export function AppProvider({ children }) {
  const { user, isReady } = useAuth();
  const { preferences } = usePreferences();
  const membership = useMembership();
  // Plan gates (src/data/plans.js). While the entitlement is loading nothing paid is unlocked.
  const membershipLoading = membership.status === 'loading';
  const canAdvancedFilters = membership.can(FEATURE_ADVANCED_FILTERS);
  const canSeeIncomingLikes = membership.can(FEATURE_INCOMING_LIKE_PROFILES);
  const previousMembership = useRef({ uid: user?.id, plus: canSeeIncomingLikes });
  const [profile, setProfile] = useState(() => {
    const cached = getFastBootMemory();
    return cached?.profile || null;
  });
  const profileRef = useRef(profile);
  profileRef.current = profile;
  useEffect(() => {
    const email = (profile?.email || user?.email || '').toLowerCase().trim();
    const override = getAdminModeOverride(profile, user, email);
    const explicitlyUserMode = override === false || profile?.isAdmin === false || profile?.role === 'user';
    if (membership?.isAdmin && profile && !explicitlyUserMode && (!profile.isAdmin || profile.role !== 'admin')) {
      setProfile((prev) => (prev ? withProfileDefaults({ ...prev, isAdmin: true, role: 'admin' }, user) : prev));
    }
  }, [membership?.isAdmin, profile?.isAdmin, profile?.role, user]);
  const ownPhotoCommitRef = useRef({ userId: null, avatarUri: null, avatarRevision: 0 });
  const discoveryFilterFingerprint = secureDiscoveryConfigured()
    ? JSON.stringify(toServerDiscoveryFilters(profile?.matchingPreferences, profile, canAdvancedFilters)) : '';
  const [profileLoading, setProfileLoading] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [conversationInbox, setConversationInbox] = useState({ userId: null, ready: false, error: null });
  useEffect(() => {
    if (!user?.id || !isReady) return;
    // Imported on demand: this module pulls in the image picker, the image
    // manipulator and Firebase Storage, none of which are needed to boot.
    const resume = async () => {
      if (AppState.currentState !== 'active') return;
      try {
        const { resumeVideoUpgrades } = await import('../services/videoUpgradeService');
        await resumeVideoUpgrades(user.id);
      } catch (error) {
        console.warn('[AppContext] resumeVideoUpgrades failed:', error?.message || error);
      }
    };
    const initialDelay = setTimeout(() => { void resume(); }, 4000);
    const timer = setInterval(() => { void resume(); }, 60000);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void resume(); });
    return () => { clearTimeout(initialDelay); clearInterval(timer); sub.remove(); };
  }, [user?.id]);

  const [hiddenConversationIds, setHiddenConversationIds] = useState([]);
  const [availableProfiles, setAvailableProfiles] = useState([]);
  const [isDiscoveryReady, setIsDiscoveryReady] = useState(false);
  // Last discovery feed failure (null while healthy). Lets Home show retry instead of an endless skeleton.
  const [discoveryError, setDiscoveryError] = useState(null);
  const [discoveryNextRecycleAt, setDiscoveryNextRecycleAt] = useState(null);
  const [discoveryRecycledProfileIds, setDiscoveryRecycledProfileIds] = useState([]);
  useEffect(() => {
    if (!discoveryRecycledProfileIds.length) return;
    // Reconcile outgoing decisions too: their old skip snapshot would otherwise
    // keep the newly returned photos hidden until the next periodic poll.
    void refreshSecureDiscovery();
  }, [discoveryRecycledProfileIds]);
  const [discoveryRetryKey, setDiscoveryRetryKey] = useState(0);
  const [campusSpots, setCampusSpots] = useState([]);
  // From listSpots: the user's campus (null when their university has none
  // yet) and every campus of their university. Undefined until the server
  // says, or on the legacy backend, where every place is shown as before.
  const [campusScope, setCampusScope] = useState({ campus: undefined, campuses: [] });
  const [incomingLikes, setIncomingLikes] = useState([]);
  const [serverPendingLikeCount, setServerPendingLikeCount] = useState(0);
  const [discoveryActionCount, setDiscoveryActionCount] = useState(0);
  const [outgoingLikes, setOutgoingLikes] = useState([]);
  const [blockedUserIds, setBlockedUserIds] = useState([]);
  const [decisionSnapshots, setDecisionSnapshots] = useState(null);
  const decisionSubscriptionRef = useRef(null);
  // Compact copy of the last known outgoing decisions (toUserId/type/status)
  // restored from the offline snapshot. Until the live decision listener
  // answers, the discovery filter would otherwise only know about likes that
  // happen to have a hydrated profile, so profiles that were already skipped
  // or liked could flash back in on cold start.
  const [cachedOutgoingDecisions, setCachedOutgoingDecisions] = useState([]);
  const [decisionProfiles, setDecisionProfiles] = useState([]);
  useEffect(() => {
    const previous = previousMembership.current;
    const accountChanged = Boolean(previous.uid && previous.uid !== user?.id);
    // Wait for the entitlement: a loading state is not a downgrade.
    if (membershipLoading && !accountChanged) return;
    if (secureDiscoveryConfigured() && ((previous.plus && !canSeeIncomingLikes) || accountChanged)) {
      void clearPrivateImageCaches().catch(() => {});
    }
    previousMembership.current = { uid: user?.id, plus: canSeeIncomingLikes };
    if (!secureDiscoveryConfigured() || canSeeIncomingLikes) return;
    setIncomingLikes((current) => current.filter((item) => item.status === 'accepted'));
    setDecisionSnapshots((current) => current ? { ...current, incomingDecisions: current.incomingDecisions.filter((item) => item.status === 'accepted') } : null);
    setDecisionProfiles([]);
  }, [canSeeIncomingLikes, membershipLoading, user?.id]);
  const [appointments, setAppointments] = useState([]);
  const [selectedMeetup, setSelectedMeetup] = useState(null);
  const [dataError, setDataError] = useState(null);
  // Last time the backend itself failed (5xx/timeout) while the device was online.
  const [serverTroubleAt, setServerTroubleAt] = useState(0);
  const [serverTrouble, setServerTrouble] = useState(false);
  const noteServerTrouble = (error) => {
    if (isServerTroubleError(error)) setServerTroubleAt(Date.now());
  };
  const handleUnauthenticatedSession = useCallback((error) => {
    if (!error || !user?.id) return;
    if (isUnauthenticatedError(error)) {
      console.warn('[AppContext] Session is unauthenticated on server; resetting state and clearing session:', error?.message || error?.code);
      setDataError(null);
      void signOutUser().catch(() => {});
    }
  }, [user?.id]);
  const [decisionsError, setDecisionsError] = useState(null);
  const [retryKey, setRetryKey] = useState(0);
  const [conversationRetryKey, setConversationRetryKey] = useState(0);
  const [optimisticHiddenIds, setOptimisticHiddenIds] = useState([]);
  const [isOnline, setIsOnline] = useState(true);
  const [networkReady, setNetworkReady] = useState(false);
  const [cacheHydratedUserId, setCacheHydratedUserId] = useState(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const pendingSyncCountRef = useRef(0);
  pendingSyncCountRef.current = pendingSyncCount;
  const activeUserIdRef = useRef(user?.id);
  activeUserIdRef.current = user?.id;
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [lastSyncError, setLastSyncError] = useState(null);
  const [consentDismissed, setConsentDismissed] = useState(false);
  const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);
  const previousOnlineRef = useRef(true);
  const networkReadyRef = useRef(false);
  const latestPublicProfileRef = useRef(null);
  const flushingQueueRef = useRef(false);
  const encryptionProfileFingerprintRef = useRef('');
  const offlineSnapshotSignatureRef = useRef('');
  const matchedConversationSyncRef = useRef(new Set());
  const appointmentRepairRef = useRef(new Set());
  const discoverySubscriptionRef = useRef(null);
  const discoveryProfileFetchesRef = useRef(new Set());
  const discoveryAutoLoadRef = useRef(0);
  const liveDiscoveryReadyRef = useRef(false);
  const fastBootFeedSigRef = useRef('');
  const previousUserIdRef = useRef(null);
  const accountDeletedRef = useRef(false);

  const updateHiddenConversations = useCallback((nextIdsOrUpdater) => {
    setHiddenConversationIds((prev) => {
      const next = typeof nextIdsOrUpdater === 'function' ? nextIdsOrUpdater(prev) : nextIdsOrUpdater;
      if (user?.id) {
        AsyncStorage.setItem(`@campusmate:hidden_conversations:${user.id}`, JSON.stringify(next)).catch(() => {});
      }
      return next;
    });
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    const updateNetworkState = (state) => {
      if (!active) return;
      // On mobile networks (5G/4G) and Android emulators, NetInfo's reachability
      // probe (generate_204) often fails or times out, falsely reporting
      // isInternetReachable: false even with active data connection.
      // Treat the device as online whenever isConnected is true.
      const nextOnline = state.isConnected !== false && (Boolean(state.isConnected) || state.isInternetReachable !== false);
      if (networkReadyRef.current && !previousOnlineRef.current && nextOnline) {
        setRetryKey((current) => current + 1);
        showInAppNotification({
          title: 'เชื่อมต่อแล้ว',
          message: 'กลับมาเชื่อมต่ออินเทอร์เน็ตแล้ว',
          tone: 'success',
          icon: 'wifi',
        });
      } else if (networkReadyRef.current && previousOnlineRef.current && !nextOnline) {
        showInAppNotification({
          title: 'ขาดการเชื่อมต่อ',
          message: 'คุณกำลังใช้งานในโหมดออฟไลน์',
          tone: 'warning',
          icon: 'wifi.slash',
        });
      }
      previousOnlineRef.current = nextOnline;
      networkReadyRef.current = true;
      setIsOnline(nextOnline);
      setNetworkReady(true);
    };
    const unsubscribe = NetInfo.addEventListener(updateNetworkState);
    NetInfo.fetch().then(updateNetworkState).catch(() => setNetworkReady(true));
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!user?.id || !isReady) {
      ownPhotoCommitRef.current = { userId: null, avatarUri: null, avatarRevision: 0 };
      previousUserIdRef.current = null;
      liveDiscoveryReadyRef.current = false;
      setIsDiscoveryReady(false);
      fastBootFeedSigRef.current = '';
      setCacheHydratedUserId(null);
      setPendingSyncCount(0);
      setProfile(null);
      setConversations([]);
      setHiddenConversationIds([]);
      setAvailableProfiles([]);
      setIncomingLikes([]);
      setOutgoingLikes([]);
      setDecisionSnapshots(null);
      setDecisionsError(null);
      setCachedOutgoingDecisions([]);
      setDecisionProfiles([]);
      setAppointments([]);
      setCampusSpots([]);
      setSelectedMeetup(null);
      setOptimisticHiddenIds([]);
      setBlockedUserIds([]);
      setDataError(null);
      return undefined;
    }

    const userId = user.id;
    const isUserSwitch = previousUserIdRef.current && previousUserIdRef.current !== userId;
    previousUserIdRef.current = userId;
    if (ownPhotoCommitRef.current.userId !== userId) {
      ownPhotoCommitRef.current = { userId, avatarUri: null, avatarRevision: 0 };
    }
    void AsyncStorage.getItem(`${ADMIN_MODE_STORAGE_PREFIX}${userId}`).then((savedMode) => {
      if (!active) return;
      if (savedMode === 'admin' || savedMode === 'user') {
        const nextAdmin = savedMode === 'admin';
        rememberAdminModeOverride(userId, user.email, nextAdmin);
        setProfile((prev) => (prev ? withProfileDefaults({
          ...prev,
          isAdmin: nextAdmin,
          role: nextAdmin ? 'admin' : 'user',
        }, user) : prev));
      }
    }).catch(() => {});

    matchedConversationSyncRef.current.clear();
    discoveryProfileFetchesRef.current.clear();
    discoveryAutoLoadRef.current = 0;
    liveDiscoveryReadyRef.current = false;
    setIsDiscoveryReady(false);
    setCacheHydratedUserId(null);

    const fastBoot = getFastBootMemory();
    const fastProfile = fastBoot?.profile?.id === userId ? withProfileDefaults(fastBoot.profile) : null;

    setProfile((current) => {
      if (current?.id === userId) return current;
      if (fastProfile) return fastProfile;
      return null;
    });

    if (isUserSwitch) {
      setConversations([]);
      setHiddenConversationIds([]);
      setRemovedUserIds(new Set());
      setAvailableProfiles([]);
      setIncomingLikes([]);
      setOutgoingLikes([]);
      setDecisionSnapshots(null);
      setCachedOutgoingDecisions([]);
      setDecisionProfiles([]);
      setAppointments([]);
      setCampusSpots([]);
      setSelectedMeetup(null);
      setOptimisticHiddenIds([]);
      setBlockedUserIds([]);
    }

    void getBlockedUserIds(userId)
      .then((blockedIds) => {
        if (active && Array.isArray(blockedIds)) setBlockedUserIds(blockedIds);
      })
      .catch(() => {});

    Promise.all([
      loadOfflineSnapshot(userId),
      getOfflineQueueCount(userId),
      AsyncStorage.getItem(`@campusmate:hidden_conversations:${userId}`).catch(() => null),
      AsyncStorage.getItem(`@campusmate:removed_user_ids:${userId}`).catch(() => null),
    ])
      .then(([snapshot, queueCount, rawHidden, rawRemoved]) => {
        if (!active) return;
        let storedHidden = [];
        if (rawHidden) {
          try {
            const parsed = JSON.parse(rawHidden);
            if (Array.isArray(parsed)) storedHidden = parsed;
          } catch (_) {}
        }
        let storedRemoved = [];
        if (rawRemoved) {
          try {
            const parsed = JSON.parse(rawRemoved);
            if (Array.isArray(parsed)) storedRemoved = parsed;
          } catch (_) {}
        }
        if (storedRemoved.length > 0) {
          setRemovedUserIds((current) => new Set([...current, ...storedRemoved]));
        }
        const storedRemovedSet = new Set(storedRemoved);
        if (snapshot) {
          const cachedProfile = snapshot.profile ? withProfileDefaults(snapshot.profile) : null;
          if (cachedProfile) {
            setProfile(cachedProfile);
            saveFastBootData({ profile: cachedProfile });
          }
          setConversations(
            Array.isArray(snapshot.conversations)
              ? snapshot.conversations
                .map((item) => normalizeCachedConversation(item, userId))
                .filter((conv) => {
                  const otherId = conv?.profileId || conv?.participants?.find((p) => p !== userId);
                  return !otherId || !storedRemovedSet.has(otherId);
                })
              : []
          );
          const snapshotHidden = Array.isArray(snapshot.hiddenConversationIds) ? snapshot.hiddenConversationIds : [];
          const combinedHidden = Array.from(new Set([...storedHidden, ...snapshotHidden]));
          setHiddenConversationIds(combinedHidden);
          setIncomingLikes(
            Array.isArray(snapshot.incomingLikes)
              ? snapshot.incomingLikes
                .map((item) => normalizeProfileRecord(item?.id, item))
                .filter((item) => Boolean(item?.id) && !storedRemovedSet.has(item.id))
                .filter((item) => !secureDiscoveryConfigured() || item.status === 'accepted')
              : []
          );
          setAppointments(Array.isArray(snapshot.appointments) ? snapshot.appointments : []);
          setCampusSpots(Array.isArray(snapshot.campusSpots) ? snapshot.campusSpots : []);
          setSelectedMeetup(snapshot.selectedMeetup || cachedProfile?.meetup || null);
          setOptimisticHiddenIds(Array.isArray(snapshot.optimisticHiddenIds) ? snapshot.optimisticHiddenIds : []);
          setCachedOutgoingDecisions(compactOutgoingDecisions(snapshot.outgoingDecisions));
          if (Array.isArray(snapshot.blockedUserIds) && snapshot.blockedUserIds.length) {
            setBlockedUserIds((current) => (current.length ? current : snapshot.blockedUserIds));
          }
          setLastSyncedAt(snapshot.cachedAt || null);
        } else {
          setHiddenConversationIds(storedHidden);
        }
        setPendingSyncCount(queueCount);
      })
      .catch((error) => console.warn('[Offline] Cache hydration failed:', error))
      .finally(() => {
        if (active) setCacheHydratedUserId(userId);
      });

    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    let backgroundProfileTask = null;
    let stopLiveProfile = () => {};

    if (!user?.id || !isReady) {
      discoveryProfileFetchesRef.current.clear();
      discoveryAutoLoadRef.current = 0;
      setProfile(null);
      setProfileLoading(false);
      setConversations([]);
      setAvailableProfiles([]);
      setIncomingLikes([]);
      setOutgoingLikes([]);
      setDecisionSnapshots(null);
      setCachedOutgoingDecisions([]);
      setDecisionProfiles([]);
      setAppointments([]);
      setCampusSpots([]);
      setBlockedUserIds([]);
      setDataError(null);
      return undefined;
    }

    if (cacheHydratedUserId !== user.id) return undefined;
    if (!isOnline) {
      setProfileLoading(false);
      setDataError(null);
      return undefined;
    }

    if (!profile) setProfileLoading(true);
    setDataError(null);
    runWithTimeout(
      () => getUserProfile(user.id),
      PROFILE_BOOTSTRAP_TIMEOUT_MS,
      'โหลดข้อมูลโปรไฟล์ไม่เสร็จภายในเวลาที่กำหนด'
    )
      .then(async (storedProfile) => {
        if (!active) return;

        if (storedProfile) {
          const pending = await getOfflineQueue(user.id);
          if (!active) return;
          const defaults = withProfileDefaults(mergePendingOwnProfile(storedProfile, pending));
          saveFastBootData({ profile: defaults });
          if (defaults.meetup) {
            setSelectedMeetup(defaults.meetup);
          }
          saveAccount({
            id: user.id,
            email: user.email || defaults.email,
            displayName: defaults.nickname || defaults.name || user.displayName,
            photoURL: defaults.avatarUri || defaults.photos?.[0] || user.photoURL,
            avatarUri: defaults.avatarUri || defaults.photos?.[0] || user.photoURL,
            avatarColor: defaults.avatarColor || null,
            faculty: defaults.faculty || '',
            updatedAt: defaults.updatedAt,
          });
          // Older releases could update `users/{uid}` without refreshing the
          // public projection. Repair the owner-selected fields once so other
          // devices stop receiving an image-only/stale profile.
          setProfile(defaults);
          const currentEmail = (user.email || defaults.email || '').toLowerCase().trim();
          const isSuperUser = currentEmail === '6710210317@psu.ac.th';
          const isAdminUser = isSuperUser || defaults.isAdmin === true || defaults.role === 'admin';
          // Badges are server-owned on the native backend (admin console).
          if (!RUST_BACKEND && isAdminUser && (storedProfile?.isFaceVerified !== true || storedProfile?.isDiscoverable !== true)) {
            try {
              const targetDb = db || requireFirebase()?.db;
              if (targetDb && user?.id) {
                void updateDoc(doc(targetDb, 'profiles', user.id), {
                  isFaceVerified: true,
                  faceMatchScore: 100,
                  faceVerificationStatus: 'verified',
                  isDiscoverable: true,
                }).catch(() => {});
                void updateDoc(doc(targetDb, 'users', user.id), {
                  isFaceVerified: true,
                  faceMatchScore: 100,
                  faceVerificationStatus: 'verified',
                }).catch(() => {});
              }
            } catch (syncErr) {
              console.warn('[AppContext] Admin sync skipped:', syncErr?.message || syncErr);
            }
          }
          backgroundProfileTask = scheduleDeferredTask(() => {
            if (!active) return;
            if (!pending.length) void ensurePublicProfileProjection(user.id, defaults);
          });
          return;
        }

        // Account was just deleted — do not resurrect the profile. The
        // sign-out that follows will clear the user state entirely.
        if (accountDeletedRef.current) {
          if (active) setProfileLoading(false);
          return;
        }

        if (!isCampusEmail(user.email) && isLikelyNewFirebaseUser(user)) {
          if (active) setProfileLoading(false);
          return;
        }

        const newProfile = withProfileDefaults({
          id: user.id,
          email: user.email || '',
          name: user.displayName || '',
          nickname: '',
          avatarUri: user.photoURL || '',
          bio: '',
          isDiscoverable: true,
          isNewUser: true,
          notificationsEnabled: true,
          locationEnabled: true,
        });
        if (active) setProfile(newProfile);
        void createUserProfile(user.id, newProfile, { onlyIfMissing: true })
          .then((saved) => { if (active && saved) setProfile(withProfileDefaults(saved)); })
          .catch((error) => {
            console.warn('[AppContext] Background profile setup failed:', error?.message || error);
          });
      })
      .catch((error) => {
        if (!active) return;
        noteServerTrouble(error);
        if (isUnauthenticatedError(error)) {
          handleUnauthenticatedSession(error);
        } else if (!profile && !isAuthActionRequiredError(error)) {
          setDataError(error);
        } else if (!isRetryableNetworkError(error)) {
          console.warn('[AppContext] Profile refresh failed:', error);
        }
      })
      .finally(() => {
        if (!active) return;
        setProfileLoading(false);
        // Attach after bootstrap so a late one-off read cannot overwrite the
        // live record. onSnapshot supplies the latest record on attachment.
        stopLiveProfile = subscribeToOwnProfileUpdates(user.id, (serverProfile) => {
          const next = withProfileDefaults(serverProfile);
          const committed = ownPhotoCommitRef.current;
          const incomingRevision = Number(next.avatarRevision);
          const committedRevision = Number(committed.avatarRevision);
          const stalePhotoSnapshot = committed.userId === user.id
            && committed.avatarUri
            && Number.isFinite(committedRevision)
            && committedRevision > 0
            && (!Number.isFinite(incomingRevision) || incomingRevision < committedRevision)
            && !sameProfilePhoto(next.avatarUri, committed.avatarUri);
          if (stalePhotoSnapshot) return;
          setProfile(next);
          setSelectedMeetup(next.meetup || null);
        }, (error) => {
          console.warn('[Profile] Live refresh failed:', error?.code);
        }, () => active && activeUserIdRef.current === user.id);
      });

    return () => {
      active = false;
      stopLiveProfile();
      backgroundProfileTask?.cancel?.();
    };
  }, [cacheHydratedUserId, isOnline, retryKey, user?.displayName, user?.email, user?.id]);

  // Shared profiles state — paged discovery listeners feed available profiles;
  // decision-only profiles are hydrated separately when needed.
  const [sharedProfiles, setSharedProfiles] = useState([]);
  const [rewoundProfiles, setRewoundProfiles] = useState([]);
  const rewindBusyRef = useRef(false);
  useEffect(() => { setRewoundProfiles([]); }, [user?.id]);
  useEffect(() => {
    if (!Array.isArray(decisionSnapshots?.rewoundProfiles)) return;
    const incoming = decisionSnapshots.rewoundProfiles;
    setRewoundProfiles((current) => {
      const incomingIds = new Set(incoming.map((item) => item.id));
        const kept = current.filter((item) => (
          !incomingIds.has(item.id) && Date.now() - (item.rewindPriority || 0) < 60000
        ));
        const merged = incoming.map((item) => {
          const local = current.find((entry) => entry.id === item.id);
          const withPriority = local && Number.isFinite(local.rewindPriority) && !Number.isFinite(item.rewindPriority)
            ? { ...item, rewindPriority: local.rewindPriority }
            : item;
          return mergeDiscoveryPhoto(local, withPriority);
        });
      return [...kept, ...merged];
    });
    const restoredIds = new Set(incoming.map(item => item.id));
    setOptimisticHiddenIds(current => current.filter(id => !restoredIds.has(id)));
  }, [decisionSnapshots?.rewoundProfiles]);
  const rewoundIds = rewoundProfiles.map(item => item.id).sort().join('|');
  useEffect(() => {
    if (!user?.id || !rewoundIds) return undefined;
    const stops = rewoundIds.split('|').map(id => subscribeSecureProfile(id, fresh => {
      setRewoundProfiles(current => fresh
        ? current.map(item => item.id === id ? mergeDiscoveryPhoto(item, { ...fresh, rewindPriority: item.rewindPriority }) : item)
        : current.filter(item => item.id !== id || Date.now() - (item.rewindPriority || 0) < 60000));
    }));
    return () => stops.forEach(stop => stop());
  }, [rewoundIds, user?.id]);
  const [hasMoreDiscoveryProfiles, setHasMoreDiscoveryProfiles] = useState(false);
  const [isLoadingMoreDiscoveryProfiles, setIsLoadingMoreDiscoveryProfiles] = useState(false);
  const decisionProfilesById = useMemo(
    () => new Map(decisionProfiles.map((item) => [item.id, item])),
    [decisionProfiles]
  );
  const decisionProfileRecords = useMemo(() => {
    const profilesById = new Map(sharedProfiles.map((item) => [item.id, item]));
    decisionProfiles.forEach((item) => {
      profilesById.set(item.id, mergeProfileRecords(profilesById.get(item.id), item));
    });
    return [...profilesById.values()];
  }, [decisionProfiles, sharedProfiles]);
  const decisionProfileRecordsRef = useRef(decisionProfileRecords);
  decisionProfileRecordsRef.current = decisionProfileRecords;
  const [removedUserIds, setRemovedUserIds] = useState(() => new Set());
  const sharedProfilesById = useMemo(
    () => new Map(sharedProfiles.map((item) => [item.id, item])),
    [sharedProfiles]
  );
  const availableProfilesById = useMemo(
    () => new Map(availableProfiles.map((item) => [item.id, item])),
    [availableProfiles]
  );

  const loadMoreDiscoveryProfiles = useCallback(async () => {
    const loadMore = discoverySubscriptionRef.current?.loadMore;
    if (typeof loadMore !== 'function') return false;
    return loadMore();
  }, []);
  const liveConversations = useMemo(() => {
    if (!sharedProfiles.length || !conversations.length) return conversations;
    return conversations.map((conversation) => {
      const otherUserId = conversation.profileId
        || conversation.participants?.find((participantId) => participantId !== user?.id);
      return mergeConversationWithLiveProfile(
        conversation,
        sharedProfilesById.get(otherUserId),
        user?.id
      );
    });
  }, [conversations, sharedProfiles.length, sharedProfilesById, user?.id]);

  const hiddenConversationIdSet = useMemo(
    () => new Set(hiddenConversationIds),
    [hiddenConversationIds]
  );
  const activeConversations = useMemo(() => {
    return liveConversations.filter((conversation) => {
      if (conversation.isHidden || isRoomClosed(conversation)) return false;
      if (hiddenConversationIdSet.has(conversation.id)) return false;
      const mySettings = conversation.participantSettings?.[user?.id];
      if (mySettings?.isHidden) return false;
      const otherUserId = conversation.profileId
        || conversation.participants?.find((participantId) => participantId !== user?.id);
      if (otherUserId && removedUserIds.has(otherUserId)) return false;
      if (otherUserId && blockedUserIds.includes(otherUserId)) return false;
      return true;
    });
  }, [blockedUserIds, hiddenConversationIdSet, liveConversations, removedUserIds, user?.id]);

  const hasPendingEncryptionConversation = useMemo(
    () => activeConversations.some((conversation) => conversation.encryptionPending),
    [activeConversations]
  );

  const pendingEncryptionProfileIds = useMemo(() => {
    if (!hasPendingEncryptionConversation) return new Set();
    const profileIds = new Set();
    activeConversations.forEach((conversation) => {
      if (!conversation.encryptionPending) return;
      (conversation.participants || []).forEach((participantId) => profileIds.add(participantId));
    });
    return profileIds;
  }, [activeConversations, hasPendingEncryptionConversation]);

  const encryptionProfileFingerprint = useMemo(() => (
    hasPendingEncryptionConversation
      ? JSON.stringify(
          sharedProfiles
            .filter((item) => pendingEncryptionProfileIds.has(item.id))
            .map((item) => [
              item.id,
              Object.entries(getEncryptionDevices(item))
                .sort(([firstId], [secondId]) => firstId.localeCompare(secondId)),
            ])
            .sort(([firstId], [secondId]) => String(firstId).localeCompare(String(secondId)))
        )
      : ''
  ), [hasPendingEncryptionConversation, pendingEncryptionProfileIds, sharedProfiles]);

  // A participant publishing a new device key changes the shared profile,
  // not the conversation document. Re-run the conversation hydration once so
  // a pending legacy room can migrate as soon as that key becomes available.
  useEffect(() => {
    if (!user?.id || !sharedProfiles.length || !hasPendingEncryptionConversation) return;
    if (encryptionProfileFingerprintRef.current === encryptionProfileFingerprint) return;
    encryptionProfileFingerprintRef.current = encryptionProfileFingerprint;
    setRetryKey((current) => current + 1);
  }, [encryptionProfileFingerprint, hasPendingEncryptionConversation, sharedProfiles.length, user?.id]);

  useEffect(() => {
    if (!user?.id || !sharedProfiles.length) return;
    const latestPublicProfile = sharedProfilesById.get(user.id);
    if (!latestPublicProfile) return;
    if (latestPublicProfileRef.current === latestPublicProfile) return;
    latestPublicProfileRef.current = latestPublicProfile;
    setProfile((currentProfile) => withProfileDefaults({
      ...(currentProfile || {}),
      ...latestPublicProfile,
      id: user.id,
      privacy: currentProfile?.privacy || latestPublicProfile.privacy,
      matchingPreferences: currentProfile?.matchingPreferences || latestPublicProfile.matchingPreferences,
    }));
  }, [sharedProfiles.length, sharedProfilesById, user?.id]);

  useEffect(() => {
    // Public discovery is read-only and must remain available while another
    // operation is waiting in the offline queue. Do not wait for encrypted
    // snapshot hydration: decrypting chat history was blocking the first
    // Home card. Cached cards can render immediately and this listener
    // replaces them as soon as the first page arrives.
    if (!user?.id || !isReady) return undefined;
    if (!isOnline) {
      setDiscoveryError({ code: 'offline', message: 'offline' });
      return () => setDiscoveryError(null);
    }
    let active = true;
    liveDiscoveryReadyRef.current = false;
    setIsDiscoveryReady(false);
    setDiscoveryError(null);
    const handleSubscriptionError = (source) => (error, meta) => {
      const rawMessage = error?.message || String(error);
      const cleanMessage = typeof rawMessage === 'string' ? rawMessage.replace(/\s*\[\d{3}\]/g, '').trim() : rawMessage;
      if (meta?.fallback) {
        console.warn(`[AppContext] ${source} fell back to basic filters:`, cleanMessage);
        return;
      }
      console.error(`[AppContext] ${source} subscription error:`, {
        code: error?.code || 'unknown',
        message: cleanMessage,
      });
      const cleanError = error ? Object.assign(new Error(cleanMessage), {
        code: error.code,
        details: error.details,
      }) : new Error('discovery unavailable');
      // Only a failed feed request counts; side listeners (revision/entitlement signals) do not.
      if (active && meta?.feed) setDiscoveryError(cleanError);
      noteServerTrouble(error);
      if (isUnauthenticatedError(error)) {
        handleUnauthenticatedSession(error);
      } else if (!isRetryableNetworkError(error) && !isAuthActionRequiredError(error)) {
        setDataError(cleanError);
      }
    };
    discoveryAutoLoadRef.current = 0;
    const subscription = createSharedProfilesSubscription(
      (nextProfiles) => {
        liveDiscoveryReadyRef.current = true;
        setIsDiscoveryReady(true);
        setDiscoveryError(null);
        setSharedProfiles((currentProfiles) => (
          areDiscoveryProfileListsEqual(currentProfiles, nextProfiles) ? currentProfiles : nextProfiles
        ));
      },
      handleSubscriptionError('discoveryProfiles'),
      {
        pageSize: 40,
        filters: toServerDiscoveryFilters(profile?.matchingPreferences, profile, canAdvancedFilters),
        onPageInfo: ({ source, hasMore, loading, nextRecycleAt, recycledProfileIds }) => {
          if (!active) return;
          setDiscoveryNextRecycleAt(Number(nextRecycleAt) > 0 ? Number(nextRecycleAt) : null);
          if (Array.isArray(recycledProfileIds)) setDiscoveryRecycledProfileIds(recycledProfileIds);
          setHasMoreDiscoveryProfiles(
            ['discovery', 'discoveryProfiles', 'profiles'].includes(source) && hasMore
          );
          setIsLoadingMoreDiscoveryProfiles(Boolean(loading));
        },
      }
    );
    discoverySubscriptionRef.current = subscription;
    return () => {
      active = false;
      if (discoverySubscriptionRef.current === subscription) {
        discoverySubscriptionRef.current = null;
      }
      subscription?.unsubscribe?.();
      setSharedProfiles([]);
      setDiscoveryNextRecycleAt(null);
      setDiscoveryRecycledProfileIds([]);
      setHasMoreDiscoveryProfiles(false);
      setIsLoadingMoreDiscoveryProfiles(false);
      liveDiscoveryReadyRef.current = false;
      setIsDiscoveryReady(false);
    };
  }, [isOnline, retryKey, discoveryRetryKey, user?.id, discoveryFilterFingerprint]);

  // Spots and appointments are secondary to discovery. Start them after the
  // first render and keep them independent from conversation retries.
  useEffect(() => {
    if (!user?.id || !isReady || !isOnline || cacheHydratedUserId !== user.id) return undefined;
    let active = true;
    let unsubscribeSecondarySubscriptions = null;
    const handleSubscriptionError = (source, { blocking = true } = {}) => (error) => {
      console.error(`[AppContext] ${source} subscription error:`, {
        code: error?.code || 'unknown',
        message: error?.message || String(error),
      });
      noteServerTrouble(error);
      if (isUnauthenticatedError(error)) {
        handleUnauthenticatedSession(error);
      } else if (blocking && !isRetryableNetworkError(error) && !isAuthActionRequiredError(error)) {
        setDataError(error);
      }
    };
    const interactionTask = scheduleDeferredTask(() => {
      if (!active) return;
      const unsubscribers = [
        subscribeToSpots((spots, scope) => {
          setCampusSpots(spots);
          if (scope) setCampusScope(scope);
        }, handleSubscriptionError('spots')),
        subscribeToAppointments(user.id, setAppointments, handleSubscriptionError('appointments', { blocking: false })),
      ];
      unsubscribeSecondarySubscriptions = () => {
        unsubscribers.forEach((unsubscribe) => unsubscribe?.());
      };
    }, 1200);
    return () => {
      active = false;
      interactionTask?.cancel?.();
      unsubscribeSecondarySubscriptions?.();
    };
  }, [cacheHydratedUserId, isOnline, user?.id]);

  // Conversations decrypt every message and can be much heavier than the
  // discovery data. Let the first profile card render before starting this
  // subscription, and only restart it when conversation hydration needs a
  // retry.
  useEffect(() => {
    if (!user?.id || !isReady || !isOnline || cacheHydratedUserId !== user.id) return undefined;
    let active = true;
    let unsubscribeConversation = null;
    setConversationInbox({ userId: user.id, ready: false, error: null });
    const handleSubscriptionError = (error) => {
      if (!active) return;
      if (isUnauthenticatedError(error)) {
        handleUnauthenticatedSession(error);
        return;
      }
      setConversationInbox((current) => ({ ...current, userId: user.id, error }));
      noteServerTrouble(error);
      console.error('[AppContext] conversations subscription error:', {
        code: error?.code || 'unknown',
        message: error?.message || String(error),
      });
      if (!isRetryableNetworkError(error) && !isAuthActionRequiredError(error)) {
        setDataError(error);
      }
    };
    const interactionTask = scheduleDeferredTask(() => {
      if (!active) return;
      unsubscribeConversation = subscribeToConversations(user.id, (convs, snapshotInfo = {}) => {
        if (!active) return;
        const resolved = !snapshotInfo.loadingConversationIds?.length
          && (snapshotInfo.fromCache === false || convs.length > 0);
        setConversationInbox((current) => ({ userId: user.id, ready: current.ready || resolved, error: null }));
        const preserveOptimistic = snapshotInfo.fromCache !== false
          || snapshotInfo.hasPendingWrites === true
          || pendingSyncCountRef.current > 0;
        setConversations((current) => {
          // An empty local Firestore cache cannot invalidate persisted rooms.
          // Let the authoritative server snapshot remove stale conversations.
          if (snapshotInfo.fromCache === true && convs.length === 0) return current;
          return mergeConversationSnapshots(current, retainLoadingConversations(current, convs, snapshotInfo.loadingConversationIds), preserveOptimistic);
        });
      }, handleSubscriptionError);
    }, 2500);
    return () => {
      active = false;
      interactionTask?.cancel?.();
      unsubscribeConversation?.();
    };
  }, [cacheHydratedUserId, isOnline, conversationRetryKey, user?.id]);

  // Older accepted meetups may have a conversation acceptance but no
  // appointments document because appointment history was introduced later.
  // Repair those records once per conversation; the service only permits the
  // accepted guest to create the missing document.
  useEffect(() => {
    if (!user?.id || !isReady || !isOnline || cacheHydratedUserId !== user.id) return undefined;
    conversations.forEach((conversation) => {
      if (!conversation?.id || !Array.isArray(conversation.participants)) return;
      if (!conversation.meetupAcceptedUsers?.includes(user.id)) return;

      const hostId = conversation.participants.find((participantId) => participantId !== user.id);
      const hostMeetup = hostId
        ? (conversation.participantProfiles?.[hostId]?.meetup
          || conversation.participantProfiles?.[hostId]?.selectedMeetup
          || sharedProfilesById.get(hostId)?.meetup
          || availableProfilesById.get(hostId)?.meetup
          || conversation.meetup)
        : null;
      if (!hostId || !hostMeetup?.schedule?.date) return;

      const repairKey = `${user.id}:${conversation.id}`;
      if (appointmentRepairRef.current.has(repairKey)) return;
      appointmentRepairRef.current.add(repairKey);

      void ensureAppointmentHistory(conversation.id, user.id, hostId)
        .then((created) => {
          if (created) console.info('[AppContext] Repaired appointment history:', conversation.id);
        })
        .catch((error) => {
          if (isRetryableNetworkError(error)) appointmentRepairRef.current.delete(repairKey);
          else console.warn('[AppContext] Appointment history repair skipped:', error?.message || error);
        });
    });

    return undefined;
  }, [availableProfilesById, cacheHydratedUserId, conversations, isOnline, sharedProfilesById, user?.id]);

  useEffect(() => {
    if (!user?.id) appointmentRepairRef.current.clear();
  }, [user?.id]);

  // Publish this device's public key as soon as the account is online and settled. The
  // private key never leaves SecureStore, so another participant can prepare
  // an encrypted conversation without learning it.
  useEffect(() => {
    if (!user?.id || !isReady || !isOnline || cacheHydratedUserId !== user.id) return undefined;
    let active = true;
    const task = scheduleDeferredTask(() => {
      if (!active) return;
      ensureEncryptionIdentity(user.id).catch((error) => {
        console.warn('[E2EE] Unable to publish this device key:', error?.message || error);
      });
    }, 3500);
    return () => {
      active = false;
      task?.cancel?.();
    };
  }, [cacheHydratedUserId, isOnline, retryKey, user?.id]);

  // Keep the two decision listeners independent from the shared profile
  // snapshot. Profile changes now re-hydrate locally instead of tearing down
  // and recreating all decision listeners.
  useEffect(() => {
    // Decision listeners are also read-only. Let them start independently of
    // queued writes so the profile list can reconcile as soon as the server
    // snapshot is available.
    if (!user?.id || !isReady || !isOnline || cacheHydratedUserId !== user.id) return undefined;
    let active = true;
    let unsubscribe = null;
    const handleError = (error) => {
      if (!active) return;
      if (isUnauthenticatedError(error)) {
        handleUnauthenticatedSession(error);
        return;
      }
      console.error('[AppContext] Decisions subscription error:', error);
      setDecisionsError(error);
      noteServerTrouble(error);
      if (!isRetryableNetworkError(error) && !isAuthActionRequiredError(error)) {
        setDataError(error);
      }
    };
    const task = scheduleDeferredTask(() => {
      if (!active) return;
      unsubscribe = subscribeToUserDecisions(user.id, (next) => {
        if (!active) return;
        setDecisionsError(null);
        if (secureDiscoveryConfigured()) {
          setServerPendingLikeCount(next.pendingCount || 0);
          setDiscoveryActionCount(next.discoveryActionCount || 0);
        }
        setDecisionSnapshots(next);
        if (Array.isArray(next.pendingProfiles) && next.pendingProfiles.length > 0) {
          setDecisionProfiles((currentProfiles) => {
            const profilesById = new Map(currentProfiles.map((item) => [item.id, item]));
            let changed = false;
            next.pendingProfiles.forEach((item) => {
              if (!item?.id) return;
              const nextProfile = mergeProfileRecords(profilesById.get(item.id), item);
              if (profilesById.get(item.id) !== nextProfile) changed = true;
              profilesById.set(item.id, nextProfile);
            });
            return changed ? [...profilesById.values()] : currentProfiles;
          });
        }
        const pendingMap = new Map((next.pendingProfiles || []).map((p) => [p?.id, p]));
        const latestProfiles = [
          ...decisionProfileRecordsRef.current.filter((p) => !pendingMap.has(p?.id)),
          ...(next.pendingProfiles || []),
        ];
        const nextIncomingLikes = hydrateDecisionLikes(next.incomingDecisions, latestProfiles, 'incoming');
        const nextOutgoingLikes = hydrateDecisionLikes(next.outgoingDecisions, latestProfiles, 'outgoing');
        setIncomingLikes((currentLikes) => (
          areDiscoveryProfileListsEqual(currentLikes, nextIncomingLikes) ? currentLikes : nextIncomingLikes
        ));
        setOutgoingLikes((currentLikes) => (
          areDiscoveryProfileListsEqual(currentLikes, nextOutgoingLikes) ? currentLikes : nextOutgoingLikes
        ));
      }, handleError);
      decisionSubscriptionRef.current = unsubscribe;
    }, 1800);

    return () => {
      active = false;
      task?.cancel?.();
      if (decisionSubscriptionRef.current === unsubscribe) decisionSubscriptionRef.current = null;
      unsubscribe?.();
    };
  }, [cacheHydratedUserId, isOnline, retryKey, user?.id]);

  const outgoingDecisionSnapshot = decisionSnapshots?.outgoingDecisions || null;
  const remoteAvailableResult = useMemo(() => {
    // Discovery data must not wait for the decision listeners. A device can
    // have a pending offline queue, a slow decision query, or an empty local
    // decision cache while the public profile list is already available. In
    // that state we still show the server profiles and reconcile consumed
    // profiles as soon as the decision snapshot arrives.
    if (!profile || !user?.id || (sharedProfiles.length === 0 && rewoundProfiles.length === 0)) return null;
    // Keep the current deck until the plan is known so a subscriber's filters never flash off.
    if (membershipLoading) return null;
    const outgoingDecisions = outgoingDecisionSnapshot
      || mergeOutgoingDecisionFallback(cachedOutgoingDecisions, outgoingLikes);
    const restoredIds = new Set(rewoundProfiles.map(item => item.id));
    const candidates = [...rewoundProfiles, ...sharedProfiles.filter(item => !restoredIds.has(item.id))];
    const visibleDecisions = (outgoingDecisions || []).filter((decision) => !(
      decision?.type === 'skip' && restoredIds.has(decision.toUserId)
    ));
    return filterAvailableProfiles(
      user.id,
      {
        ...allowedMatchingPreferences(profile.matchingPreferences, canAdvancedFilters),
        currentFaculty: profile.faculty || '',
      },
      candidates,
      visibleDecisions,
      profile,
      { publicProjection: secureDiscoveryConfigured() }
    );
  }, [cachedOutgoingDecisions, outgoingDecisionSnapshot, outgoingLikes, profile?.faculty, profile?.id, profile?.matchingPreferences, sharedProfiles, rewoundProfiles, user?.id, canAdvancedFilters, membershipLoading]);

  // Once the live listener has answered, remember its compact form so the
  // next cold start filters correctly before the listener reconnects.
  useEffect(() => {
    if (!Array.isArray(outgoingDecisionSnapshot)) return;
    const compact = compactOutgoingDecisions(outgoingDecisionSnapshot);
    setCachedOutgoingDecisions((current) => (
      areCompactDecisionListsEqual(current, compact) ? current : compact
    ));
    const activeOutgoing = new Set(outgoingDecisionSnapshot.map((d) => d.toUserId));
    setOptimisticHiddenIds((current) => {
      const next = current.filter((id) => activeOutgoing.has(id));
      return next.length === current.length ? current : next;
    });
  }, [outgoingDecisionSnapshot]);

  useEffect(() => {
    if (!decisionSnapshots) return undefined;
    const nextIncomingLikes = hydrateDecisionLikes(decisionSnapshots.incomingDecisions, decisionProfileRecords, 'incoming');
    const nextOutgoingLikes = hydrateDecisionLikes(decisionSnapshots.outgoingDecisions, decisionProfileRecords, 'outgoing');
    setIncomingLikes((currentLikes) => (
      areDiscoveryProfileListsEqual(currentLikes, nextIncomingLikes) ? currentLikes : nextIncomingLikes
    ));
    setOutgoingLikes((currentLikes) => (
      areDiscoveryProfileListsEqual(currentLikes, nextOutgoingLikes) ? currentLikes : nextOutgoingLikes
    ));
    return undefined;
  }, [decisionProfileRecords, decisionSnapshots]);

  useEffect(() => {
    if (!user?.id || cacheHydratedUserId !== user.id) return undefined;
    if (profile?.locationEnabled === false) return undefined;
    if (profile?.isNewUser) return undefined;

    let active = true;
    const refreshLocation = async (requestPermission) => {
      if (!active || profileRef.current?.locationEnabled === false) return;
      try {
        const Location = await import('expo-location');
        let status = (await Location.getForegroundPermissionsAsync()).status;
        if (status !== 'granted') {
          if (!requestPermission) return;
          status = (await Location.requestForegroundPermissionsAsync()).status;
        }
        if (status !== 'granted' || !active) return;

        const previous = profileRef.current;
        const cachedLocation = await loadCachedUserLocation(user.id);
        const resolved = await resolveUserLocation({
          Location,
          profileLatitude: previous?.latitude,
          profileLongitude: previous?.longitude,
          cachedLocation,
        });
        if (!active || !resolved || !hasUsableCoordinates(resolved.latitude, resolved.longitude)) return;

        const nextLat = resolved.latitude;
        const nextLng = resolved.longitude;
        // Always refresh the durable last-used cache, even when the move is small.
        await saveCachedUserLocation(user.id, nextLat, nextLng);
        if (isNearCoordinate(previous?.latitude, previous?.longitude, nextLat, nextLng)) return;

        // Write Firestore before local state so getPeerDistances sees the new coords.
        await updateUserLocation(user.id, nextLat, nextLng);
        if (!active) return;
        setProfile((current) => (
          current
            ? { ...current, latitude: nextLat, longitude: nextLng }
            : current
        ));
      } catch (error) {
        console.log('Location fetch error:', error);
        // GPS failed — keep serving peer distances from the last used location.
        try {
          const previous = profileRef.current;
          if (hasUsableCoordinates(previous?.latitude, previous?.longitude)) {
            await saveCachedUserLocation(user.id, previous.latitude, previous.longitude);
            return;
          }
          const cachedLocation = await loadCachedUserLocation(user.id);
          if (!active || !cachedLocation) return;
          await updateUserLocation(user.id, cachedLocation.latitude, cachedLocation.longitude);
          if (!active) return;
          setProfile((current) => (
            current
              ? {
                ...current,
                latitude: cachedLocation.latitude,
                longitude: cachedLocation.longitude,
              }
              : current
          ));
        } catch (cacheError) {
          console.log('Location cache fallback error:', cacheError);
        }
      }
    };

    void refreshLocation(true);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshLocation(false);
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [cacheHydratedUserId, profile?.locationEnabled, user?.id]);

  // Keep a durable last-used location so distance still works when GPS is briefly unavailable.
  useEffect(() => {
    if (!user?.id || !profile || profile.locationEnabled === false) return undefined;
    if (hasUsableCoordinates(profile.latitude, profile.longitude)) {
      void saveCachedUserLocation(user.id, profile.latitude, profile.longitude);
      return undefined;
    }
    let cancelled = false;
    void (async () => {
      const cachedLocation = await loadCachedUserLocation(user.id);
      if (cancelled || !cachedLocation) return;
      try {
        await updateUserLocation(user.id, cachedLocation.latitude, cachedLocation.longitude);
        if (cancelled) return;
        setProfile((current) => (
          current && !hasUsableCoordinates(current.latitude, current.longitude)
            ? {
              ...current,
              latitude: cachedLocation.latitude,
              longitude: cachedLocation.longitude,
            }
            : current
        ));
      } catch (error) {
        console.warn('[AppContext] Cached location restore failed:', error?.message || error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    profile?.id,
    profile?.latitude,
    profile?.longitude,
    profile?.locationEnabled,
    user?.id,
  ]);

  const peerLocationKey = locationRefreshKey(profile?.latitude, profile?.longitude);

  useEffect(() => {
    if (!remoteAvailableResult) return undefined;
    let cancelled = false;
    const baseProfiles = remoteAvailableResult.profiles;
    setAvailableProfiles((currentProfiles) => {
      const merged = mergeDiscoveryProfiles(currentProfiles, baseProfiles);
      return areDiscoveryProfileListsEqual(currentProfiles, merged) ? currentProfiles : merged;
    });
    setRemovedUserIds((previousIds) => {
      const nextIds = remoteAvailableResult.removedUserIds || new Set();
      const merged = new Set([...previousIds, ...nextIds]);
      if (previousIds.size === merged.size) return previousIds;
      return merged;
    });
    setOptimisticHiddenIds((previousIds) => {
      const nextIds = previousIds.filter((id) => !remoteAvailableResult.removedUserIds.has(id));
      return nextIds.length === previousIds.length ? previousIds : nextIds;
    });

    const attachDistances = async () => {
      if (profileRef.current?.locationEnabled === false) {
        if (!cancelled) {
          setAvailableProfiles((current) => {
            const withoutDistance = clearDistancePending(mergeDiscoveryProfiles(current, baseProfiles)).map((item) => (
              item.distance == null ? item : { ...item, distance: null }
            ));
            return areDiscoveryProfileListsEqual(current, withoutDistance) ? current : withoutDistance;
          });
        }
        return;
      }
      let hasOwnLocation = hasUsableCoordinates(profileRef.current?.latitude, profileRef.current?.longitude);
      if (!hasOwnLocation && user?.id) {
        const cachedLocation = await loadCachedUserLocation(user.id);
        if (cachedLocation && !cancelled) {
          try {
            await updateUserLocation(user.id, cachedLocation.latitude, cachedLocation.longitude);
            setProfile((current) => (
              current
                ? {
                  ...current,
                  latitude: cachedLocation.latitude,
                  longitude: cachedLocation.longitude,
                }
                : current
            ));
            hasOwnLocation = true;
          } catch (error) {
            console.warn('[AppContext] Unable to restore cached location:', error?.message || error);
          }
        }
      }
      const pendingProfiles = baseProfiles.filter((item) => !Number.isFinite(item.distance));
      const idsToFetch = pendingProfiles.length > 0
        ? pendingProfiles.slice(0, 16).map((item) => item.id).filter(Boolean)
        : baseProfiles.slice(0, 4).map((item) => item.id).filter(Boolean);
      if (!idsToFetch.length) {
        // An empty page must not keep an earlier batch flagged as "distance pending".
        if (!cancelled) setAvailableProfiles((current) => clearDistancePending(current));
        return;
      }
      if (!hasOwnLocation) {
        if (!cancelled) setAvailableProfiles((current) => clearDistancePending(current));
        return;
      }
      const maxDistance = Number(profileRef.current?.matchingPreferences?.maxDistance) || 0;
      try {
        const distances = await fetchPeerDistances(idsToFetch);
        if (cancelled) return;
        setAvailableProfiles((current) => {
          const merged = mergeDiscoveryProfiles(current, baseProfiles);
          const nextProfiles = applyPeerDistances(merged, distances, maxDistance, idsToFetch);
          return areDiscoveryProfileListsEqual(current, nextProfiles) ? current : nextProfiles;
        });
      } catch (error) {
        console.warn('[AppContext] Peer distances failed:', error?.message || error);
        if (!cancelled) setAvailableProfiles((current) => clearDistancePending(current));
      }
    };
    const distanceTimer = setTimeout(() => {
      void attachDistances();
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(distanceTimer);
    };
  }, [peerLocationKey, profile?.locationEnabled, remoteAvailableResult, user?.id]);

  useEffect(() => {
    if (!user?.id || !availableProfiles.length) return undefined;
    const signature = availableProfiles.slice(0, 8).map((item) => item?.id).join(',');
    if (fastBootFeedSigRef.current === signature) return undefined;
    fastBootFeedSigRef.current = signature;
    saveFastBootData({ availableProfiles: secureDiscoveryConfigured() ? [] : availableProfiles, userId: user.id });
    return undefined;
  }, [availableProfiles, user?.id]);

  useEffect(() => {
    if (!user?.id || cacheHydratedUserId !== user.id) return undefined;
    let interactionTask = null;
    // Building the signature stringifies every conversation and message, so the
    // window is wide enough for a burst of incoming messages to collapse into
    // one pass. The snapshot is an offline cache; staleness here is harmless.
    const timer = setTimeout(() => {
      interactionTask = scheduleDeferredTask(() => {
        const snapshotData = {
          profile,
          conversations,
          hiddenConversationIds,
          availableProfiles: secureDiscoveryConfigured() ? [] : availableProfiles,
          incomingLikes: secureDiscoveryConfigured() ? incomingLikes.filter((item) => item.status === 'accepted') : incomingLikes,
          outgoingLikes,
          appointments,
          campusSpots,
          selectedMeetup,
          optimisticHiddenIds,
          blockedUserIds,
          outgoingDecisions: cachedOutgoingDecisions,
        };
        const signature = getOfflineSnapshotSignature(snapshotData);
        const snapshotKey = `${user.id}:${signature}`;
        if (offlineSnapshotSignatureRef.current === snapshotKey) return;
        offlineSnapshotSignatureRef.current = snapshotKey;
        void saveOfflineSnapshot(user.id, snapshotData);
      });
    }, OFFLINE_SNAPSHOT_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      interactionTask?.cancel?.();
    };
  }, [appointments, availableProfiles, blockedUserIds, cacheHydratedUserId, cachedOutgoingDecisions, campusSpots, conversations, hiddenConversationIds, incomingLikes, outgoingLikes, optimisticHiddenIds, profile, selectedMeetup, user?.id]);

  const refreshQueueCount = useCallback(async () => {
    if (!user?.id) return 0;
    const count = await getOfflineQueueCount(user.id);
    if (activeUserIdRef.current === user.id) setPendingSyncCount(count);
    return count;
  }, [user?.id]);

  const queueOperation = useCallback(async (type, payload, options) => {
    if (!user?.id) throw new Error('กรุณาเข้าสู่ระบบก่อนใช้งานออฟไลน์');
    await enqueueOfflineOperation(user.id, type, payload, options);
    await refreshQueueCount();
    return { queued: true };
  }, [refreshQueueCount, user?.id]);

  useEffect(() => subscribeOfflineQueueChanges((changedUserId) => {
    if (changedUserId === user?.id && activeUserIdRef.current === user.id) void refreshQueueCount();
  }), [refreshQueueCount, user?.id]);

  const runOrQueue = useCallback(async (type, payload, execute, options) => {
    if (!isOnline) return queueOperation(type, payload, options);
    try {
      return await execute();
    } catch (error) {
      if (!isRetryableNetworkError(error)) throw error;
      setLastSyncError(error);
      return queueOperation(type, payload, options);
    }
  }, [isOnline, queueOperation]);

  const syncNow = useCallback(async () => {
    if (!user?.id || !isOnline || flushingQueueRef.current) return;
    const queueCount = await getOfflineQueueCount(user.id);
    if (queueCount === 0) {
      setPendingSyncCount(0);
      setLastSyncError(null);
      return;
    }
    flushingQueueRef.current = true;
    setIsSyncing(true);
    setLastSyncError(null);
    try {
      const updateMessageStatus = (operation, sendStatus) => {
        if (activeUserIdRef.current !== user.id || operation.type !== 'sendMessage') return;
        const { conversationId, options } = operation.payload || {};
        setConversations((current) => current.map((room) => room.id !== conversationId ? room : {
          ...room, messages: (room.messages || []).map((message) => message.id === options?.clientMessageId
            ? { ...message, pendingSync: sendStatus !== 'sent', sendStatus } : message),
        }));
      };
      const result = await flushOfflineQueue(user.id, async (operation) => {
        if (activeUserIdRef.current !== user.id) throw Object.assign(new Error('Account changed'), { code: 'cancelled' });
        await executeQueuedOperation(operation);
        updateMessageStatus(operation, 'sent');
      });
      if (activeUserIdRef.current !== user.id) return;
      result.failed.forEach(({ operation }) => updateMessageStatus(operation, 'failed'));
      setPendingSyncCount(result.pendingCount);
      if (result.syncedCount > 0) {
        setLastSyncedAt(Date.now());
        setRetryKey((current) => current + 1);
        showInAppNotification({
          title: 'ซิงค์ข้อมูลสำเร็จ',
          message: `ส่งข้อมูลที่ค้างไว้ ${result.syncedCount} รายการเรียบร้อยแล้ว`,
          tone: 'success',
          icon: 'arrow.clockwise',
        });
      }
      if (result.retryableError) setLastSyncError(result.retryableError);
      else if (result.failed.length) setLastSyncError(result.failed[0].error);
    } catch (error) {
      if (activeUserIdRef.current !== user.id) return;
      setLastSyncError(error);
      await refreshQueueCount();
    } finally {
      flushingQueueRef.current = false;
      if (activeUserIdRef.current === user.id) setIsSyncing(false);
    }
  }, [isOnline, refreshQueueCount, user?.id]);

  useEffect(() => {
    if (isOnline && cacheHydratedUserId === user?.id) void syncNow();
  }, [cacheHydratedUserId, isOnline, syncNow, user?.id]);

  useEffect(() => {
    if (
      !isOnline
      || isSyncing
      || pendingSyncCount === 0
      || cacheHydratedUserId !== user?.id
    ) return undefined;

    // NetInfo triggers an immediate flush when connectivity returns. This
    // fallback also handles short Firestore outages where the device itself
    // never reports an offline transition.
    const retryTimer = setTimeout(() => {
      void syncNow();
    }, lastSyncError ? 15000 : 1000);
    return () => clearTimeout(retryTimer);
  }, [cacheHydratedUserId, isOnline, isSyncing, lastSyncError, pendingSyncCount, syncNow, user?.id]);

  const isLikeCardVerified = useCallback((item) => (
    item?.isFaceVerified === true || item?.isAdmin === true || item?.role === 'admin' || item?.faceVerificationStatus === 'verified'
  ), []);
  const allPendingIncomingLikes = useMemo(
    () => incomingLikes.filter((item) => item.status === 'pending' && isLikeCardVerified(item) && !blockedUserIds.includes(item.id) && !removedUserIds.has(item.id)),
    [blockedUserIds, incomingLikes, isLikeCardVerified, removedUserIds]
  );
  // Who liked you is a Plus feature in every discovery mode; free users only get the count.
  const pendingIncomingLikes = useMemo(
    () => (canSeeIncomingLikes ? allPendingIncomingLikes : []),
    [allPendingIncomingLikes, canSeeIncomingLikes]
  );
  const acceptedIncomingLikes = useMemo(
    () => incomingLikes.filter((item) => item.status === 'accepted' && isLikeCardVerified(item) && !blockedUserIds.includes(item.id) && !removedUserIds.has(item.id)),
    [blockedUserIds, incomingLikes, isLikeCardVerified, removedUserIds]
  );
  const pendingOutgoingLikes = useMemo(
    () => outgoingLikes.filter((item) => item.status === 'pending' && isLikeCardVerified(item) && !blockedUserIds.includes(item.id) && !removedUserIds.has(item.id)),
    [blockedUserIds, isLikeCardVerified, outgoingLikes, removedUserIds]
  );

  // A paged discovery list cannot contain every profile referenced by a like.
  // Fetch only those missing IDs so the likes and matched-chat flows keep the
  // same behavior without restoring an unbounded profiles listener.
  useEffect(() => {
    if (!user?.id || !isReady) return undefined;
    const loadedIds = new Set(sharedProfiles.map((item) => item.id));
    decisionProfilesById.forEach((_, id) => loadedIds.add(id));
    const referencedIds = [
      ...(decisionSnapshots?.incomingDecisions || []),
      ...(decisionSnapshots?.outgoingDecisions || []),
    ]
      .map((decision) => decision?.fromUserId === user.id ? decision.toUserId : decision?.fromUserId)
      .filter((id) => typeof id === 'string' && id !== user.id);
    
    conversations.forEach((conversation) => {
      const otherUserId = conversation.profileId || conversation.participants?.find((id) => id !== user.id);
      if (typeof otherUserId === 'string' && otherUserId !== user.id) referencedIds.push(otherUserId);
    });

    const missingIds = [...new Set(referencedIds)].filter((id) => (
      !loadedIds.has(id) && !discoveryProfileFetchesRef.current.has(id) && !removedUserIds.has(id)
    ));
    if (!missingIds.length) return undefined;

    missingIds.forEach((id) => discoveryProfileFetchesRef.current.add(id));
    let active = true;
    getPublicProfilesByIds(missingIds)
      .then((profiles) => {
        // A missing public API result may mean unverified, private or blocked;
        // it is not evidence of deletion. Keep existing conversation snapshots
        // and history. Account deletion has its own authenticated cleanup path.
        if (!active) return;
        if (!profiles.length) return;
        setDecisionProfiles((currentProfiles) => {
          const profilesById = new Map(currentProfiles.map((item) => [item.id, item]));
          let changed = false;
          profiles.forEach((item) => {
            const nextProfile = mergeProfileRecords(profilesById.get(item.id), item);
            if (profilesById.get(item.id) !== nextProfile) changed = true;
            profilesById.set(item.id, nextProfile);
          });
          return changed ? [...profilesById.values()] : currentProfiles;
        });
      })
      .catch((error) => {
        if (!isRetryableNetworkError(error)) {
          console.warn('[AppContext] Decision profile hydration skipped:', error?.message || error);
        }
      })
      .finally(() => {
        missingIds.forEach((id) => discoveryProfileFetchesRef.current.delete(id));
      });
    return () => {
      active = false;
    };
  }, [conversations, decisionProfilesById, decisionSnapshots, removedUserIds, sharedProfiles, user?.id]);

  const visibleDiscoveryProfileCount = useMemo(() => {
    if (!remoteAvailableResult) return sharedProfiles.length === 0 ? 0 : null;
    const hiddenIds = new Set(optimisticHiddenIds);
    return remoteAvailableResult.profiles.reduce(
      (count, item) => count + (hiddenIds.has(item.id) ? 0 : 1),
      0
    );
  }, [optimisticHiddenIds, remoteAvailableResult, sharedProfiles.length]);

  // If a page contains no local match (or the user has consumed it), scan a
  // few more pages automatically. The cap keeps an account with no matching
  // profiles from turning the screen back into an unbounded read.
  useEffect(() => {
    if (
      !profile
      || !decisionSnapshots
      || !hasMoreDiscoveryProfiles
      || isLoadingMoreDiscoveryProfiles
      || visibleDiscoveryProfileCount == null
      || visibleDiscoveryProfileCount > 0
      || pendingIncomingLikes.length > 0
      || discoveryAutoLoadRef.current >= 3
    ) return undefined;
    discoveryAutoLoadRef.current += 1;
    void loadMoreDiscoveryProfiles();
    return undefined;
  }, [
    decisionSnapshots,
    hasMoreDiscoveryProfiles,
    isLoadingMoreDiscoveryProfiles,
    loadMoreDiscoveryProfiles,
    pendingIncomingLikes.length,
    profile,
    visibleDiscoveryProfileCount,
  ]);

  const cancelOutgoingLikeAction = async (candidate) => {
    if (!user?.id || !candidate?.id) return;
    const candidateId = candidate.id;
    const decisionId = candidate.decisionId || `${user.id}_${candidateId}`;
    setOutgoingLikes((prev) => prev.filter((item) => item.id !== candidateId));
    setOptimisticHiddenIds((prev) => prev.filter((id) => id !== candidateId));
    return runOrQueue(
      'cancelOutgoingLike',
      { otherUserId: candidateId, decisionId },
      () => cancelOutgoingLike(user.id, candidateId, decisionId),
      { dedupeKey: `cancelLike:${candidateId}` }
    );
  };
  const matchedProfileIds = useMemo(() => {
    const ids = activeConversations.flatMap((conversation) => {
      if (conversation.profileId) return [conversation.profileId];
      if (Array.isArray(conversation.participants)) {
        return conversation.participants.filter((participantId) => participantId && participantId !== user?.id);
      }
      return [];
    });
    return [...new Set(ids)];
  }, [activeConversations, user?.id]);

  const rewindProfileAction = async () => {
    if (rewindBusyRef.current) return { profile: null, busy: true };
    rewindBusyRef.current = true;
    const ownerId = user?.id;
    try {
      const result = await rewindSecureDiscoveryAction();
      if (activeUserIdRef.current !== ownerId) return { profile: null };
      if (result.profile?.id) {
        // Keep this person at the front in the same update. A later snapshot
        // must not swap in a different card before the restore has settled.
        const known = sharedProfiles.find((item) => item.id === result.profile.id)
          || availableProfiles.find((item) => item.id === result.profile.id);
        const restored = {
          ...mergeDiscoveryPhoto(known, result.profile),
          rewindPriority: Date.now(),
          distance: Number.isFinite(result.profile.distance)
            ? result.profile.distance
            : (Number.isFinite(known?.distance) ? known.distance : null),
        };
        setDiscoveryRecycledProfileIds((current) => (
          current.includes(restored.id) ? current : [restored.id, ...current]
        ));
        setRewoundProfiles(current => [restored, ...current.filter(item => item.id !== restored.id)]);
        setOptimisticHiddenIds((current) => current.filter((id) => id !== restored.id));
        setAvailableProfiles((current) => [restored, ...current.filter((item) => item.id !== restored.id)]);
        setCachedOutgoingDecisions((current) => current.filter((decision) => decision.toUserId !== restored.id));
        return { ...result, profile: restored };
      }
      return result;
    } finally { rewindBusyRef.current = false; }
  };

  const dismissProfile = async (profileId) => {
    if (!user?.id || !profileId) return;
    if (secureDiscoveryConfigured()) {
      const result = await recordSecureDiscoveryAction(profileId, 'skip');
      setRewoundProfiles(current => current.filter(item => item.id !== profileId));
      setOptimisticHiddenIds((prev) => [...prev, profileId]);
      return result;
    }
    setOptimisticHiddenIds((prev) => [...prev, profileId]);
    return runOrQueue(
      'saveDecision',
      { otherUserId: profileId, decisionType: 'skip', likeMessage: '', status: 'pending' },
      () => saveDecision(user.id, profileId, 'skip'),
      { dedupeKey: `decision:${profileId}` }
    );
  };

  // Both entry points use the same authorized server mutation. Local plan or
  // last-action caches must not veto a valid skip from another device.
  const resetMatching = () => rewindProfileAction();
  const recycleSkippedProfiles = () => rewindProfileAction();

  const respondToLike = async (candidate, response, { withStatus = false } = {}) => {
    if (!user?.id || (!candidate?.decisionId && !candidate?.id) || !['accept', 'reject'].includes(response)) return;
    const previousLikes = incomingLikes;
    const previousConversations = conversations;
    const previousHiddenConversationIds = hiddenConversationIds;
    const previousRemovedUserIds = removedUserIds;
    const previousOptimisticHiddenIds = optimisticHiddenIds;
    const decisionId = candidate.decisionId || `${candidate.id}_${user.id}`;
    const candidateWithDecision = { ...candidate, decisionId };
    const optimisticConversationId = `c-${[user.id, candidate.id].sort().join('-')}`;
    if (response === 'accept') {
      setRemovedUserIds((current) => {
        if (!current.has(candidate.id)) return current;
        const next = new Set(current);
        next.delete(candidate.id);
        return next;
      });
    }
    setIncomingLikes((current) => current.filter((item) => (item.decisionId || `${item.id}_${user.id}`) !== decisionId));
    if (response === 'accept' && profile) {
      const optimisticConversation = buildOptimisticConversation(user.id, profile, candidateWithDecision);
      setConversations((current) => (
        current.some((conversation) => conversation.id === optimisticConversation.id)
          ? current
          : [optimisticConversation, ...current]
      ));
    } else if (response === 'reject' && candidate.status === 'accepted') {
      const conversationId = `c-${[user.id, candidate.id].sort().join('-')}`;
      updateHiddenConversations((current) => (current.includes(conversationId) ? current : [...current, conversationId]));
      setConversations((current) => current.filter((conversation) => conversation.id !== conversationId));
      setOptimisticHiddenIds((current) => current.filter((id) => id !== candidate.id));
      hideConversation(conversationId, user.id).catch((e) => console.warn('[respondToLike] Failed to hide conversation:', e));
    }
    try {
      const result = await runOrQueue(
        'respondToLike',
        { candidate: candidateWithDecision, profile, response },
        () => persistLikeResponse(user.id, profile, candidateWithDecision, response),
        { dedupeKey: `respondLike:${decisionId}` }
      );
      if (response === 'accept') {
        // Offline operations return `{ queued: true }`, but the optimistic
        // room is already usable locally. Return its deterministic id so the
        // match action can open it without waiting for a message.
        return withStatus
          ? { conversationId: optimisticConversationId, queued: Boolean(result?.queued) }
          : optimisticConversationId;
      }
      return result;
    } catch (error) {
      if (error?.code === 'not-found') {
        // A cleared server record can still be present in the encrypted local
        // snapshot until the realtime listener catches up. Do not resurrect
        // that ghost like after a failed response.
        setIncomingLikes((current) => current.filter((item) => (
          (item.decisionId || `${item.id}_${user.id}`) !== decisionId
        )));
      } else {
        setIncomingLikes(previousLikes);
      }
      setConversations(error?.code === 'not-found'
        ? previousConversations.filter((conversation) => conversation.id !== optimisticConversationId)
        : previousConversations);
      updateHiddenConversations(previousHiddenConversationIds);
      setRemovedUserIds(previousRemovedUserIds);
      setOptimisticHiddenIds(previousOptimisticHiddenIds);
      throw error;
    }
  };

  const ensureConversation = async (candidate) => {
    if (!user?.id || !profile || !candidate?.id) {
      throw new Error('ไม่พบข้อมูลสำหรับเปิดห้องแชต');
    }
    const conversationId = `c-${[user.id, candidate.id].sort().join('-')}`;
    if (RUST_BACKEND) {
      // The server opens the room only for an established, unblocked match.
      const roomId = await createConversation(user.id, profile, candidate);
      updateHiddenConversations((current) => current.filter((id) => id !== roomId));
      setRemovedUserIds((current) => {
        if (!current.has(candidate.id)) return current;
        const next = new Set(current);
        next.delete(candidate.id);
        return next;
      });
      const optimisticConversation = buildOptimisticConversation(user.id, profile, candidate);
      setConversations((current) => (
        current.some((c) => c.id === roomId) ? current : [{ ...optimisticConversation, id: roomId }, ...current]
      ));
      return roomId;
    }
    const { db } = requireFirebase();
    const conversationRef = doc(db, 'conversations', conversationId);

    // A cached accepted like is not proof that the match still exists. This
    // is especially important after an admin cleanup or an unmatch: trusting
    // the cache here would recreate deleted decisions and conversations.
    // When offline, an already accepted local room can still be opened; no
    // server write is attempted until the queued operation is synchronized.
    const isLocallyAccepted = acceptedIncomingLikes.some((like) => like.id === candidate.id);
    let isMutualMatch = !isOnline && isLocallyAccepted;

    try {
      const readDecision = isOnline ? getDocFromServer : getDoc;
      const [myDecSnap, theirDecSnap] = await Promise.all([
        readDecision(doc(db, 'decisions', `${user.id}_${candidate.id}`)),
        readDecision(doc(db, 'decisions', `${candidate.id}_${user.id}`)),
      ]);
      const myDec = myDecSnap.exists() ? myDecSnap.data() : null;
      const theirDec = theirDecSnap.exists() ? theirDecSnap.data() : null;
      if (
        myDec?.status === 'accepted' && myDec?.type === 'like' &&
        theirDec?.status === 'accepted' && theirDec?.type === 'like'
      ) {
        isMutualMatch = true;
      }
    } catch (_) {
      // Keep only the offline-cache fallback above. An online read failure
      // must not turn stale local data into a new server match.
    }

    if (!isMutualMatch) {
      throw new Error('ยังไม่ได้จับคู่กัน ต้องกดใจทั้งสองฝ่ายหรือให้อีกฝ่ายรับเพื่อนก่อนจึงจะสามารถเปิดห้องแชตได้');
    }

    // Mutual match is confirmed. Check if conversation already exists in Firestore
    try {
      const existingSnap = await getDoc(conversationRef);
      if (existingSnap.exists()) {
        await unhideConversation(conversationId, user.id);
        setRemovedUserIds((current) => {
          if (!current.has(candidate.id)) return current;
          const next = new Set(current);
          next.delete(candidate.id);
          return next;
        });
        updateHiddenConversations((current) => current.filter((id) => id !== conversationId));
        const optimisticConversation = buildOptimisticConversation(user.id, profile, candidate);
        setConversations((current) => (
          current.some((c) => c.id === conversationId) ? current : [optimisticConversation, ...current]
        ));
        return conversationId;
      }
    } catch (_) {}

    updateHiddenConversations((current) => current.filter((id) => id !== conversationId));
    const optimisticConversation = buildOptimisticConversation(user.id, profile, candidate);
    setConversations((current) => (
      current.some((c) => c.id === conversationId) ? current : [optimisticConversation, ...current]
    ));

    if (!secureDiscoveryConfigured()) await runOrQueue(
      'saveDecision',
      { otherUserId: candidate.id, decisionType: 'like', likeMessage: '', status: 'accepted' },
      () => saveDecision(user.id, candidate.id, 'like', '', 'accepted'),
      { dedupeKey: `decision:${candidate.id}` }
    );
    await runOrQueue(
      'createConversation',
      { profile, candidate },
      () => createConversation(user.id, profile, candidate),
      { dedupeKey: `conversation:${conversationId}` }
    );
    return conversationId;
  };

  // The other participant may complete the match on a different device. If
  // that device fails before creating the room, repair it as soon as this
  // device observes the accepted incoming decision. Room creation must not
  // depend on sending the first message.
  useEffect(() => {
    if (!user?.id || !profile || !isOnline || pendingSyncCount > 0 || cacheHydratedUserId !== user.id) return undefined;

    acceptedIncomingLikes.forEach((like) => {
      if (!like?.id) return;
      const conversationId = `c-${[user.id, like.id].sort().join('-')}`;
      const hasConversation = activeConversations.some((conversation) => (
        conversation.id === conversationId && !conversation.isHidden
      ));
      if (hasConversation || matchedConversationSyncRef.current.has(conversationId)) return;

      matchedConversationSyncRef.current.add(conversationId);
      void ensureConversation(like)
        .catch((error) => {
          console.warn('[AppContext] Failed to repair matched conversation:', error?.message || error);
        })
        .finally(() => {
          matchedConversationSyncRef.current.delete(conversationId);
        });
    });

    return undefined;
  }, [acceptedIncomingLikes, activeConversations, cacheHydratedUserId, isOnline, pendingSyncCount, profile, user?.id]);

  const removeConversation = useCallback(async (conversationId, targetOtherUserId) => {
    if (!user?.id || !conversationId) return;
    const resolvedOtherUserId = targetOtherUserId
      || conversationId.replace('c-', '').split('-').find((id) => id !== user.id);
    if (!resolvedOtherUserId || resolvedOtherUserId === user.id) {
      throw Object.assign(new Error('Conversation participant is unavailable'), { code: 'invalid-argument' });
    }

    // Wait for Firestore to accept the operation before changing local state.
    // This keeps a failed or offline delete visible instead of turning it into
    // a locally hidden conversation that looks as if it was deleted.
    const result = await runOrQueue(
      'unmatchUser',
      { otherUserId: resolvedOtherUserId },
      () => unmatchUser(user.id, resolvedOtherUserId),
      { dedupeKey: `unmatch:${conversationId}` }
    );

    // A queued operation has not changed Firestore yet, so keep the row until
    // the realtime listener reflects the successful sync.
    if (result?.queued) return result;
    // A stale cached row may no longer have a matching server record. Do not
    // hide it locally unless the delete operation actually changed something.
    if (result === false) return result;

    updateHiddenConversations((current) => (current.includes(conversationId) ? current : [...current, conversationId]));
    setConversations((current) => current.filter((conversation) => conversation.id !== conversationId));
    setRemovedUserIds((prev) => new Set([...prev, resolvedOtherUserId]));
    setOptimisticHiddenIds((current) => current.filter((id) => id !== resolvedOtherUserId));
    return result;
  }, [runOrQueue, updateHiddenConversations, user?.id]);

  const blockUser = useCallback(async (targetUserId, conversationId = null) => {
    if (!user?.id || !targetUserId) return;
    setBlockedUserIds((prev) => Array.from(new Set([...prev, targetUserId])));
    setRemovedUserIds((prev) => new Set([...prev, targetUserId]));
    setOptimisticHiddenIds((prev) => [...prev, targetUserId]);
    if (conversationId) {
      updateHiddenConversations((current) => (current.includes(conversationId) ? current : [...current, conversationId]));
      setConversations((current) => current.filter((conv) => conv.id !== conversationId));
    }
    await blockUserAccount(user.id, targetUserId, conversationId);
  }, [updateHiddenConversations, user?.id]);

  const unblockUser = useCallback(async (targetUserId) => {
    if (!user?.id || !targetUserId) throw new Error('กรุณาเข้าสู่ระบบแล้วลองอีกครั้ง');
    await unblockUserAccount(user.id, targetUserId);
    if (profileRef.current?.id === user.id) setBlockedUserIds((prev) => prev.filter((id) => id !== targetUserId));
    return true;
  }, [user?.id]);

  const reportContent = useCallback(async (reportData) => {
    if (!user?.id) throw new Error('กรุณาเข้าสู่ระบบก่อนส่งรายงาน');
    return submitContentReport({
      ...reportData,
      reporterId: user.id,
    });
  }, [user?.id]);

  const sendActivityInvite = async (candidate) => {
    if (!user?.id || !profile || !candidate?.id) {
      throw new Error('ไม่พบคู่สนทนาสำหรับส่งคำขอ');
    }
    const conversationId = `c-${[user.id, candidate.id].sort().join('-')}`;
    const alreadyMatched = acceptedIncomingLikes.some((like) => like.id === candidate.id)
      || (
        activeConversations.some((c) => c.id === conversationId && !c.isHidden)
        && !removedUserIds.has(candidate.id)
      );

    const activityName = candidate.meetup?.name || candidate.activityLabel || candidate.activity || 'ทำกิจกรรมที่สนใจ';
    const message = `สวัสดี! อยากชวนคุณ ${candidate.nickname || candidate.name} ไปร่วมกิจกรรม "${activityName}" ด้วยกันนะ 💬✨`;

    if (alreadyMatched) {
      const targetConversationId = await ensureConversation(candidate);
      await sendMessage(targetConversationId, message);
      return { matched: true, conversationId: targetConversationId };
    }

    // Not matched yet: Send like with invite message as pending decision
    setOptimisticHiddenIds((prev) => [...prev, candidate.id]);
    const result = await runOrQueue(
      'saveDecision',
      { otherUserId: candidate.id, decisionType: 'like', likeMessage: message, status: 'pending' },
      () => saveDecision(user.id, candidate.id, 'like', message, 'pending'),
      { dedupeKey: `decision:${candidate.id}` }
    );
    if (result?.matched) {
      const targetConversationId = await ensureConversation(candidate);
      updateHiddenConversations((current) => current.filter((id) => id !== targetConversationId));
      await sendMessage(targetConversationId, message);
      return { matched: true, conversationId: targetConversationId };
    }
    return { matched: false };
  };

  const matchProfile = async (candidate, likeMessage = '', kind = 'like') => {
    if (!user?.id || !candidate?.id) return { matched: false };
    if (secureDiscoveryConfigured()) {
      const result = await recordSecureDiscoveryAction(candidate.id, kind, likeMessage);
      setRewoundProfiles(current => current.filter(item => item.id !== candidate.id));
      setOptimisticHiddenIds((prev) => [...prev, candidate.id]);
      if (result.status !== 'accepted') return { matched: false };
      try {
        const conversationId = await createConversation(user.id, profile, candidate);
        return { matched: true, conversationId };
      } catch (error) {
        error.discoveryActionCommitted = true;
        throw error;
      }
    }
    setRemovedUserIds((current) => {
      if (!current.has(candidate.id)) return current;
      const next = new Set(current);
      next.delete(candidate.id);
      return next;
    });
    setOptimisticHiddenIds((prev) => [...prev, candidate.id]);
    let decisionCommitted = false;
    try {
      const isAlreadyAccepted = acceptedIncomingLikes.some((like) => like.id === candidate.id);
      const existingConvo = activeConversations.find(
        (c) => (c.profileId === candidate.id || c.participants?.includes(candidate.id)) && !c.isHidden
      );
      if (existingConvo && isAlreadyAccepted && !removedUserIds.has(candidate.id)) {
        return { matched: true, conversationId: existingConvo.id, alreadyMatched: true };
      }

      const result = await runOrQueue(
        'matchProfile',
        { profile, candidate, likeMessage },
        () => saveDecision(user.id, candidate.id, 'like', likeMessage, 'pending'),
        { dedupeKey: `decision:${candidate.id}` }
      );
      if (result?.queued) return { matched: false, queued: true };
      decisionCommitted = true;
      if (result?.matched) {
        const conversationId = await ensureConversation(candidate);
        updateHiddenConversations((current) => current.filter((id) => id !== conversationId));
        return { matched: true, conversationId };
      }
      return { matched: false };
    } catch (error) {
      console.error('matchProfile error:', error);
      if (!decisionCommitted) setOptimisticHiddenIds((current) => current.filter((id) => id !== candidate.id));
      else error.discoveryActionCommitted = true;
      throw error;
    }
  };

  const sendMessage = async (conversationId, text, options = {}) => {
    const trimmedText = text.trim();
    if (!trimmedText || !user?.id) return false;
    const targetConversation = conversations.find((conversation) => conversation.id === conversationId);
    if (targetConversation?.encryptionPending) {
      try {
        const prepared = await ensureConversationEncryption(conversationId, user.id, {}, true);
        if (prepared?.conversationKey) {
          setConversations((current) => current.map((conversation) => (
            conversation.id === conversationId
              ? { ...conversation, encryptionPending: false, encryptionError: null }
              : conversation
          )));
        } else {
          throw new Error('missing key');
        }
      } catch {
        throw Object.assign(
          new Error('กำลังเชื่อมกุญแจเข้ารหัส ลองส่งอีกครั้งได้เลย ไม่ต้องรออัปเดตแอป'),
          { code: 'E2EE_KEY_MISSING' }
        );
      }
    }
    const clientOptions = {
      ...options,
      clientMessageId: options.clientMessageId || createClientMessageId(),
      clientSentAt: options.clientSentAt || Date.now(),
    };
    const optimisticMessage = {
      id: clientOptions.clientMessageId,
      sender: 'me',
      senderId: user.id,
      text: trimmedText,
      createdAt: clientOptions.clientSentAt,
      time: clientOptions.clientSentAt,
      ...(clientOptions.mediaType === 'video' ? {
        videoMode: clientOptions.videoMode,
        videoDuration: clientOptions.videoDuration,
        ...(Number.isFinite(clientOptions.videoStartMs) ? { videoStartMs: clientOptions.videoStartMs } : {}),
        ...(Number.isFinite(clientOptions.videoEndMs) ? { videoEndMs: clientOptions.videoEndMs } : {}),
      } : {}),
      ...(clientOptions.mediaType === 'image' && clientOptions.viewMode ? { viewMode: clientOptions.viewMode } : {}),
      ...(clientOptions.mediaType ? { mediaType: clientOptions.mediaType } : {}),
      ...(clientOptions.callType ? { callType: clientOptions.callType } : {}),
      ...(typeof clientOptions.callDuration === 'number' ? { callDuration: clientOptions.callDuration } : {}),
      ...(clientOptions.callStatus ? { callStatus: clientOptions.callStatus } : {}),
      ...(clientOptions.callTime ? { callTime: clientOptions.callTime } : {}),
      ...(clientOptions.mediaUrl ? { mediaUrl: clientOptions.mediaUrl } : {}),
      ...(Array.isArray(clientOptions.mediaUrls) ? { mediaUrls: clientOptions.mediaUrls } : {}),
      ...(typeof clientOptions.audioDuration === 'number' ? { audioDuration: clientOptions.audioDuration } : {}),
      ...(clientOptions.mediaType === 'track' ? {
        ...(clientOptions.trackId ? { trackId: clientOptions.trackId } : {}),
        ...(clientOptions.trackName ? { trackName: clientOptions.trackName } : {}),
        ...(clientOptions.artists ? { artists: clientOptions.artists } : {}),
        ...(clientOptions.albumArt ? { albumArt: clientOptions.albumArt } : {}),
        ...(clientOptions.previewUrl ? { previewUrl: clientOptions.previewUrl } : {}),
        ...(clientOptions.externalUrl ? { externalUrl: clientOptions.externalUrl } : {}),
        ...(Number.isFinite(Number(clientOptions.previewStartMs))
          ? { previewStartMs: Math.max(0, Math.round(Number(clientOptions.previewStartMs))) }
          : {}),
        ...(Number.isFinite(Number(clientOptions.previewEndMs))
          ? { previewEndMs: Math.max(0, Math.round(Number(clientOptions.previewEndMs))) }
          : {}),
      } : {}),
      ...(clientOptions.replyTo ? { replyTo: clientOptions.replyTo } : {}),
      ...(clientOptions.forwarded ? { forwarded: true, forwardedFrom: clientOptions.forwardedFrom } : {}),
      pendingSync: true,
    };
    setConversations((current) => current.map((conversation) => {
      if (conversation.id !== conversationId) return conversation;
      if ((conversation.messages || []).some((message) => message.id === optimisticMessage.id)) return conversation;
      const unreadCounts = { ...(conversation.unreadCounts || {}) };
      (conversation.participants || []).forEach((participantId) => {
        if (participantId !== user.id) unreadCounts[participantId] = (unreadCounts[participantId] || 0) + 1;
      });
      return {
        ...conversation,
        messages: [...(conversation.messages || []).slice(-499), optimisticMessage],
        lastMessage: trimmedText,
        lastMessageSenderId: user.id,
        lastMessageAt: clientOptions.clientSentAt,
        unreadCounts,
        updatedAt: clientOptions.clientSentAt,
      };
    }));
    try {
      const sendResult = await runOrQueue(
        'sendMessage',
        { conversationId, text: trimmedText, options: clientOptions },
        () => updateConversationMessage(conversationId, user.id, trimmedText, clientOptions),
        { dedupeKey: `message:${clientOptions.clientMessageId}` }
      );
      if (activeUserIdRef.current !== user.id) return false;
      setConversations((current) => current.map((conversation) => {
        if (conversation.id !== conversationId) return conversation;
        return {
          ...conversation,
          messages: (conversation.messages || []).map((msg) =>
            msg.id === clientOptions.clientMessageId
              ? { ...msg, pendingSync: Boolean(sendResult?.queued), sendStatus: sendResult?.queued ? 'queued' : 'sent' } : msg
          ),
        };
      }));
      return true;
    } catch (error) {
      setConversations((current) => current.map((conversation) => (
        conversation.id === conversationId
          ? { ...conversation, messages: (conversation.messages || []).filter((message) => message.id !== clientOptions.clientMessageId) }
          : conversation
      )));
      throw error;
    }
  };

  const retryFailedMessage = async (conversationId, messageId) => {
    if (!user?.id) return;
    const failed = await getFailedOfflineOperations(user.id);
    const operation = failed.find((item) => item.type === 'sendMessage'
      && item.payload?.conversationId === conversationId && item.payload?.options?.clientMessageId === messageId);
    if (!operation || activeUserIdRef.current !== user.id) return;
    await retryFailedOfflineOperation(user.id, operation.id);
    if (activeUserIdRef.current !== user.id) return;
    setConversations((current) => current.map((room) => room.id !== conversationId ? room : { ...room,
      messages: (room.messages || []).map((item) => item.id !== messageId ? item : { ...item, pendingSync: true, sendStatus: 'queued' }) }));
  };

  const cacheConversationMessages = (conversationId, messages) => {
    if (!conversationId || !Array.isArray(messages)) return;
    setConversations((current) => {
      let changed = false;
      const next = current.map((conversation) => {
        if (conversation.id !== conversationId) return conversation;
        const currentMessages = Array.isArray(conversation.messages) ? conversation.messages : [];
        const incomingIds = new Set(messages.map((message) => message?.id).filter(Boolean));
        const oldestIncoming = messages[0];
        const oldestIncomingMs = toCachedTimestampMillis(oldestIncoming?.createdAt || oldestIncoming?.time);
        const messagesById = new Map();
        currentMessages.forEach((message) => {
          if (!message?.id) return;
          const isIncoming = incomingIds.has(message.id);
          const isOlderThanWindow = Boolean(oldestIncoming)
            && toCachedTimestampMillis(message.createdAt || message.time) < oldestIncomingMs;
          if (isIncoming || message.pendingSync || isOlderThanWindow) {
            messagesById.set(message.id, message);
          }
        });
        messages.forEach((message) => {
          if (!message?.id) return;
          messagesById.set(message.id, preferDecryptedMessage(messagesById.get(message.id), message));
        });
        const nextMessages = sortConversationMessages([...messagesById.values()]);
        const previousLast = currentMessages[currentMessages.length - 1];
        const nextLast = nextMessages[nextMessages.length - 1];
        if (
          conversation.messagesPreviewOnly !== true
          && nextMessages.length === currentMessages.length
          && previousLast?.id === nextLast?.id
          && previousLast?.text === nextLast?.text
          && Boolean(previousLast?.decryptionFailed) === Boolean(nextLast?.decryptionFailed)
          && nextMessages.every((message, index) => message === currentMessages[index])
        ) {
          return conversation;
        }
        changed = true;
        return {
          ...conversation,
          messages: nextMessages,
          messagesPreviewOnly: false,
          ...(nextLast && !conversation.encryptionPending ? {
            lastMessage: nextLast.text || conversation.lastMessage,
            lastMessageSenderId: nextLast.senderId || conversation.lastMessageSenderId,
            lastMessageAt: nextLast.createdAt || conversation.lastMessageAt,
            lastMessageId: nextLast.id || conversation.lastMessageId,
          } : {}),
        };
      });
      return changed ? next : current;
    });
  };

  const markAsRead = async (conversationId) => {
    if (!user?.id || !conversationId) return;
    setConversations((current) => current.map((conversation) => (
      conversation.id === conversationId
        ? {
            ...conversation,
            unread: false,
            unreadCounts: { ...(conversation.unreadCounts || {}), [user.id]: 0 },
            participantSettings: {
              ...(conversation.participantSettings || {}),
              [user.id]: { ...(conversation.participantSettings?.[user.id] || {}), markedUnread: false },
            },
            mySettings: { ...(conversation.mySettings || {}), markedUnread: false },
          }
        : conversation
    )));
    return runOrQueue(
      'markConversationAsRead',
      { conversationId },
      () => markConversationAsRead(conversationId, user.id),
      { dedupeKey: `markRead:${conversationId}` }
    );
  };

  const saveProfile = async (profileData) => {
    const meetupOnly = Boolean(
      profileData
      && typeof profileData === 'object'
      && Object.keys(profileData).length === 1
      && Object.prototype.hasOwnProperty.call(profileData, 'meetup')
    );
    const locationOnly = Boolean(
      profileData
      && typeof profileData === 'object'
      && Object.keys(profileData).length === 1
      && Object.prototype.hasOwnProperty.call(profileData, 'locationEnabled')
    );
    if (!user?.id) throw new Error('กรุณาเข้าสู่ระบบก่อนบันทึกโปรไฟล์');
    const profileOwnerId = user.id;
    const nextProfileData = {
      ...profileData,
      ...(typeof profileData.name === 'string' ? { name: profileData.name.trim() } : {}),
    };
    const isAvatarChanged = (
      nextProfileData.avatarUri !== undefined &&
      nextProfileData.avatarUri !== profile?.avatarUri
    );
    const isAdminProfile = isPrivilegedProfile(profile, user);
    const canBypassFaceCheck = canBypassPhotoVerification(profile, user, nextProfileData.avatarUri);
    if (isAvatarChanged && profile?.isFaceVerified === true && nextProfileData.isFaceVerified !== true && !canBypassFaceCheck) {
      throw new Error('กรุณาเลือกรูปหลักใหม่และยืนยันใบหน้าให้ผ่านก่อนเปลี่ยนรูป');
    }
    const nextProfile = withProfileDefaults({
      ...profile,
      ...nextProfileData,
      ...(isAvatarChanged && nextProfileData.isFaceVerified !== true && !canBypassFaceCheck && profile?.isFaceVerified && profile?.autoVerifyFace !== true ? {
        isFaceVerified: false,
        faceMatchScore: null,
        faceVerificationStatus: 'unverified',
      } : {}),
      id: user.id,
      email: nextProfileData.email || user.email || profile?.email || '',
      // Profile data revision is separate from the uploaded image revision.
      updatedAt: Date.now(),
      privacy: { ...profile?.privacy, ...nextProfileData.privacy },
      matchingPreferences: {
        ...profile?.matchingPreferences,
        ...nextProfileData.matchingPreferences,
      },
    });
    const savedProfile = await runOrQueue(
      locationOnly ? 'saveLocationEnabled' : meetupOnly ? 'updateMeetup' : 'saveProfile',
      locationOnly
        ? { locationEnabled: nextProfile.locationEnabled === true }
        : meetupOnly
          ? { meetup: nextProfile.meetup, privacy: nextProfile.privacy }
          : { profile: nextProfile },
      locationOnly
        ? () => updateUserLocationEnabled(user.id, nextProfile.locationEnabled === true)
        : meetupOnly
          ? () => updateUserMeetup(user.id, nextProfile.meetup, nextProfile.privacy)
          : () => persistProfileToFirestore(user.id, nextProfile),
      {
        dedupeKey: locationOnly ? 'saveLocationEnabled' : meetupOnly ? 'saveMeetup' : 'saveProfile',
      }
    );
    // Publish the change only after persistence or durable offline queuing.
    if (activeUserIdRef.current !== profileOwnerId) throw new Error('บัญชีเปลี่ยนแล้ว กรุณาลองอีกครั้ง');
    // A rejected image must not become the profile or overwrite the editor draft.
    const committedProfile = savedProfile && !savedProfile.queued && !meetupOnly && !locationOnly
      ? withProfileDefaults(savedProfile)
      : nextProfile;
    if (committedProfile.avatarUri) {
      ownPhotoCommitRef.current = {
        userId: profileOwnerId,
        avatarUri: committedProfile.avatarUri,
        avatarRevision: Number(committedProfile.avatarRevision) || 0,
      };
    }
    setProfile(committedProfile);
    void saveAccount({
      id: user.id,
      email: committedProfile.email || user.email,
      displayName: committedProfile.nickname || committedProfile.name || user.displayName,
      photoURL: committedProfile.avatarUri || committedProfile.photos?.[0] || user.photoURL,
      avatarUri: committedProfile.avatarUri || committedProfile.photos?.[0] || user.photoURL,
      avatarColor: committedProfile.avatarColor || null,
      avatarRevision: committedProfile.avatarRevision ?? 0,
      faculty: committedProfile.faculty || '',
      updatedAt: committedProfile.updatedAt,
    });
    return committedProfile;
  };

  const saveMatchingPreferences = async (matchingPreferences) => {
    if (!user?.id) throw new Error('กรุณาเข้าสู่ระบบก่อนบันทึกการตั้งค่าค้นหา');
    // Paid filter keys can only be changed with the advancedFilters entitlement.
    const nextPreferences = keepPaidMatchingPreferences({
      ...(profile?.matchingPreferences || {}),
      ...matchingPreferences,
    }, profile?.matchingPreferences, canAdvancedFilters);
    const expectedUserId = user.id;
    const result = await runOrQueue(
      'saveMatchingPreferences',
      { matchingPreferences: nextPreferences },
      () => updateUserMatchingPreferences(user.id, nextPreferences),
      { dedupeKey: 'saveMatchingPreferences' }
    );
    if (activeUserIdRef.current !== expectedUserId) throw new Error('บัญชีเปลี่ยนแล้ว กรุณาลองอีกครั้ง');
    setProfile((current) => withProfileDefaults({
      ...(current || {}),
      matchingPreferences: nextPreferences,
    }));
    return result;
  };

  // คำนวณระยะห่างจริงจาก GPS ของผู้ใช้ + รวม CAMPUS_SPOTS ทั้งหมด
  const computedSpots = useMemo(() => {
    const firestoreSpotMap = new Map(campusSpots.map((s) => [s.id, s]));

    // สถานที่ในแอปเป็นของ ม.อ. หาดใหญ่ แสดงเฉพาะคนที่อยู่วิทยาเขตนั้น
    // (สถานที่จากเซิร์ฟเวอร์ถูกกรองตามวิทยาเขตมาแล้ว)
    const ownCampus = campusScope.campus;
    const localSpots = ownCampus === undefined
      ? CAMPUS_SPOTS
      : CAMPUS_SPOTS.filter((spot) => campusHoldsSpot(ownCampus, spot));
    const mergedList = localSpots.map((localSpot) => {
      const remote = firestoreSpotMap.get(localSpot.id);
      if (remote) {
        firestoreSpotMap.delete(localSpot.id);
        const localLatitude = normalizeCoordinate(localSpot.latitude, -90, 90);
        const localLongitude = normalizeCoordinate(localSpot.longitude, -180, 180);
        const remoteLatitude = normalizeCoordinate(remote.latitude, -90, 90)
          ?? normalizeCoordinate(remote.lat, -90, 90);
        const remoteLongitude = normalizeCoordinate(remote.longitude, -180, 180)
          ?? normalizeCoordinate(remote.lng, -180, 180);
        // A remote category in the six-category scheme was set on purpose; an
        // older one (cafe, chill, …) gives way to the curated local data.
        const remoteCategory = PLACE_CATEGORY_IDS.has(remote.category) ? remote.category : null;
        return {
          ...localSpot,
          ...remote,
          category: remoteCategory || localSpot.category,
          categoryLabel: remote.categoryLabel || localSpot.categoryLabel,
          group: (remoteCategory && remote.group) || localSpot.group,
          latitude: remoteLatitude ?? localLatitude,
          longitude: remoteLongitude ?? localLongitude,
        };
      }
      return localSpot;
    });

    // รวม spots เพิ่มเติมจาก Firestore (ถ้ามี)
    firestoreSpotMap.forEach((remoteSpot) => {
      const latitude = normalizeCoordinate(remoteSpot.latitude, -90, 90)
        ?? normalizeCoordinate(remoteSpot.lat, -90, 90);
      const longitude = normalizeCoordinate(remoteSpot.longitude, -180, 180)
        ?? normalizeCoordinate(remoteSpot.lng, -180, 180);
      mergedList.push({
        ...remoteSpot,
        category: canonicalPlaceCategory(remoteSpot.category),
        ...(latitude !== null ? { latitude } : {}),
        ...(longitude !== null ? { longitude } : {}),
      });
    });

    return mergedList.map((spot) => {
      const distKm = getSpotDistanceFromUser(profile, spot);
      const distanceKm = Number.isFinite(distKm) ? distKm : null;
      return {
        ...spot,
        distanceKm,
        distance: formatDistance(distanceKm),
      };
    }).sort((a, b) => {
      // เรียงจากใกล้ไปไกล
      const aDistance = a.distanceKm ?? Number.POSITIVE_INFINITY;
      const bDistance = b.distanceKm ?? Number.POSITIVE_INFINITY;
      if (aDistance !== bDistance) return aDistance - bDistance;
      return String(a.name || '').localeCompare(String(b.name || ''), 'th');
    });
  }, [campusScope.campus, campusSpots, profile?.latitude, profile?.longitude]);

  const chooseMeetup = async (spot, schedule = null) => {
    const scheduleInfo = schedule
      ? withScheduleTimestamp(schedule)
      : { date: null, startTime: null, endTime: null };
    const scheduledAtText = schedule
      ? `${formatScheduleDate(scheduleInfo.date)} · ${scheduleInfo.startTime}–${scheduleInfo.endTime}`
      : 'ยังไม่ได้กำหนดเวลา';
    const newMeetup = { ...spot, schedule: scheduleInfo, scheduledAt: scheduledAtText };
    setSelectedMeetup(newMeetup);
    if (user?.id) {
      await saveProfile({ meetup: newMeetup });
    }
  };

  const updateMeetupSchedule = async (schedule) => {
    if (!selectedMeetup) return;
    const scheduleInfo = withScheduleTimestamp(schedule);
    const scheduledAtText = `${formatScheduleDate(scheduleInfo.date)} · ${scheduleInfo.startTime}–${scheduleInfo.endTime}`;
    const updatedMeetup = { ...selectedMeetup, schedule: scheduleInfo, scheduledAt: scheduledAtText };
    setSelectedMeetup(updatedMeetup);
    if (user?.id) {
      await saveProfile({ meetup: updatedMeetup });
    }
  };

  const clearMeetup = async () => {
    setSelectedMeetup(null);
    if (user?.id) {
      await saveProfile({ meetup: null });
    }
  };

  useEffect(() => {
    if (!profile?.id || profile.id !== user?.id || cacheHydratedUserId !== user.id) return;
    void saveFastBootData({ profile });
    void saveAccount({
      id: profile.id, email: user.email || profile.email,
      displayName: profile.nickname || profile.name || user.displayName,
      photoURL: profile.avatarUri || profile.photos?.[0] || user.photoURL,
      avatarUri: profile.avatarUri || profile.photos?.[0] || user.photoURL,
      avatarRevision: profile.avatarRevision, avatarColor: profile.avatarColor || null,
      faculty: profile.faculty || '', updatedAt: profile.updatedAt,
    });
  }, [cacheHydratedUserId, profile, user?.id, user?.email, user?.displayName, user?.photoURL]);

  // Local mirror of a server decision; scores never reach the client.
  // The write can land a moment after the verification call returns, and a
  // two-second cache fallback must not be treated as the committed photo.
  const markFaceVerified = useCallback(async (expectedAvatarUri = null) => {
    const ownerId = activeUserIdRef.current;
    if (!ownerId) return null;
    const expectsPhoto = typeof expectedAvatarUri === 'string' && expectedAvatarUri.length > 0;
    let committed = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        committed = await getUserProfile(ownerId, { fresh: true });
      } catch {
        committed = null;
      }
      if (activeUserIdRef.current !== ownerId) return null;
      if (committed?.id !== ownerId) committed = null;
      const photoReady = !expectsPhoto || sameProfilePhoto(committed?.avatarUri, expectedAvatarUri);
      if (committed?.isFaceVerified === true && photoReady) break;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
    }
    if (activeUserIdRef.current !== ownerId || committed?.id !== ownerId) return null;
    const verifiedProfile = withProfileDefaults(committed);
    const verifiedPhotoReady = !expectsPhoto || sameProfilePhoto(verifiedProfile.avatarUri, expectedAvatarUri);
    if (verifiedProfile.isFaceVerified !== true || !verifiedPhotoReady) return null;
    ownPhotoCommitRef.current = {
      userId: ownerId,
      avatarUri: verifiedProfile.avatarUri || null,
      avatarRevision: Number(verifiedProfile.avatarRevision) || 0,
    };
    setProfile(verifiedProfile);
    return verifiedProfile;
  }, []);

  const switchAdminRole = useCallback(async (targetAdminState) => {
    if (!user?.id) throw new Error('กรุณาเข้าสู่ระบบก่อน');
    const userEmail = (user?.email || profile?.email || '').toLowerCase().trim();
    const isSuper = userEmail === '6710210317@psu.ac.th' || userEmail === 'doralaikon.th@gmail.com';
    const override = getAdminModeOverride(profile, user, userEmail);
    const currentlyAdmin = typeof override === 'boolean'
      ? override
      : (profile?.isAdmin === false || profile?.role === 'user')
        ? false
        : Boolean(profile?.isAdmin === true || profile?.role === 'admin' || user?.isAdmin === true || user?.role === 'admin' || isSuper);
    const fallbackNewAdmin = typeof targetAdminState === 'boolean' ? targetAdminState : !currentlyAdmin;
    let newAdmin = fallbackNewAdmin;

    try {
      const res = await callFunction('switchAdminMode', {
        isAdmin: fallbackNewAdmin,
      });
      if (typeof res?.isAdmin === 'boolean') {
        newAdmin = res.isAdmin;
      }
      try {
        await getCurrentUserIdToken(true);
      } catch (err) {
        console.warn('[AppContext] Failed to force token refresh:', err);
      }
    } catch (err) {
      if (isSuper) {
        console.warn('[AppContext] switchAdminMode server call failed for super admin; applying mode switch locally:', err?.message || err);
        newAdmin = fallbackNewAdmin;
      } else {
        throw err;
      }
    }

    rememberAdminModeOverride(user.id, userEmail, newAdmin);
    void AsyncStorage.setItem(`${ADMIN_MODE_STORAGE_PREFIX}${user.id}`, newAdmin ? 'admin' : 'user').catch(() => {});

    if (newAdmin && user?.id && !RUST_BACKEND) {
      try {
        const targetDb = db || requireFirebase()?.db;
        if (targetDb) {
          void updateDoc(doc(targetDb, 'profiles', user.id), {
            isFaceVerified: true,
            faceMatchScore: 100,
            faceVerificationStatus: 'verified',
            isDiscoverable: true,
          }).catch(() => {});
          void updateDoc(doc(targetDb, 'users', user.id), {
            isFaceVerified: true,
            faceMatchScore: 100,
            faceVerificationStatus: 'verified',
          }).catch(() => {});
        }
      } catch (syncErr) {
        console.warn('[AppContext] switchAdmin sync skipped:', syncErr?.message || syncErr);
      }
    }

    setProfile((prev) => {
      const updated = withProfileDefaults({
        ...(prev || {}),
        id: prev?.id || user.id,
        email: prev?.email || user.email || '',
        isAdmin: newAdmin,
        role: newAdmin ? 'admin' : 'user',
        ...(newAdmin ? {
          isFaceVerified: true,
          faceMatchScore: 100,
          faceVerificationStatus: 'verified',
          autoVerifyFace: true,
          isDiscoverable: true,
        } : {}),
      }, user);
      saveFastBootData({ profile: updated });
      return updated;
    });
    return newAdmin;
  }, [user, profile]);

  const toggleMeetupAcceptanceInChat = async (conversationId, hostUserId, spotName, meetup = null) => {
    if (!user?.id || !conversationId) return false;
    const currentConversation = conversations.find((conversation) => conversation.id === conversationId);
    if (currentConversation?.encryptionPending) return false;
    const currentlyAccepted = (currentConversation?.meetupAcceptedUsers || []).includes(user.id);
    const shouldAccept = !currentlyAccepted;

    const resolvedMeetup = meetup
      || currentConversation?.meetup
      || currentConversation?.selectedMeetup
      || currentConversation?.participantProfiles?.[hostUserId]?.meetup
      || null;

    if (shouldAccept) {
      if (resolvedMeetup && isMeetupExpired(resolvedMeetup)) {
        throw new Error('นัดหมายนี้เลยกำหนดเวลาแล้ว ไม่สามารถตอบรับได้');
      }
    } else {
      if (resolvedMeetup) {
        const cancelCheck = canCancelMeetup(resolvedMeetup);
        if (!cancelCheck.allowed) {
          throw new Error(cancelCheck.reason || 'ไม่อนุญาตให้ยกเลิกก่อนวันนัดจริง 1 วัน');
        }
      }
    }

    const clientSentAt = Date.now();
    const clientMessageId = createClientMessageId();
    const noticeText = shouldAccept
      ? `ตอบรับนัดหมายที่ ${spotName || 'จุดนัดพบ'} แล้ว`
      : `ยกเลิกการตอบรับนัดหมายที่ ${spotName || 'จุดนัดพบ'}`;
    setConversations((current) => current.map((conversation) => {
      if (conversation.id !== conversationId) return conversation;
      const acceptedUsers = Array.isArray(conversation.meetupAcceptedUsers) ? conversation.meetupAcceptedUsers : [];
      return {
        ...conversation,
        meetupAcceptedUsers: shouldAccept
          ? Array.from(new Set([...acceptedUsers, user.id]))
          : acceptedUsers.filter((id) => id !== user.id),
        messages: [...(conversation.messages || []).slice(-499), {
          id: clientMessageId,
          senderId: user.id,
          sender: 'me',
          text: noticeText,
          isSystem: true,
          createdAt: clientSentAt,
          time: clientSentAt,
          pendingSync: true,
        }],
        lastMessage: noticeText,
        lastMessageSenderId: user.id,
        lastMessageAt: clientSentAt,
        updatedAt: clientSentAt,
      };
    }));
    const options = { shouldAccept, clientMessageId, clientSentAt, meetup: resolvedMeetup };
    await runOrQueue(
      'toggleMeetupAcceptance',
      { conversationId, hostUserId, spotName, options },
      () => toggleMeetupAcceptance(conversationId, user.id, hostUserId, spotName, options),
      { dedupeKey: `meetupAcceptance:${conversationId}:${user.id}` }
    );
    return shouldAccept;
  };

  const cancelAppointmentAction = useCallback(async (appointment) => {
    if (!user?.id || !appointment?.id) return false;
    const targetMeetup = appointment.meetup || appointment;
    const cancelCheck = canCancelMeetup(targetMeetup);
    if (!cancelCheck.allowed) {
      throw new Error(cancelCheck.reason || 'ไม่อนุญาตให้ยกเลิกก่อนวันนัดจริง 1 วัน');
    }
    const previousAppointments = appointments;
    const cancelledAt = Date.now();
    setAppointments((current) => {
      const exists = current.some((item) => item.id === appointment.id);
      if (exists) {
        return current.map((item) => (
          item.id === appointment.id
            ? { ...item, status: 'cancelled', cancelledBy: user.id, cancelledAt, updatedAt: cancelledAt }
            : item
        ));
      }
      return [...current, { ...appointment, status: 'cancelled', cancelledBy: user.id, cancelledAt, updatedAt: cancelledAt }];
    });

    if (appointment.conversationId) {
      const targetConv = conversations.find((c) => c.id === appointment.conversationId);
      const isAcceptedInConv = Array.isArray(targetConv?.meetupAcceptedUsers)
        && targetConv.meetupAcceptedUsers.includes(user.id);
      if (isAcceptedInConv) {
        setConversations((current) => current.map((c) => {
          if (c.id !== appointment.conversationId) return c;
          return {
            ...c,
            meetupAcceptedUsers: (c.meetupAcceptedUsers || []).filter((uid) => uid !== user.id),
          };
        }));
        void toggleMeetupAcceptanceInChat(
          appointment.conversationId,
          appointment.hostId || user.id,
          appointment.meetup?.name || 'จุดนัดพบ',
          appointment.meetup
        ).catch((e) => console.warn('[AppContext] Could not un-accept in chat:', e));
      }
    }

    try {
      const firestoreResult = await runOrQueue(
        'cancelAppointment',
        { appointmentId: appointment.id },
        () => cancelAppointment(appointment.id, user.id),
        { dedupeKey: `cancelAppointment:${appointment.id}` }
      );
      return firestoreResult !== false || Boolean(appointment.isConversationDerived);
    } catch (error) {
      if (appointment.isConversationDerived) {
        return true;
      }
      setAppointments(previousAppointments);
      throw error;
    }
  }, [appointments, conversations, runOrQueue, toggleMeetupAcceptanceInChat, user?.id]);

  const updateChatSettingsInChat = async (conversationId, settings) => {
    if (!user?.id || !conversationId) return;
    // Inbox organization is confirmed by the server before showing success.
    // An older server or an offline device must not display an unsaved pin.
    const confirmed = 'isPinned' in settings || 'markedUnread' in settings;
    if (confirmed) await updateChatSettings(conversationId, user.id, settings);
    setConversations((current) => current.map((conversation) => (
      conversation.id === conversationId
        ? {
            ...conversation,
            participantSettings: {
              ...(conversation.participantSettings || {}),
              [user.id]: { ...(conversation.participantSettings?.[user.id] || {}), ...settings },
            },
            mySettings: { ...(conversation.mySettings || {}), ...settings },
          }
        : conversation
    )));
    if (confirmed) return true;
    return runOrQueue(
      'updateChatSettings',
      { conversationId, settings },
      () => updateChatSettings(conversationId, user.id, settings),
      { dedupeKey: `chatSettings:${conversationId}:${Object.keys(settings).sort().join(',')}` }
    );
  };

  const unsendMessageInChat = async (conversationId, messageId) => {
    if (!user?.id || !conversationId || !messageId) return false;
    setConversations((current) => current.map((conversation) => {
      if (conversation.id !== conversationId) return conversation;
      const messages = (conversation.messages || []).filter((message) => message.id !== messageId);
      return { ...conversation, messages, lastMessage: messages[messages.length - 1]?.text || 'เริ่มบทสนทนาได้เลย' };
    }));
    await runOrQueue(
      'unsendMessage',
      { conversationId, messageId },
      () => unsendMessage(conversationId, messageId, user.id),
      { dedupeKey: `unsend:${conversationId}:${messageId}` }
    );
    return true;
  };

  const editMessageInChat = async (conversationId, messageId, newText, originalMessage = null) => {
    const trimmedText = String(newText || '').trim();
    if (!user?.id || !conversationId || !messageId || !trimmedText) return false;

    const currentConversation = conversations.find((conversation) => conversation.id === conversationId);
    const existingMessage = (currentConversation?.messages || []).find((m) => m.id === messageId)
      || (originalMessage?.id === messageId ? originalMessage : null);
    if (!currentConversation || !existingMessage) throw new Error('กำลังโหลดข้อความ กรุณาลองอีกครั้ง');
    if (existingMessage.senderId !== user.id) throw new Error('แก้ไขได้เฉพาะข้อความของคุณ');
    if (isOnline === false) throw new Error('กรุณาเชื่อมต่ออินเทอร์เน็ตเพื่อแก้ไขข้อความภายใน 5 นาที');
    if (existingMessage) {
      const createdAt = toCachedTimestampMillis(existingMessage.createdAt || existingMessage.time);
      if (createdAt && (Date.now() - createdAt > 5 * 60 * 1000)) {
        throw new Error('ไม่สามารถแก้ไขข้อความที่ส่งเกิน 5 นาทีแล้ว');
      }
    }

    const ownerId = user.id;
    const editToken = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const optimistic = optimisticMessageEdit(existingMessage, trimmedText, editToken);
    const settle = failed => {
      if (activeUserIdRef.current !== ownerId) return;
      setConversations(current => current.map(room => {
        if (room.id !== conversationId) return room;
        const messages = (room.messages || []).map(message => message.id === messageId
          ? settleMessageEdit(message, editToken, failed) : message);
        const last = messages[messages.length - 1];
        return { ...room, messages, ...(last?.id === messageId ? { lastMessage: last.text } : {}) };
      }));
    };
    setConversations((current) => current.map((conversation) => {
      if (conversation.id !== conversationId) return conversation;
      const messages = sortConversationMessages([
        ...(conversation.messages || []).filter(message => message.id !== messageId), optimistic,
      ]);
      const isLatest = messages[messages.length - 1]?.id === messageId;
      return {
        ...conversation,
        messages,
        ...(isLatest ? { lastMessage: trimmedText } : {}),
      };
    }));

    // The server enforces a five-minute deadline; do not queue an edit that
    // could silently expire offline. The editor retains the draft on failure.
    try {
      const edited = await editMessage(conversationId, messageId, ownerId, trimmedText);
      if (edited !== true) throw new Error('ข้อความนี้ไม่สามารถแก้ไขได้แล้ว');
      settle(false);
    } catch (error) {
      settle(true);
      throw error;
    }
    return true;
  };

  const deleteMessageForMeInChat = async (conversationId, messageId) => {
    if (!user?.id || !conversationId || !messageId) return false;
    setConversations((current) => current.map((conversation) => (
      conversation.id === conversationId
        ? { ...conversation, messages: (conversation.messages || []).filter((message) => message.id !== messageId) }
        : conversation
    )));
    await runOrQueue(
      'deleteMessageForUser',
      { conversationId, messageId },
      () => deleteMessageForUser(conversationId, messageId, user.id),
      { dedupeKey: `deleteForUser:${conversationId}:${messageId}` }
    );
    return true;
  };

  const reactToMessageInChat = async (conversationId, messageId, emoji) => {
    if (!user?.id || !conversationId || !messageId || !emoji) return false;

    const currentConversation = conversations.find((conversation) => conversation.id === conversationId);
    const currentMessage = currentConversation?.messages?.find((message) => message.id === messageId);
    const previousReaction = currentMessage?.reactions?.[user.id] || null;
    const previousReactionTime = currentMessage?.reactionTimes?.[user.id] || null;
    const nextReaction = previousReaction === emoji ? null : emoji;
    const nextReactionTime = nextReaction ? Date.now() : null;

    const applyLocalReaction = (reaction, expectedReaction, reactionTime) => {
      setConversations((currentConversations) => currentConversations.map((conversation) => {
        if (conversation.id !== conversationId) return conversation;
        let messageChanged = false;
        const messages = (conversation.messages || []).map((message) => {
          if (message.id !== messageId) return message;
          const reactions = { ...(message.reactions || {}) };
          const reactionTimes = { ...(message.reactionTimes || {}) };
          const currentReaction = reactions[user.id] || null;

          // Rollbacks should not overwrite a newer tap that has already changed
          // this message again while the previous Firestore request was pending.
          if (expectedReaction !== undefined && currentReaction !== expectedReaction) return message;
          if (reaction) {
            if (currentReaction === reaction) return message;
            reactions[user.id] = reaction;
            if (reactionTime) reactionTimes[user.id] = reactionTime;
            else delete reactionTimes[user.id];
          } else {
            if (!Object.prototype.hasOwnProperty.call(reactions, user.id)) return message;
            delete reactions[user.id];
            delete reactionTimes[user.id];
          }
          messageChanged = true;
          return { ...message, reactions, reactionTimes };
        });
        return messageChanged ? { ...conversation, messages } : conversation;
      }));
    };

    // Show the reaction immediately while Firestore completes its transaction.
    applyLocalReaction(nextReaction, undefined, nextReactionTime);
    try {
      await runOrQueue(
        'reactToMessage',
        { conversationId, messageId, emoji, desiredReaction: nextReaction },
        () => reactToMessage(conversationId, messageId, user.id, emoji, nextReaction)
      );
      return true;
    } catch (error) {
      applyLocalReaction(previousReaction, nextReaction, previousReactionTime);
      throw error;
    }
  };

  const getMeetupStats = useCallback((candidateOrProfile) => {
    if (!candidateOrProfile?.meetup) return null;
    const meetup = candidateOrProfile.meetup;
    const maxPeople = parseInt(meetup.schedule?.maxPeople, 10) || 2;
    const hostId = candidateOrProfile.id;

    const acceptedUsersSet = new Set();
    if (hostId) acceptedUsersSet.add(hostId);

    liveConversations.forEach((conv) => {
      if (conv.participants?.includes(hostId) && Array.isArray(conv.meetupAcceptedUsers)) {
        conv.meetupAcceptedUsers.forEach((uid) => {
          if (uid && uid !== hostId) {
            acceptedUsersSet.add(uid);
          }
        });
      }
    });

    const acceptedCount = acceptedUsersSet.size;
    const isFull = acceptedCount >= maxPeople;
    const remaining = Math.max(0, maxPeople - acceptedCount);

    return {
      maxPeople,
      acceptedCount,
      isFull,
      remaining,
      isAcceptedByMe: user?.id ? (acceptedUsersSet.has(user.id) && user.id !== hostId) : false,
    };
  }, [liveConversations, user?.id]);

  const isResolvingDistances = useMemo(
    () => availableProfiles.some((profileItem) => profileItem.distancePending),
    [availableProfiles]
  );
  const filteredAvailableProfiles = useMemo(() => {
    const hiddenIds = new Set([...optimisticHiddenIds, ...blockedUserIds]);
    const blocked = new Set(blockedUserIds);
    const visible = availableProfiles.filter((profileItem) => {
      if (blocked.has(profileItem.id)) return false;
      // A restored card stays up while distance and the old skip snapshot
      // catch up. A new pass or like still hides it immediately.
      if (Number.isFinite(profileItem.rewindPriority) && !optimisticHiddenIds.includes(profileItem.id)) return true;
      return !hiddenIds.has(profileItem.id);
    });
    return orderRecommendedProfiles(visible, preferences.recommendation);
  }, [availableProfiles, blockedUserIds, optimisticHiddenIds, preferences.recommendation]);

  const combinedAppointments = useMemo(() => {
    const result = [];
    const seenAppointmentIds = new Set();
    const seenConversationHostKeys = new Set();
    const currentUserId = user?.id;

    (appointments || []).forEach((apt) => {
      if (!apt?.id) return;
      result.push(apt);
      seenAppointmentIds.add(apt.id);
      if (apt.conversationId && apt.hostId) {
        seenConversationHostKeys.add(`${apt.conversationId}:${apt.hostId}`);
      }
    });

    if (!currentUserId) return result;

    (liveConversations || []).forEach((conv) => {
      if (!conv?.id || !Array.isArray(conv.participants)) return;
      const otherUserId = conv.profileId
        || conv.participants.find((p) => p !== currentUserId);
      if (!otherUserId) return;

      const acceptedUsers = Array.isArray(conv.meetupAcceptedUsers) ? conv.meetupAcceptedUsers : [];
      const isAcceptedByMe = acceptedUsers.includes(currentUserId);
      const isAcceptedByOther = acceptedUsers.includes(otherUserId);

      const otherProfile = conv.participantProfiles?.[otherUserId]
        || sharedProfilesById.get(otherUserId)
        || availableProfilesById.get(otherUserId)
        || {};

      const partnerMeetup = otherProfile.meetup
        || otherProfile.selectedMeetup
        || conv.participantProfiles?.[otherUserId]?.meetup
        || conv.participantProfiles?.[otherUserId]?.selectedMeetup
        || (conv.hostId === otherUserId ? conv.meetup : null)
        || conv.meetup
        || null;

      const partnerDate = partnerMeetup?.schedule?.date
        || (partnerMeetup?.scheduledFor ? String(partnerMeetup.scheduledFor) : null);

      // 1. Meetup created by the other person (hostId = otherUserId)
      if (partnerMeetup && partnerDate) {
        const appointmentId = `a-${conv.id}-${otherUserId}`;
        const hostKey = `${conv.id}:${otherUserId}`;

        if (!seenConversationHostKeys.has(hostKey) && !seenAppointmentIds.has(appointmentId)) {
          if (isAcceptedByMe) {
            seenAppointmentIds.add(appointmentId);
            seenConversationHostKeys.add(hostKey);
            result.push({
              id: appointmentId,
              conversationId: conv.id,
              hostId: otherUserId,
              guestId: currentUserId,
              participants: [otherUserId, currentUserId].sort(),
              meetup: partnerMeetup,
              schedule: partnerMeetup.schedule || {},
              scheduledFor: partnerMeetup.schedule?.scheduledFor || partnerMeetup.scheduledFor || null,
              status: 'active',
              isConversationDerived: true,
              isHost: false,
              createdAt: conv.updatedAt || Date.now(),
              updatedAt: conv.updatedAt || Date.now(),
            });
          } else {
            // Proposed meetup from the other person
            const proposedId = `proposed-${conv.id}-${otherUserId}`;
            if (!seenAppointmentIds.has(proposedId)) {
              seenAppointmentIds.add(proposedId);
              result.push({
                id: proposedId,
                conversationId: conv.id,
                hostId: otherUserId,
                guestId: currentUserId,
                participants: [otherUserId, currentUserId].sort(),
                meetup: partnerMeetup,
                schedule: partnerMeetup.schedule || {},
                scheduledFor: partnerMeetup.schedule?.scheduledFor || partnerMeetup.scheduledFor || null,
                status: 'pending',
                isConversationDerived: true,
                isHost: false,
                createdAt: conv.updatedAt || Date.now(),
                updatedAt: conv.updatedAt || Date.now(),
              });
            }
          }
        }
      }

      // 2. Meetup created by current user (hostId = currentUserId)
      const myMeetup = profile?.meetup
        || selectedMeetup
        || conv.participantProfiles?.[currentUserId]?.meetup
        || (conv.hostId === currentUserId ? conv.meetup : null)
        || null;

      const myDate = myMeetup?.schedule?.date
        || (myMeetup?.scheduledFor ? String(myMeetup.scheduledFor) : null);

      if (myMeetup && myDate) {
        const myAppointmentId = `a-${conv.id}-${currentUserId}`;
        const myHostKey = `${conv.id}:${currentUserId}`;

        if (!seenConversationHostKeys.has(myHostKey) && !seenAppointmentIds.has(myAppointmentId)) {
          if (isAcceptedByOther) {
            seenAppointmentIds.add(myAppointmentId);
            seenConversationHostKeys.add(myHostKey);
            result.push({
              id: myAppointmentId,
              conversationId: conv.id,
              hostId: currentUserId,
              guestId: otherUserId,
              participants: [currentUserId, otherUserId].sort(),
              meetup: myMeetup,
              schedule: myMeetup.schedule || {},
              scheduledFor: myMeetup.schedule?.scheduledFor || myMeetup.scheduledFor || null,
              status: 'active',
              isConversationDerived: true,
              isHost: true,
              createdAt: conv.updatedAt || Date.now(),
              updatedAt: conv.updatedAt || Date.now(),
            });
          }
        }
      }
    });

    return result;
  }, [appointments, availableProfilesById, liveConversations, profile, selectedMeetup, sharedProfilesById, user?.id]);

  const activeUserId = user?.id || profile?.id;
  const totalUnreadMessages = useMemo(() => {
    if (!activeUserId || !Array.isArray(activeConversations)) return 0;
    return activeConversations.reduce((sum, item) => {
      const count = item.unreadCounts?.[activeUserId] || item.unread || 0;
      return sum + (typeof count === 'number' && count > 0 ? count : 0);
    }, 0);
  }, [activeConversations, activeUserId]);

  useEffect(() => {
    if (user?.id) {
      void updateNotificationBadgeAsync(totalUnreadMessages);
    } else {
      void clearNotificationBadgeAsync();
    }
  }, [totalUnreadMessages, user?.id]);

  // Most actions below are re-created on every render. Calls are routed through
  // a ref so the exposed identities stay stable without capturing stale state.
  const latestActionsRef = useRef(null);
  latestActionsRef.current = {
    blockUser,
    cancelAppointment: cancelAppointmentAction,
    cancelOutgoingLike: cancelOutgoingLikeAction,
    chooseMeetup,
    clearMeetup,
    deleteMessageForMeInChat,
    dismissProfile,
    ensureConversation,
    getMeetupStats,
    loadMoreProfiles: loadMoreDiscoveryProfiles,
    refreshDiscovery: () => discoverySubscriptionRef.current?.refresh?.(),
    retryDiscovery: () => {
      setDiscoveryError(null);
      setDiscoveryRetryKey((current) => current + 1);
    },
    retryConversations: () => setConversationRetryKey((current) => current + 1),
    refreshLikes: async () => {
      setDecisionsError(null);
      try {
        if (typeof refreshSecureDiscovery === 'function') {
          await refreshSecureDiscovery();
        }
      } catch (err) {
        console.warn('[AppContext] refreshSecureDiscovery error:', err);
      }
      setRetryKey((current) => current + 1);
    },
    loadMoreIncomingLikes: () => decisionSubscriptionRef.current?.loadMore?.(),
    markAsRead,
    markFaceVerified,
    switchAdminRole,
    matchProfile,
    reactToMessageInChat,
    recycleSkippedProfiles,
    removeConversation,
    reportContent,
    resetMatching,
    rewindProfileAction,
    respondToLike,
    saveMatchingPreferences,
    saveProfile,
    sendActivityInvite,
    sendMessage,
    retryFailedMessage,
    cacheConversationMessages,
    syncNow,
    toggleMeetupAcceptanceInChat,
    unblockUser,
    editMessageInChat,
    unsendMessageInChat,
    updateChatSettingsInChat,
    updateMeetupSchedule,
    deleteAccount: async () => {
      if (!user?.id) throw new Error('กรุณาเข้าสู่ระบบก่อนลบบัญชี');
      accountDeletedRef.current = true;
      try {
        await deleteAccountData(user.id, user.email);
      } catch (error) {
        accountDeletedRef.current = error?.accountDeleted === true;
        throw error;
      }
    },
  };

  const actions = useMemo(() => {
    const bound = {};
    Object.keys(latestActionsRef.current).forEach((name) => {
      bound[name] = (...args) => latestActionsRef.current[name](...args);
    });
    bound.showPrivacyPolicy = () => setShowPrivacyPolicy(true);
    bound.hidePrivacyPolicy = () => setShowPrivacyPolicy(false);
    return bound;
  }, []);

  const profileSlice = useMemo(
    () => ({ profile, profileError: dataError, profileLoading }),
    [dataError, profile, profileLoading],
  );

  // Plus members see cards, so the badge follows those cards once the
  // snapshot has arrived. A raw server count includes likes whose profiles
  // are hidden, which left the likes screen saying a profile was still loading.
  const pendingLikeCount = !secureDiscoveryConfigured()
    ? allPendingIncomingLikes.length
    : (!canSeeIncomingLikes || !decisionSnapshots || decisionSnapshots.hasMorePending === true)
      ? serverPendingLikeCount
      : allPendingIncomingLikes.length;
  const badgeSlice = useMemo(
    () => ({
      conversationCount: activeConversations.length,
      matchedCount: matchedProfileIds.length,
      pendingLikeCount,
      totalUnreadMessages,
    }),
    [activeConversations.length, matchedProfileIds.length, pendingLikeCount, totalUnreadMessages],
  );

  const conversationsSlice = useMemo(() => ({
    isConversationsLoading: Boolean(user?.id && (conversationInbox.userId !== user.id || !conversationInbox.ready)),
    conversationsError: conversationInbox.userId === user?.id ? conversationInbox.error : null,
    conversationsOnline: isOnline,
    conversationsNetworkReady: networkReady,
    allConversations: liveConversations,
    conversations: activeConversations,
    hiddenConversationIds,
    totalUnreadMessages,
  }), [
    conversationInbox,
    user?.id,
    isOnline,
    networkReady,
    activeConversations,
    hiddenConversationIds,
    liveConversations,
    totalUnreadMessages,
  ]);

  const feedSlice = useMemo(() => ({
    pendingIncomingLikeCount: pendingLikeCount,
    hasMorePendingLikes: canSeeIncomingLikes && decisionSnapshots?.hasMorePending === true,
    isLoadingMorePendingLikes: decisionSnapshots?.isLoadingMorePending === true,
    discoveryActionCount,
    canRewindSkippedProfiles: decisionSnapshots?.canRewind === true,
    acceptedIncomingLikes,
    availableProfiles: filteredAvailableProfiles,
    blockedUserIds,
    campusSpots: computedSpots,
    campus: campusScope.campus || null,
    campuses: campusScope.campuses,
    hasMoreProfiles: hasMoreDiscoveryProfiles,
    incomingLikes,
    isDiscoveryReady,
    discoveryError,
    isLoadingMoreProfiles: isLoadingMoreDiscoveryProfiles,
    discoveryNextRecycleAt,
    discoveryRecycledProfileIds,
    isLikesLoading: (decisionSnapshots === null && !incomingLikes.length)
      || (decisionSnapshots?.isLoadingMorePending === true),
    likesError: decisionsError || null,
    isResolvingDistances,
    matchedProfileIds,
    outgoingLikes,
    pendingIncomingLikes,
    pendingOutgoingLikes,
    selectedMeetup,
  }), [
    pendingLikeCount,
    canSeeIncomingLikes,
    discoveryActionCount,
    acceptedIncomingLikes,
    blockedUserIds,
    campusScope,
    computedSpots,
    decisionsError,
    decisionSnapshots,
    discoveryError,
    discoveryNextRecycleAt,
    discoveryRecycledProfileIds,
    filteredAvailableProfiles,
    hasMoreDiscoveryProfiles,
    incomingLikes,
    isDiscoveryReady,
    isLoadingMoreDiscoveryProfiles,
    isResolvingDistances,
    matchedProfileIds,
    outgoingLikes,
    pendingIncomingLikes,
    pendingOutgoingLikes,
    selectedMeetup,
  ]);

  const appointmentsSlice = useMemo(
    () => ({ appointments: combinedAppointments }),
    [combinedAppointments],
  );

  // Subscriptions keep retrying every few seconds during an outage, so the
  // banner stays while errors keep arriving and clears soon after they stop.
  useEffect(() => {
    if (!serverTroubleAt) return undefined;
    setServerTrouble(true);
    const timer = setTimeout(() => setServerTrouble(false), SERVER_TROUBLE_TTL_MS);
    return () => clearTimeout(timer);
  }, [serverTroubleAt]);

  // A blocking load error retries on its own while online; nobody should
  // have to keep tapping through a server outage.
  useEffect(() => {
    if (!dataError || !isOnline) return undefined;
    const timer = setTimeout(() => {
      setDataError(null);
      setRetryKey((current) => current + 1);
      void syncNow();
    }, BLOCKING_RETRY_MS);
    return () => clearTimeout(timer);
  }, [dataError, isOnline, syncNow]);

  const syncSlice = useMemo(() => ({
    isOnline,
    isSyncing,
    lastSyncError,
    lastSyncedAt,
    networkReady,
    pendingSyncCount,
    serverTrouble: isOnline && serverTrouble,
  }), [isOnline, isSyncing, lastSyncError, lastSyncedAt, networkReady, pendingSyncCount, serverTrouble]);

  const value = useMemo(() => ({
    ...actions,
    profile,
    profileLoading,
    conversations: activeConversations,
    allConversations: liveConversations,
    totalUnreadMessages,
    hiddenConversationIds,
    availableProfiles: filteredAvailableProfiles,
    hasMoreProfiles: hasMoreDiscoveryProfiles,
    isLoadingMoreProfiles: isLoadingMoreDiscoveryProfiles,
    isDiscoveryReady,
    matchedProfileIds,
    incomingLikes,
    pendingIncomingLikes,
    acceptedIncomingLikes,
    outgoingLikes,
    pendingOutgoingLikes,
    appointments: combinedAppointments,
    campusSpots: computedSpots,
    campus: campusScope.campus || null,
    campuses: campusScope.campuses,
    selectedMeetup,
    blockedUserIds,
    isOnline,
    networkReady,
    pendingSyncCount,
    isSyncing,
    lastSyncedAt,
    lastSyncError,
    privacyPolicyVisible: showPrivacyPolicy,
  }), [
    acceptedIncomingLikes,
    actions,
    activeConversations,
    combinedAppointments,
    blockedUserIds,
    campusScope,
    computedSpots,
    filteredAvailableProfiles,
    hasMoreDiscoveryProfiles,
    hiddenConversationIds,
    incomingLikes,
    isDiscoveryReady,
    liveConversations,
    matchedProfileIds,
    outgoingLikes,
    pendingOutgoingLikes,
    isOnline,
    isLoadingMoreDiscoveryProfiles,
    isSyncing,
    lastSyncError,
    lastSyncedAt,
    networkReady,
    pendingIncomingLikes,
    pendingSyncCount,
    profile,
    profileLoading,
    selectedMeetup,
    showPrivacyPolicy,
    totalUnreadMessages,
  ]);


  const blockingError = (user?.id ? dataError : null) || (!isOnline && user?.id && !profile
    ? new Error('อุปกรณ์นี้ยังไม่มีข้อมูลที่บันทึกไว้ กรุณาเชื่อมต่ออินเทอร์เน็ตอย่างน้อยหนึ่งครั้ง')
    : null);

  if (blockingError) {
    return (
      <View style={{ flex: 1, backgroundColor: '#0B0D14' }}>
        <Image
          pointerEvents="none"
          resizeMode="cover"
          source={loginHeroPhoto}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(11,13,20,0.5)', 'rgba(11,13,20,0.78)', 'rgba(11,13,20,0.95)']}
          locations={[0, 0.45, 0.9]}
          style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28 }}
        >
          <View style={{ alignItems: 'center', maxWidth: 340, width: '100%', backgroundColor: 'rgba(20,24,34,0.92)', padding: 24, borderRadius: 28, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' }}>
            <View style={{ alignItems: 'center', backgroundColor: 'rgba(255,75,75,0.15)', borderRadius: 28, height: 56, justifyContent: 'center', marginBottom: 12, width: 56 }}>
              <FeatureIcon color="#FF4B4B" name="exclamationmark.triangle.fill" size={26} />
            </View>
            <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800', textAlign: 'center' }}>
              {!isOnline ? 'ยังไม่มีข้อมูลออฟไลน์' : isServerTroubleError(blockingError) ? 'ระบบขัดข้องชั่วคราว' : 'โหลดข้อมูลไม่สำเร็จ'}
            </Text>
            <Text style={{ color: '#B6BDC8', marginTop: 8, textAlign: 'center', fontSize: 13, lineHeight: 18 }}>
              {(() => {
                if (isOnline && isServerTroubleError(blockingError)) {
                  return 'ข้อมูลของคุณปลอดภัย แอปจะลองเชื่อมต่อใหม่ให้อัตโนมัติ';
                }
                const msg = String(blockingError.message || '');
                if (/deadline[-_ ]?exceeded|timed?[-_ ]?out|timeout/i.test(msg)) {
                  return 'การเชื่อมต่อใช้เวลานานเกินไป กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง';
                }
                if (/network|offline|unavailable|internet|connection/i.test(msg)) {
                  return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต';
                }
                return msg || 'กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง';
              })()}
            </Text>
            <Pressable
              onPress={() => {
                setDataError(null);
                setRetryKey((current) => current + 1);
                void syncNow();
              }}
              style={{ backgroundColor: '#111318', borderColor: 'rgba(255,255,255,0.2)', borderRadius: 24, borderWidth: 1, marginTop: 20, paddingHorizontal: 22, paddingVertical: 12 }}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>{isOnline ? 'ลองใหม่อีกครั้ง' : 'รอการเชื่อมต่อ'}</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                setDataError(null);
                try {
                  await signOutUser();
                } catch (e) {
                  console.warn('[AppContext] Sign out from blocking error failed:', e);
                }
              }}
              style={{ marginTop: 12, paddingHorizontal: 20, paddingVertical: 8 }}
            >
              <Text style={{ color: '#FF7B7B', fontWeight: '600', fontSize: 13 }}>ออกจากระบบ</Text>
            </Pressable>
          </View>
        </LinearGradient>
      </View>
    );
  }

  // Show consent modal for users who haven't accepted yet (after setup is complete)
  const needsConsent = Boolean(profile && !profile.isNewUser && !profile.consentAcceptedAt && !profileLoading);

  const handleConsentAccept = async () => {
    console.log('Consent accepted, dismissing...');
    setConsentDismissed(true);
    if (user?.id) {
      try {
        await saveProfile({ consentAcceptedAt: Date.now() });
      } catch (err) {
        console.error('Error saving consent:', err);
      }
    }
  };

  return (
    <AppActionsContext.Provider value={actions}>
      <AppProfileContext.Provider value={profileSlice}>
        <AppBadgeContext.Provider value={badgeSlice}>
          <AppConversationsContext.Provider value={conversationsSlice}>
            <AppFeedContext.Provider value={feedSlice}>
              <AppAppointmentsContext.Provider value={appointmentsSlice}>
                <AppSyncContext.Provider value={syncSlice}>
                  <AppContext.Provider value={value}>
                    {children}
                    {(needsConsent && !consentDismissed) ? (
                      <ConsentModal
                        visible={true}
                        onAccept={handleConsentAccept}
                      />
                    ) : null}
                  </AppContext.Provider>
                </AppSyncContext.Provider>
              </AppAppointmentsContext.Provider>
            </AppFeedContext.Provider>
          </AppConversationsContext.Provider>
        </AppBadgeContext.Provider>
      </AppProfileContext.Provider>
    </AppActionsContext.Provider>
  );
}

function useAppSlice(context, hookName) {
  const slice = useContext(context);
  if (!slice) {
    if (__DEV__) {
      console.warn(`[AppContext] ${hookName} was called outside AppProvider`);
    }
    return {};
  }
  return slice;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    if (__DEV__) {
      console.warn('[AppContext] useApp was called outside AppProvider');
    }
    return {};
  }
  return context;
}

/** Stable action identities. Never changes, so it is safe in dependency arrays. */
export function useAppActions() {
  return useAppSlice(AppActionsContext, 'useAppActions');
}

export function useAppProfile() {
  return useAppSlice(AppProfileContext, 'useAppProfile');
}

export function useOptionalAppProfile() {
  return useContext(AppProfileContext) || {};
}

/** Unread and pending-like counts only — does not change when message bodies do. */
export function useAppBadges() {
  return useAppSlice(AppBadgeContext, 'useAppBadges');
}

export function useAppConversations() {
  return useAppSlice(AppConversationsContext, 'useAppConversations');
}

export function useAppFeed() {
  return useAppSlice(AppFeedContext, 'useAppFeed');
}

export function useAppAppointments() {
  return useAppSlice(AppAppointmentsContext, 'useAppAppointments');
}

export function useAppSync() {
  return useAppSlice(AppSyncContext, 'useAppSync');
}
