# Android 3.1.22 (114) — 2026-11-01

Package: `com.campusmate.app`. Destination: Open testing (`beta`).

## Included changes

- Persist profile Interest cards in the backend payload and include the editor's
  typed draft on save. Preserve existing cards during unrelated profile updates.
- Display message edits immediately while awaiting server confirmation. Keep the
  draft on failure, reject expired/offline edits, and preserve the server's
  ownership and five-minute deadline checks.
- Update notification read-all rows and badge immediately, coalesce repeated
  taps, refresh after acknowledgement and restore state on failure.
- Include the previously completed match celebration and session guards.

Interests omitted by the old client cannot be recovered from the database;
affected users must save them again. No production user data was fabricated.

## Verification

- 80 regression tests passed; see
  `artifacts/playstore-release-20261101/regression-tests.log`.
- Animation runtime and Android configuration checks passed.
- Gradle `bundleRelease` succeeded in 18m 48s.
- Manifest: 3.1.22 / 114, target SDK 36.
- AAB validation and signature verification passed. The upload certificate
  matches the existing upload key.
- AAB SHA-256:
  `7d47f358023ddfb1924653c2966152c7feac5950f74486ce7c7ded18a25213df`.
- Upload certificate SHA-256:
  `1e4e5d22936e5723a6c0a581411701a357fed9e1c9854ea11a9f8735b9c98e62`.
- AAB size: 177,706,790 bytes.

Other work changed `app/_layout.js` and `AppContext.js` after the JavaScript
bundle was generated. The release source map proves both bundled versions,
and all other mapped snapshot sources, exactly match the hashes recorded for
the tested snapshot. The AAB's JavaScript bytes exactly match the generated
bundle associated with that map. Unmapped configuration/platform files still
match the snapshot. Later workspace changes were preserved and are not claimed
as part of this release. Proof: `source-verification.json` and
`verified-aab.json` in the release artifact directory.

Physical-device verification of these latest three fixes remains pending.

## Delivery

EAS submission finished successfully using the `open` profile:
https://expo.dev/accounts/doralikon/projects/campusmate/submissions/6ef840c1-80ac-4a8f-a2b4-25d8f98ae3e2

The exact verified artifact is
`artifacts/playstore-release-20261101/CampusMate-3.1.22-114.aab`. The post-upload
Play API confirms beta release 3.1.22 with versionCode 114 and `completed`
track status. Google's uploaded bundle SHA-256 equals the verified local AAB.
Production remains exactly at 113 (3.1.21). Evidence is in `play-after.json`,
`submission-status.json` and `delivery-verification.json`.

Play Console Publishing overview was checked at approximately 21:09 ICT on
2026-11-01. Open testing release 3.1.22 appears under changes in review, with
quick checks in progress. Managed publishing is enabled. Therefore the release
is submitted for review, but tester availability is not yet established; after
approval, the ready changes must be published in Play Console. Managed
publishing and the global forced-update policy were not changed.
