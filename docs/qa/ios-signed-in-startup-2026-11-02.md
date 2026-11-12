# Expo Go: signed-in startup — 2026-11-02

The user reports that after the launch UI finishes, the signed-in session freezes
and then exits to the iPhone/Expo Go home. Earlier home-only work did not stick
as a complete Expo Go path: iOS still mounted Native Tabs, and requiring
`*.js` on iOS can resolve to `*.ios.js`, so SwiftUI screens could still load.

## Changes

- `isExpoGoRuntime()` detects Expo Go via `appOwnership` / `storeClient` only.
- iOS tabs select `JsTabsLayout` (React Navigation) in Expo Go; installed iOS
  clients keep Native Tabs. Native Tabs are required only on that path.
- Home / chat / meetup / discover force the shared RN screens in Expo Go through
  the `campusmate-exact/` Metro resolver so platform variants are skipped.
- `LaunchOverlay.ios.js` uses a core-Animated Expo Go bootstrap; installed iOS
  clients keep the branded LaunchOverlay scene via the same exact resolver.
- No authentication bypass, automatic logout, database mutation or membership
  policy change was added.

## Verification

`node --test scripts/test-expo-go-signed-in-entry.mjs`: 6 passed (source/path
selection checks). These do not simulate a native iPhone crash.

Metro was restarted with a cleared cache so the new resolver is live. Physical
device confirmation is still required for the retained-login path.
