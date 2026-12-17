import { mergeMessageEdit } from '../utils/messageEditState';
import { mergeProfileRecords, normalizeProfileRecord } from '../services/firestoreService';
import { E2EE_PENDING_PREVIEW, ENCRYPTED_PREVIEW } from '../services/chatEncryptionService';

export const defaultPrivacy = {
  showAge: true,
  showGender: true,
  showFaculty: true,
  showActivity: true,
  showInterests: true,
  showAvailability: true,
  showLocation: true,
};

export const defaultMatchingPreferences = {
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

export const PROFILE_BOOTSTRAP_TIMEOUT_MS = 8000;
export const ADMIN_MODE_STORAGE_PREFIX = 'campusmate_admin_mode_override_';
const adminModeOverrides = new Map();

export function isUnauthenticatedError(error) {
  if (!error) return false;
  const code = String(error?.code || '');
  if (code === 'unauthenticated' || code === 'functions/unauthenticated' || code.includes('unauthenticated')) return true;
  if (error?.status === 401) return true;
  const msg = String(error?.message || '');
  return msg.includes('กรุณาเข้าสู่ระบบ') || msg.includes('ต้องเข้าสู่ระบบ') || msg.includes('เซสชันหมดอายุ') || msg.includes('unauthenticated');
}

export function isAuthActionRequiredError(error) {
  if (!error) return false;
  if (isUnauthenticatedError(error)) return true;
  const reason = error?.details?.reason;
  if (reason === 'CAMPUS_EMAIL_REQUIRED' || reason === 'EMAIL_NOT_VERIFIED' || reason === 'MIGRATION_PENDING') return true;
  const msg = String(error?.message || '');
  return msg.includes('กรุณายืนยันอีเมลมหาวิทยาลัย') || msg.includes('CAMPUS_EMAIL_REQUIRED') || msg.includes('Verify your email');
}

export function runWithTimeout(task, timeoutMs, message) {
  let timeoutId;
  const taskPromise = Promise.resolve().then(task);
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([taskPromise, timeoutPromise]).finally(() => clearTimeout(timeoutId));
}

export function normalizeCoordinate(value, min, max) {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
    return null;
  }
  const coordinate = Number(value);
  return Number.isFinite(coordinate) && coordinate >= min && coordinate <= max ? coordinate : null;
}

export function getFastBootFeedProfiles() {
  // Discovery feed profiles must be loaded fresh from live query, never from stale boot cache
  return [];
}

export function rememberAdminModeOverride(userId, email, isAdmin) {
  if (typeof isAdmin !== 'boolean') return;
  if (userId) adminModeOverrides.set(String(userId), isAdmin);
  const normalizedEmail = String(email || '').toLowerCase().trim();
  if (normalizedEmail) adminModeOverrides.set(normalizedEmail, isAdmin);
}

export function getAdminModeOverride(profile, currentUser, email) {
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

export function withProfileDefaults(profile, currentUser) {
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

export function areProfileRecordsEquivalent(firstRecord, secondRecord) {
  if (firstRecord === secondRecord) return true;
  if (!firstRecord || !secondRecord) return false;
  const keys = new Set([...Object.keys(firstRecord), ...Object.keys(secondRecord)]);
  return [...keys].every((key) => firstRecord[key] === secondRecord[key]);
}

export function mergeConversationWithLiveProfile(conversation, latestProfile, currentUserId) {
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

export function toCachedTimestampMillis(value) {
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

export function sortConversationMessages(messages) {
  return [...messages].sort((first, second) => {
    const timestampDifference = toCachedTimestampMillis(first?.createdAt || first?.time)
      - toCachedTimestampMillis(second?.createdAt || second?.time);
    if (timestampDifference !== 0) return timestampDifference;
    return String(first?.id || '').localeCompare(String(second?.id || ''));
  });
}

export function preferDecryptedMessage(currentMessage, incomingMessage) {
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

export function mergeConversationSnapshots(currentConversations, incomingConversations, preserveOptimistic = true) {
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

export function getOfflineSnapshotSignature(snapshot) {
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

export function compactOutgoingDecisions(decisions) {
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

export function areCompactDecisionListsEqual(first, second) {
  if (first === second) return true;
  if (!Array.isArray(first) || !Array.isArray(second) || first.length !== second.length) return false;
  return first.every((item, index) => {
    const other = second[index];
    return other && item.toUserId === other.toUserId && item.type === other.type && item.status === other.status;
  });
}

export function mergeOutgoingDecisionFallback(cachedDecisions, likes) {
  const byTarget = new Map(cachedDecisions.map((decision) => [decision.toUserId, decision]));
  (Array.isArray(likes) ? likes : []).forEach((like) => {
    if (!like?.id || byTarget.has(like.id)) return;
    byTarget.set(like.id, { toUserId: like.id, type: 'like', status: like.status || 'pending' });
  });
  return [...byTarget.values()];
}

export function isNearCoordinate(latA, lngA, latB, lngB, thresholdDeg = 0.002) {
  if (![latA, lngA, latB, lngB].every((value) => Number.isFinite(value))) return false;
  const dLat = latA - latB;
  const dLng = lngA - lngB;
  return (dLat * dLat + dLng * dLng) <= (thresholdDeg * thresholdDeg);
}

export function locationRefreshKey(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return 'none';
  return `${lat.toFixed(3)},${lng.toFixed(3)}`;
}

export function clearDistancePending(profiles) {
  if (!(profiles || []).some((item) => item.distancePending)) return profiles;
  return profiles.map((item) => {
    if (!item.distancePending) return item;
    const { distancePending, ...rest } = item;
    return rest;
  });
}

function sameStringList(a, b) {
  if (a === b) return true;
  const listA = Array.isArray(a) ? a : [];
  const listB = Array.isArray(b) ? b : [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    if (listA[i] !== listB[i]) return false;
  }
  return true;
}

function sameTrackList(a, b) {
  if (a === b) return true;
  const listA = Array.isArray(a) ? a : [];
  const listB = Array.isArray(b) ? b : [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i += 1) {
    const x = listA[i];
    const y = listB[i];
    if (x === y) continue;
    if (!x || !y) return false;
    if (x.id !== y.id || x.name !== y.name || x.artist !== y.artist || x.previewUrl !== y.previewUrl) return false;
  }
  return true;
}

export function areDiscoveryProfileListsEqual(firstList, secondList) {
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
      && sameStringList(firstProfile.gallery, secondProfile.gallery)
      && sameTrackList(firstProfile.favoriteTracks, secondProfile.favoriteTracks)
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

export function applyCachedHistoryCutoff(conversation, currentUserId) {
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

export function normalizeCachedConversation(conversation, currentUserId) {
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

export function createClientMessageId() {
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function buildOptimisticConversation(userId, currentProfile, candidate) {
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
