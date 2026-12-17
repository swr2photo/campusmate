export interface CampusQrCandidateResult {
  valid: boolean;
  value: string;
  reason?: string;
}

export interface PublicCampusQrPreview {
  kind: 'ref' | 'promo' | 'code';
  code: string;
  token: string;
}

export const DEFAULT_CAMPUS_WEB_ORIGIN: string;
export function extractCampusQrCandidate(raw: string): CampusQrCandidateResult;
export function buildCampusShareLink(qrPayload: string, origin?: string): string;
export function buildCampusQrScanValue(qrPayload: string, origin?: string): string;
export function extractPromoTokenFromSearch(search: string): string;
export function decodePublicCampusQrPreview(raw: string): PublicCampusQrPreview | null;
export function savePendingPromo(raw: string): string;
export function readPendingPromo(maxAgeMs?: number): string;
export function clearPendingPromo(): void;
export function formatRemainingPlusWindow(activeUntilMs: number, nowMs?: number): string;
export function formatThaiDateTime(ms: number): string;
