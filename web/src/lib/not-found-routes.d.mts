export interface PublicWebRoute {
  path: string;
  label: string;
  description: string;
  aliases: string[];
}

export declare const PUBLIC_WEB_ROUTES: PublicWebRoute[];
export declare function formatDisplayPath(rawPathname: string, maxLength?: number): string;
export declare function suggestRouteForPath(rawPathname: string): PublicWebRoute | null;
