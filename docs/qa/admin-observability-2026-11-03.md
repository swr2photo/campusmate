# CampusMate admin observability

## What this change measures

- The admin metrics page now uses PostgreSQL aggregates instead of the old synthetic funnel, fixed behavior percentages and cost estimates.
- `GET /admin/system-health` and `/v1/admin/system-health` require the same verified administrator session as the admin console. RPC operations `systemHealth`, `productAnalytics` and `crashAnalytics` also pass that existing authorization check.
- PostgreSQL `SELECT 1`, pool size/idle and profile/chat R2 `HeadBucket` are bounded, read-only probes. Successful HeadBucket does not establish upload/CDN health; missing HeadBucket permission is unknown, not an upload outage.
- Face verification configuration and the actual configured AWS Region are shown, but no billable liveness session is created by a probe. AWS quota, Firestore and legacy Cloud Functions are explicitly unverified. Realtime configuration is not represented as an end-to-end delivery test.
- Runtime route counts, HTTP 5xx, average latency and a bounded histogram P95 upper bound cover the most recent 30 minutes of one process. Restarts reset this history. Health checks, SSE and admin console polling are excluded. Route labels contain method/router templates, never raw URLs or IDs.
- `/v1/admin/metrics` is an authenticated Prometheus text export of those rolling-window gauges. A durable Prometheus server / OpenTelemetry collector is not provisioned by this change.
- Linux process RSS and cgroup v2 CPU/memory reads return unknown when unsupported. CPU requires two samples; 100% means one core, not the entire Machine quota.
- Product summary covers active/non-deleted accounts, verified email/photo counts, 24h/30d successful authenticated RPC users, current accepted-like ratio, active chat rooms, message counts, meetups, current Plus entitlements, face-attempt outcomes, reports and pending delivery queues. It never reads chat plaintext, image bytes, face evidence or confidence scores.
- The active-user definition excludes adminConsole/presenceHeartbeat, anonymous and deleted accounts. Offline use and REST-only flows are not complete DAU coverage. Current accepted likes / current likes is not a signup-to-match conversion funnel.
- Daily series covers 14 Bangkok dates (today is partial). Deleted accounts/messages are absent from historical counts too.

## Required backend setup

1. Existing migrations through `0025_app_action_audit.sql` must already be applied using the project's normal deployment process.
2. The runtime role needs the new metadata-column SELECT grant in `rust-backend/operations/runtime-grants.sql`. Do not run the entire operations script against production casually; have the existing deployment operator apply the narrowly scoped grant after review.
3. For Sentry, configure backend secrets `SENTRY_READ_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`; optional `SENTRY_API_HOST` is limited to `sentry.io`, `us.sentry.io` or `de.sentry.io`. Use a read-only Sentry token scoped to this project. Never put it in VITE_/EXPO_PUBLIC_ variables or paste it into a chat.
4. The connector reads at most ten unresolved issues with a 24h stats period. It returns IDs/severity/counts/timestamps only, never titles, stack traces, URLs or affected-user records. Issue totals may cover the issue lifetime. Crash-free sessions remain unavailable without session data.
5. This connector does not install Sentry capture SDKs into the mobile app, Rust or Cloud Functions. It displays errors already captured in the configured Sentry project. Verify that each desired source actually reports there before claiming full crash coverage.
6. PostHog is not connected (user confirmed Sentry only). No session replay, extra personal-data collection or paid monitoring service is automatically enabled.

## Load and privacy boundaries

Health results are shared for 20 seconds, SQL/Sentry results for 60 seconds per instance. Dashboard polling is 30/60 seconds, stops on hidden browser tabs and never overlaps within a poller. Disposed pollers cannot update old sessions. Refresh errors retain old data visibly. Queries run only while the dashboard requests them, rather than continuously keeping Neon awake.

The summaries use existing indexes and fixed queries, not browser-provided SQL or provider URLs. No provider credentials are returned to the browser. Broader scale may require scheduled rollups; this version does not create unmaintained materialized views.

## Local verification

- `node --test scripts/test-observability-polling.mjs scripts/test-observability-dashboard.mjs`: 6 passing tests.
- Focused strict TypeScript check: `node web/node_modules/typescript/bin/tsc --noEmit -p artifacts/observability-20261103/tsconfig.json` passes.
- Isolated production build: `node scripts/build-observability-preview.mjs` passes. It writes only under artifacts and avoids the production config's `public/hosted-assets` cleanup.
- The repository-wide web TypeScript check reports pre-existing errors in admin users, status, waitlist and other unrelated screens. They are not reported as a clean full-web type check.
- Cloud Build `2eefe4b4-9711-4cfc-a745-5446e4cd50b5` succeeded. Clippy passed, four observability unit tests passed, and both PostgreSQL integration tests passed.

The user signed in and explicitly approved creating `doralaikon/campusmate-mobile` and a separate `event:read` token. The project is at https://doralaikon.sentry.io/settings/projects/campusmate-mobile/ . A read request to this project's Sentry Issues API succeeded. On 2026-11-04 Bangkok time, the Sentry token and project settings were staged as Fly.io secrets for `campusmate-backend-502731779521`. The deployed Machines do not receive the staged values until the next release. The mobile crash SDK is not yet connected.

On 2026-11-04, Cloud Build `435ac30e-5d26-4143-b387-80b15b276f12` applied the column-scoped grant on migration 25 and verified all three dashboard SQL queries with `campusmate_api_login`. Firebase Hosting live version `e28d15925fa9e189` preserves the previous `288382194617823e` file manifest except for `admin.html` and its two new assets. The three live files matched the validated build byte for byte.

Fly release 60 was already active when the rollout guard noticed that release 57 had been replaced. The guard skipped redeploying the older staged image. Production `/livez` and `/healthz` returned 200, and `/admin/system-health` and `/v1/admin/metrics` returned 401 without a session. Fly lists all four Sentry settings as deployed. Browser verification reached the admin sign-in page. An authenticated production dashboard session still needs a visual check.

## References

- Axum middleware: https://docs.rs/axum/0.8.9/axum/middleware/fn.from_fn_with_state.html
- Sentry project issues: https://docs.sentry.io/api/events/list-a-projects-issues/
- PostHog query access (future integration): https://posthog.com/docs/sql
