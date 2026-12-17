export declare const DEFAULT_GA4_MEASUREMENT_ID: string;
export declare const GA4_CONSENT_STORAGE_KEY: string;

export type StoredGa4Consent = 'granted' | 'denied' | null;

export declare function resolveGa4MeasurementId(candidate?: unknown): string;

export declare function shouldEnableGa4ForProfile(input: {
  storedConsent: StoredGa4Consent;
  hasProfilePdpaConsent: boolean;
}): boolean;

export declare function sanitizeGa4Params(
  params?: Record<string, unknown>,
): Record<string, string | number | boolean>;
