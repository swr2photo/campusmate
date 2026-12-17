import { rpc } from './api';

export interface ReferrerSummary {
  uid: string;
  displayName: string;
  username: string;
  university: string;
  faculty: string;
  photoUrl: string;
  isFaceVerified: boolean;
  referralCode?: string;
  joinedAtMs?: number;
}

export interface PromoGrantInfo {
  source: 'promo_grant';
  entitlementId: 'campusmate_plus';
  activeUntil: number;
  verifiedAt: number;
  productId?: string;
  store?: string;
  campaignTitle?: string;
}

export interface PromoRedemptionRecord {
  id: string;
  campaignId: string;
  title: string;
  code: string;
  grantedDays: number;
  newUntilMs: number;
  isActive?: boolean;
  sourcePlatform: string;
  createdAtMs: number;
}

export interface ClaimedReferralInfo {
  referrer: ReferrerSummary;
  grantedDays: number;
  newUntilMs: number;
  isActive?: boolean;
  claimedAtMs: number;
}

export interface RecommendedPromoItem {
  id: string;
  code: string;
  title: string;
  description: string;
  plusDays: number;
  remaining: number | null;
  maxRedemptions: number | null;
  usedCount: number;
  expiresAtMs: number | null;
  newUsersOnly: boolean;
  requireFaceVerified: boolean;
  alreadyClaimed: boolean;
  qrPayload: string;
}

export interface ExpiredPromoGrantInfo {
  activeUntil: number;
  grantedAt?: number;
  campaignTitle?: string;
}

export interface PromotionHubData {
  referralCode: string;
  referralQrPayload: string;
  referralDays: number;
  referralCount: number;
  canClaimWelcomeReferral: boolean;
  claimedReferral: ClaimedReferralInfo | null;
  invitedFriends: ReferrerSummary[];
  redemptions: PromoRedemptionRecord[];
  recommendedPromos?: RecommendedPromoItem[];
  promoGrant: PromoGrantInfo | null;
  expiredPromoGrant?: ExpiredPromoGrantInfo | null;
  isPlus: boolean;
}

export type QrPreviewResult =
  | {
      kind: 'referral';
      title: string;
      plusDays: number;
      referrer: ReferrerSummary;
    }
  | {
      kind: 'promo';
      campaignId: string;
      code: string;
      title: string;
      description: string;
      plusDays: number;
      stackMode: 'extend' | 'max';
      remaining: number | null;
    };

export interface QrRedeemResult {
  success: boolean;
  kind: 'referral' | 'promo';
  title: string;
  code?: string;
  grantedDays: number;
  newUntilMs: number;
  referrer?: ReferrerSummary;
}

export interface PromoCampaignItem {
  id: string;
  code: string;
  title: string;
  description: string;
  plusDays: number;
  maxRedemptions: number | null;
  maxPerUser: number;
  usedCount: number;
  remaining: number | null;
  newUsersOnly: boolean;
  requireFaceVerified: boolean;
  allowedDomains: string[];
  stackMode: 'extend' | 'max';
  startsAtMs: number | null;
  expiresAtMs: number | null;
  active: boolean;
  qrPayload: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export {
  buildCampusQrScanValue,
  buildCampusShareLink,
  clearPendingPromo,
  decodePublicCampusQrPreview,
  extractCampusQrCandidate,
  extractPromoTokenFromSearch,
  formatRemainingPlusWindow,
  formatThaiDateTime,
  readPendingPromo,
  savePendingPromo,
} from './promo-rules.mjs';

export async function getPromotionHub(): Promise<PromotionHubData> {
  return rpc<PromotionHubData>('getPromotionHub', {});
}

export async function searchReferrers(query: string, limit = 8): Promise<ReferrerSummary[]> {
  const res = await rpc<{ items?: ReferrerSummary[] }>('searchReferrers', { query, limit });
  return Array.isArray(res?.items) ? res.items : [];
}

export async function previewCampusQr(qrData: string): Promise<QrPreviewResult> {
  return rpc<QrPreviewResult>('previewCampusQr', { qrData, platform: 'web' });
}

export async function redeemCampusQr(qrData: string): Promise<QrRedeemResult> {
  return rpc<QrRedeemResult>('redeemCampusQr', { qrData, platform: 'web' });
}

export async function claimReferrer(payload: {
  referrerUid?: string;
  qrData?: string;
  code?: string;
}): Promise<QrRedeemResult> {
  return rpc<QrRedeemResult>('claimReferrer', { ...payload, platform: 'web' });
}

type PromotionsListener = (token?: string | null) => void;
const promotionsListeners = new Set<PromotionsListener>();

export function openPromotionsModal(token?: string | null) {
  for (const listener of promotionsListeners) {
    listener(token ?? null);
  }
}

export function subscribePromotionsOpen(listener: PromotionsListener): () => void {
  promotionsListeners.add(listener);
  return () => {
    promotionsListeners.delete(listener);
  };
}

