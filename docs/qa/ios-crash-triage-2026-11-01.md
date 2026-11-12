# iOS crash triage — 2026-11-01

User reports an iOS app crash while opening through Metro, after the launch
animation. The installed host (Expo Go versus CampusMate development client),
device/iOS version and crash trace have not yet been supplied. No production
source changes were made during this triage; a root cause is not established.

## Checks completed

- `node scripts/check-animation-runtime.mjs`: passed the 14 published
  dependency-file checks and Metro initialization-order check.
- AST reference scan of `.ios.js` files under `src` and `app`: no unbound
  identifiers found after excluding normal JavaScript/native globals.
- SwiftUI import scan against the installed `@expo/ui` 58.0.25 source exports:
  398 named imports checked, no missing exports.
- iOS JavaScript export succeeded: 3,228 modules in 189,797 ms, 67 assets.
  Output: `artifacts/ios-crash-20261101/export`.
  Command: `expo export --platform ios --max-workers 1 --no-bytecode --no-minify`.
  This is a debugging export, not a native iOS build or published update.
- No iPhone crash files were found in the checked workspace. A later direct
  HTTP check found Metro on 8081 even though the Windows listener inventory
  did not list it. No device reproduction has been observed.

## Existing native-base tests

`node --test scripts/test-ios-native-base.mjs`: 12 passed, 3 failed:

- NativeButton intrinsic sizing assertion expects a combined frame, whereas
  current code applies separate frame modifiers.
- Native search harness lacks its current `./LiquidGlassView` dependency.
- The import-policy assertion flags `SettingsDetailScreen.js`.

These failures do not establish a crash on a device. They were not changed
merely to make the suite pass.

## Next required evidence

Obtain the installed app host and the actual error/device crash trace.
Reproduce the reported launch path before identifying a source-code fix.
Other work in this workspace remains active, including edits to LaunchScene,
LaunchOverlay and the root layout. Those changes were preserved.

## Metro observation and restart

The existing server's iOS manifest still reported version 3.1.21. After checking
its process command line and project manifest, only that project's Metro
process was stopped. Metro was restarted with the original clear-cache behavior,
on port 8081, with output recorded to
`artifacts/ios-crash-20261101/metro-session.log`.

The new server reports CampusMate 3.1.22 / SDK 58.0.0 and `/status` responds
`packager-status:running`. This confirms current config, not a crash fix.
The user was asked to reopen the app and confirm the outcome.

A temporary, read-only Metro inspector observer waits for a connected device
and records only exceptions/selected error messages (not app data), with token,
URL credential and email redaction, in `device-errors.jsonl`. No device was
connected during the initial observation window. No package upgrades, native
builds or production updates were performed for this triage.
