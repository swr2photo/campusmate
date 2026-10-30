# Activity search and real place popularity — 2026-10-27

The Activities search empty state uses the existing CampusMate mascot with a scanning pose, radar and floating search accents. Motion stops with Reduce Motion and while the screen is unfocused or a neighbouring-tab preview. Suggested searches come from actual catalogue names. Large-text suggestions and actions fit narrow phones, with 44pt iOS / 48dp Android touch targets.

iOS uses a single native `Stack.SearchBar` with automatic placement and toolbar integration. Clearing, selecting a suggestion and showing all categories synchronize both React filtering and the native field through its ref. The system's in-field clear action and outside cancellation action have different purposes; the app adds no second custom search-close button. Native appearance and any reported duplicate affordance still need confirmation on an iPhone.

The Popular category now uses `usageCount30d` from `listSpots`: active appointments plus non-cancelled campus parties created within the last 30 days. The backend aggregates these persisted records without returning participants or private schedules. It overrides any similarly named field in stored spot metadata. Ratings, client-local party pages and hand-picked popularity flags do not influence this ranking. Ties use distance then name. Zero-use places are excluded, with an explanatory empty state. Cards show the actual count and measurement period. Search and category counts use the same shared filtering rules on both platforms.

The existing spots subscription also refreshes on the current member's appointment and party signals; reconnecting or returning to the foreground reloads server data as before. This is not a new global instant broadcast of all users' activity.

## Validation

- Four search/ranking tests passed: real counts, missing counts, category/search interaction, deterministic ties.
- Disposable PostgreSQL integration test passed: active and expired uses counted; cancelled, stale and non-campus uses excluded; untrusted metadata overridden; participant IDs not exposed.
- `cargo clippy --locked --all-targets -- -D warnings` passed; release binary built.
- Cloud Build: `e64645b2-8167-42e9-87a1-5c25105aae54` (SUCCESS).
- Browser layout fixtures: 32 combinations across 320/393px widths, normal/200% text, light/dark themes and both platform size branches passed. These mock native bridges and animation, and are not device screenshots.
- iOS and Android Metro exports passed, with one worker and bytecode disabled for verification only. Final source transforms and layout checks passed after the last copy/wrapping edits.
- Not tested on physical devices: native search/cancel presentation, VoiceOver/TalkBack, motion quality and keyboard interaction.

## Deployment

Backend release **35** is live:
`registry.fly.io/campusmate-backend-502731779521:deployment-01M5YFKJR7TJ5YWACQR8N0G6YG`.
The deployment replaces the API binary on top of the pinned release 34 image, preserving its runtime configuration and companion binaries. No database migration was required. Database release checks, machine health checks and live `/livez`, `/healthz`, `/v1/mfa/page`, `listSpots` smoke checks passed.

At the live check, all 30 stored places had zero qualifying uses. No sample popularity was inserted. Real qualifying appointments/parties will populate the ranking.

Previous image for rollback:
`registry.fly.io/campusmate-backend-502731779521:deployment-01M5WZWM4X4FNFKY4DWZ9R8E36`.

Mobile changes are in workspace source for Metro; no new Google Play AAB or App Store release was submitted.

Evidence: `artifacts/activity-search-20261027/` (build/test logs, layout results, exports, live smoke and deployment metadata).
