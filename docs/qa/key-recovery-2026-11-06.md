# Key recovery and iOS background notifications

## Implementation

- Expo SDK 58 SecureStore (`~58.0.2`) exposes accessibility and access groups,
  but no `synchronizable` option in its TypeScript or native Swift options.
  `keychain-access-groups` shares items among entitled apps; it does not enable
  iCloud Keychain sync. No unsupported flag or new access group was added.
- E2EE identities retain their existing Keychain namespace and
  `AFTER_FIRST_UNLOCK`. Reinstall persistence is an iOS behavior, not an app
  guarantee; device restore/migration and iCloud Keychain sync are different.
  Use PIN recovery when an identity is unavailable. Automatic identity sync
  would also need a separate per-device registration design.
- New encrypted backups use version 2: PBKDF2-HMAC-SHA256, 600,000 iterations,
  a fresh 16-byte random salt, and an encryption-specific/user-bound domain.
  Async work yields to the event loop. NaCl secretbox still authenticates the
  ciphertext. Sensitive intermediate byte buffers are cleared after use.
- Authentication uses the existing, distinct `auth_proof:campusmate_pin_v1_`
  SHA-256 proof. Rust hashes that proof with Argon2id. Keeping this verifier
  preserves the existing API and lockout contract; it is **not** described as
  a client-stretched proof. Neither the PIN nor encryption key is sent in RPC.
- Historical unversioned/six-digest backups remain readable. New clients
  reject unsupported KDF parameters, corrupt bundles and mismatched key pairs
  before writing SecureStore. Old clients cannot read v2; deploy readers before
  enabling new backup writers across a mixed-version rollout. Existing backups
  are not rewritten automatically.
- Account/session guards prevent a long-running KDF/recovery operation from
  uploading or restoring keys after a sign-out/account change.
- A six-digit PIN has limited entropy. Domain separation is not a claim of
  protection against a malicious server enumerating PINs from an auth proof,
  or an attacker obtaining an encrypted bundle and trying all PINs offline.
  A strong recovery secret or a separately reviewed PAKE/OPRF design is needed
  for that threat model; this implementation is not “100% zero knowledge”.

## Background path

- `UIBackgroundModes` contains `remote-notification`; the Expo Notifications
  plugin has `enableBackgroundRemoteNotifications: true`.
- The entry-point task registers on iOS and Android, skips unavailable native
  runtimes, and returns the background fetch result.
- iOS/unknown Expo registrations use `priority: normal` (APNs 5), with
  `contentAvailable: true` and no alert/sound/badge. Android retains high
  priority. Expo manages APNs push-type headers; arbitrary APNs headers are
  not added to the Expo payload. A future direct-APNs/FCM sender must set
  `apns-push-type: background` and `apns-priority: 5` itself.
- Rust device publication queues bounded, deduplicated recovery jobs inside
  the database transaction, excludes blocked rooms, and creates no inbox row.
  The push worker serializes them as silent notifications.
- Rust recovery waits for session hydration, verifies room membership and
  published device keys, only re-wraps an existing decryptable conversation
  key, and retries one optimistic revision conflict. It never rotates a room
  key in response to a push. Firebase recovery uses its actual auth module.
- Rust session credentials now use `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`:
  background-readable after the device's first unlock, never migrated to a
  different device. Existing credentials migrate on a successful session read.
  Launch the updated app unlocked once before testing a locked-screen wake.
- Delivery remains best-effort: iOS may throttle/drop background pushes and
  does not guarantee execution after force-quit. Opening the room runs the
  usual envelope refresh path. APNs tests require a signed native build and
  two actual devices; Expo Go and a JS bundle export do not verify delivery.

## Verification

- `node --test scripts/test-key-backup.mjs scripts/test-peer-key-recovery.mjs functions/peerKeyRecovery.test.js functions/pushMessage.test.js`
- `node scripts/test-conversation-encryption-keys.mjs`
- `node scripts/check-animation-runtime.mjs`
- `node scripts/check-android-config.mjs`
- `expo install --check`
- Rust: `peer_recovery_push_is_silent_and_apns_safe` unit test and
  `new_device_queues_silent_peer_recovery_once_and_skips_blocked_rooms`
  integration test against a disposable PostgreSQL cluster on loopback 55437.
- iOS JS export: `artifacts/key-recovery-20261106/ios-export`.

## Sources

- https://docs.expo.dev/versions/v58.0.0/sdk/securestore/
- https://docs.expo.dev/versions/v58.0.0/sdk/notifications/
- https://docs.expo.dev/push-notifications/sending-notifications/
- https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app
- https://github.com/paulmillr/noble-hashes

No production database migration, backend deployment, OTA release or store
submission is part of this verification. Native iOS capability changes require
a new signed build, followed by real-device recovery/background tests.
