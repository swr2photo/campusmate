# Android face scan: memory and lifecycle audit

User symptom: Android scan hangs or the app exits. No affected-device crash trace or model has been supplied, so the following are source findings, not a confirmed diagnosis of that device.

| Finding | Impact | Scoped remedy |
| --- | --- | --- |
| Detector listeners run on an executor shut down immediately by `release()` | Late asynchronous ML completion can be rejected, and an ImageProxy may never close | Drain the in-flight detector task, close its image in `finally`, then close detector/executor |
| Detached views retain the desired active flag and outstanding provider callbacks | An older bind/result can affect a later camera generation | Bind only while attached; invalidate generations on unbind |
| Next-frame promises accumulate and timeout callbacks retain completed promises | Unbounded capture pressure and delayed memory release | One outstanding capture; remove timeout callbacks when settled |
| Preview has no resolution selector, snapshots copy the selected analysis resolution | Unnecessary GPU and bitmap memory on some camera implementations | Prefer VGA for both use cases; bound cached bitmap edges |
| Android fallback uses default still-photo size | High-resolution JPEG decode before shrinking can cause memory peaks | Select a supported small still size; decode with bounded load options |
| ImageManipulator's installed convenience method releases shared objects only on success | Render/save errors defer native bitmap cleanup to GC | Own context/image refs and release them in `finally` |
| Native liveness finish/destroy acts on the global current request | Old activity destruction can cancel a newer attempt | Finish only the exact owned request; cancel active native work on JS abort |

Keep frame queues bounded, preserve the server's exact gesture acknowledgements, and retain AWS Thailand (`ap-southeast-7`) and server-only verification decisions. Never clear the app's general cache, account storage, or user media as a remedy.

## Implemented and verified

- Native camera: one detector task and one capture request at a time; generation checks discard detached-camera work. Clear CameraX's analyzer before unbinding, close every processed image in `finally`, and drain ML completion before closing the detector/executor. Capture timers and component callbacks are removed when released.
- Preview and analysis prefer VGA. Up to four cached snapshots have a 640px maximum edge and a 500ms cache lifetime. JPEG encoding remains on the analyzer executor.
- The terminal gesture handoff waits for native camera/model teardown before presenting AWS liveness. Low-memory termination shows a device-memory message rather than a failed-face verdict.
- Fallback still capture selects an actual supported small size and uses ImageManipulator bounded decoding (640px maximum width/height). Contexts, image references and owned temporary files are released on success, error and cancellation. No general cache directories or permanent user images are deleted.
- Native liveness uses a random presentation nonce, exact request ownership, cancellation scoped to the AWS session, and weak activity references. Late destruction cannot finish a newer request. No credentials or AWS session IDs enter Intent extras.
- JavaScript gesture/protocol/cancellation/resource tests: **57 passed**, zero failures/skips (`artifacts/face-memory-20261027/js-tests.log`).
- Android release Kotlin compilation for both camera modules and JVM ownership/concurrency tests: **PASS**, **2 JVM tests**, zero failures/skips. Final native verification completed in 16 seconds after incremental compilation (`native-check.log` and module test XML).
- Babel syntax parsing of the changed React screens and service: PASS. Android native configuration/permission and pinned animation runtime checks: PASS.
- ADB inventory: no connected physical device or emulator. No real face data was collected for this change.

The affected app was installed from Google Play (user confirmed). A new native release is required; Metro reload or a JavaScript-only update does not apply the executor/camera fix to an already installed binary. Version **3.1.12 (104)** with runtime **3.1.12** was built and submitted successfully to the previously selected Open testing track. Google Play's post-submit API reports beta code 104, status `completed`, with a bundle hash matching the verified artifact. Production remains at the observed pre-submit version 103. Details: `../releases/android-3.1.12-104-2026-10-27.md`.

## User confirmation

PASS — On 2026-10-27, in response to the request to install beta 3.1.12 (104) and try scanning, cancelling, and starting again on the affected Android device, the user reported “แก้ไขได้แล้ว” (fixed). This confirms resolution of the reported hang/exit on that device. The device model, exact repeated-scan count, and peak RAM were not supplied; no independent device trace was collected.

Forced low-memory, permission interruption, background/foreground, and broader device coverage remain unverified. The confirmation does not establish a measured reduction in peak RAM or certify all Android devices.

References: [CameraX analysis](https://developer.android.com/media/camera/camerax/analyze), [ML Kit face detection](https://developers.google.com/ml-kit/vision/face-detection/android), [Expo 58 ImageManipulator](https://docs.expo.dev/versions/v58.0.0/sdk/imagemanipulator/).
