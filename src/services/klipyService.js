import Constants from 'expo-constants';
import { rpc, RUST_BACKEND } from './rust/backend';

// KLIPY API Key can be provided via EXPO_PUBLIC_KLIPY_API_KEY in .env or app config
const KLIPY_API_KEY =
  process.env.EXPO_PUBLIC_KLIPY_API_KEY ||
  Constants?.expoConfig?.extra?.klipyApiKey ||
  '';

const KLIPY_BASE_URL = 'https://api.klipy.com/api/v1';

// Toggle to prefer Rust Backend Proxy (which protects the API Key on the server)
// Falls back to direct client fetch if Backend RPC is not configured or disabled
const PREFER_BACKEND_PROXY = Boolean(
  process.env.EXPO_PUBLIC_KLIPY_USE_PROXY === 'true' ||
  (RUST_BACKEND && !KLIPY_API_KEY)
);

// In-memory cache for ultra-fast instant UI tab switching & backspace queries
const MEMORY_CACHE = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function getCached(key) {
  const item = MEMORY_CACHE.get(key);
  if (!item) return null;
  if (Date.now() - item.timestamp > CACHE_TTL_MS) {
    MEMORY_CACHE.delete(key);
    return null;
  }
  return item.data;
}

function setCached(key, data) {
  if (MEMORY_CACHE.size > 100) {
    const oldestKey = MEMORY_CACHE.keys().next().value;
    MEMORY_CACHE.delete(oldestKey);
  }
  MEMORY_CACHE.set(key, { data, timestamp: Date.now() });
}

function resolvePage(pageOrOffset, limit = 24) {
  const val = Number(pageOrOffset);
  if (!Number.isFinite(val) || val <= 1) return 1;
  if (val >= limit) {
    return Math.floor(val / limit) + 1;
  }
  return Math.max(1, Math.floor(val));
}

// Curated high-efficiency fallback items (WebP & optimized GIFs)
// Ensures 100% reliable UI when offline, testing without API keys, or if rate-limited
export const CURATED_KLIPY_ITEMS = {
  trending: [
    {
      id: 'klipy_curated_1',
      title: 'Happy Dance Excited',
      url: 'https://media.giphy.com/media/blSTtZehjAZ8I/giphy.gif',
      previewUrl: 'https://media.giphy.com/media/blSTtZehjAZ8I/200w.gif',
      webpUrl: 'https://media.giphy.com/media/blSTtZehjAZ8I/giphy.webp',
      width: 480,
      height: 360,
      aspectRatio: 1.33,
    },
    {
      id: 'klipy_curated_2',
      title: 'Cat Cute Vibes',
      url: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.gif',
      previewUrl: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/200w.gif',
      webpUrl: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.webp',
      width: 400,
      height: 300,
      aspectRatio: 1.33,
    },
    {
      id: 'klipy_curated_3',
      title: 'Thumbs Up Cool',
      url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif',
      previewUrl: 'https://media.giphy.com/media/111ebonMs90YLu/200w.gif',
      webpUrl: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.webp',
      width: 480,
      height: 270,
      aspectRatio: 1.77,
    },
    {
      id: 'klipy_curated_4',
      title: 'Popcorn Watching',
      url: 'https://media.giphy.com/media/gl0mkIZOW6Nwc/giphy.gif',
      previewUrl: 'https://media.giphy.com/media/gl0mkIZOW6Nwc/200w.gif',
      webpUrl: 'https://media.giphy.com/media/gl0mkIZOW6Nwc/giphy.webp',
      width: 480,
      height: 270,
      aspectRatio: 1.77,
    },
    {
      id: 'klipy_curated_5',
      title: 'Celebration Confetti Party',
      url: 'https://media.giphy.com/media/artj92V8o75VPL7AeQ/giphy.gif',
      previewUrl: 'https://media.giphy.com/media/artj92V8o75VPL7AeQ/200w.gif',
      webpUrl: 'https://media.giphy.com/media/artj92V8o75VPL7AeQ/giphy.webp',
      width: 480,
      height: 270,
      aspectRatio: 1.77,
    },
    {
      id: 'klipy_curated_6',
      title: 'Heart Love Eyes',
      url: 'https://media.giphy.com/media/M90mJvfWfd5mbUuULX/giphy.gif',
      previewUrl: 'https://media.giphy.com/media/M90mJvfWfd5mbUuULX/200w.gif',
      webpUrl: 'https://media.giphy.com/media/M90mJvfWfd5mbUuULX/giphy.webp',
      width: 480,
      height: 480,
      aspectRatio: 1.0,
    },
  ],
  stickers: [
    {
      id: 'klipy_curated_stk_1',
      title: 'Cute Heart Sticker',
      url: 'https://media.giphy.com/media/26AHONQ79FdWZhAI0/giphy.gif',
      previewUrl: 'https://media.giphy.com/media/26AHONQ79FdWZhAI0/200w.gif',
      webpUrl: 'https://media.giphy.com/media/26AHONQ79FdWZhAI0/giphy.webp',
      width: 320,
      height: 320,
      aspectRatio: 1.0,
    },
    {
      id: 'klipy_curated_stk_2',
      title: 'Sparkles Star Sticker',
      url: 'https://media.giphy.com/media/l41lFw057lAJQMwg0/giphy.gif',
      previewUrl: 'https://media.giphy.com/media/l41lFw057lAJQMwg0/200w.gif',
      webpUrl: 'https://media.giphy.com/media/l41lFw057lAJQMwg0/giphy.webp',
      width: 320,
      height: 320,
      aspectRatio: 1.0,
    },
  ],
};

/**
 * Normalizes KLIPY raw object into standardized CampusMate media item.
 * Prioritizes WebP and TinyWebP formats to reduce RAM usage and Hermes OOM crashes.
 */
export function formatKlipyItem(item) {
  if (!item) return null;

  // KLIPY provides item.file: { hd, md, sm, xs }
  // Each size has { webp, gif, mp4, jpg, webm }
  const fileObj = item.file || item.files || {};
  const sm = fileObj.sm || fileObj.xs || fileObj.md || fileObj.hd || {};
  const hd = fileObj.hd || fileObj.md || fileObj.sm || {};
  const xs = fileObj.xs || fileObj.sm || {};

  // For Preview in picker grid:
  // sm.webp is 220px (~100-300KB), super sharp on mobile Retina screens
  const preview =
    sm.webp ||
    sm.gif ||
    xs.webp ||
    xs.gif ||
    hd.webp ||
    hd.gif ||
    item.preview ||
    {};

  // For Full Sent Media in chat:
  // hd.webp or md.webp (crystal clear animation, far smaller than gif)
  const full =
    hd.webp ||
    hd.gif ||
    hd.mp4 ||
    md.webp ||
    md.gif ||
    sm.webp ||
    item;

  const width = parseInt(full?.width || preview?.width || item.width || 300, 10);
  const height = parseInt(full?.height || preview?.height || item.height || 200, 10);
  const rawRatio = width > 0 && height > 0 ? width / height : 1.33;

  return {
    id: String(item.id || item.slug || `klipy_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
    title: item.title || item.slug || 'KLIPY GIF',
    url: full?.url || item.url || preview?.url,
    previewUrl: preview?.url || full?.url || item.url,
    blurPreview: item.blur_preview || null, // Base64 blur placeholder
    webpUrl: hd.webp?.url || sm.webp?.url || null,
    mp4Url: hd.mp4?.url || sm.mp4?.url || null,
    gifUrl: hd.gif?.url || sm.gif?.url || null,
    width,
    height,
    aspectRatio: Math.min(Math.max(rawRatio, 0.65), 2.2), // Clamped for smooth masonry layout
  };
}

/**
 * Fetch Trending GIFs from KLIPY (via Rust Backend Proxy or direct REST API)
 * @param {number} limit Items per page (default: 24)
 * @param {number} pageOrOffset 1-based page index or 0-based offset
 */
export async function fetchTrendingGifs(limit = 24, pageOrOffset = 1) {
  const page = resolvePage(pageOrOffset, limit);
  const offset = (page - 1) * limit;
  const cacheKey = `trending_gifs_${limit}_${page}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  // 1. Try Backend Proxy if preferred and connected
  if (PREFER_BACKEND_PROXY) {
    try {
      const response = await rpc('klipyTrending', {
        type: 'gifs',
        per_page: limit,
        page,
        locale: 'th',
      });
      if (response?.data) {
        const items = (Array.isArray(response.data) ? response.data : response.data.data || [])
          .map(formatKlipyItem)
          .filter(Boolean);
        const result = {
          data: items,
          pagination: {
            page: response.current_page || page,
            offset,
            count: items.length,
            total_count: 500,
            per_page: limit,
            has_next: Boolean(response.has_next ?? items.length >= limit),
          },
          isCurated: false,
        };
        setCached(cacheKey, result);
        return result;
      }
    } catch (err) {
      console.warn('[klipyService] Backend proxy trending failed, checking direct fallback:', err?.message || err);
    }
  }

  // 2. Direct REST API Call
  if (KLIPY_API_KEY) {
    try {
      const endpoint = `${KLIPY_BASE_URL}/${encodeURIComponent(KLIPY_API_KEY)}/gifs/trending?page=${page}&per_page=${limit}&locale=th`;
      const res = await fetch(endpoint, {
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        throw new Error(`KLIPY API error HTTP ${res.status}`);
      }

      const json = await res.json();
      const rawList = Array.isArray(json?.data)
        ? json.data
        : json?.data?.data || [];

      const formatted = rawList.map(formatKlipyItem).filter(Boolean);
      const result = {
        data: formatted,
        pagination: {
          page: json?.data?.current_page || page,
          offset,
          count: formatted.length,
          total_count: 500,
          per_page: limit,
          has_next: Boolean(json?.data?.has_next ?? formatted.length >= limit),
        },
        isCurated: false,
      };

      setCached(cacheKey, result);
      return result;
    } catch (err) {
      console.warn('[klipyService] Direct trending fetch failed:', err?.message || err);
    }
  }

  // 3. Fallback to Curated GIFs
  const allCurated = CURATED_KLIPY_ITEMS.trending;
  return {
    data: allCurated.slice(offset, offset + limit),
    pagination: {
      page,
      offset,
      count: Math.min(limit, allCurated.length - offset),
      total_count: allCurated.length,
      per_page: limit,
      has_next: offset + limit < allCurated.length,
    },
    isCurated: true,
  };
}

/**
 * Search GIFs on KLIPY
 * @param {string} query Search terms (supports Thai & English)
 * @param {number} limit Items per page (default: 24)
 * @param {number} pageOrOffset 1-based page index or 0-based offset
 */
export async function searchGifs(query, limit = 24, pageOrOffset = 1) {
  const trimmed = (query || '').trim();
  if (!trimmed) {
    return fetchTrendingGifs(limit, pageOrOffset);
  }

  const page = resolvePage(pageOrOffset, limit);
  const offset = (page - 1) * limit;
  const cacheKey = `search_gifs_${trimmed.toLowerCase()}_${limit}_${page}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  // 1. Try Backend Proxy
  if (PREFER_BACKEND_PROXY) {
    try {
      const response = await rpc('klipySearch', {
        type: 'gifs',
        q: trimmed,
        per_page: limit,
        page,
        locale: 'th',
      });
      if (response?.data) {
        const items = (Array.isArray(response.data) ? response.data : response.data.data || [])
          .map(formatKlipyItem)
          .filter(Boolean);
        const result = {
          data: items,
          pagination: {
            page: response.current_page || page,
            offset,
            count: items.length,
            total_count: 500,
            per_page: limit,
            has_next: Boolean(response.has_next ?? items.length >= limit),
          },
          isCurated: false,
        };
        setCached(cacheKey, result);
        return result;
      }
    } catch (err) {
      console.warn('[klipyService] Backend proxy search failed:', err?.message || err);
    }
  }

  // 2. Direct REST API Call
  if (KLIPY_API_KEY) {
    try {
      const endpoint = `${KLIPY_BASE_URL}/${encodeURIComponent(KLIPY_API_KEY)}/gifs/search?q=${encodeURIComponent(
        trimmed
      )}&page=${page}&per_page=${limit}&locale=th`;
      const res = await fetch(endpoint, {
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        throw new Error(`KLIPY Search error HTTP ${res.status}`);
      }

      const json = await res.json();
      const rawList = Array.isArray(json?.data)
        ? json.data
        : json?.data?.data || [];

      const formatted = rawList.map(formatKlipyItem).filter(Boolean);
      const result = {
        data: formatted,
        pagination: {
          page: json?.data?.current_page || page,
          offset,
          count: formatted.length,
          total_count: 500,
          per_page: limit,
          has_next: Boolean(json?.data?.has_next ?? formatted.length >= limit),
        },
        isCurated: false,
      };

      setCached(cacheKey, result);
      return result;
    } catch (err) {
      console.warn('[klipyService] Direct search fetch failed:', err?.message || err);
    }
  }

  // 3. Fallback Curated Search Match
  const lower = trimmed.toLowerCase();
  const matched = CURATED_KLIPY_ITEMS.trending.filter(
    (g) => g.title.toLowerCase().includes(lower) || lower.includes('cat') || lower.includes('รัก')
  );
  const list = matched.length > 0 ? matched : CURATED_KLIPY_ITEMS.trending;

  return {
    data: list.slice(offset, offset + limit),
    pagination: {
      page,
      offset,
      count: Math.min(limit, list.length - offset),
      total_count: list.length,
      per_page: limit,
      has_next: offset + limit < list.length,
    },
    isCurated: true,
  };
}

/**
 * Fetch Trending Stickers from KLIPY
 * @param {number} limit Items per page (default: 24)
 * @param {number} pageOrOffset 1-based page index or 0-based offset
 */
export async function fetchTrendingStickers(limit = 24, pageOrOffset = 1) {
  const page = resolvePage(pageOrOffset, limit);
  const offset = (page - 1) * limit;
  const cacheKey = `trending_stickers_${limit}_${page}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  if (PREFER_BACKEND_PROXY) {
    try {
      const response = await rpc('klipyTrending', {
        type: 'stickers',
        per_page: limit,
        page,
        locale: 'th',
      });
      if (response?.data) {
        const items = (Array.isArray(response.data) ? response.data : response.data.data || [])
          .map(formatKlipyItem)
          .filter(Boolean);
        const result = {
          data: items,
          pagination: {
            page: response.current_page || page,
            offset,
            count: items.length,
            total_count: 500,
            per_page: limit,
            has_next: Boolean(response.has_next ?? items.length >= limit),
          },
          isCurated: false,
        };
        setCached(cacheKey, result);
        return result;
      }
    } catch (err) {
      console.warn('[klipyService] Backend proxy stickers trending failed:', err?.message || err);
    }
  }

  if (KLIPY_API_KEY) {
    try {
      const endpoint = `${KLIPY_BASE_URL}/${encodeURIComponent(KLIPY_API_KEY)}/stickers/trending?page=${page}&per_page=${limit}&locale=th`;
      const res = await fetch(endpoint, {
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        throw new Error(`KLIPY Stickers error HTTP ${res.status}`);
      }

      const json = await res.json();
      const rawList = Array.isArray(json?.data)
        ? json.data
        : json?.data?.data || [];

      const formatted = rawList.map(formatKlipyItem).filter(Boolean);
      const result = {
        data: formatted,
        pagination: {
          page: json?.data?.current_page || page,
          offset,
          count: formatted.length,
          total_count: 500,
          per_page: limit,
          has_next: Boolean(json?.data?.has_next ?? formatted.length >= limit),
        },
        isCurated: false,
      };

      setCached(cacheKey, result);
      return result;
    } catch (err) {
      console.warn('[klipyService] Direct stickers trending fetch failed:', err?.message || err);
    }
  }

  const allCurated = CURATED_KLIPY_ITEMS.stickers;
  return {
    data: allCurated.slice(offset, offset + limit),
    pagination: {
      page,
      offset,
      count: Math.min(limit, allCurated.length - offset),
      total_count: allCurated.length,
      per_page: limit,
      has_next: offset + limit < allCurated.length,
    },
    isCurated: true,
  };
}

/**
 * Search Stickers on KLIPY
 * @param {string} query Search terms
 * @param {number} limit Items per page (default: 24)
 * @param {number} pageOrOffset 1-based page index or 0-based offset
 */
export async function searchStickers(query, limit = 24, pageOrOffset = 1) {
  const trimmed = (query || '').trim();
  if (!trimmed) {
    return fetchTrendingStickers(limit, pageOrOffset);
  }

  const page = resolvePage(pageOrOffset, limit);
  const offset = (page - 1) * limit;
  const cacheKey = `search_stickers_${trimmed.toLowerCase()}_${limit}_${page}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  if (PREFER_BACKEND_PROXY) {
    try {
      const response = await rpc('klipySearch', {
        type: 'stickers',
        q: trimmed,
        per_page: limit,
        page,
        locale: 'th',
      });
      if (response?.data) {
        const items = (Array.isArray(response.data) ? response.data : response.data.data || [])
          .map(formatKlipyItem)
          .filter(Boolean);
        const result = {
          data: items,
          pagination: {
            page: response.current_page || page,
            offset,
            count: items.length,
            total_count: 500,
            per_page: limit,
            has_next: Boolean(response.has_next ?? items.length >= limit),
          },
          isCurated: false,
        };
        setCached(cacheKey, result);
        return result;
      }
    } catch (err) {
      console.warn('[klipyService] Backend proxy search stickers failed:', err?.message || err);
    }
  }

  if (KLIPY_API_KEY) {
    try {
      const endpoint = `${KLIPY_BASE_URL}/${encodeURIComponent(KLIPY_API_KEY)}/stickers/search?q=${encodeURIComponent(
        trimmed
      )}&page=${page}&per_page=${limit}&locale=th`;
      const res = await fetch(endpoint, {
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        throw new Error(`KLIPY Search stickers error HTTP ${res.status}`);
      }

      const json = await res.json();
      const rawList = Array.isArray(json?.data)
        ? json.data
        : json?.data?.data || [];

      const formatted = rawList.map(formatKlipyItem).filter(Boolean);
      const result = {
        data: formatted,
        pagination: {
          page: json?.data?.current_page || page,
          offset,
          count: formatted.length,
          total_count: 500,
          per_page: limit,
          has_next: Boolean(json?.data?.has_next ?? formatted.length >= limit),
        },
        isCurated: false,
      };

      setCached(cacheKey, result);
      return result;
    } catch (err) {
      console.warn('[klipyService] Direct search stickers fetch failed:', err?.message || err);
    }
  }

  return fetchTrendingStickers(limit, pageOrOffset);
}
