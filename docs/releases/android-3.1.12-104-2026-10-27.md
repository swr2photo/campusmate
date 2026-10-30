# Android 3.1.12 (104): face scan memory and lifecycle

Package `com.campusmate.app`; Expo runtime `3.1.12`; intended Play track `beta` (Open testing).

This release addresses Android face-scan hangs/exits by bounding image decoding, draining camera analysis before disposal, releasing temporary capture resources on errors and cancellation, waiting for camera teardown before AWS liveness, and preventing old activities from finishing newer sessions. Server verification policy and AWS Thailand remain unchanged.

Validation: 57 JavaScript tests, 2 JVM concurrency/ownership tests, both Android native modules compiled in release mode, React syntax checks, native configuration checks and pinned animation runtime checks passed. See `../face-verification/android-memory-audit-2026-10-27.md`.

The native release build succeeded in 15m 47s. Evidence and source hashes are kept in `artifacts/playstore-release-20261027/`; module and JS checks are in `artifacts/face-memory-20261027/`.

- Bundletool 1.18.3 validation and JAR signature verification passed.
- Manifest: `com.campusmate.app`, version `3.1.12`, code `104`, target SDK `36`.
- All 15 pinned release source hashes matched after the build.
- Compiled JS contains the bounded capture/error paths; compiled Android DEX contains the new presentation nonce and camera teardown path. Expected Rust origin and MFA callback remain included.
- AAB size: 201,392,836 bytes.
- SHA-256: `4869d93d14ab3ac10aef930cc9496b64af5cb8189be6894f9201949a6022cfbe`.
- Upload signer SHA-256 matches the retained key: `1e4e5d22936e5723a6c0a581411701a357fed9e1c9854ea11a9f8735b9c98e62`.
- EAS submission `0559bc67-b48f-4b89-ab86-c82852b4a72d` finished successfully using the explicit verified AAB and profile `open`, track `beta`, requested status `completed`, changes sent for review.
- [Submission details](https://expo.dev/accounts/doralikon/projects/campusmate/submissions/0559bc67-b48f-4b89-ab86-c82852b4a72d).

Physical-device confirmation: PASS (user report, 2026-10-27). In response to the follow-up asking to install beta 3.1.12 (104) and test scanning/cancellation/reopening on the affected Android device, the user answered “แก้ไขได้แล้ว” (fixed). No device was attached for independent profiling, and the model and exact test count were not supplied.

Play before delivery: maximum code 103; Production 3.1.11 (103), beta 3.1.11 (103). This release is scoped to beta and must not change Production or the global forced-update policy.

Post-delivery Google Play API verification on 2026-10-27 (`delivery-verification.json`) confirms beta release 3.1.12 (104), status `completed`. Its SHA-256 exactly matches the verified local AAB. Production's release record exactly matches its pre-release state, 3.1.11 (103). EAS reports `FINISHED`.

The track API alone does not establish review approval or propagation to every tester. The subsequent user confirmation establishes resolution of the reported symptom on their affected device; broader device coverage and measured RAM profiling remain unverified.

After delivery, a source check found subsequent analytics-only additions to `LivenessVerificationSheet.js` (an AnalyticsManager import and screen tracking effect). These workspace changes were preserved and are not part of the verified 104 artifact. The exact built screen source was recovered from the release source map into `artifacts/face-memory-20261027/LivenessVerificationSheet.built.js` for comparison. The memory/lifecycle fix remains unchanged.
