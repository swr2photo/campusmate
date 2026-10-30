# Notifications, username feedback, and passkey second factor — 25 October 2026

## Behavior

- Android notification screen, detail, and bell use `NotificationIcon` image vectors rather than icon fonts. iOS keeps SF Symbols. Unknown or missing notification types fall back to the bell. Bell control remains 44 × 44 with an unread-count label.
- Username saves normalize the latest draft, await the account-preferences API, check the canonical returned name, and show inline feedback and a toast. Validation, connectivity, duplicate-name, and response errors stay visible. Username rules remain ASCII letters/numbers/dot/underscore, 3–30 characters, or empty to remove.
- Account security reads the real MFA state with authenticated GET. A failed request is unknown, never a cached or invented disabled state. State and pending work are scoped to the account and session revision.

## Second factor

First-factor password, Google, and legacy Firebase exchange all go through `auth::create_session`. For an enabled account without a verified session family, it returns a limited five-minute MFA ticket and **no access/refresh credentials**. Client secure storage and auth subscribers receive a session only after the second factor completes.

The native app opens the fixed HTTPS API origin in the system authentication browser. WebAuthn runs on that origin with `webauthn-rs` 0.5.5. Registration and authentication require user verification. The OS chooses Face ID, fingerprint, device passcode, or another supported authenticator method; the app cannot promise biometric-only authentication. The server stores public credentials and checks signatures, origin, RP ID, challenge, and UV. Face/fingerprint data never reaches the app or API.

The browser gets a limited ticket, SHA-256 PKCE proof, and random state in its fragment. It strips the fragment from history and returns a one-use exchange code using `campusmate://mfa-callback`. The initiating app validates state, callback shape, account/session revision, and exchanges the code with its verifier. The browser never receives session/refresh tokens or the verifier. API responses are `no-store`; the page uses a nonce CSP and no-referrer policy.

Enrollment requires the account password or a first-factor session family younger than five minutes. Refresh rotation cannot renew this age. MFA activates only when the native exchange commits. Enabling or disabling revokes other session families and pending ceremonies. Disabling requires a passkey or a recovery code. Password reset invalidates pending ceremonies and sessions but preserves enabled MFA.

Ten random 128-bit recovery codes are displayed once in the app and kept only as hashes on the server. Each is single use and can recover login or authorize disabling MFA. Users must save them outside the app before dismissing the recovery panel. The screen clears plaintext codes on acknowledgment, account change, or unmount.

## Schema and operations

Migration `0016_passkey_mfa.sql` adds account MFA state, public credentials, verified families, expiring ceremonies, and recovery-code hashes. Runtime grants and `check-database --kind api` cover these tables. No AWS resources or biometric storage are added.

Default RP origin is `https://campusmate-backend-502731779521.fly.dev`; `MFA_ORIGIN` can override it with an HTTPS origin. Changing RP host after enrollment requires a credential migration/re-enrollment plan. Native builds must handle the existing `campusmate` URL scheme; this custom callback is not an Expo Go URL. The initial release targets native Android/iOS authentication; the subsequent admin web relay is documented in [Admin web MFA](admin-web-mfa-2026-10-25.md).

After any account enables MFA, **do not roll back to an API image that predates MFA enforcement**, even if the migration remains. Keep the tested MFA-capable binary for recovery; never remove account MFA rows or relax the gate to work around deployment trouble.

## Verification evidence

Artifacts: `artifacts/mfa-notifications-20261025/` (ignored build output, no credentials).

- Client tests: `client-tests.log`, 45 passing. Covers all first-factor paths, cancellation, account/session change, strict origin/callback/state checks, PKCE, browser buffer encoding, server-state validation, late-status races, icon geometry, username success and failure feedback.
- Existing notification regression tests: `notification-regression.log`, 41 passing.
- Android Metro production export: `android-export.log`, PASS. This is a JavaScript/Hermes export, not an APK or device test.
- iOS Metro production export: `ios-export.log`, PASS. Native biometric interaction is separate from this export check.
- Backend MFA HTTP integration uses a **test-only software authenticator**, never production. It verifies registration/authentication signatures, required UV, wrong origin/challenge, replay, PKCE, recovery single use, expiration, session revocation, and first-factor freshness.
- The initial full runs exposed four outdated assertions after earlier behavior changes: Thai university domains, locations across Thailand, and new photo scans superseding unfinished attempts. Tests now check the current behavior, retain negative domain/location cases, and assert exactly one active photo attempt with the previous attempt expired. The added SQL test explicitly casts the PostgreSQL enum to text.
- Intermediate/aborted builds are not release evidence. Final verification runs every test with **no skips**. The release snapshot is `backend-release/`, with `release-source-hashes.json`. Release build: `6796828d-9c47-4307-8fb2-2ca46fbff8a6`; only release after integration tests and strict Clippy pass.
- User confirmed on Android after Reload: notification icons display and username saves show confirmation. On 25 October 2026, the user also confirmed successful passkey setup, receipt of recovery codes, and a fresh login through the second factor. This is user-reported physical-device evidence; the agent did not operate or observe the device, and the exact authenticator method was not specified.

### Backend release evidence

- Build `6796828d-9c47-4307-8fb2-2ca46fbff8a6`: SUCCESS; strict Clippy, all 187 tests pass, zero skipped; release binaries built from this tested source.
- Schema/grants build `40adcd34-1983-4453-bde3-bd3f08cdeb8b`: SUCCESS; owner readiness, migration/runtime grants, and API-role readiness pass.
- Image: `registry.fly.io/campusmate-backend-502731779521@sha256:1fbfc667c658c8d19888f7ac2204812222e796cb6c35ccb7dcff39be4d0824db`.
- Tested API binary SHA-256: `58c1722c4ab7e89c03956101324d8750425e975e8672dc17a3fc0f5e67f7ffc9`.
- Fly release **v30**, complete. Deployment release command passed API-role readiness; running Machine `7812564c460648` reports the same binary SHA-256. Live `/livez` and `/healthz` return 200. MFA page passes no-store/CSP/no-referrer checks; unauthenticated status returns 401; unknown tickets and malformed exchanges return 403. Evidence: `deploy.log`, `live-release.json`, `live-binary-hash.log`, `live-mfa-guards.json`.
- No photo-verification runtime logic changed in this iteration; its retry/consent test now verifies the existing supersession behavior. MFA does not use or grant photo-verification badges.

### Physical-device verification

**PASS (user confirmed, 25 October 2026):** enrollment, return to app with recovery codes, and sign-out/fresh login through MFA. The user's response was: “ตั้งค่าสำเร็จ ได้รหัสกู้คืน และเข้าใหม่ผ่านการยืนยันสองชั้นแล้ว”.

Reproduction steps:

1. Reload the native app from Metro; open Settings → Account security.
2. Enable Face ID/fingerprint. Supply the CampusMate password when requested; Google-only users can sign in again and enroll without a password within five minutes. Do not enter a Google password into the CampusMate password field.
3. Complete the system passkey prompt in the browser and choose Return to app. Save all recovery codes before acknowledging the panel.
4. Sign out and sign in again. A session must be issued only after passkey verification or a valid unused recovery code. Test cancellation as well. The OS may offer a device PIN/passcode instead of a biometric.

An existing verified session can refresh without a new biometric prompt. This implements login MFA, not a local foreground/app lock. Device cancellation, recovery-code login, and separate coverage of both iOS and Android were not confirmed by this response; automated negative/recovery tests are recorded above.

## Primary references

- [Expo Image formats](https://docs.expo.dev/versions/v58.0.0/sdk/image/)
- [Expo WebBrowser authentication sessions](https://docs.expo.dev/versions/v58.0.0/sdk/webbrowser/)
- [WebAuthn server library](https://docs.rs/webauthn-rs/0.5.5/webauthn_rs/struct.Webauthn.html)
- [Apple authentication browser session](https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession)
- [WebKit biometric WebAuthn and user gestures](https://webkit.org/blog/11312/meet-face-id-and-touch-id-for-the-web/)
