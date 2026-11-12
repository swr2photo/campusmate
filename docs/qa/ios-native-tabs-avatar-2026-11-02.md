# iOS Native Tabs: icon-only labels and account avatar

Requested: remove visible captions under Native Tabs and use the user's profile
photo for the profile tab. Scope is the iOS Native Tabs layout; Android's existing
layout is unchanged.

- Uses SDK 58 `expo-router/native-tabs`. All five Trigger.Label elements use
  `hidden`; each trigger retains its Thai `accessibilityLabel` for VoiceOver.
- The profile trigger consumes the real `avatarUri` through the existing image
  cache, scoped to account and avatar revision. Until the image is ready, or
  when no photo exists, it retains the SF Symbols profile fallback.
- `native-tab-avatar.js` prepares a 26pt circular PNG using the already installed
  view-shot module. It captures only its own offscreen avatar view after both
  layout and image load, and only after the launch animation completes. Native
  Tabs receives an ordinary image source with `renderingMode="original"` so
  the account photo keeps its colors. It does not render a SwiftUI Host in the
  tab icon or capture any screen content.
- One snapshot per source; cancellation and generation checks discard late
  snapshots after unmount/effect replay. Temporary files are released on
  unmount. A host that cannot rasterize the avatar falls back to the original
  photo source without a fatal error.

`node --test scripts/test-native-tab-avatar.mjs`: 4 passed (wait for load/layout,
single capture and cleanup, late account snapshot discard, effect replay, and
capture-error fallback). These execute the component with controlled native
fixtures and do not establish native visual/VoiceOver verification on a phone.

The diagnostic Metro was restarted on 8082 for the updated layout. Device visual
verification of the hidden captions and circular avatar remains pending.
The iOS development bundle compiled successfully: 3,163 modules in 123,853 ms.

## Device screenshot correction

The user's screenshot showed a tiny, off-center avatar. The installed iOS
view-shot implementation treats explicit capture dimensions as renderer points
and applies device scale itself. The previous code passed 28 × PixelRatio while
renderInContext drew the original 28pt layer without scaling it into that canvas.
On a 3x display this left most of the canvas transparent and shrank/offset the
visible circle when the entire image became a tab icon.

Capture now uses the actual view bounds with no width/height override. The view
and native image source both use 26pt, with a 13pt clipping radius. UIKit handles
pixel resolution once. Regression checks cover 2x/3x displays and retain the
previous account-lifecycle/cleanup cases (5 tests). Device visual confirmation
of this correction remains pending.

Sources: installed Router 58.0.29 NativeTabTrigger/optionsIconConverter types and
implementation; [Expo native tabs](https://docs.expo.dev/router/advanced/native-tabs/).
Current SDK 58 uses the stable import path even though older guide examples use
the unstable path. The implementation follows the installed SDK 58 API.
