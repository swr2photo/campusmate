import { rpc } from './rust/backend';

export const INTEREST_SEARCH_CATEGORIES = ['music', 'artist', 'anime', 'movie', 'game', 'sports'];

/**
 * Searches public catalogues for interest cards. An empty query returns the
 * category's trending presets, so the picker is useful before anything is typed.
 */
export async function searchInterestCards({ category, q = '' } = {}) {
  if (!INTEREST_SEARCH_CATEGORIES.includes(category)) return [];
  const response = await rpc('searchInterestCards', {
    category,
    q: String(q || '').trim().slice(0, 80),
  });
  return Array.isArray(response?.items) ? response.items : [];
}