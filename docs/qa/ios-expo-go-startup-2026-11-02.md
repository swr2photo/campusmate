# iPhone Expo Go startup — 2026-11-02

## Report and limits

The user confirms Expo Go opened through Metro exits after the launch animation.
Restarting/refreshing Metro did not resolve it. No native crash trace has been
captured, so the exact native cause remains unconfirmed. Do not describe the
successful JavaScript exports as proof that the device crash is fixed.

## Scoped compatibility change

`LaunchOverlay.ios.js` selects a small bootstrap for Expo Go using the runtime's
execution-environment/ownership markers. It lazily loads only the selected
component. Installed development/release apps keep `LaunchOverlay.js` and the
existing full scene. Android keeps its existing platform resolution.

The Expo Go bootstrap uses React Native's bundled Image/Text and native-driver
opacity, without a Worklets graph, worklet-to-RN completion callback, custom
font or repeating decorative animations during startup. This intentionally
uses core Animated only for the bootstrap compatibility path while diagnosing
an exit during the existing animation; it is not a general animation migration.
The normal app continues to use the project's Reanimated animation system.

It observes the existing boot holds rather than finishing on an unconditional
timeout. It cancels timers/animations on cleanup, ignores late callbacks and
skips the fade under Reduce Motion. The native splash hides after layout.

## Verification

`node --test scripts/test-expo-go-launch.mjs`: 6 passed. Tests execute the actual
selector and component with controlled hook/native-animation fixtures, covering
lazy platform selection, readiness holds, late holds, unmount, cancelled fades
and Reduce Motion. Native animation completion is simulated; it is not an
iPhone execution test.

`node scripts/check-animation-runtime.mjs`: passed. Targeted diff check passed.
The user confirmed on the physical iPhone: the new waiting screen appeared
and the app opened successfully. This verifies the reported Expo Go launch
path. It does not identify a specific underlying native exception, and the
full animation in an installed iOS build was not retested.

The user subsequently clarified that the first success did not cover returning
with a login retained. The signed-in route required an additional compatibility
change to home/navigation; see `ios-signed-in-startup-2026-11-02.md` for the
subsequent device-confirmed result.

iOS JavaScript export passed: 3,230 modules in 193,522 ms, 67 assets.
The exported bundle contains the Expo Go bootstrap and runtime selector.
This was a debug JavaScript export, not a native build or OTA release.
Export artifacts: `artifacts/ios-startup-20261102/`.

## Diagnostics

The original observer was rejected by the current React Native inspector's
Origin check. It now uses the CLI's installed WebSocket library with the local
developer origin, without changing any Metro security settings. It records
exceptions/selected errors only, with credential/email redaction. The active
observer is temporary and self-terminates; it is not production telemetry.
It was stopped after the successful device confirmation; Metro was left running.

Another task restarted Metro concurrently with this task's restart attempt.
Our replacement process failed with `EADDRINUSE`; the independently running
server was verified to serve CampusMate 3.1.22. Do not claim the failed process
is providing the live Metro log. Other tasks' source changes were preserved.
