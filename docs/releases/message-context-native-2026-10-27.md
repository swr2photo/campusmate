# Chat message context menu — 2026-10-27

iOS 26+ uses the existing SwiftUI Host and native `ContextMenu.Trigger`,
`ContextMenu.Preview`, and `ContextMenu.Items`. Older iOS and Android retain
the existing custom overlay. External sharing was removed from both paths.

The native preview occupies the window width minus 32 points. A spacer aligns
outgoing content toward the trailing edge and incoming content toward the
leading edge. UIKit controls final popup positioning and the system backdrop
blur; this change does not add a competing React Native blur modal.

Preview content is noninteractive. Reactions and actions live in native menu
items; forwarding uses a native `Menu` submenu. Once/replay images and videos
show only a locked placeholder, without passing a media URL to decryption or
opening the viewer. Memo comparisons invalidate cached menus when protection,
ownership, or delivery state changes.

Validation:

- `node --test scripts/test-message-context-policy.mjs`: 4 tests passed.
- `node artifacts/message-context-20261027/verify-native.cjs`: native tree,
  leading/trailing alignment, callbacks, forwarding submenu, protected media,
  fallback, and removal of external sharing passed with a mocked native bridge.
- Babel transforms: iOS menu, iOS chat screen, and shared overlay (Android).
- iOS Expo export passed with one worker and `--no-bytecode` for verification.
- Scoped `git diff --check` passed.

No physical iPhone test or store release was performed. Verify after a Metro
reload: long-press own and peer text, normal photos/GIFs, and once/replay media;
check native blur, preview alignment, reaction selection, forwarding, and menu
dismissal on the actual device. Final menu geometry and accessibility effects
remain controlled by iOS.
