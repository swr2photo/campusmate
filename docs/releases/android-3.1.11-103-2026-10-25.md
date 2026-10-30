# Android 3.1.11 (103) — Open testing

Release date: 2026-10-25 (Asia/Bangkok).

- Package: `com.campusmate.app`
- Version: `3.1.11`; version code: `103`; Expo runtime: `3.1.11`
- Intended Google Play track: `beta` (Open testing), selected by the project owner.
- EAS submission profile: `open`, release status `completed`.
- Backend bundled into the application: `https://campusmate-backend-502731779521.fly.dev` (Rust).

## Validation

- Animation runtime dependency and Metro configuration checks passed.
- Android native configuration and permission consistency checks passed.
- Version update, Rust client, MFA/notifications, and settings regression suites: 54 passed, zero failures or skips.
- Native release build: successful (`:app:bundleRelease`).
- AAB manifest: `com.campusmate.app`, version `3.1.11`, code `103`, target SDK `36`.
- Official bundletool 1.18.3 validation passed. JAR signature verification passed, and the signing certificate matches the existing upload keystore.
- Compiled JavaScript includes the expected Rust backend origin and native MFA callback.
- AAB size: 201,367,431 bytes.
- AAB SHA-256: `5e7fe0727b599e90a6687c259dcc3a0f98aa06276543d8f976724645b5287481`.
- Upload certificate SHA-256: `1e4e5d22936e5723a6c0a581411701a357fed9e1c9854ea11a9f8735b9c98e62`.

## Signing and version management

The existing Android upload key is retained. Local signing credentials are read from an ignored file under `credentials/`, rather than embedded in the Gradle source. No signing password is included in this release record.

`scripts/release-version.mjs patch --local-only` synchronizes the application and checked-in Android version metadata without publishing a global update policy. Production users must not be forced to install a beta-only release.

## Delivery

The verified AAB was submitted successfully through EAS CLI 25.3.0 using the explicit local artifact and profile `open`.

- EAS submission: `085d09c6-ae9a-4b50-8a00-b3f426a564ff`.
- Submission details: https://expo.dev/accounts/doralikon/projects/campusmate/submissions/085d09c6-ae9a-4b50-8a00-b3f426a564ff
- Google Play was queried directly after submission at 20:15:45 Asia/Bangkok on 2026-10-25.
- beta: release `3.1.11`, version code `103`, status `completed`.
- The Google Play bundle SHA-256 exactly matches the verified local AAB.
- Production remains version `3.1.10` (102).
- The submission requested review (`changesNotSentForReview: false`). Store review, propagation, and an actual tester installation were not independently confirmed by the track API check; `completed` is the release status, not evidence that every tester already sees the update.

Detailed local evidence is stored under the ignored directory `artifacts/playstore-release-20261025/`.
