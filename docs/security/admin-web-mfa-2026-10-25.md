# Admin web MFA — 25 October 2026

## Problem and result

The admin web client accepted the provisional response from `/v1/auth/google` or `/v1/auth/login` as a session. For MFA-enabled accounts this response has empty tokens and `expiresIn: 0`, so the next request tried to refresh an empty token and received 401.

The client now validates restored and returned sessions, clears malformed historical tab sessions, and pauses login at an MFA dialog. No principal is published to the admin UI and no token is saved until the backend verifies the second factor and returns valid credentials. Both Google and password sign-in use this path. The account's MFA setting and credentials remain unchanged; no real account database mutations were performed for this fix.

## Browser flow

The existing passkey belongs to the API RP origin, `https://campusmate-backend-502731779521.fly.dev`. It cannot be requested directly by a script on `getcampusmate.app`. The dialog's passkey button opens the existing API-origin ceremony page from a user gesture. The page can authenticate the passkey registered through the mobile app, including a browser-supported cross-device flow.

The opener keeps a random verifier in memory and sends only its SHA-256 proof, random state, limited ticket, and web origin in the popup fragment. The popup immediately clears the fragment from browser history. Its trusted opener origins are rendered by the backend from `ADMIN_CONSOLE_ORIGINS`, accepting only configured HTTPS origins. Native callers without `webOrigin` retain their existing `campusmate://mfa-callback` return flow.

After the existing server signature/recovery verification, the popup sends **only a one-use exchange code and state** to the exact allowlisted opener origin. The parent verifies the API origin, exact popup window, message type, state, and code shape before exchanging the code with its verifier. The exchange result must match the first-factor account and contain valid tokens. Session tokens never pass through `postMessage` or URLs. Provisional tickets, verifier, state and recovery-code input are not persisted.

The dialog also supports direct recovery-code submission against the existing server endpoint. Invalid codes show an accessible field error and can be corrected. Closing/reopening the popup retains the same proof for the bound ticket. Blocked popups, cancellation, expiration, duplicate messages, logout, and late responses fail closed. A stale refresh cannot clear a later account session. Existing valid tab session storage behavior is preserved.

The dialog uses native HTML modal focus trapping, Escape cancellation, focus restoration, input/error associations, status messages, and a scrollable layout at 360px width. Admin HTML is served with `Cache-Control: no-store`; the existing `same-origin-allow-popups` COOP header is retained.

## Verification

Artifacts: `artifacts/admin-mfa-20261025/`.

- Build `a027c60f-9a52-4b89-a0c5-9d1899b35f3e`: SUCCESS. Strict Clippy and all 189 backend tests pass, zero skips. Includes existing cryptographic MFA integration and new broker allowlist/render tests.
- All 56 related web/native auth and settings regression tests pass, zero skips. Auth protocol tests cover both first-factor providers, invalid stored sessions, no empty refresh, popup/source/origin/state spoofing, PKCE binding, recovery retry, popup closure, cancellation during exchange, account mismatch, session races, and expiry. Existing native callback serialization tests continue to pass. See `auth-regressions.log`.
- Targeted strict TypeScript checking of `admin-auth.ts`, `rust-admin.ts`, and `admin-mfa.tsx` passes. Project-wide `tsc` still reports errors in unrelated admin analytics/status/spots/users modules; these were not changed for this fix. See `typecheck.log` versus `auth-typecheck.log`.
- Vite production build passes. Its existing large-chunk warning remains.
- Chrome headless checks pass: actual cross-origin popup/postMessage relay, no session before exchange, no empty refresh, keyboard focus trap, popup blocker fallback, incorrect/correct recovery code, accessible field error, 360px dialog layout, Escape cancellation and restored login focus. API responses and WebAuthn credentials were **mocked only in this browser test**; no real account or biometric was used. Backend cryptographic tests run separately against disposable PostgreSQL.
- Fly release **v31**, complete. Immutable image: `registry.fly.io/campusmate-backend-502731779521@sha256:6b668e767c2009f87f663a4de698ee45098db414058a9547aee5d626d1bccab5`. Running API binary hash matches the tested artifact. No migration was needed.
- Firebase Hosting release completed. The deployment stages the new admin HTML/assets while preserving the live index, reset, email-verified and auth-action pages. Live checks confirm the exact admin bundle `/hosted-assets/admin-DX_TqtHv.js`, no-store/COOP headers, and preserved HTML hashes.
- Live API `/livez` and `/healthz` return 200. Broker page renders the trusted web origin under a nonce CSP and no-store/no-referrer headers. Invalid exchange returns 403 with correct admin CORS headers. See `live-smoke.json`, `live-release.json`, `hosting-deploy.log`, and `live-binary-hash.log`.
- PASS (user confirmed, 25 October 2026): following the request to refresh the admin page and sign in with Google plus a passkey or recovery code, the user reported “เข้าแอดมินผ่าน 2FA ได้แล้ว”. This confirms real-account access through the second factor without the reported logout loop. The user did not specify which second-factor method was used; separate physical checks of both methods are not claimed. No 2FA flag was disabled to make login work.

## User check

Completed successfully by the user on 25 October 2026. Reproduction steps:

Refresh `https://getcampusmate.app/admin`, choose Google sign-in, then passkey or one unused recovery code. The console must open only after the second factor succeeds, without a loop of empty-token refresh requests. The OS may offer Face ID, fingerprint, a device PIN/passcode, or cross-device confirmation according to where the passkey is saved.

## Rollback

Keep the MFA-capable API and restore only a known-compatible web release if needed. Do not disable user MFA or deploy an API predating MFA enforcement. The new broker keeps native callbacks compatible.

## References

- [Browser postMessage security](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)
- [COOP and popup browsing contexts](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Opener-Policy)
- [Firebase Hosting deployment](https://firebase.google.com/docs/hosting/quickstart)
