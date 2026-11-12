# SDK 58 / Native Tabs startup capture — 2026-11-02

## Current scope

The user requested real Native Tabs again and diagnostic evidence for the iOS
Expo Go startup hang/exit. The other task editing startup/navigation has now
been paused by the user. Earlier Expo Go JS-tabs/launch fallbacks were removed
by that task before this capture. Their successful device test does not verify
the current native-tabs path, and no native crash cause is confirmed yet.

Updated through Expo's installer: Expo 58.0.22, Router 58.0.29, UI 58.0.26,
Screens 4.30.1 and the remaining SDK-recommended patches. Reanimated 4.7.1,
Worklets 0.13.0 and React Native 0.88.1 remain pinned. The existing Windows CLI
URL-opening patch is carried forward to CLI 58.1.18. Native projects were not
regenerated. No Play release or OTA was published as part of this work.

The iOS tabs layout now uses `expo-router/native-tabs` for every iOS runtime,
with the existing five routes, badges and authorization gates. Re-reading the
latest file revealed the Expo Go JS-tabs fallback was present again during the
first device capture, so that capture does **not** verify Native Tabs. That
fallback was removed alongside the fix below. The
other task's HomeScreenEntry still selects the React Native home screen on iOS
development runtimes. Capturing this state does not establish that the full
SwiftUI home screen works on Expo Go.

## Capture

Run `pnpm start:ios:diagnostics`, then open the new Expo Go address on port 8082.
An old Metro address does not enable this capture. On Windows the capture
disables Watchman: the initial server stalled on Watchman queries and was
stopped before any device capture. The existing Metro on 8081 is left alone.
The fallback file watcher also failed to start. This diagnostic server therefore
uses Expo CLI CI mode, which disables file watching/reloads while serving the
same development bundle. Restart this capture server after any source change.
`prepare-ios-diagnostic-qr.cjs` checks the real collector and manifest before
creating its local QR. Development React types 19.3.0 were also installed because
the CI prerequisite check correctly rejected their absence.

The host D: drive had only about 433 MB free during setup. Cleaning only the
verified project npm download cache recovered about 1 GB (about 1.4 GB free).
This resolved a host resource constraint; it does not identify the iPhone crash.

Each capture has its own folder under `artifacts/ios-startup-logs/`. `session.json`
records installed package versions; `startup.jsonl` receives device events;
`metro-errors.jsonl` records matching server output. No device events means no
device crash has been captured. Events include a hash of the relevant sources
so changes during a repro can be identified.

The app records auth/profile readiness booleans, launch holds/completion,
route categories, tab/home mounting, AppState, JS errors, and a 90-second
timer/frame sample. JS and native Worklets/Reanimated version globals are
recorded when available. The capture neither signs out nor changes account
data and preserves the original JS fatal-error handler.

Capture is enabled only for iOS development with this server's temporary
capture ID. Events exclude account/profile/message bodies. Error text is
bounded and redacts emails, credentials, tokens and URL query strings. The
collector checks the capture header, limits request/event sizes, and only
writes inside the project's diagnostic directory.

## Verification and limits

- `node --test scripts/test-startup-diagnostics.mjs`: 8 passed, including the
  actual client transport/error handling and server persistence/sanitization.
- `expo install --check`: dependencies are up to date.
- `expo-doctor`: 19/19 checks passed before adding the missing development types.
- `check-animation-runtime.mjs`: all 14 published dependency files and Metro
  initialization order verified.
- `pnpm peers check`: one tooling warning remains: @expo/require-utils 55.0.8
  declares TypeScript 5 while this project has TypeScript 6.0.3. This alone does
  not establish the iPhone runtime failure.

A missing heartbeat can also mean a network loss or app backgrounding. A
process exit without a JS error requires the iPhone's native crash `.ips` or
JetsamEvent report to distinguish a native exception, watchdog termination,
and memory pressure. Unit tests or a successful JS bundle do not prove the
reported native crash is fixed. Device reproduction with Native Tabs is pending.

## Captured failure and fix

Session `2026-11-02T07-23-49-837Z` received actual iPhone events. Authentication
was ready/signed-in at 1,275 ms, the profile ready at 1,297 ms, home mounted at
1,497 ms, and the root unmounted at 3,168 ms. Metro captured:

`Invariant Violation: InteractionManager has been removed from react-native core`

The stack points to AppContext's deferred subscription helper (then line 15)
and its signed-in secondary-subscriptions effect (then line 1569). This is a
confirmed JavaScript startup failure, not proof of a native process termination
or a defect in Native Tabs. The device continued sending timer/frame samples
after root unmount. No native `.ips` report has been captured.

Device logs show matching Worklets JS/C++ 0.13.0 and Reanimated JS/C++ 4.7.1.
The recorded host value is `1017894`, OS 27.2; do not infer an App Store Expo Go
semantic version from that host value. The iOS development bundle built with
3,161 modules and returned HTTP 200 (22,673,208 bytes).

Removed AppContext's obsolete InteractionManager import/helper. Its six deferred
tasks now use `scheduleDeferredTask`, built on the existing `scheduleIdleTask`
requestIdleCallback/timer fallback. Delays and cancellation during idle/delay
are retained so logout/unmount cannot start stale-account subscriptions.
`test-deferred-startup-task.mjs`: 4 passed, including idle and timer execution,
pre-idle cancellation, delayed cancellation, and late callback races.

The post-fix iOS bundle returned HTTP 200 (22,673,323 bytes), with 3,162 modules.
The user then explicitly confirmed a cold reopen with the login retained enters
the app and displays Native Tabs. This verifies the reported device flow.

No post-fix device JSONL was received in session `2026-11-02T07-31-46-801Z` at
the final inspection. Do not describe that session as a clean error trace.
It reused Metro transforms while changing the inlined capture ID; the script
now always clears transforms at the start of a new capture so stale session
configuration cannot be reused. The successful post-fix outcome is based on
the user's device confirmation and the successful bundle, not an absent log.

The precise cause of any earlier native process exit remains unproven without
a native report; the captured JavaScript startup failure is fixed and the
requested signed-in Native Tabs path has been verified by the user.
