import React, { useEffect } from 'react';
import { isExpoGoRuntime } from '../../utils/expoGoRuntime';
import { recordStartupPhase } from '../../utils/startupDiagnostics';

// Isolate the decorative Worklets launch tree in the crashing Expo Go host.
// Native Tabs and the SwiftUI screens remain enabled. This is a mitigation,
// not evidence that Worklets caused the reported Hermes invalid-memory access.
const staticLaunch = isExpoGoRuntime();
const Overlay = staticLaunch
  ? require('./ExpoGoLaunchBootstrap').default
  : require('campusmate-exact/./LaunchOverlay.js').default;
export default function LaunchOverlayIOS(props) {
  useEffect(() => {
    recordStartupPhase('startup-ui', { animatedLaunch: !staticLaunch, native: true });
  }, []);
  return <Overlay {...props} />;
}
