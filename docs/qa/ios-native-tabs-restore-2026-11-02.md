# Restore the native iOS tab bar

The iOS route selector had regressed to JS tabs in Expo Go. Its other branch
required `campusmate-exact/./_layout.ios.js`, resolving back to the selector
itself. A circular module load can return an unfinished/default-undefined
export. This is a confirmed source defect, not a captured native crash report.

The layout now directly imports the installed SDK 58 `expo-router/native-tabs`
API in every iOS runtime. It preserves five routes, hidden visual labels with
Thai accessibility labels, unread/like badges, profile avatar and auth/onboarding
gates. Avatar generation is delayed until launch finishes; account, URI and
revision changes reset only the avatar producer, never the navigator. Zero badge
counts render null rather than raw numbers. Android's layout is unchanged.

Validation: 27 tests passed across test-native-tabs-layout.mjs,
test-expo-go-signed-in-entry.mjs, test-native-tab-avatar.mjs,
test-deferred-startup-task.mjs and test-startup-diagnostics.mjs. The diagnostics
collector initially lacked permission to create its temporary folder; rerunning
with filesystem access passed all eight diagnostics tests.

The earlier captured InteractionManager startup failure remains fixed in
AppContext/scheduleDeferredTask; it was not evidence that Native Tabs itself
crashed. No new iPhone crash report or device session was captured in this task.
Verify cold signed-in startup, all five tabs, badge updates and account changes
on iOS 26 and 27 before claiming native runtime stability.

API reference: installed expo-router 58.0.29 native-tabs types;
https://docs.expo.dev/router/advanced/native-tabs/ (online guide still contains
older unstable import examples; use the installed SDK's stable entry point).

## Expo Go native startup restored

At the user's follow-up request, HomeScreenEntry now resolves HomeScreen by
platform, loading the iOS SwiftUI Host/RNHostView scene in Expo Go too. Chat,
meetup and likes routes likewise resolve their native platform screens. The iOS
launch entry loads the full launch overlay through an exact shared-file import
to avoid another self import, rather than selecting ExpoGoLaunchBootstrap.
The guards for genuinely unavailable optional services (ads, purchases,
background tasks and push notifications) remain intact; JavaScript cannot add
native binaries to Expo Go. Ten navigation/startup regression tests and Babel
transforms of all five changed entry files passed. Device validation remains
pending; the restored native startup must be tested with a matching SDK host.

Final iOS JavaScript/assets export passed after restoring all entry routes:
3,240 modules, output `.native-tabs-check-20261102`, bundle
`index-df54cfe98ca0db6507566b503cabfc71.js`. This is not a signed native build
or proof of successful startup on an iPhone.
