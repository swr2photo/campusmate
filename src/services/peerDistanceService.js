import { getCallable } from './callableClient.js';
import { applyDistancePrivacyFloor } from '../utils/distance.js';

const PEER_DISTANCE_CHUNK = 50;
const DISTANCE_CACHE_TTL_MS = 60000; // 60 seconds TTL
const distanceCache = new Map(); // peerId -> { distance, cachedAt }

export function clearPeerDistanceCache() {
  distanceCache.clear();
}

function uniquePeerIds(userIds) {
  const uniqueIds = [];
  const seen = new Set();
  (Array.isArray(userIds) ? userIds : []).forEach((userId) => {
    if (typeof userId !== 'string' || !userId || seen.has(userId)) return;
    seen.add(userId);
    uniqueIds.push(userId);
  });
  return uniqueIds;
}

export async function fetchPeerDistances(userIds) {
  const ids = uniquePeerIds(userIds);
  if (ids.length === 0) return {};

  const now = Date.now();
  const distances = {};
  const toFetch = [];

  ids.forEach((id) => {
    const cached = distanceCache.get(id);
    if (cached && now - cached.cachedAt < DISTANCE_CACHE_TTL_MS) {
      if (cached.distance != null) distances[id] = cached.distance;
    } else {
      toFetch.push(id);
    }
  });

  if (toFetch.length === 0) {
    return distances;
  }

  const getPeerDistances = getCallable('getPeerDistances', { timeout: 15000 });
  for (let index = 0; index < toFetch.length; index += PEER_DISTANCE_CHUNK) {
    const chunk = toFetch.slice(index, index + PEER_DISTANCE_CHUNK);
    try {
      const response = await getPeerDistances({ userIds: chunk });
      const payload = response?.data?.distances;
      if (!payload || typeof payload !== 'object') continue;
      const responseTime = Date.now();
      Object.entries(payload).forEach(([peerId, value]) => {
        const km = applyDistancePrivacyFloor(typeof value === 'number' ? value : Number(value));
        distanceCache.set(peerId, { distance: km, cachedAt: responseTime });
        if (km != null) distances[peerId] = km;
        else distances[peerId] = null;
      });
    } catch (error) {
      const msg = String(error?.message || '');
      if (msg.includes('คำขอมากเกินไป') || msg.includes('resource-exhausted')) {
        // Return existing cached distances without failing the calling deck
        return distances;
      }
      console.warn('[peerDistance] Failed to load distances:', error?.message || error);
    }
  }
  return distances;
}
